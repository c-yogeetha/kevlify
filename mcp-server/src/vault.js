import crypto from 'node:crypto';
import fs from 'node:fs';

const KDF_ITERATIONS = 600_000;
const MAX_BACKUP_BYTES = 1_600_000;
const REQUIRED_FIELDS = [
  'version', 'vaultId', 'ownerId', 'kdf', 'iterations',
  'salt', 'wrappedKeyIv', 'wrappedKey', 'dataIv', 'encryptedData',
].sort();

function decodeBase64(value, maxBytes) {
  if (typeof value !== 'string' || value.length === 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error('The encrypted vault contains invalid Base64 data.');
  }
  const buffer = Buffer.from(value, 'base64');
  if (buffer.length > maxBytes || buffer.toString('base64') !== value) {
    throw new Error('The encrypted vault contains oversized or non-canonical data.');
  }
  return buffer;
}

function validateEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new Error('The backup does not contain a vault envelope.');
  }
  const keys = Object.keys(envelope).sort();
  if (keys.length !== REQUIRED_FIELDS.length ||
      keys.some((key, index) => key !== REQUIRED_FIELDS[index])) {
    throw new Error('The vault envelope has unexpected or missing fields.');
  }
  if (envelope.version !== 1 || envelope.kdf !== 'PBKDF2-SHA-256' ||
      envelope.iterations !== KDF_ITERATIONS ||
      !Number.isSafeInteger(envelope.ownerId) || envelope.ownerId < 1 ||
      typeof envelope.vaultId !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(envelope.vaultId)) {
    throw new Error('The vault format or key-derivation settings are unsupported.');
  }

  const salt = decodeBase64(envelope.salt, 16);
  const wrappedKeyIv = decodeBase64(envelope.wrappedKeyIv, 12);
  const wrappedKey = decodeBase64(envelope.wrappedKey, 48);
  const dataIv = decodeBase64(envelope.dataIv, 12);
  const encryptedData = decodeBase64(envelope.encryptedData, 1024 * 1024);

  if (salt.length !== 16 || wrappedKeyIv.length !== 12 ||
      wrappedKey.length !== 48 || dataIv.length !== 12 ||
      encryptedData.length < 16) {
    throw new Error('The vault envelope is incomplete or invalid.');
  }
  return { salt, wrappedKeyIv, wrappedKey, dataIv, encryptedData };
}

function decryptAesGcm(ciphertextAndTag, key, iv, additionalData) {
  if (ciphertextAndTag.length < 16) throw new Error('Encrypted vault payload is truncated.');
  const body = ciphertextAndTag.subarray(0, ciphertextAndTag.length - 16);
  const tag = ciphertextAndTag.subarray(ciphertextAndTag.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  decipher.setAAD(Buffer.from(additionalData, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]);
}

function aad(vaultId, purpose, ownerId) {
  return `kevlify:vault:v1:${ownerId}:${vaultId}:${purpose}`;
}

function mapAlgorithm(value) {
  if (typeof value === 'string') {
    const normalized = value.toUpperCase().replace('-', '');
    if (['SHA1', 'SHA256', 'SHA512'].includes(normalized)) return normalized;
  }
  return ['SHA1', 'SHA256', 'SHA512'][Number(value)] || null;
}

export function decryptVaultBackupFile(filePath, passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < 14) {
    throw new Error('The vault passphrase must contain at least 14 characters.');
  }
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_BACKUP_BYTES) {
    throw new Error('The selected .authpro file is missing, empty, or too large.');
  }

  let backup;
  try {
    backup = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    throw new Error('The selected .authpro file is not valid JSON.');
  }
  if (backup?.format !== 'kevlify-encrypted-vault') {
    throw new Error('The selected file is not a Kevlify encrypted-vault backup.');
  }

  const envelope = backup.envelope;
  const parts = validateEnvelope(envelope);
  const wrappingKey = crypto.pbkdf2Sync(
    Buffer.from(passphrase, 'utf8'),
    parts.salt,
    KDF_ITERATIONS,
    32,
    'sha256',
  );

  let vaultKey;
  let plaintext;
  try {
    const wrappedKey = decryptAesGcm(
      parts.wrappedKey,
      wrappingKey,
      parts.wrappedKeyIv,
      aad(envelope.vaultId, 'wrapped-key', envelope.ownerId),
    );
    if (wrappedKey.length !== 32) throw new Error('Unexpected vault key length.');
    vaultKey = Buffer.from(wrappedKey);
    wrappedKey.fill(0);

    plaintext = decryptAesGcm(
      parts.encryptedData,
      vaultKey,
      parts.dataIv,
      aad(envelope.vaultId, 'vault-data', envelope.ownerId),
    );
    const data = JSON.parse(plaintext.toString('utf8'));
    if (!data || !Array.isArray(data.accounts) || !Array.isArray(data.categories)) {
      throw new Error('The decrypted vault has an invalid data structure.');
    }
    return { ownerId: envelope.ownerId, vaultId: envelope.vaultId, data };
  } catch {
    throw new Error('Could not unlock the .authpro backup. Check the passphrase and verify the file is intact.');
  } finally {
    wrappingKey.fill(0);
    vaultKey?.fill(0);
    plaintext?.fill(0);
  }
}

export function buildTotpAccounts(vaultData, OTPAuth) {
  if (!vaultData || !Array.isArray(vaultData.accounts)) {
    throw new Error('The decrypted vault account list is invalid.');
  }

  const accounts = [];
  const seenIds = new Set();
  for (const account of vaultData.accounts) {
    if (!account || typeof account.id !== 'string' || typeof account.issuer !== 'string') continue;
    if (Number(account.type ?? 2) !== 2) continue;
    if (seenIds.has(account.id)) throw new Error('The encrypted vault contains duplicate account IDs.');
    seenIds.add(account.id);

    const algorithm = mapAlgorithm(account.algorithm ?? 0);
    const digits = Number(account.digits ?? 6);
    const period = Number(account.period ?? 30);
    if (!algorithm || ![6, 7, 8].includes(digits) ||
        !Number.isInteger(period) || period < 10 || period > 120 ||
        typeof account.secret !== 'string' || account.secret.length > 256) {
      throw new Error('A TOTP record has unsupported settings. Fix it in Kevlify before using the MCP bridge.');
    }

    let totp;
    try {
      const secret = OTPAuth.Secret.fromBase32(account.secret.replace(/\s/g, ''));
      totp = new OTPAuth.TOTP({
        issuer: account.issuer.slice(0, 128),
        label: String(account.username || account.issuer).slice(0, 128),
        secret,
        algorithm,
        digits,
        period,
      });
      // Keep only the OTPAuth object and its secret byte buffer in process memory.
      if (secret.buffer instanceof Uint8Array) {
        accounts.push({ id: account.id, issuer: account.issuer, username: String(account.username || ''),
          algorithm, digits, period, totp, secretBuffer: secret.buffer });
      } else {
        accounts.push({ id: account.id, issuer: account.issuer, username: String(account.username || ''),
          algorithm, digits, period, totp, secretBuffer: null });
      }
    } catch {
      throw new Error('A TOTP record in the backup has an invalid secret or settings.');
    }
  }
  return accounts;
}

export function wipeTotpAccounts(accounts) {
  for (const account of accounts) {
    account.secretBuffer?.fill(0);
    account.totp = null;
  }
}
