# Kevlify baseline security assessment — 14 December 2026

## Executive conclusion

**The current hosted web application must not be used to store real authenticator secrets.** This conclusion is supported by direct source-code evidence and limited live runtime checks. The application currently stores Base32 OTP seeds directly in PostgreSQL, sends them to the browser through authenticated APIs, and returns them in the raw backup API response. The .authpro encryption occurs only after that response reaches the browser.

This is a source review plus limited, non-destructive runtime verification. It is not a penetration test, formal audit, or proof that every attack is possible. No real OTP seed was used during the checks.

## Findings

### KVL-01 — Plaintext OTP seeds are stored in the production database

**Severity: High / release blocker**

Evidence:
- server/routes/accounts.js lines 23 and 53–60 validate a field called secret_encrypted and insert it directly into the database.
- server/db/database.js lines 57–75 and 110–126 declare the field as a normal TEXT column. No database or application encryption is applied.
- client/src/components/AccountBox.jsx lines 40–44 reads account.secret_encrypted as Base32 plaintext and passes it directly to OTPAuth.

Impact: A database backup, database credential compromise, SQL read access, or infrastructure-level data disclosure can expose the seeds used to generate users' one-time codes. The column name is misleading; it contains plaintext.

### KVL-02 — Authenticated account API responses include plaintext OTP seeds

**Severity: High / release blocker**

Evidence:
- server/routes/accounts.js lines 10–14 executes SELECT * and returns every account row to the browser.
- server/routes/accounts.js lines 70–75 fetches and returns the inserted row, including secret_encrypted.

Impact: An authenticated user, browser extension, malicious script running in the page, compromised browser profile, or captured API response can obtain the seed. HTTPS protects the network path from passive observers; it does not remove the secret from API responses.

### KVL-03 — Backup encryption happens after the server sends the plaintext backup to the browser

**Severity: High / release blocker**

Evidence:
- server/routes/backup.js lines 10–22 selects all account columns and maps secret_encrypted into secretEncrypted in a normal JSON response.
- client/src/pages/Settings.jsx calls GET /backup/export before the browser-side .authpro encryption helper runs.
- The same response can be downloaded using the Legacy JSON export path, which is explicitly unencrypted.
- server/routes/backup.js lines 45–84 accepts secret values from imported JSON and writes them to the database without a ciphertext requirement.

Impact: The encrypted backup protects the downloaded .authpro file, not the live database, export response, or legacy JSON backup. A user can reasonably misunderstand this boundary.

### KVL-04 — PostgreSQL TLS certificate verification is disabled

**Severity: Medium / infrastructure hardening blocker**

Evidence:
- server/db/database.js line 21 configures the database pool with ssl: { rejectUnauthorized: false }.
- server/server.js lines 89–95 configures the session-store pool with the same setting.

Impact: TLS encryption may still be negotiated, but the client does not verify that the certificate belongs to the intended database server. This weakens protection against active man-in-the-middle attacks. Replace the setting with certificate verification and validate the Neon connection in a staged deployment before rollout.

### KVL-05 — No login or registration rate limiter is present

**Severity: Medium**

Evidence:
- server/routes/auth.js handles registration and login without rate-limiting middleware.
- server/routes/google-auth.js handles Google login without rate-limiting middleware.
- Neither express-rate-limit nor an equivalent limiter is present in server dependencies or route setup.

Runtime check on 14 December 2026: five sequential login attempts against a synthetic, nonexistent email returned HTTP 401 each time. None returned HTTP 429 or a throttling response. This is a small verification sample, not a stress test.

Impact: Online password guessing, credential stuffing, and automated registration are not adequately throttled at the application layer.

### KVL-06 — The deployed frontend does not return a Content-Security-Policy header

**Severity: Medium**

Runtime check on 14 December 2026: the live static frontend returned HTTP 200 with HSTS and X-Content-Type-Options: nosniff, but no Content-Security-Policy header was present. This static site is separate from the backend Express service, so backend Helmet headers do not protect the frontend response.

Impact: If a cross-site scripting bug or compromised dependency is introduced, the browser has no CSP policy from the frontend response to further restrict script execution and resource loading.

### KVL-07 — The PIN helper is not a vault-encryption control

**Severity: Medium / feature not implemented**

Evidence:
- client/src/utils/pinStorage.js lines 1–28 hashes a PIN with plain SHA-256 and stores that hash in localStorage.
- The active route tree in client/src/App.jsx does not wrap the application in PinLockProvider; the PIN context is not an active lock screen.
- A short PIN's SHA-256 hash can be checked offline very quickly. It is not a password-hardening KDF and it does not encrypt OTP records.

Impact: The existing PIN helper must not be represented as protecting the authenticator vault.

### KVL-08 — Authentication handlers do not explicitly rotate the session ID

**Severity: Hardening gap; exploitability not established**

Evidence:
- server/routes/auth.js lines 29–31 and 65–67 set authenticated identity fields on the existing session.
- server/routes/google-auth.js lines 49–51 does the same.
- There is no explicit req.session.regenerate call in these handlers.

Impact: Session ID regeneration after authentication is a standard session-management defense. This source finding alone does not prove a working session-fixation exploit in the current deployment; a controlled exploitability test has not been performed.

### KVL-09 — Cookie-authenticated state changes need explicit CSRF protection

**Severity: Review required**

Evidence:
- Production session cookies are configured with SameSite=None in server/server.js lines 99–109 to support the split frontend/backend deployment.
- There is no CSRF-token middleware or session-bound CSRF validation in the reviewed server routes.
- The API CORS allowlist is a useful browser-origin restriction, but CORS is not a general replacement for CSRF defenses.

Runtime check: an OPTIONS preflight from https://untrusted.example was rejected with HTTP 500 and a generic error. This shows the tested cross-origin preflight was not allowed; it does not prove that every CSRF vector is blocked or exploitable.

Impact: Add explicit CSRF protection or an equivalent verified design for browser-cookie state changes. Mobile API authentication should be designed separately rather than relying on browser cookies.

## Positive evidence observed

- The frontend and backend public URLs use HTTPS.
- The backend health endpoint returned HTTP 200 and {"status":"ok"}.
- Unauthenticated requests to GET /api/accounts and GET /api/backup/export returned HTTP 401.
- Backend responses included Helmet security headers, including a Content-Security-Policy, HSTS, X-Content-Type-Options, and X-Frame-Options.
- Current npm audit reports returned zero known vulnerabilities for the existing web client and server dependency trees.
- The web client already displays a warning that live OTP seeds are not encrypted.

These are useful controls, but they do not offset KVL-01 through KVL-03.

## Required architecture before the web app can hold real OTP seeds

1. **Client-side end-to-end vault encryption:** the browser generates a random vault data-encryption key. The vault key is wrapped by a key derived from a separate, strong vault passphrase. Unlocking and decryption happen only on the user's device.
2. **Ciphertext-only server contract:** the server accepts and stores ciphertext, nonce/IV, version, and bounded KDF metadata only. It never accepts a plaintext Base32 seed and never returns decrypted OTP material.
3. **No raw backup endpoint:** export must return encrypted records or an opaque ciphertext snapshot. Remove the unencrypted legacy export/import path for production accounts.
4. **Recovery and rotation design:** define new-device unlock, password/passphrase rotation, key re-wrapping, encrypted export, recovery, account deletion, and loss-of-key behavior before calling the vault complete.
5. **Web client hardening:** deploy a strict CSP, avoid secret-bearing telemetry/logging, handle XSS as a vault-compromise event, and lock/clear in-memory key material on inactivity and logout.
6. **Backend hardening:** verify PostgreSQL certificates, regenerate session IDs after authentication, add login/registration throttles, implement CSRF defenses, bound/validate payloads, and audit all account and backup routes.
7. **Automated security regression tests:** assert that plaintext seeds never occur in requests to the server, API responses, database rows, application logs, or normal backup payloads. Test cross-user authorization, CSRF, rate limits, key rotation, tampering, import/export, logout, and account deletion.

A server-side encryption key stored beside the database is not equivalent to end-to-end encryption: someone who compromises both the database and application environment could obtain both ciphertext and the key. The intended design is that the server never receives the vault's plaintext data key.

## Mobile implementation status

The new mobile/ project is a native Expo/React Native prototype. It is offline-only and does not contact the current backend.

- TOTP QR scanning is implemented with a review/confirm step.
- Local vault records are AES-256-GCM encrypted before being written to SQLite.
- A random vault key is stored with Expo SecureStore and device authentication required.
- TOTP generation has RFC 6238 test vectors for SHA-1, SHA-256, and SHA-512.
- The app clears decrypted account state when sent to the background.
- Screen-capture prevention is requested while the vault is unlocked.
- No analytics, telemetry, remote API, or third-party authentication service is included in the mobile app.
- HOTP and Steam are explicitly rejected in this first version rather than silently generating incorrect TOTP codes.

Validation performed in this workspace:
- TypeScript type check passed.
- 12 unit tests passed, including RFC 6238 vectors and AES-GCM tamper/wrong-key rejection.
- Android JavaScript bundle export passed.
- iOS JavaScript bundle export passed.
- Expo Doctor passed 20/20 checks.
- Mobile npm audit returned zero known vulnerabilities after pinning a vulnerable transitive minimatch dependency to a patched release.

Not yet verified:
- No signed APK or IPA was produced in this environment.
- No physical Android or iOS device test has been run.
- Biometric SecureStore behavior has not yet been validated in a native development/release build.
- There is no recovery, encrypted export, reinstall recovery, or cross-device sync.
- The mobile prototype has not had an independent security review.

**Do not enter real seeds into either deployment until these gaps are closed and the final release is independently reviewed.** A passing unit test suite and clean dependency audit are not a certification.

## References

- OWASP Cryptographic Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html
- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- OWASP Session Management Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- OWASP Mobile Application Security Verification Standard: https://mas.owasp.org/
- React Native security guidance: https://reactnative.dev/docs/security
- Expo SecureStore documentation: https://docs.expo.dev/versions/latest/sdk/securestore/
- Expo Camera documentation: https://docs.expo.dev/versions/latest/sdk/camera/


## Subsequent remediation status

The findings above describe the deployed baseline observed before the security-branch changes. A separate [security release status](SECURITY_RELEASE_STATUS.md) records remediation code, local test evidence, deployment state, and remaining release gates. Do not interpret this baseline audit as a statement that the new code is live.
