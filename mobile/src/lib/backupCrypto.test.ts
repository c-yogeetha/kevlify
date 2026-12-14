import { describe, expect, it } from 'vitest';
import { decryptMobileBackup, encryptMobileBackup, validateEncryptedMobileBackup } from './backupCrypto';

const accountData = {
  accounts: [{
    id: 'test-account',
    issuer: 'Synthetic QA',
    username: 'qa@example.invalid',
    secret: 'JBSWY3DPEHPK3PXP',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
  }],
  categories: [],
};
const password = 'offline-backup-passphrase-2026';
const salt = new Uint8Array(16).fill(9);
const iv = new Uint8Array(12).fill(4);

describe('offline encrypted backup', () => {
  it('encrypts the vault and restores it with the correct passphrase', async () => {
    const backup = await encryptMobileBackup(accountData, password, salt, iv);
    expect(JSON.stringify(backup)).not.toContain(accountData.accounts[0].secret);
    expect(await decryptMobileBackup(backup, password)).toEqual(accountData);
  });

  it('rejects an incorrect passphrase', async () => {
    const backup = await encryptMobileBackup(accountData, password, salt, iv);
    await expect(decryptMobileBackup(backup, 'incorrect backup phrase 2026'))
      .rejects.toThrow(/Could not decrypt backup/);
  });

  it('rejects tampered ciphertext and malformed KDF settings', async () => {
    const backup = await encryptMobileBackup(accountData, password, salt, iv);
    const tampered = { ...backup, ciphertext: backup.ciphertext.slice(0, -2) + '00' };
    await expect(decryptMobileBackup(tampered, password)).rejects.toThrow(/Could not decrypt backup/);
    expect(() => validateEncryptedMobileBackup({ ...backup, iterations: 1 }))
      .toThrow(/Unsupported backup format/);
  });

  it('rejects weak passphrases and invalid nonce lengths', async () => {
    await expect(encryptMobileBackup(accountData, 'short', salt, iv))
      .rejects.toThrow(/at least 14 characters/);
    await expect(encryptMobileBackup(accountData, password, salt, new Uint8Array(8)))
      .rejects.toThrow(/Invalid backup encryption parameters/);
  });
});
