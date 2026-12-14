# Kevlify security release status — 14 December 2026

## Current deployment decision

The hardened web-vault implementation is now deployed to the existing Render services. The live deployment has passed the synthetic browser lifecycle test and the live HTTP checks listed below. The web vault now sends and stores encrypted envelopes only; the previous plaintext account and backup APIs are disabled.

This is **not an independent security certification** and does not protect an unlocked browser from XSS, malicious extensions, malware, or a compromised device. Use a unique vault passphrase and keep an encrypted backup. The native mobile app remains a prototype and is not yet a signed, device-validated release.

## Production deployment

- Frontend: https://kevlify-client-ydg9.onrender.com
- Backend: https://kevlify-backend-ydg9.onrender.com
- Git branch deployed by Render: `yogeetha`
- Security implementation merge: `e8ac4adb2ec826f1a7afeff7fd387463a8cc6790`
- Production CORS fix: `d7fce71babbc6a0d9624fb1b207f55a49df29428`
- Session-store correction: `9e6398dec888833b604ce6bd0a498c85fb848053`
- Both Render services report the security commits as live. The backend startup log confirms the PostgreSQL connection initialized and the server started in production mode.

## Web security controls deployed

- Browser-generated random 256-bit vault key; separate vault passphrase processed locally using PBKDF2-HMAC-SHA-256 (600,000 iterations) and AES-256-GCM key wrapping.
- Complete authenticator collection (including labels and OTP secrets) encrypted in the browser before upload. The server receives ciphertext, nonce/IV, format/KDF metadata, and account binding only; it never receives the passphrase or unwrapped data key.
- Vault envelopes are versioned and authenticated to the vault ID and signed-in owner ID. The backend validates exact fields, owner binding, KDF parameters, sizes, and encoding.
- State-changing requests require a session-bound CSRF token. The legitimate frontend origin is allowed; untrusted origins are rejected.
- Password registration/login and Google login are throttled. Password and Google authentication regenerate the session ID. The cookie name is versioned to `kevlify.sid.v2`; the existing `user_sessions` table is reused, so old cookies are not accepted under the new cookie name.
- PostgreSQL connections require certificate verification (`rejectUnauthorized: true`). Live startup completed the database initialization after this change.
- The Render static site sends a restrictive Content-Security-Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, HSTS, strict referrer policy, and a camera-only permissions policy.
- Old plaintext account/category/backup endpoints return HTTP 410. Legacy plaintext JSON backup import/export is not supported.
- The web vault locks when its tab becomes hidden and after five minutes of inactivity.
- Encrypted `.authpro` export and restore are supported. Wrong passphrases and tampered envelopes are rejected.

## Live HTTP verification — 14 December 2026

| Check | Live result |
|---|---|
| Frontend homepage | HTTP 200 |
| Frontend CSP | Present; restrictive policy includes `default-src 'self'`, blocks framing, restricts scripts/connect origins |
| Other frontend headers | HSTS, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policies present |
| Backend health | HTTP 200, `{"status":"ok"}` |
| `GET /api/auth/csrf` with the real frontend origin | HTTP 200 |
| CORS preflight from the real frontend origin | HTTP 204 |
| CORS preflight from `https://untrusted.example` | HTTP 403 |
| Unauthenticated `GET /api/vault` | HTTP 401 |
| Legacy `GET /api/accounts` | HTTP 410 |
| Legacy `GET /api/categories` | HTTP 410 |
| Legacy `GET /api/backup/export` | HTTP 410 |

## Live browser test

A Playwright test was run against the actual Render frontend and backend using a newly generated synthetic account and dummy seed. It passed the following sequence:

1. Register synthetic test account.
2. Create a separate encrypted vault.
3. Add a dummy TOTP seed.
4. Inspect API request and response bodies and confirm the dummy seed does not appear in them.
5. Verify a 6-digit code appears and lock/unlock the vault.
6. Reject an incorrect vault passphrase.
7. Export an encrypted `.authpro` backup and confirm the dummy seed is absent from the file.
8. Reject a wrong backup passphrase; restore using the correct passphrase; verify the account appears after unlocking again.

Live Neon aggregate checks after this test showed one encrypted vault. A targeted boolean query confirmed the synthetic seed string was not present in the encrypted vault envelope. No OTP secret values were selected or displayed.

## Existing legacy database data — still requires user action

The live Neon database still contains **one legacy row in the old plaintext `accounts` table**. It predates the encrypted-vault release and is not returned by the disabled legacy APIs. The row has not been read, migrated, or deleted.

To remove it safely:
1. Sign in to the same website account and create/unlock its new encrypted vault.
2. Re-enrol any authenticator you still need by opening that service's own 2FA settings and scanning its fresh setup QR code into the encrypted vault.
3. Verify the displayed code against that service before removing the old row.
4. In Settings, inspect the legacy-row count and use **Delete legacy plaintext records** only after verifying the old row is no longer needed. This requires typing the confirmation phrase.

Do not assume legacy secrets were automatically migrated. Never route a legacy seed through the removed plaintext API.

## Native mobile app status

The native Expo/React Native app is a separate offline-only authenticator. It implements:
- TOTP QR scanning with a review/confirm step and manual TOTP entry.
- SHA-1/SHA-256/SHA-512 TOTP generation with 6/7/8 digit support.
- AES-256-GCM encrypted SQLite vault; random local key protected by Expo SecureStore and device authentication.
- Background and two-minute inactivity locking; requested screen-capture prevention while unlocked.
- Passphrase-encrypted file backup/restore using PBKDF2-HMAC-SHA-256 and AES-256-GCM.
- No analytics, remote API, cloud sync, or web-vault connection.

Validation: 16 mobile unit tests passed; TypeScript check passed; Android and iOS JavaScript bundle exports passed; Expo Doctor 20/20; mobile npm audit reported zero known vulnerabilities at the last scan.

**Not a production mobile release yet:** no signed APK or IPA has been produced and no physical Android/iOS device has been tested. Biometric SecureStore, camera permissions, OS lockout/reinstall, and restore on an actual second device remain unverified. Do not treat this source prototype as a daily-use installable app yet. The web version is the currently deployed encrypted option.

## Remaining release limitations

- No independent third-party application/cryptographic security review has been completed.
- Web endpoint security still depends on the browser and device being uncompromised while the vault is unlocked.
- The old plaintext row needs to be re-enrolled and explicitly removed by the account owner.
- Native mobile builds need signed APK/IPA and physical-device verification.
- TOTP is supported; HOTP and Steam are not enabled in this release.

Passing tests and live smoke checks are evidence of the tested behavior, not a guarantee that the application is immune to every attack.
