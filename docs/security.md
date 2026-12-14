# Kevlify security controls and limitations

## Current release status

The encrypted web-vault release is deployed on the existing Render services. Live frontend/backend smoke checks and a synthetic browser lifecycle test passed on 14 December 2026. The native mobile app is a separate offline prototype; it is not a signed or device-validated release. No independent third-party application or cryptographic audit has been completed.

See the dated baseline audit, the live release record, and the manual QA checklist.

## Web vault encryption

- The browser creates a random 256-bit vault data-encryption key.
- A separate passphrase is processed locally with PBKDF2-HMAC-SHA-256 (600,000 iterations) to derive an AES-256-GCM wrapping key.
- AES-256-GCM encrypts the full authenticator collection and wraps the random data key. Fresh 96-bit IVs are generated for each encryption operation.
- Authenticated additional data binds the vault/key material to the vault ID, owner ID, and purpose.
- The server accepts and stores the validated versioned ciphertext envelope only. It does not receive the passphrase or unwrapped vault key.
- The login password and vault passphrase are separate credentials.
- The browser locks the vault when the tab becomes hidden and after five minutes of inactivity.
- Encrypted .authpro export/restore is supported. Restore checks the vault owner ID; the file cannot move a vault to another Kevlify user account.
- Legacy plaintext JSON backup import/export is disabled.

Encryption at rest does not make an unlocked endpoint safe from malware, malicious browser extensions, compromised browser profiles, or script execution caused by an XSS vulnerability. Keep the device/browser updated, use a unique vault passphrase, and keep an encrypted backup.

## Backend and session controls

- Mutating API requests require a session-bound CSRF token.
- Login and registration have rate limits; successful authentication rotates the session ID.
- Session cookies are HTTP-only, secure in production, and use the versioned kevlify.sid.v2 name.
- PostgreSQL TLS connections require certificate verification.
- The deployed static frontend sets Content-Security-Policy, anti-framing, HSTS, content-type, referrer, and permissions headers.
- Legacy plaintext account, category, and backup API routes return HTTP 410.
- The server validates the envelope's exact field set, owner binding, KDF parameters, size limits, and encodings before storage.

## Legacy data

The older accounts and categories tables are retained only for legacy inventory/cleanup. Their previous CRUD and backup APIs are disabled. The application reports per-user aggregate counts; it does not automatically migrate legacy seed values into the encrypted vault. Re-enrol an account through its issuing service, verify the new code, and only then use the explicit typed-confirmation cleanup control in Settings.

The live release record documents the legacy database inventory observed at deployment time. The count may change after the owner cleans up the old records.

## Automated validation evidence

At the 14 December 2026 verification run:

- Web vault cryptography: 7 tests passed.
- Backend security/API/TLS: 12 tests passed.
- Native mobile crypto/OTP: 16 tests passed.
- Mobile TypeScript check: passed.
- Web production build: passed.
- Local Chromium encrypted-vault browser E2E: passed.
- npm audit: zero known vulnerabilities in root, server, client, and mobile package trees.
- Live HTTP checks verified frontend/backend availability, CSRF bootstrap, allowed and denied CORS preflight, unauthenticated vault denial, and retirement of legacy plaintext routes.

These results verify tested behavior only; they are not a security certification.

## Native mobile app

The Expo/React Native mobile prototype is offline-only and separate from the web backend. It implements TOTP, QR/manual entry, encrypted SQLite storage, device-authentication-protected local key storage, lock behavior, and encrypted file backup/restore.

It is not a production mobile release: no signed APK/IPA or physical-device verification has been completed. Do not treat the mobile source as a daily-use installable app until signed builds and real-device checks are complete.

## Local MCP and Telegram approval bridge

The optional MCP server is a separate local process. It reads a user-exported encrypted `.authpro` snapshot and does not connect to the hosted Kevlify backend. The vault passphrase is entered through a hidden local terminal prompt; it is not stored in the MCP `.env` file. Telegram receives the account label, the request purpose, and the approve/deny buttons, but never the TOTP secret or code.

The AI client receives account metadata without seeds. A TOTP code is generated only after the paired private Telegram identity approves the exact request. Approval is single-use, short-lived, and rate-limited. However, once a code is released, it appears in the AI client's tool result and conversation context, so that provider may process it under its own data/retention terms. For sensitive accounts, manual code entry is safer. The bridge is local-only and is not a security certification or a guarantee against a compromised local device or AI account.

The `.authpro` file is a snapshot; changes in the web vault require a new export and MCP process restart. No real Telegram bot pairing or external AI-provider connection is included in automated test evidence.

## Unsupported or incomplete features

- The current web release supports TOTP; HOTP and Steam code generation are not enabled.
- Google OAuth is optional and is not configured on the current hosted deployment.
- The PIN helper is not an active cryptographic vault lock.
- The web and mobile vaults are separate; there is no automatic web/mobile synchronization.
- There is no third-party penetration test or cryptographic review.

## Release guidance

Use only newly enrolled records in the encrypted web vault and retain a secure recovery backup. Complete re-enrolment and explicit removal of any legacy record before considering legacy cleanup complete. Do not use the native prototype as a production mobile authenticator until the signed/device validation items are closed.