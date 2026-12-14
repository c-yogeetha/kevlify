import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { bytesToHex, decryptVault, encryptVault, type EncryptedVault } from './vaultCrypto';
import type { OtpAccount } from './otp';

const KEY_NAME = 'kevlify.local.vault-key.v1';
const AUTH_OPTIONS: SecureStore.SecureStoreOptions = {
  requireAuthentication: true,
  authenticationPrompt: 'Unlock your Kevlify authenticator vault',
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function database(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync('kevlify-local-vault.db');
  }
  const db = await databasePromise;
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS local_vault (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      version INTEGER NOT NULL,
      iv TEXT NOT NULL,
      ciphertext TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  return db;
}

export async function hasLocalVault(): Promise<boolean> {
  const db = await database();
  const row = await db.getFirstAsync<{ id: number }>('SELECT id FROM local_vault WHERE id = 1');
  return !!row;
}

export async function createLocalVault(): Promise<{ key: string; accounts: OtpAccount[] }> {
  const db = await database();
  const existing = await db.getFirstAsync<{ id: number }>('SELECT id FROM local_vault WHERE id = 1');
  if (existing) throw new Error('A local vault already exists. Unlock it instead.');

  const key = bytesToHex(await Crypto.getRandomBytesAsync(32));
  await SecureStore.setItemAsync(KEY_NAME, key, AUTH_OPTIONS);
  const encrypted = encryptVault([], key, await Crypto.getRandomBytesAsync(12));
  await writeEnvelope(db, encrypted);
  return { key, accounts: [] };
}

export async function restoreLocalVault(accounts: OtpAccount[]): Promise<{ key: string; accounts: OtpAccount[] }> {
  if (!Array.isArray(accounts)) throw new Error('Invalid backup contents.');
  const db = await database();
  // Read the current key first so a failed database write can roll back the
  // SecureStore replacement instead of stranding the previous encrypted vault.
  let previousKey: string | null;
  try {
    previousKey = await SecureStore.getItemAsync(KEY_NAME, AUTH_OPTIONS);
  } catch {
    throw new Error('Authenticate on this device before replacing the local vault.');
  }

  const key = bytesToHex(await Crypto.getRandomBytesAsync(32));
  const encrypted = encryptVault(accounts, key, await Crypto.getRandomBytesAsync(12));
  await SecureStore.setItemAsync(KEY_NAME, key, AUTH_OPTIONS);
  try {
    await writeEnvelope(db, encrypted);
  } catch (error) {
    if (previousKey) {
      await SecureStore.setItemAsync(KEY_NAME, previousKey, AUTH_OPTIONS);
    } else {
      await SecureStore.deleteItemAsync(KEY_NAME);
    }
    throw error;
  }
  return { key, accounts };
}

export async function unlockLocalVault(): Promise<{ key: string; accounts: OtpAccount[] }> {
  const db = await database();
  const row = await db.getFirstAsync<EncryptedVault & { updated_at: number }>(
    'SELECT version, iv, ciphertext, updated_at FROM local_vault WHERE id = 1',
  );
  if (!row) throw new Error('No local vault exists on this device yet.');

  const key = await SecureStore.getItemAsync(KEY_NAME, AUTH_OPTIONS);
  if (!key) throw new Error('The secure vault key is missing. This device cannot unlock the existing vault.');

  const value = decryptVault({ version: row.version, iv: row.iv, ciphertext: row.ciphertext }, key);
  if (!Array.isArray(value)) throw new Error('The local vault data format is invalid.');
  return { key, accounts: value as OtpAccount[] };
}

export async function saveLocalVault(accounts: OtpAccount[], key: string): Promise<void> {
  if (!Array.isArray(accounts)) throw new Error('Invalid vault contents.');
  const db = await database();
  const encrypted = encryptVault(accounts, key, await Crypto.getRandomBytesAsync(12));
  await writeEnvelope(db, encrypted);
}

async function writeEnvelope(db: SQLite.SQLiteDatabase, envelope: EncryptedVault): Promise<void> {
  await db.runAsync(
    `INSERT INTO local_vault (id, version, iv, ciphertext, updated_at)
     VALUES (1, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       version = excluded.version,
       iv = excluded.iv,
       ciphertext = excluded.ciphertext,
       updated_at = excluded.updated_at`,
    envelope.version,
    envelope.iv,
    envelope.ciphertext,
    Date.now(),
  );
}
