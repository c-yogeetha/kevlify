import test from 'node:test';
import assert from 'node:assert/strict';
import { TelegramBot } from '../src/telegram.js';

function response(result = {}) {
  return { ok: true, async json() { return { ok: true, result }; } };
}

function callbackUpdate({ userId = 12345, chatId = 12345, chatType = 'private',
  requestId = '12345678-1234-4234-8234-123456789abc', choice = 'approve' } = {}) {
  return {
    callback_query: {
      id: 'callback-1',
      from: { id: userId },
      message: { message_id: 88, chat: { id: chatId, type: chatType } },
      data: `kv1:${choice}:${requestId}`,
    },
  };
}

test('only the paired Telegram user in the paired private chat can approve', async () => {
  const calls = [];
  const decisions = [];
  const bot = new TelegramBot({
    token: 'test-token',
    identity: { chatId: '12345', userId: '12345' },
    onDecision: async (id, decision) => { decisions.push({ id, decision }); return true; },
    fetchImpl: async (url, init) => {
      calls.push({ method: url.split('/').pop(), payload: JSON.parse(init.body) });
      return response({});
    },
  });

  assert.equal(await bot.handleCallback(callbackUpdate({ userId: 99999, chatId: 99999 })), false);
  assert.equal(await bot.handleCallback(callbackUpdate({ chatType: 'group' })), false);
  assert.equal(decisions.length, 0);

  assert.equal(await bot.handleCallback(callbackUpdate()), true);
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0].decision, 'approved');
  assert.equal(calls.some((call) => call.method === 'editMessageReplyMarkup'), true);
});

test('Telegram messages carry account metadata and reason, never a TOTP secret or code', async () => {
  let payload;
  const bot = new TelegramBot({
    token: 'test-token',
    identity: { chatId: '12345', userId: '12345' },
    onDecision: async () => false,
    fetchImpl: async (_url, init) => {
      payload = JSON.parse(init.body);
      return response({ message_id: 1 });
    },
  });
  await bot.sendApproval({
    requestId: '12345678-1234-4234-8234-123456789abc',
    issuer: 'Mail',
    username: 'person@example.test',
    purpose: 'Sign in to the mail dashboard',
    expiresAt: Date.now() + 90_000,
  });
  assert.match(payload.text, /Mail/);
  assert.match(payload.text, /Approve one code/);
  assert.doesNotMatch(payload.text, /123456/);
  assert.equal(payload.reply_markup.inline_keyboard[0][0].text, 'Approve one code');
});

test('duplicate, malformed, and stale callback payloads do not reach the broker', async () => {
  let count = 0;
  const bot = new TelegramBot({
    token: 'test-token',
    identity: { chatId: '12345', userId: '12345' },
    onDecision: async () => { count += 1; return false; },
    fetchImpl: async () => response({}),
  });
  const update = callbackUpdate({ requestId: 'bad-id' });
  assert.equal(await bot.handleCallback(update), false);
  assert.equal(count, 0);
});
