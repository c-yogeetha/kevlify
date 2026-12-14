import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import * as OTPAuth from 'otpauth';
import { decryptVaultBackupFile, buildTotpAccounts, wipeTotpAccounts } from './vault.js';
import { ApprovalBroker } from './approval-broker.js';
import { TelegramBot, pairTelegramBot, readPairing, resolvePairingPath } from './telegram.js';
import { createKevlifyMcpServer } from './mcp-server.js';
import { promptHiddenPassphrase } from './tty-prompt.js';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

const directory = path.dirname(fileURLToPath(import.meta.url));
const packageDirectory = path.resolve(directory, '..');
dotenv.config({ path: path.join(packageDirectory, '.env') });

function requireSetting(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Copy mcp-server/.env.example to mcp-server/.env and configure it locally.`);
  return value;
}

function expandPath(value) {
  if (!value) throw new Error('KEVLIFY_VAULT_BACKUP is required.');
  const expanded = value.startsWith('~/') ? path.join(os.homedir(), value.slice(2)) : value;
  return path.resolve(expanded);
}

async function runPair() {
  const token = requireSetting('TELEGRAM_BOT_TOKEN');
  const pairingPath = resolvePairingPath(process.env.KEVLIFY_PAIRING_FILE);
  await pairTelegramBot({ token, pairingPath });
}

async function runStdio() {
  const backupPath = expandPath(requireSetting('KEVLIFY_VAULT_BACKUP'));
  const pairingPath = resolvePairingPath(process.env.KEVLIFY_PAIRING_FILE);
  const token = requireSetting('TELEGRAM_BOT_TOKEN');
  if (!fs.existsSync(backupPath)) throw new Error('The configured .authpro backup file does not exist.');

  let passphrase = await promptHiddenPassphrase();
  let decrypted;
  let accounts;
  try {
    decrypted = decryptVaultBackupFile(backupPath, passphrase);
    accounts = buildTotpAccounts(decrypted.data, OTPAuth);
  } finally {
    // JavaScript strings cannot be reliably zeroized; clear references promptly.
    passphrase = '';
    decrypted = null;
  }
  if (!accounts?.length) throw new Error('The encrypted backup contains no supported TOTP accounts.');
  const identity = readPairing(pairingPath);

  let broker;
  const telegram = new TelegramBot({
    token,
    identity,
    onDecision: async (requestId, decision) => broker.decide(requestId, decision),
  });
  const audit = (event) => {
    // Do not include account secrets, TOTP values, bot tokens, or purposes in audit logs.
    process.stderr.write(`[Kevlify MCP audit] ${JSON.stringify(event)}\n`);
  };
  broker = new ApprovalBroker({ accounts, telegram, audit });
  let handle;
  const shutdown = async () => {
    await handle?.close();
    await telegram.stop();
    wipeTotpAccounts(accounts);
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  try {
    await telegram.start();
    handle = serveStdio(
      () => createKevlifyMcpServer({ accounts, broker }),
      { onerror: () => process.stderr.write('Kevlify MCP transport error.\n') },
    );
    process.stderr.write(`Kevlify MCP ready. Loaded ${accounts.length} TOTP account(s); seeds remain local. Telegram approval is required for every code.\n`);
  } catch (error) {
    await telegram.stop();
    wipeTotpAccounts(accounts);
    throw error;
  }
}

async function main() {
  const command = process.argv[2] || 'stdio';
  if (command === 'pair') return runPair();
  if (command === 'stdio') return runStdio();
  throw new Error('Unknown command. Use: node src/cli.js pair | stdio');
}

main().catch((error) => {
  process.stderr.write(`Kevlify MCP startup failed: ${error.message}\n`);
  process.exitCode = 1;
});
