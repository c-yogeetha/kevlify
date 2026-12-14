import { describe, expect, it } from 'vitest';
import { decryptVault, encryptVault } from './vaultCrypto';

const encoder = new TextEncoder();

describe('local vault encryption', () => {
  const key = '11'.repeat(32);
  const nonce = new Uint8Array(12).fill(7);
  const sample = [{ issuer: 'QA Demo', username: 'qa@example.com', secret: 'JBSWY3DPEHPK3PXP' }];

  it('encrypts vault records and decrypts them with the same key', () => {
    const envelope = encryptVault(sample, key, nonce);
    expect(envelope.version).toBe(1);
    expect(envelope.ciphertext).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptVault(envelope, key)).toEqual(sample);
  });

  it('rejects the wrong key', () => {
    const envelope = encryptVault(sample, key, nonce);
    expect(() => decryptVault(envelope, '22'.repeat(32))).toThrow(/could not be decrypted/);
  });

  it('rejects ciphertext tampering', () => {
    const envelope = encryptVault(sample, key, nonce);
    const changed = envelope.ciphertext.slice(0, -2) + '00';
    expect(() => decryptVault({ ...envelope, ciphertext: changed }, key)).toThrow(/could not be decrypted/);
  });

  it('rejects malformed key and nonce lengths', () => {
    expect(() => encryptVault(sample, 'aa', nonce)).toThrow(/Invalid local vault key/);
    expect(() => encryptVault(sample, key, new Uint8Array(8))).toThrow(/initialization vector/);
  });

  it('does not serialize plaintext into the stored envelope', () => {
    const envelope = encryptVault({ secret: 'private-seed-value' }, key, nonce);
    const serialized = JSON.stringify(envelope);
    expect(serialized).not.toContain('private-seed-value');
    expect(encoder.encode(serialized).length).toBeGreaterThan(0);
  });
});
