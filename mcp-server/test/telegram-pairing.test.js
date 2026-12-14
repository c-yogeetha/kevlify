import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pairTelegramBot, readPairing } from '../src/telegram.js';

test('one-time Telegram pairing binds exactly one private user and stores restrictive local permissions', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kevlify-pair-test-'));
  const pairingPath = path.join(directory, 'private', 'pairing.json');
  let outputText = '';
  const output = { write(value) { outputText += value; } };
  const calls = [];

  try {
    const identity = await pairTelegramBot({
      token: 'bot-token-test-only',
      pairingPath,
      output,
      fetchImpl: async (url, init) => {
        const method = String(url).split('/').pop();
        const payload = JSON.parse(init.body);
        calls.push(method);
        let result = {};
        if (method === 'getMe') result = { id: 999, username: 'kevlify_qa_bot' };
        if (method === 'getUpdates') {
          const challenge = outputText.match(/\/pair ([A-Za-z0-9_-]+)/)?.[1];
          assert.ok(challenge);
          result = [{
            update_id: 10,
            message: {
              text: `/pair ${challenge}`,
              from: { id: 12345, is_bot: false },
              chat: { id: 12345, type: 'private' },
            },
          }];
        }
        return { ok: true, async json() { return { ok: true, result }; } };
      },
    });

    assert.deepEqual(identity, { chatId: '12345', userId: '12345' });
    assert.deepEqual(readPairing(pairingPath), identity);
    assert.equal(fs.statSync(pairingPath).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(pairingPath)).mode & 0o777, 0o700);
    assert.equal(calls.includes('deleteWebhook'), true);
    assert.equal(calls.includes('sendMessage'), true);
    assert.doesNotMatch(fs.readFileSync(pairingPath, 'utf8'), /bot-token-test-only/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
