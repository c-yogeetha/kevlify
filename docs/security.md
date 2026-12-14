# Security

> **Current assessment:** See [the evidence-based security audit](SECURITY_AUDIT_2026-12-14.md) and [remediation/release plan](SECURITY_REMEDIATION_PLAN.md), updated 14 December 2026. The live website remains demonstration-only.

This document describes the security controls present in the current Kevlify codebase and, importantly, the controls that are not yet implemented.

## Current deployment warning

**The hosted demonstration must only be used with dummy data. Do not enter real authenticator secrets, recovery codes, or production 2FA seeds.**

The live account-creation path submits the Base32 OTP seed to the Express API. The API stores that value in the PostgreSQL `accounts.secret_encrypted` column and returns account records to the authenticated client. Despite the column name, the value is not encrypted by the current account API. There is no application-level encryption-at-rest or zero-knowledge vault for live OTP secrets in this build.

The AES-GCM implementation described below protects exported `.authpro` backup files only. It does **not** protect OTP seeds while they are stored in the live database.

## Controls currently implemented

### Account authentication

- Registration and login are handled by the Express backend.
- Passwords are hashed with `bcryptjs` using 12 rounds; plaintext passwords are not stored.
- Email and password input validation is performed with `express-validator`.
- Authenticated endpoints use session middleware and `requireAuth`.

### Sessions and transport

In production, the Express session cookie is configured with `secure: true`, `httpOnly: true`, `sameSite: 'none'`, and a 24-hour maximum age. The session store uses PostgreSQL through `connect-pg-simple`. Render provides HTTPS for the deployed service. The backend allows only configured CORS origins for browser requests with an Origin header.

### Security headers and database queries

- Helmet is enabled in the Express server.
- Database access uses parameterized query helpers from the database layer.
- Account and category API routes require an authenticated session and scope queries to the session user ID.

### Encrypted backup exports

The `.authpro` backup flow encrypts the exported backup in the browser using the Web Crypto API:

| Component | Specification |
|---|---|
| Key derivation | PBKDF2 with SHA-256 |
| PBKDF2 iterations | 100,000 |
| Encryption | AES-256-GCM |
| Salt | 16 random bytes |
| Initialization vector | 12 random bytes |

The user-supplied backup password is used to derive the encryption key and is not sent to the server by the backup encryption helper. A backup file still contains sensitive information once decrypted, so store the file and password securely. The legacy JSON export is not encrypted and should not be used for sensitive data.

## Not yet implemented

The following are required before Kevlify should be used with real 2FA secrets:

1. Client-side encryption of every live OTP seed before it reaches the API.
2. A deliberate vault key derivation and unlock flow, separate from the ordinary login session.
3. Server-side storage of ciphertext and non-secret KDF metadata only; the API must never return plaintext OTP seeds.
4. Key rotation, password-change, backup/restore, logout/lock, and cross-device recovery behavior.
5. A migration path for any existing plaintext OTP records.
6. Automated tests that verify plaintext secrets never appear in network payloads, API responses, database rows, logs, or backups that are meant to be encrypted.

A cosmetic PIN or UI lock is not a substitute for cryptographic vault encryption.

## Google sign-in

Google sign-in is optional and requires valid OAuth client configuration. It is not configured on the current hosted deployment; email/password authentication is the tested sign-in method.

## Security reporting

Do not submit real credentials or OTP seeds in bug reports. Report suspected vulnerabilities privately to the project maintainer rather than posting secrets in a public issue.
