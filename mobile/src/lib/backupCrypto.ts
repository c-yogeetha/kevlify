import { gcm } from '@noble/ciphers/aes.js';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const AAD = encoder.encode('kevlify-mobile-backup:v1');
const ITERATIONS = 600_000;
const KEY_BYTES = 32;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const MAX_BACKUP_BYTES = 1_048_576;
const FORMAT = 'kevlify-mobile-encrypted-backup';

export type EncryptedMobileBackup = {
  format: typeof FORMAT;
  version: 1;
  kdf: 'PBKDF2-SHA-256';
  iterations: 600000;
  salt: string;
  iv: string;
  ciphertext: string;
};

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value: string, maximumBytes = MAX_BACKUP_BYTES): Uint8Array {
  if (typeof value !== 'string' || !/^(?:[0-9a-f]{2})+$/i.test(value)) {
    throw new Error('Invalid encrypted backup encoding.');
  }
  if (value.length / 2 > maximumBytes) throw new Error('Encrypted backup is too large.');
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function validatePassphrase(passphrase: string): void {
  if (typeof passphrase !== 'string' || passphrase.length < 14 || encoder.encode(passphrase).length > 1024) {
    throw new Error('Use a backup passphrase with at least 14 characters.');
  }
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<Uint8Array> {
  validatePassphrase(passphrase);
  return pbkdf2Async(sha256, encoder.encode(passphrase), salt, {
    c: ITERATIONS,
    dkLen: KEY_BYTES,
    asyncTick: 10,
  });
}

export function validateEncryptedMobileBackup(value: unknown): EncryptedMobileBackup {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('This is not a Kevlify mobile backup.');
  }
  const backup = value as Record<string, unknown>;
  const expected = ['format', 'version', 'kdf', 'iterations', 'salt', 'iv', 'ciphertext'].sort();
  const actual = Object.keys(backup).sort();
  if (actual.length !== expected.length || actual.some((field, index) => field !== expected[index])) {
    throw new Error('The backup contains unexpected or missing fields.');
  }
  if (backup.format !== FORMAT || backup.version !== 1 ||
      backup.kdf !== 'PBKDF2-SHA-256' || backup.iterations !== ITERATIONS) {
    throw new Error('Unsupported backup format or key-derivation parameters.');
  }

  const salt = fromHex(String(backup.salt), SALT_BYTES);
  const iv = fromHex(String(backup.iv), IV_BYTES);
  const ciphertext = fromHex(String(backup.ciphertext));
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ciphertext.length < 16) {
    throw new Error('The encrypted backup is incomplete or corrupted.');
  }
  return value as EncryptedMobileBackup;
}

export async function encryptMobileBackup(
  data: unknown,
  passphrase: string,
  salt: Uint8Array,
  iv: Uint8Array,
): Promise<EncryptedMobileBackup> {
  validatePassphrase(passphrase);
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES) {
    throw new Error('Invalid backup encryption parameters.');
  }

  const plaintext = encoder.encode(JSON.stringify(data));
  if (plaintext.length > MAX_BACKUP_BYTES - 16) throw new Error('The vault is too large for a single encrypted backup file.');

  const key = await deriveKey(passphrase, salt);
  try {
    const ciphertext = gcm(key, iv, AAD).encrypt(plaintext);
    return {
      format: FORMAT,
      version: 1,
      kdf: 'PBKDF2-SHA-256',
      iterations: ITERATIONS,
      salt: toHex(salt),
      iv: toHex(iv),
      ciphertext: toHex(ciphertext),
    };
  } finally {
    key.fill(0);
  }
}

export async function decryptMobileBackup(
  value: unknown,
  passphrase: string,
): Promise<unknown> {
  const backup = validateEncryptedMobileBackup(value);
  validatePassphrase(passphrase);
  const salt = fromHex(backup.salt, SALT_BYTES);
  const iv = fromHex(backup.iv, IV_BYTES);
  const ciphertext = fromHex(backup.ciphertext);

  const key = await deriveKey(passphrase, salt);
  try {
    const plaintext = gcm(key, iv, AAD).decrypt(ciphertext);
    return JSON.parse(decoder.decode(plaintext));
  } catch {
    throw new Error('Could not decrypt backup. Check the passphrase or confirm that the file was not modified.');
  } finally {
    key.fill(0);
  }
}
