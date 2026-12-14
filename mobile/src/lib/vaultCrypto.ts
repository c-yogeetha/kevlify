import { gcm } from '@noble/ciphers/aes.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const AAD = encoder.encode('kevlify-local-vault:v1');
const KEY_BYTES = 32;
const IV_BYTES = 12;

export type EncryptedVault = {
  version: 1;
  iv: string;
  ciphertext: string;
};

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) throw new Error('Invalid encrypted vault data.');
  const bytes = new Uint8Array(value.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function encryptVault(value: unknown, keyHex: string, iv: Uint8Array): EncryptedVault {
  const key = fromHex(keyHex);
  if (key.length !== KEY_BYTES) throw new Error('Invalid local vault key.');
  if (iv.length !== IV_BYTES) throw new Error('Invalid AES-GCM initialization vector.');
  const plaintext = encoder.encode(JSON.stringify(value));
  const ciphertext = gcm(key, iv, AAD).encrypt(plaintext);

  return {
    version: 1,
    iv: bytesToHex(iv),
    ciphertext: bytesToHex(ciphertext),
  };
}

export function decryptVault(envelope: EncryptedVault, keyHex: string): unknown {
  if (envelope.version !== 1) throw new Error('This vault version is not supported.');
  const key = fromHex(keyHex);
  const iv = fromHex(envelope.iv);
  const ciphertext = fromHex(envelope.ciphertext);

  if (key.length !== KEY_BYTES || iv.length !== IV_BYTES || ciphertext.length < 16) {
    throw new Error('The local vault file is incomplete or corrupted.');
  }

  try {
    const plaintext = gcm(key, iv, AAD).decrypt(ciphertext);
    return JSON.parse(decoder.decode(plaintext));
  } catch {
    throw new Error('The local vault could not be decrypted. The key is invalid or the data was modified.');
  }
}
