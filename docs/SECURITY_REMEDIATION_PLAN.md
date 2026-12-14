# Security remediation plan

This plan is the release gate for any use of real TOTP secrets. Do not remove the existing dummy-data warning or re-enable production use until every required gate has evidence.

## Release policy

- Current hosted web deployment: demonstration only; dummy OTP data only.
- Native mobile project: offline prototype; do not treat as production-ready until native-device, backup/recovery, and independent review gates pass.
- No deployment of changes from the security branch to the public app until the security regression suite passes.

## Phase 1 — Define a ciphertext-only vault contract

The server must not receive a plaintext OTP seed or the unwrapped vault key.

1. On a trusted client, generate a cryptographically random 256-bit vault data-encryption key (DEK).
2. Ask the user to create a separate vault passphrase. Do not silently reuse the normal website login password; login authenticates the account, while the vault passphrase unlocks its encrypted contents.
3. Derive a key-encryption key (KEK) locally using a vetted, memory-hard KDF (Argon2id with a documented, tested parameter profile). If platform or compliance requirements prevent Argon2id, use a documented approved alternative such as PBKDF2-HMAC-SHA-256 with a deliberately high work factor. Do not implement a custom KDF.
4. Wrap the DEK with AES-256-GCM using a fresh, random 96-bit nonce. Bind the ciphertext to the user, vault format version, and KDF metadata using authenticated additional data (AAD).
5. Encrypt every authenticator record on the client with the DEK and a fresh unique nonce. Encrypt issuer and username metadata as well as the Base32 secret; metadata can identify which service the user has an account with.
6. Upload only ciphertext, nonces, format versions, and bounded KDF metadata. Never upload the unwrapped DEK, KEK, passphrase, or a Base32 OTP seed.
7. On login, fetch only ciphertext. Derive the KEK and unwrap the DEK locally after explicit vault unlock. Generate OTP codes locally.
8. Keep the login session and the vault unlock state separate. Logging in must not automatically decrypt the vault.
9. Define nonce generation and uniqueness policy, schema versioning, maximum payload sizes, and authenticated AAD before implementation. Never reuse an AES-GCM nonce with the same key.

A server-side encryption key stored next to the database is not end-to-end encryption. The backend must have no capability to decrypt a user's vault.

## Phase 2 — Replace the existing plaintext API and database contract

- Introduce a versioned vault envelope/table keyed by user ID. Store wrapped DEK metadata and ciphertext only.
- Change account create/read/update/import/export APIs to accept and return encrypted records only.
- Remove SELECT * from any account response. Explicitly select non-secret metadata; preferably expose a single encrypted vault blob rather than individual account objects.
- Reject plaintext Base32 input at the server boundary. A field name such as secret_encrypted is not proof of encryption.
- Remove or disable legacy JSON export/import for any production vault. Do not return raw account records to a browser and then encrypt them afterwards.
- Do not silently migrate old plaintext rows. Plan an explicit, reviewed migration: identify legacy records without printing their values, preserve a controlled encrypted backup if needed, re-enrol authenticators through each issuing service or migrate in a trusted client environment, verify the encrypted result, then remove old plaintext rows. Never drop data without a verified backup and explicit approval.
- Add database constraints that distinguish encrypted envelopes from legacy rows and prevent accidental new plaintext writes. Decide how old rows are handled before enforcing the constraint in production.
- Keep SQL parameterization and user-scoped authorization, and add tests for cross-user reads/writes.

## Phase 3 — Vault key lifecycle and recovery

Before release, implement and test all of the following:

- First-time vault creation and unlock.
- Wrong passphrase behavior without corrupting stored data.
- Lock on logout, manual lock, app backgrounding, inactivity timeout, and browser/device restart.
- Memory minimization: keep the DEK only while unlocked; clear reachable references when locking. JavaScript cannot guarantee zeroization of every memory copy, so document this platform limitation.
- Passphrase change by unwrapping and re-wrapping the DEK; authenticator ciphertext should not need re-encryption for a passphrase-only change.
- Encrypted recovery kit or recovery key, with a clear warning that losing both passphrase and recovery material means permanent loss.
- New device flow: authenticate account, download ciphertext, unlock with the vault passphrase or recovery material, and re-wrap the same DEK for local device storage.
- Device-local biometric unlock should protect access to the locally cached key, not replace the recovery passphrase or act as the only recovery method.
- Account deletion must delete server ciphertext and invalidate active sessions; define secure deletion limitations for backups and storage snapshots.
- Key rotation after suspected compromise and vault format migrations.

## Phase 4 — Backend and browser security hardening

- Enable PostgreSQL TLS certificate verification for both the application pool and session-store pool. Verify the actual Neon certificate/connection behavior before deployment; do not blindly toggle the option.
- Regenerate the Express session ID after successful password and Google authentication, then save the new authenticated session.
- Add rate limits for login, registration, password/vault unlock attempts, and recovery endpoints. Use IP and account-level controls with safe retry behavior.
- Add explicit CSRF protection for cookie-authenticated state-changing routes. SameSite and CORS are useful layers, not substitutes for a tested CSRF design.
- Keep secure, HttpOnly cookies and choose SameSite based on a documented frontend/backend origin design. Do not weaken cookie flags to make mobile work.
- Deploy a restrictive Content-Security-Policy on the separate static frontend, with a tested nonce/hash strategy if inline scripts are required. Avoid broad unsafe-inline allowances.
- Apply input validation and body-size limits to account and backup endpoints. Validate encrypted envelope version, nonce length, ciphertext length, and KDF parameters.
- Do not log credentials, cookies, OTP values, QR contents, request bodies, vault keys, or decrypted account records. Remove debug logging of API URLs and response payloads.
- Keep Helmet, security headers, dependency lockfiles, patch cadence, and secret management under review.
- Use generic authentication error responses and monitor abnormal login behavior without collecting vault contents.

## Phase 5 — Native mobile release gates

The mobile prototype is intentionally offline-only. Do not connect it to the existing plaintext backend.

Required before real accounts:
- Build signed Android and iOS applications using a reproducible build process.
- Test on physical Android and iOS devices with screen lock and biometrics configured.
- Verify SecureStore/Keychain/Keystore behavior, biometric cancellation, unavailable biometrics, OS lockout, device restart, app reinstall, and key invalidation.
- Verify the SQLite database stores only ciphertext; inspect a copy of the database without printing secret values.
- Verify app backgrounding clears the UI and requires re-authentication to unlock.
- Verify camera permission denied, granted, revoked, and camera interruption; ensure QR content is not logged or sent to analytics.
- Test TOTP codes against published RFC 6238 vectors and independently cross-check generated codes.
- Implement encrypted export/recovery before relying on the mobile app as the only copy of a real authenticator seed.
- Add a documented migration/import flow that does not expose seeds to the existing web backend.
- Review screenshots, accessibility, clipboard behavior, crash reporting, app-store privacy disclosures, and update/signing process.
- Have an independent mobile security review before production use.

## Phase 6 — Required automated security evidence

The release pipeline must demonstrate:

1. A dummy seed entered in the client never appears in any request body sent to the server.
2. A dummy seed never appears in any server response, database field, export response, application log, analytics payload, or crash report.
3. The server cannot decrypt the stored vault using its database contents and environment variables alone.
4. A wrong vault passphrase fails closed; tampered ciphertext and altered AAD fail authentication.
5. Two different vault records use distinct nonces under the same DEK; nonce generation is from a cryptographically secure random source.
6. Another user's session cannot read, replace, import, or delete the current user's encrypted vault.
7. Unauthenticated APIs return 401; unauthorized roles return 403; throttled authentication returns 429.
8. Cookie-authenticated state changes fail CSRF tests from untrusted origins.
9. Session ID changes after each successful authentication and old anonymous session identifiers cannot access the authenticated session.
10. Database TLS verifies the Neon server certificate.
11. Encrypted backup restore works on a second device without any server-visible plaintext.
12. Lock, logout, app background, inactivity, and device-restart flows do not leave the vault accessible without the required unlock step.

## Final approval checklist

Do not describe the web or mobile app as safe for real accounts until:
- all High and Critical findings are closed;
- the ciphertext-only contract is deployed and verified;
- legacy plaintext data has been accounted for and removed through an approved migration;
- all automated security regression tests pass;
- Android and iOS physical-device tests pass;
- backup and recovery have been tested;
- a qualified independent reviewer has assessed the deployed build and architecture.

A zero-vulnerability dependency scan, successful build, HTTPS, or passing feature tests alone does not satisfy this release gate.
