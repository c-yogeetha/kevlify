import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as OTPAuth from 'otpauth';
import { decryptVaultBackupFile, buildTotpAccounts, wipeTotpAccounts } from '../src/vault.js';
import { createEncryptedBackup, removeFixture } from './helpers.js';

test('decrypts the same authenticated .authpro envelope as the Kevlify browser', () => {
  const fixture = createEncryptedBackup();
  try {
    const decrypted = decryptVaultBackupFile(fixture.filePath, fixture.passphrase);
    assert.equal(decrypted.ownerId, 42);
    assert.equal(decrypted.data.accounts[0].issuer, 'MCP QA Service');
    assert.equal(decrypted.data.accounts[0].secret, fixture.secret);

    const accounts = buildTotpAccounts(decrypted.data, OTPAuth);
    assert.equal(accounts.length, 1);
    const code = accounts[0].totp.generate();
    assert.match(code, /^\d{6}$/);
    wipeTotpAccounts(accounts);
    assert.equal(accounts[0].totp, null);
  } finally {
    removeFixture(fixture);
  }
});

test('rejects an incorrect vault passphrase', () => {
  const fixture = createEncryptedBackup();
  try {
    assert.throws(
      () => decryptVaultBackupFile(fixture.filePath, 'a completely wrong vault passphrase'),
      /Could not unlock/,
    );
  } finally {
    removeFixture(fixture);
  }
});

test('rejects tampered vault identity, ciphertext, and unsupported KDF fields', () => {
  const fixture = createEncryptedBackup();
  try {
    const backup = JSON.parse(fs.readFileSync(fixture.filePath, 'utf8'));
    backup.envelope.vaultId = '00000000-0000-4000-8000-000000000000';
    fs.writeFileSync(fixture.filePath, JSON.stringify(backup));
    assert.throws(() => decryptVaultBackupFile(fixture.filePath, fixture.passphrase), /Could not unlock/);

    backup.envelope.vaultId = fixture.envelope.vaultId;
    backup.envelope.iterations = 1;
    fs.writeFileSync(fixture.filePath, JSON.stringify(backup));
    assert.throws(() => decryptVaultBackupFile(fixture.filePath, fixture.passphrase), /unsupported/);
  } finally {
    removeFixture(fixture);
  }
});

test('refuses plaintext legacy backup formats', () => {
  const fixture = createEncryptedBackup();
  try {
    fs.writeFileSync(fixture.filePath, JSON.stringify({ accounts: [{ secret: fixture.secret }] }));
    assert.throws(() => decryptVaultBackupFile(fixture.filePath, fixture.passphrase), /not a Kevlify/);
  } finally {
    removeFixture(fixture);
  }
});

test('exposes TOTP metadata only and skips unsupported HOTP/Steam records', () => {
  const fixture = createEncryptedBackup();
  try {
    const decrypted = decryptVaultBackupFile(fixture.filePath, fixture.passphrase);
    decrypted.data.accounts.push({
      ...decrypted.data.accounts[0],
      id: 'unsupported-account',
      type: 1,
    });
    const accounts = buildTotpAccounts(decrypted.data, OTPAuth);
    assert.equal(accounts.length, 1);
    assert.equal(Object.hasOwn(accounts[0], 'secret'), false);
    assert.equal(typeof accounts[0].totp.generate, 'function');
    wipeTotpAccounts(accounts);
  } finally {
    removeFixture(fixture);
  }
});

test('rejects invalid TOTP configuration and duplicate IDs', () => {
  const fixture = createEncryptedBackup();
  try {
    const decrypted = decryptVaultBackupFile(fixture.filePath, fixture.passphrase);
    assert.throws(() => buildTotpAccounts({
      accounts: [{ ...decrypted.data.accounts[0], digits: 5 }],
    }, OTPAuth), /unsupported settings/);
    assert.throws(() => buildTotpAccounts({
      accounts: [decrypted.data.accounts[0], { ...decrypted.data.accounts[0] }],
    }, OTPAuth), /duplicate account IDs/);
  } finally {
    removeFixture(fixture);
  }
});
