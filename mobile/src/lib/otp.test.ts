import { describe, expect, it } from 'vitest';
import { decodeBase32, generateTotp, parseOtpAuthUri } from './otp';

function encodeBase32(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let buffer = 0;
  let bits = 0;
  let output = '';
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += alphabet[(buffer >>> bits) & 31];
    }
  }
  if (bits > 0) output += alphabet[(buffer << (5 - bits)) & 31];
  return output;
}

describe('Base32 and TOTP', () => {
  it('decodes a standard Base32 seed', () => {
    expect(new TextDecoder().decode(decodeBase32('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'))).toBe('12345678901234567890');
  });

  it('matches RFC 6238 SHA-1 test vector at Unix time 59 seconds', () => {
    const secret = encodeBase32(new TextEncoder().encode('12345678901234567890'));
    expect(generateTotp({ secret, algorithm: 'SHA1', digits: 8, period: 30 }, 59_000)).toBe('94287082');
  });

  it('matches RFC 6238 SHA-256 test vector at Unix time 59 seconds', () => {
    const secret = encodeBase32(new TextEncoder().encode('12345678901234567890123456789012'));
    expect(generateTotp({ secret, algorithm: 'SHA256', digits: 8, period: 30 }, 59_000)).toBe('46119246');
  });

  it('matches RFC 6238 SHA-512 test vector at Unix time 59 seconds', () => {
    const secret = encodeBase32(new TextEncoder().encode('1234567890123456789012345678901234567890123456789012345678901234'));
    expect(generateTotp({ secret, algorithm: 'SHA512', digits: 8, period: 30 }, 59_000)).toBe('90693936');
  });

  it('accepts valid TOTP QR codes with explicit parameters', () => {
    const parsed = parseOtpAuthUri(
      'otpauth://totp/QA%20Service:qa%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=QA%20Service&algorithm=SHA1&digits=6&period=30',
      'fixed-id',
      123,
    );
    expect(parsed).toMatchObject({
      id: 'fixed-id',
      issuer: 'QA Service',
      username: 'qa@example.com',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      createdAt: 123,
    });
  });

  it('rejects non-TOTP types instead of silently treating them as TOTP', () => {
    expect(() => parseOtpAuthUri(
      'otpauth://hotp/QA:qa?secret=JBSWY3DPEHPK3PXP&counter=0',
      'fixed-id',
    )).toThrow(/TOTP QR codes only/);
  });

  it('rejects malformed Base32 data', () => {
    expect(() => decodeBase32('not-a-valid-seed-!')).toThrow(/invalid Base32/);
  });
});
