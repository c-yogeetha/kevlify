import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as OTPAuth from 'otpauth';
import { createVaultEnvelope } from '../../client/src/utils/vaultCrypto.js';
import { decryptVaultBackupFile, buildTotpAccounts, wipeTotpAccounts } from '../src/vault.js';

test('unlocks an .authpro envelope produced by the actual Kevlify browser crypto implementation', async () => {
  const passphrase = 'browser and local MCP bridge interoperability test';
  const ownerId = 84;
  const sample = {
    accounts: [{
      id: 'mcp-browser-interoperability-account',
      issuer: 'Browser Interop QA',
      username: 'interop@example.test',
      secret: 'JBSWY3DPEHPK3PXP',
      type: 2,
      algorithm: 0,
      digits: 6,
      period: 30,
    }],
    categories: [],
  };
  const created = await createVaultEnvelope(sample, passphrase, ownerId);
  const folder = fs.mkdtempSync('/tmp/kevlify-browser-mcp-');
  const filePath = folder + '/browser-export.authpro';
  let accounts;
  try {
    fs.writeFileSync(filePath, JSON.stringify({
      format: 'kevlify-encrypted-vault',
      envelope: created.envelope,
      exportedAt: new Date().toISOString(),
    }));

    const decrypted = decryptVaultBackupFile(filePath, passphrase);
    assert.equal(decrypted.ownerId, ownerId);
    assert.deepEqual(decrypted.data, sample);
    accounts = buildTotpAccounts(decrypted.data, OTPAuth);
    assert.equal(accounts.length, 1);
    assert.match(accounts[0].totp.generate(), /^\d{6}$/);
  } finally {
    if (accounts) wipeTotpAccounts(accounts);
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
