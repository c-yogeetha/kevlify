import test from 'node:test';
import assert from 'node:assert/strict';
import * as OTPAuth from 'otpauth';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { decryptVaultBackupFile, buildTotpAccounts, wipeTotpAccounts } from '../src/vault.js';
import { ApprovalBroker } from '../src/approval-broker.js';
import { createKevlifyMcpServer } from '../src/mcp-server.js';
import { createEncryptedBackup, removeFixture } from './helpers.js';

test('stdio serving entry exposes the same mandatory-approval tools to a connected MCP client', async () => {
  const fixture = createEncryptedBackup();
  let accounts;
  let handle;
  let client;
  try {
    const decrypted = decryptVaultBackupFile(fixture.filePath, fixture.passphrase);
    accounts = buildTotpAccounts(decrypted.data, OTPAuth);
    const telegram = { async sendApproval() {} };
    const broker = new ApprovalBroker({ accounts, telegram });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    handle = serveStdio(
      () => createKevlifyMcpServer({ accounts, broker }),
      { transport: serverTransport },
    );
    client = new Client({ name: 'kevlify-stdio-test-client', version: '1.0.0' });
    await client.connect(clientTransport);

    const listed = await client.callTool({ name: 'list_authenticators', arguments: {} });
    assert.equal(listed.structuredContent.accounts[0].issuer, 'MCP QA Service');

    const pending = await client.callTool({
      name: 'request_totp_access',
      arguments: { account_id: accounts[0].id, purpose: 'Verify stdio transport approval gate' },
    });
    assert.equal(pending.structuredContent.status, 'pending');

    const noApproval = await client.callTool({
      name: 'get_approved_totp_code',
      arguments: { request_id: pending.structuredContent.requestId },
    });
    assert.equal(noApproval.structuredContent.status, 'pending');
    assert.equal(Object.hasOwn(noApproval.structuredContent, 'code'), false);
  } finally {
    await client?.close();
    await handle?.close();
    if (accounts) wipeTotpAccounts(accounts);
    removeFixture(fixture);
  }
});
