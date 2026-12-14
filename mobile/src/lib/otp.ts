import { hmac } from '@noble/hashes/hmac.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';

export type OtpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512';

export type OtpAccount = {
  id: string;
  issuer: string;
  username: string;
  secret: string;
  algorithm: OtpAlgorithm;
  digits: 6 | 7 | 8;
  period: number;
  createdAt: number;
};

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function decodeBase32(input: string): Uint8Array {
  const normalized = input.replace(/[=\s-]/g, '').toUpperCase();
  if (!normalized || !/^[A-Z2-7]+$/.test(normalized)) {
    throw new Error('The QR code contains an invalid Base32 secret.');
  }

  let buffer = 0;
  let bitsLeft = 0;
  const output: number[] = [];

  for (const char of normalized) {
    const value = alphabet.indexOf(char);
    if (value < 0) throw new Error('The QR code contains an invalid Base32 secret.');
    buffer = (buffer << 5) | value;
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      bitsLeft -= 8;
      output.push((buffer >>> bitsLeft) & 0xff);
    }
  }

  if (bitsLeft > 0 && (buffer & ((1 << bitsLeft) - 1)) !== 0) {
    throw new Error('The QR code contains malformed Base32 padding bits.');
  }

  if (output.length < 10) {
    throw new Error('The OTP secret is too short. Check the QR code with the issuing service.');
  }
  return Uint8Array.from(output);
}

export function parseOtpAuthUri(uri: string, id: string, now = Date.now()): OtpAccount {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('This is not a valid authenticator QR code.');
  }

  if (parsed.protocol !== 'otpauth:') {
    throw new Error('Only standard otpauth:// QR codes are supported.');
  }
  if (parsed.hostname.toLowerCase() !== 'totp') {
    throw new Error('This first mobile release supports TOTP QR codes only. HOTP/Steam are not imported.');
  }

  const label = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  const separator = label.indexOf(':');
  const labelIssuer = separator >= 0 ? label.slice(0, separator) : label;
  const username = separator >= 0 ? label.slice(separator + 1) : '';
  const issuer = (parsed.searchParams.get('issuer') || labelIssuer).trim();
  const secret = (parsed.searchParams.get('secret') || '').replace(/[=\s-]/g, '').toUpperCase();

  if (!issuer) throw new Error('The QR code does not contain a service name.');
  decodeBase32(secret);

  const algorithm = (parsed.searchParams.get('algorithm') || 'SHA1').toUpperCase() as OtpAlgorithm;
  if (!['SHA1', 'SHA256', 'SHA512'].includes(algorithm)) {
    throw new Error('Unsupported OTP hash algorithm.');
  }

  const digitsValue = Number(parsed.searchParams.get('digits') || 6);
  if (![6, 7, 8].includes(digitsValue)) throw new Error('Unsupported OTP digit length.');

  const periodValue = Number(parsed.searchParams.get('period') || 30);
  if (!Number.isSafeInteger(periodValue) || periodValue < 15 || periodValue > 120) {
    throw new Error('The QR code contains an unsupported TOTP period.');
  }

  return {
    id,
    issuer,
    username,
    secret,
    algorithm,
    digits: digitsValue as 6 | 7 | 8,
    period: periodValue,
    createdAt: now,
  };
}

export function generateTotp(account: Pick<OtpAccount, 'secret' | 'algorithm' | 'digits' | 'period'>, timestampMs = Date.now()): string {
  if (!Number.isFinite(timestampMs) || timestampMs < 0) throw new Error('Invalid clock value.');
  if (!Number.isSafeInteger(account.period) || account.period < 1) throw new Error('Invalid TOTP period.');

  const secret = decodeBase32(account.secret);
  const counter = BigInt(Math.floor(timestampMs / 1000 / account.period));
  const counterBytes = new Uint8Array(8);
  let remaining = counter;
  for (let i = 7; i >= 0; i -= 1) {
    counterBytes[i] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }

  const hash = account.algorithm === 'SHA256'
    ? sha256
    : account.algorithm === 'SHA512'
      ? sha512
      : sha1;

  const digest = hmac(hash, secret, counterBytes);
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = (
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff)
  ) >>> 0;

  const digits = account.digits;
  if (![6, 7, 8].includes(digits)) throw new Error('Unsupported TOTP digit length.');
  return String(binary % (10 ** digits)).padStart(digits, '0');
}

export function secondsRemaining(timestampMs: number, period: number): number {
  const elapsed = Math.floor(timestampMs / 1000) % period;
  return period - elapsed;
}
