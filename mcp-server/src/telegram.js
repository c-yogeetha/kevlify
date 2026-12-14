import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function safeDisplay(value, maximum = 100) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximum) || '(not set)';
}

export function resolvePairingPath(value) {
  const configured = value || '~/.config/kevlify-mcp/telegram-pairing.json';
  return path.resolve(configured.startsWith('~/')
    ? path.join(os.homedir(), configured.slice(2))
    : configured);
}

export function readPairing(pathname) {
  const parsed = JSON.parse(fs.readFileSync(pathname, 'utf8'));
  if (typeof parsed.chatId !== 'string' || typeof parsed.userId !== 'string' ||
      !/^\d+$/.test(parsed.chatId) || !/^\d+$/.test(parsed.userId)) {
    throw new Error('Telegram pairing file is invalid. Run the pair command again.');
  }
  return { chatId: parsed.chatId, userId: parsed.userId };
}

function writePairing(pathname, identity) {
  fs.mkdirSync(path.dirname(pathname), { recursive: true, mode: 0o700 });
  try { fs.chmodSync(path.dirname(pathname), 0o700); } catch { /* best effort on Windows */ }
  const temp = `${pathname}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(temp, JSON.stringify({
    chatId: identity.chatId,
    userId: identity.userId,
    pairedAt: new Date().toISOString(),
  }, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  fs.renameSync(temp, pathname);
  try { fs.chmodSync(pathname, 0o600); } catch { /* best effort on Windows */ }
}

export class TelegramBot {
  constructor({ token, identity, onDecision, fetchImpl = globalThis.fetch }) {
    if (typeof token !== 'string' || !token || /\s/.test(token)) {
      throw new Error('TELEGRAM_BOT_TOKEN is required in mcp-server/.env.');
    }
    this.token = token;
    this.identity = identity;
    this.onDecision = onDecision;
    this.fetchImpl = fetchImpl;
    this.offset = 0;
    this.running = false;
    this.loopPromise = null;
  }

  async call(method, payload = {}, timeoutMs = 25_000) {
    const response = await this.fetchImpl(
      `https://api.telegram.org/bot${this.token}/${method}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    const body = await response.json();
    if (!response.ok || body.ok !== true) {
      throw new Error(`Telegram API request failed: ${method}`);
    }
    return body.result;
  }

  async sendApproval({ requestId, issuer, username, purpose, expiresAt }) {
    const message = [
      'Kevlify 2FA approval request',
      `Account: ${safeDisplay(issuer)}`,
      `Login: ${safeDisplay(username)}`,
      `Reason: ${safeDisplay(purpose, 160)}`,
      'Tap Approve one code to authorize exactly one code for this request. The code itself is never sent to Telegram.',
      `Expires: ${new Date(expiresAt).toLocaleTimeString()}`,
    ].join('\n');

    return this.call('sendMessage', {
      chat_id: this.identity.chatId,
      text: message,
      reply_markup: {
        inline_keyboard: [[
          { text: 'Approve one code', callback_data: `kv1:approve:${requestId}` },
          { text: 'Deny', callback_data: `kv1:deny:${requestId}` },
        ]],
      },
    });
  }

  async answerCallback(callbackQueryId, text) {
    try {
      await this.call('answerCallbackQuery', {
        callback_query_id: callbackQueryId,
        text: safeDisplay(text, 180),
        show_alert: false,
      }, 10_000);
    } catch {
      // Never allow Telegram acknowledgement failures to alter approval state.
    }
  }

  async handleCallback(update) {
    const query = update?.callback_query;
    if (!query) return false;

    const fromId = String(query.from?.id ?? '');
    const chat = query.message?.chat;
    const chatId = String(chat?.id ?? '');
    if (chat?.type !== 'private' ||
        !constantTimeEqual(fromId, this.identity.userId) ||
        !constantTimeEqual(chatId, this.identity.chatId)) {
      await this.answerCallback(query.id, 'Not authorized for this Kevlify bot.');
      return false;
    }

    const match = /^kv1:(approve|deny):([0-9a-f-]{36})$/.exec(String(query.data || ''));
    if (!match) {
      await this.answerCallback(query.id, 'Invalid or expired request.');
      return false;
    }

    const decision = match[1] === 'approve' ? 'approved' : 'denied';
    const accepted = await this.onDecision(match[2], decision);
    await this.answerCallback(query.id,
      accepted ? (decision === 'approved' ? 'One code approved.' : 'Request denied.')
        : 'This request is expired or already used.');

    if (accepted && query.message?.message_id) {
      try {
        await this.call('editMessageReplyMarkup', {
          chat_id: this.identity.chatId,
          message_id: query.message.message_id,
          reply_markup: { inline_keyboard: [] },
        }, 10_000);
      } catch {
        // A stale inline keyboard cannot grant another code; broker state is authoritative.
      }
    }
    return accepted;
  }

  async pollOnce() {
    const updates = await this.call('getUpdates', {
      offset: this.offset,
      timeout: 15,
      allowed_updates: ['callback_query'],
    }, 20_000);
    for (const update of updates) {
      this.offset = Math.max(this.offset, Number(update.update_id) + 1);
      await this.handleCallback(update);
    }
  }

  async start() {
    await this.call('getMe', {}, 10_000);
    await this.call('deleteWebhook', { drop_pending_updates: false }, 10_000);
    this.running = true;
    this.loopPromise = this.pollLoop();
  }

  async pollLoop() {
    let delay = 1_000;
    while (this.running) {
      try {
        await this.pollOnce();
        delay = 1_000;
      } catch {
        if (!this.running) break;
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay = Math.min(delay * 2, 15_000);
      }
    }
  }

  async stop() {
    this.running = false;
    await this.loopPromise;
  }
}

export async function pairTelegramBot({ token, pairingPath, output = process.stderr,
  fetchImpl = globalThis.fetch, timeoutMs = 5 * 60_000, now = () => Date.now() }) {
  const bot = new TelegramBot({ token, identity: { chatId: '', userId: '' }, onDecision: async () => false, fetchImpl });
  const identity = await bot.call('getMe', {}, 10_000);
  await bot.call('deleteWebhook', { drop_pending_updates: false }, 10_000);
  const challenge = crypto.randomBytes(24).toString('base64url');
  const expiresAt = now() + timeoutMs;
  output.write([
    `Telegram bot @${identity.username} is ready.`,
    'Open a private chat with this bot and send this one-time pairing command:',
    `/pair ${challenge}`,
    'The pairing challenge expires in five minutes and can only be used once.',
  ].join('\n') + '\n');

  let offset = 0;
  while (now() < expiresAt) {
    const updates = await bot.call('getUpdates', {
      offset,
      timeout: 15,
      allowed_updates: ['message'],
    }, 20_000);
    for (const update of updates) {
      offset = Math.max(offset, Number(update.update_id) + 1);
      const message = update.message;
      if (!message || message.chat?.type !== 'private' ||
          !message.from?.id || message.from.is_bot ||
          String(message.chat.id) !== String(message.from.id)) continue;
      const expected = `/pair ${challenge}`;
      if (!constantTimeEqual(String(message.text || '').trim(), expected)) continue;
      const paired = { chatId: String(message.chat.id), userId: String(message.from.id) };
      writePairing(pairingPath, paired);
      await bot.call('sendMessage', {
        chat_id: paired.chatId,
        text: 'Kevlify pairing complete. This Telegram account can now approve one-time TOTP requests from your local MCP server.',
      });
      output.write('Pairing saved locally with restrictive file permissions.\n');
      return paired;
    }
  }
  throw new Error('Pairing timed out. Run the pair command again to create a new challenge.');
}
