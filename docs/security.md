# Kevlify security controls and limitations

This repository contains a reviewed baseline deployment and a separate security implementation branch. Do not confuse the branch's local test results with the state of the hosted website.

## Live deployment status

**The hardened encrypted web vault is deployed and passed live synthetic lifecycle checks.** One pre-existing plaintext legacy row remains isolated and requires user re-enrolment plus explicit cleanup. The native mobile app remains a prototype. See [the dated baseline audit](SECURITY_AUDIT_2026-12-14.md) and [current release status](SECURITY_RELEASE_STATUS.md).

## Security branch design

### End-to-end encrypted web vault

- The browser generates a random 256-bit data-encryption key.
- A separate vault passphrase is processed locally using PBKDF2-HMAC-SHA-256 (600,000 iterations) to derive a wrapping key.
- AES-256-GCM wraps the random data key and encrypts the complete vault before upload.
- A new random 96-bit nonce is generated for each data encryption operation.
- The envelope is authenticated to the vault ID and signed-in owner ID using additional authenticated data.
- The backend stores a versioned ciphertext envelope only. It has no vault decryption key.
- The passphrase and unwrapped data key are not sent to the backend.
- The regular website login password and vault passphrase are separate.
- The web vault locks on page visibility loss and after five minutes of inactivity.
- Encrypted `.authpro` files are the supported export/restore format. Legacy plaintext JSON backups are rejected.

A compromised, unlocked browser, malicious extension, or script execution caused by XSS can still access an unlocked vault. End-to-end encryption reduces server/database exposure; it does not protect a compromised endpoint.

### Backend and session controls

- State-changing API requests require a session-bound CSRF token.
- Login and registration endpoints have rate limits; Google login is also throttled.
- Password and Google authentication regenerate the session ID.
- The session cookie is versioned to avoid reusing old sessions; the existing PostgreSQL session table is reused.
- PostgreSQL connections require certificate verification.
- The Render static frontend has a Content-Security-Policy, anti-framing, content-type, referrer, and permissions headers.
- Old plaintext account/category/backup endpoints are disabled (HTTP 410).

### Legacy database records

The security branch preserves legacy database rows and does not migrate them automatically. The UI can display per-user aggregate counts and provides a typed-confirmation deletion flow. Re-enrol accounts through the issuing service's own QR setup and verify codes before deleting any legacy row.

## Local test evidence

The deployed web application was additionally tested live with synthetic credentials and a dummy TOTP seed:
- 7 browser-vault cryptographic unit tests.
- 12 backend security/API tests.
- 1 local and 1 live Chromium end-to-end test for registration, vault creation, dummy TOTP entry, API payload inspection, lock/unlock, encrypted export, and restore.
- Zero known npm audit findings in the client and server trees at the last scan.

The automated browser tests use synthetic dummy data. The live run verified CORS, CSRF bootstrap, encrypted vault lifecycle, API payload secrecy, and backup restore. One pre-existing legacy plaintext row still requires re-enrolment and explicit cleanup. A passing test suite is not an independent security certification.

## Native mobile app

The Expo/React Native app is offline-only and is separate from the web backend. It supports:
- TOTP QR scanning and manual seed entry.
- AES-256-GCM encrypted local SQLite storage.
- A random key protected by Android Keystore/iOS Keychain through Expo SecureStore and device authentication.
- Background and idle locking, requested screen-capture prevention.
- Encrypted file backup/restore using PBKDF2-HMAC-SHA-256 and AES-256-GCM.

Local validation: 16 unit tests passed, TypeScript check passed, Android/iOS JavaScript bundle exports passed, Expo Doctor 20/20, and zero known npm audit findings at the last scan.

**Not production-ready as a mobile release yet:** no signed APK/IPA or physical-device tests have been completed. Biometric and camera permission behavior, app reinstall, encrypted restore, and key invalidation require testing on real Android and iOS devices. The mobile app is not yet synchronized with the web vault.

## Known unsupported features

The current web and mobile release supports TOTP only. HOTP and Steam code generation are not enabled. Google OAuth is optional and requires a configured Google client ID. PIN lock is not a security control.

## Release decision

Do not store real OTP secrets in the live web deployment until the changes are merged and the deployed app passes the live release gates. Do not rely on the native app for primary accounts until signed builds and physical-device tests pass. See [SECURITY_RELEASE_STATUS.md](SECURITY_RELEASE_STATUS.md) for the exact checklist.
