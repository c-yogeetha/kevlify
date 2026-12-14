import test from 'node:test';
import assert from 'node:assert/strict';
import * as OTPAuth from 'otpauth';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { decryptVaultBackupFile, buildTotpAccounts, wipeTotpAccounts } from '../src/vault.js';
import { ApprovalBroker } from '../src/approval-broker.js';
import { createKevlifyMcpServer } from '../src/mcp-server.js';
import { TelegramBot } from '../src/telegram.js';
import { createEncryptedBackup, removeFixture } from './helpers.js';

test('MCP v2 client can list accounts and obtain one code only after the actual Telegram approval callback', async () => {
  const fixture = createEncryptedBackup();
  let accounts;
  let broker;
  let handler;
  let client;
  let approvalMessage;
  const fixedNow = 1_800_000_001_000;
  try {
    const decrypted = decryptVaultBackupFile(fixture.filePath, fixture.passphrase);
    accounts = buildTotpAccounts(decrypted.data, OTPAuth);

    const telegram = new TelegramBot({
      token: 'test-token',
      identity: { chatId: '12345', userId: '12345' },
      onDecision: async (requestId, decision) => broker.decide(requestId, decision),
      fetchImpl: async (url, init) => {
        const method = String(url).split('/').pop();
        const payload = JSON.parse(init.body);
        if (method === 'sendMessage') approvalMessage = payload;
        return { ok: true, async json() { return { ok: true, result: { message_id: 88 } }; } };
      },
    });
    broker = new ApprovalBroker({ accounts, telegram, now: () => fixedNow });
    handler = createMcpHandler(() => createKevlifyMcpServer({ accounts, broker }));

    const transport = new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
      fetch: (url, init) => handler.fetch(new Request(url, init)),
    });
    client = new Client(
      { name: 'kevlify-mcp-test-client', version: '1.0.0' },
      { versionNegotiation: { mode: 'auto' } },
    );
    await client.connect(transport);

    const toolList = await client.listTools();
    assert.deepEqual(
      toolList.tools.map((tool) => tool.name).sort(),
      ['get_approved_totp_code', 'list_authenticators', 'request_totp_access'].sort(),
    );

    const listed = await client.callTool({ name: 'list_authenticators', arguments: {} });
    const listedText = listed.content.map((part) => part.text || '').join('\n');
    assert.match(listedText, /MCP QA Service/);
    assert.doesNotMatch(listedText, new RegExp(fixture.secret));
    assert.equal(listed.structuredContent.accounts.length, 1);

    const request = await client.callTool({
      name: 'request_totp_access',
      arguments: { account_id: accounts[0].id, purpose: 'Test the supervised MCP login flow' },
    });
    const requestData = request.structuredContent;
    assert.equal(requestData.status, 'pending');
    assert.match(approvalMessage.text, /Approve one code/);
    assert.doesNotMatch(approvalMessage.text, new RegExp(fixture.secret));

    const waiting = await client.callTool({
      name: 'get_approved_totp_code',
      arguments: { request_id: requestData.requestId },
    });
    assert.equal(waiting.structuredContent.status, 'pending');
    assert.equal(Object.hasOwn(waiting.structuredContent, 'code'), false);

    assert.equal(await telegram.handleCallback({
      callback_query: {
        id: 'mcp-v2-e2e-callback',
        from: { id: 12345 },
        message: { message_id: 88, chat: { id: 12345, type: 'private' } },
        data: 'kv1:approve:' + requestData.requestId,
      },
    }), true);

    const granted = await client.callTool({
      name: 'get_approved_totp_code',
      arguments: { request_id: requestData.requestId },
    });
    assert.equal(granted.structuredContent.status, 'approved');
    assert.match(granted.structuredContent.code, /^\d{6}$/);

    const replay = await client.callTool({
      name: 'get_approved_totp_code',
      arguments: { request_id: requestData.requestId },
    });
    assert.notEqual(replay.structuredContent.status, 'approved');
    assert.equal(Object.hasOwn(replay.structuredContent, 'code'), false);

    const malformed = await client.callTool({
      name: 'request_totp_access',
      arguments: { account_id: accounts[0].id, purpose: 'ok', extra: 'not allowed' },
    });
    assert.equal(malformed.isError, true);
  } finally {
    await client?.close();
    await handler?.close();
    if (accounts) wipeTotpAccounts(accounts);
    removeFixture(fixture);
  }
});
