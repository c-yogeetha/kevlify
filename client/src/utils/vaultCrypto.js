const KDF_NAME = 'PBKDF2-SHA-256';
const KDF_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const VAULT_KEY_BYTES = 32;
const MAX_CIPHERTEXT_BYTES = 1_048_576;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const requiredCrypto = () => {
    if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues) {
        throw new Error('Secure Web Crypto is unavailable. Open Kevlify over HTTPS in a supported browser.');
    }
    return globalThis.crypto;
};

function toBase64(bytes) {
    let binary = '';
    for (let index = 0; index < bytes.length; index += 1) {
        binary += String.fromCharCode(bytes[index]);
    }
    return btoa(binary);
}

function fromBase64(value, maxBytes = MAX_CIPHERTEXT_BYTES) {
    if (typeof value !== 'string' || value.length === 0 || value.length > Math.ceil(maxBytes * 4 / 3) + 8) {
        throw new Error('Invalid encrypted vault data.');
    }
    let binary;
    try {
        binary = atob(value);
    } catch {
        throw new Error('Invalid encrypted vault encoding.');
    }
    if (binary.length > maxBytes) throw new Error('Encrypted vault payload is too large.');
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
}

function randomBytes(length) {
    const bytes = new Uint8Array(length);
    requiredCrypto().getRandomValues(bytes);
    return bytes;
}

function aad(vaultId, purpose, ownerId) {
    return encoder.encode(`kevlify:vault:v1:${ownerId}:${vaultId}:${purpose}`);
}

export function validateVaultPassphrase(passphrase) {
    if (typeof passphrase !== 'string' || passphrase.length < 14 || encoder.encode(passphrase).length > 1024) {
        throw new Error('Use a vault passphrase with at least 14 characters.');
    }
}

async function deriveWrappingKey(passphrase, salt) {
    validateVaultPassphrase(passphrase);
    const crypto = requiredCrypto();
    const material = await crypto.subtle.importKey(
        'raw',
        encoder.encode(passphrase),
        'PBKDF2',
        false,
        ['deriveKey'],
    );
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: KDF_ITERATIONS },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
    );
}

async function encryptBytes(key, bytes, iv, additionalData) {
    return new Uint8Array(await requiredCrypto().subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData, tagLength: 128 },
        key,
        bytes,
    ));
}

async function decryptBytes(key, ciphertext, iv, additionalData) {
    return new Uint8Array(await requiredCrypto().subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData, tagLength: 128 },
        key,
        ciphertext,
    ));
}

export function validateVaultEnvelope(envelope) {
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
        throw new Error('Invalid vault format.');
    }
    const expectedFields = ['version', 'vaultId', 'ownerId', 'kdf', 'iterations', 'salt', 'wrappedKeyIv', 'wrappedKey', 'dataIv', 'encryptedData'].sort();
    const actualFields = Object.keys(envelope).sort();
    if (actualFields.length !== expectedFields.length || actualFields.some((field, index) => field !== expectedFields[index])) {
        throw new Error('The encrypted vault contains unexpected fields.');
    }
    if (envelope.version !== 1 || envelope.kdf !== KDF_NAME || envelope.iterations !== KDF_ITERATIONS) {
        throw new Error('Unsupported vault version or key-derivation parameters.');
    }
    if (!Number.isSafeInteger(envelope.ownerId) || envelope.ownerId < 1) {
        throw new Error('Invalid vault owner.');
    }
    if (typeof envelope.vaultId !== 'string' || !/^[0-9a-f-]{36}$/i.test(envelope.vaultId)) {
        throw new Error('Invalid vault identifier.');
    }
    const salt = fromBase64(envelope.salt, SALT_BYTES);
    const wrappedKeyIv = fromBase64(envelope.wrappedKeyIv, IV_BYTES);
    const wrappedKey = fromBase64(envelope.wrappedKey, VAULT_KEY_BYTES + 16);
    const dataIv = fromBase64(envelope.dataIv, IV_BYTES);
    const encryptedData = fromBase64(envelope.encryptedData);
    if (salt.length !== SALT_BYTES || wrappedKeyIv.length !== IV_BYTES ||
        wrappedKey.length !== VAULT_KEY_BYTES + 16 || dataIv.length !== IV_BYTES ||
        encryptedData.length < 16) {
        throw new Error('The encrypted vault envelope is incomplete or invalid.');
    }
    return { salt, wrappedKeyIv, wrappedKey, dataIv, encryptedData };
}

export async function createVaultEnvelope(data, passphrase, ownerId) {
    validateVaultPassphrase(passphrase);
    if (!Number.isSafeInteger(ownerId) || ownerId < 1) throw new Error('A valid account ID is required to create this vault.');
    const crypto = requiredCrypto();
    const vaultId = crypto.randomUUID();
    const salt = randomBytes(SALT_BYTES);
    const wrappedKeyIv = randomBytes(IV_BYTES);
    const dataIv = randomBytes(IV_BYTES);
    const rawVaultKey = randomBytes(VAULT_KEY_BYTES);
    const wrappingKey = await deriveWrappingKey(passphrase, salt);

    try {
        const wrappedKey = await encryptBytes(
            wrappingKey,
            rawVaultKey,
            wrappedKeyIv,
            aad(vaultId, 'wrapped-key', ownerId),
        );
        const vaultKey = await crypto.subtle.importKey(
            'raw',
            rawVaultKey,
            { name: 'AES-GCM' },
            false,
            ['encrypt', 'decrypt'],
        );
        const encryptedData = await encryptBytes(
            vaultKey,
            encoder.encode(JSON.stringify(data)),
            dataIv,
            aad(vaultId, 'vault-data', ownerId),
        );

        return {
            envelope: {
                version: 1,
                vaultId,
                ownerId,
                kdf: KDF_NAME,
                iterations: KDF_ITERATIONS,
                salt: toBase64(salt),
                wrappedKeyIv: toBase64(wrappedKeyIv),
                wrappedKey: toBase64(wrappedKey),
                dataIv: toBase64(dataIv),
                encryptedData: toBase64(encryptedData),
            },
            vaultKey,
            data,
        };
    } finally {
        rawVaultKey.fill(0);
    }
}

export async function unlockVaultEnvelope(envelope, passphrase, expectedOwnerId) {
    const parts = validateVaultEnvelope(envelope);
    validateVaultPassphrase(passphrase);
    if (expectedOwnerId !== undefined && envelope.ownerId !== expectedOwnerId) {
        throw new Error('This encrypted vault belongs to a different account.');
    }
    const crypto = requiredCrypto();
    const wrappingKey = await deriveWrappingKey(passphrase, parts.salt);
    let rawVaultKey;

    try {
        rawVaultKey = await decryptBytes(
            wrappingKey,
            parts.wrappedKey,
            parts.wrappedKeyIv,
            aad(envelope.vaultId, 'wrapped-key', envelope.ownerId),
        );
        if (rawVaultKey.length !== VAULT_KEY_BYTES) throw new Error('Invalid vault key length.');

        const vaultKey = await crypto.subtle.importKey(
            'raw',
            rawVaultKey,
            { name: 'AES-GCM' },
            false,
            ['encrypt', 'decrypt'],
        );
        const plaintext = await decryptBytes(
            vaultKey,
            parts.encryptedData,
            parts.dataIv,
            aad(envelope.vaultId, 'vault-data', envelope.ownerId),
        );
        const data = JSON.parse(decoder.decode(plaintext));
        if (!data || !Array.isArray(data.accounts) || !Array.isArray(data.categories)) {
            throw new Error('The decrypted vault has an invalid data structure.');
        }
        return { vaultKey, data };
    } catch {
        throw new Error('Could not unlock this vault. Check the passphrase or confirm the backup has not been modified.');
    } finally {
        rawVaultKey?.fill(0);
    }
}

export async function encryptVaultUpdate(envelope, data, vaultKey) {
    const parts = validateVaultEnvelope(envelope);
    if (!vaultKey || vaultKey.type !== 'secret' || !vaultKey.usages.includes('encrypt')) {
        throw new Error('Unlock the vault before saving changes.');
    }
    const dataIv = randomBytes(IV_BYTES);
    const encryptedData = await encryptBytes(
        vaultKey,
        encoder.encode(JSON.stringify(data)),
        dataIv,
        aad(envelope.vaultId, 'vault-data', envelope.ownerId),
    );

    return {
        ...envelope,
        dataIv: toBase64(dataIv),
        encryptedData: toBase64(encryptedData),
    };
}

export function downloadEncryptedVault(envelope) {
    validateVaultEnvelope(envelope);
    const blob = new Blob([JSON.stringify({
        format: 'kevlify-encrypted-vault',
        envelope,
        exportedAt: new Date().toISOString(),
    }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `kevlify-vault-${Date.now()}.authpro`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function readEncryptedVaultFile(file) {
    if (!file || file.size > MAX_CIPHERTEXT_BYTES * 1.5) {
        throw new Error('The backup file is missing or too large.');
    }
    let parsed;
    try {
        parsed = JSON.parse(await file.text());
    } catch {
        throw new Error('The backup file is not valid JSON.');
    }
    if (parsed?.format !== 'kevlify-encrypted-vault') {
        throw new Error('This is not a Kevlify encrypted vault backup. Legacy plaintext backups are not accepted.');
    }
    validateVaultEnvelope(parsed.envelope);
    return parsed.envelope;
}
