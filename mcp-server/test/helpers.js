import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function encodeBase32(bytes) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}

function encryptAesGcm(plaintext, key, iv, additionalData) {
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(additionalData, 'utf8'));
  return Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
}

export function createEncryptedBackup({ passphrase = 'correct horse battery staple 2026', ownerId = 42 } = {}) {
  const salt = crypto.randomBytes(16);
  const wrappedKeyIv = crypto.randomBytes(12);
  const dataIv = crypto.randomBytes(12);
  const vaultId = crypto.randomUUID();
  const vaultKey = crypto.randomBytes(32);
  const wrappingKey = crypto.pbkdf2Sync(Buffer.from(passphrase), salt, 600_000, 32, 'sha256');
  const secret = encodeBase32(Buffer.from('mcp local dummy totp seed'));
  const account = {
    id: crypto.randomUUID(),
    issuer: 'MCP QA Service',
    username: 'mcp-qa@example.test',
    secret,
    type: 2,
    algorithm: 0,
    digits: 6,
    period: 30,
  };
  const data = { accounts: [account], categories: [] };
  const aad = (purpose) => `kevlify:vault:v1:${ownerId}:${vaultId}:${purpose}`;
  const wrappedKey = encryptAesGcm(vaultKey, wrappingKey, wrappedKeyIv, aad('wrapped-key'));
  const encryptedData = encryptAesGcm(
    Buffer.from(JSON.stringify(data)),
    vaultKey,
    dataIv,
    aad('vault-data'),
  );
  const envelope = {
    version: 1,
    vaultId,
    ownerId,
    kdf: 'PBKDF2-SHA-256',
    iterations: 600_000,
    salt: salt.toString('base64'),
    wrappedKeyIv: wrappedKeyIv.toString('base64'),
    wrappedKey: wrappedKey.toString('base64'),
    dataIv: dataIv.toString('base64'),
    encryptedData: encryptedData.toString('base64'),
  };
  wrappingKey.fill(0);
  vaultKey.fill(0);

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kevlify-mcp-test-'));
  const filePath = path.join(directory, 'fixture.authpro');
  fs.writeFileSync(filePath, JSON.stringify({
    format: 'kevlify-encrypted-vault',
    envelope,
    exportedAt: new Date().toISOString(),
  }));
  return { directory, filePath, passphrase, envelope, account, secret };
}

export function removeFixture(fixture) {
  fs.rmSync(fixture.directory, { recursive: true, force: true });
}
