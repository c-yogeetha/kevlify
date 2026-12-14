# Kevlify security release status — 14 December 2026

## Current decision

**Do not use the currently hosted website for real OTP secrets until the security branch is deployed and the live smoke tests below pass.** The existing Render services still deploy from `yogeetha`; the current work is on `security/real-account-readiness`. Local tests passing does not modify the website users are visiting.

## Web application changes implemented on the security branch

- The browser generates a random 256-bit vault data key. It is wrapped with a separate vault passphrase using PBKDF2-HMAC-SHA-256 (600,000 iterations) and AES-256-GCM.
- The complete authenticator collection, including labels and secrets, is encrypted in the browser before upload. The browser never sends the passphrase or unwrapped data key to the backend.
- The backend stores and returns a strict, versioned encrypted envelope only. It validates format, KDF parameters, sizes, owner ID, and rejects extra/plaintext fields.
- Authenticated vault content is bound to the user's account ID through authenticated additional data.
- Old plaintext account, category, and backup API routes return HTTP 410. Their implementation files have been removed from the active server code.
- The old database rows are not automatically deleted. The app reports a per-user aggregate count and offers an explicit typed-confirmation cleanup action after the user has re-added and verified any needed accounts.
- Encrypted `.authpro` export and restore are supported. Legacy plaintext JSON backup import is rejected.
- CSRF tokens are session-bound and required for every state-changing API request.
- Password and Google login are rate-limited. Password login and registration rotate the session ID.
- The session cookie name and session table were versioned to invalidate old sessions without deleting the old session table.
- PostgreSQL TLS uses explicit certificate verification (`rejectUnauthorized: true`).
- The Render static site is configured with a restrictive Content-Security-Policy and other security headers.
- Scanner debug logging that could expose QR-related runtime details has been removed.
- Web vault locks on browser tab hiding and after five minutes of inactivity.

## Test evidence in the isolated local environment

| Check | Result |
|---|---:|
| Web vault cryptographic unit tests | 7 passed |
| Backend security/API tests | 12 passed |
| Browser end-to-end test (registration, vault creation, dummy seed entry, API traffic inspection, lock/unlock, backup export/import) | 1 passed |
| Web client production build | Passed |
| Web client npm audit | 0 known vulnerabilities at time of scan |
| Server npm audit | 0 known vulnerabilities at time of scan |
| Mobile unit tests | 16 passed |
| Mobile TypeScript check | Passed |
| Android JavaScript bundle export | Passed |
| iOS JavaScript bundle export | Passed |
| Expo Doctor | 20/20 checks passed |
| Mobile npm audit | 0 known vulnerabilities at time of scan |

The browser/backend tests use a fresh local SQLite database and synthetic data. **They do not test production Neon connectivity or prove the live deployment is secure.** The TLS config is unit-tested, but the actual Render-to-Neon connection must be verified from the deployed service logs and health checks.

## Existing production data

An aggregate-only query of the live Neon database found:

- 1 user
- 1 legacy account row in the old plaintext accounts table
- 0 legacy category rows

No OTP seed or account row contents were selected or displayed. The row is preserved. After the security version deploys, sign in, create a new encrypted vault, re-enrol the authenticator by scanning the issuing service's QR code, and verify the generated TOTP before deciding whether to delete that legacy row. Do not assume an old database row has been migrated.

## Native mobile status

The native Expo app is offline-only and does not connect to the web backend. It supports TOTP QR scanning, manual entry, local AES-256-GCM encrypted SQLite storage, device-authenticated SecureStore key access, background/idle locking, screen-capture prevention, and passphrase-encrypted export/restore.

**Not a release binary yet:** no signed APK or IPA has been produced in this workspace and no physical Android/iOS device has been tested. Biometric/Keystore/Keychain behavior, camera permission flows, app reinstall and backup restore must be verified on actual devices before using this mobile app as the daily authenticator.

## Deployment and live release gates

1. Push the tested security branch and merge it into the branch configured in Render (`yogeetha`).
2. Confirm both Render deployments finish successfully. Confirm the backend can connect to Neon with TLS certificate verification and creates the `vaults` table and `user_sessions_v2` table.
3. Verify frontend CSP and security headers on the live static site.
4. Verify unauthenticated vault requests return 401; legacy account/backup endpoints return 410; wrong CSRF token returns 403; valid authenticated ciphertext save/read works.
5. Create a fresh test account and perform the browser lifecycle with a synthetic seed. Inspect API traffic and database schema/values using synthetic test data only; confirm the seed is absent from server requests, responses, logs, and stored database fields.
6. Re-enrol real accounts only after the above live checks pass. Re-enrol from each service's own security settings; a TOTP seed cannot be safely transferred from the legacy plaintext row through the old API.
7. Remove the legacy plaintext row only after confirming it is no longer needed. The in-app cleanup requires explicit typed confirmation.
8. Complete a physical-device test and independent security review before describing the native app or whole product as production-ready.

This status is evidence of implementation and test progress, not an independent security certification.
