# Kevlify manual testing checklist

Live web app: https://kevlify-client-ydg9.onrender.com
Backend health: https://kevlify-backend-ydg9.onrender.com/api/health
Repository: https://github.com/c-yogeetha/kevlify
Branch: yogeetha

Use a dedicated test login and synthetic TOTP seed only. Never paste a real banking, work, email, cloud, college, or other production 2FA secret into a QA account. A successful test run is not an independent security audit.

## 1. Local setup

Prerequisites: Node.js 20+, npm, and Git.

~~~bash
git clone https://github.com/c-yogeetha/kevlify.git
cd kevlify
npm ci
(cd server && npm ci)
(cd client && npm ci)
(cd mobile && npm ci)
cp server/.env.example server/.env
cp client/.env.example client/.env
~~~

Set a unique local SESSION_SECRET in server/.env (for example, openssl rand -base64 32). Keep local CORS set to http://localhost:5173. Do not put production credentials or database URLs into local test configuration.

Start the web app with npm run dev. Open http://localhost:5173. The local backend runs at http://localhost:3001. The Playwright configuration creates a separate SQLite test database at /tmp/kevlify-playwright.sqlite.

## 2. Automated checks

Run from the repository root:

~~~bash
npm --prefix client test
npm --prefix server test
npm --prefix client run build
npm --prefix mobile run typecheck
npm --prefix mobile test
npx playwright install chromium
npm run test:e2e
npm audit --audit-level=high
npm --prefix server audit --audit-level=high
npm --prefix client audit --audit-level=high
npm --prefix mobile audit --audit-level=high
~~~

Expected baseline on 14 December 2026: 7 web crypto tests, 12 backend tests, 16 mobile tests, successful mobile typecheck, successful Vite build, and one Chromium encrypted-vault lifecycle test.

## 3. Web account and vault setup

1. Open the local URL or hosted web app.
2. Register a dedicated QA login with a unique test email and a test-only password.
3. Open /app. On first use, create the encrypted vault and set a separate vault passphrase of at least 14 characters. Do not reuse your login password.
4. Unlock the vault with the vault passphrase.
5. Add a dummy TOTP record: issuer QA Demo Service; account label qa@example.com; Base32 seed JBSWY3DPEHPK3PXP; algorithm SHA-1; six digits; 30-second period.
6. Confirm that a six-digit code is displayed and changes at the next TOTP time boundary.
7. Refresh the page, unlock again, and confirm that the dummy account remains.
8. Use the account menu to edit its issuer/label/category, then delete the dummy record after testing.

## 4. Encrypted-vault checks

1. In Settings, confirm the vault status changes between locked and unlocked states as expected.
2. With the vault unlocked, use Export encrypted vault. A .authpro file should download.
3. Inspect the file with a text editor. It should contain the kevlify-encrypted-vault format marker and an encrypted envelope (salt, IVs, wrapped key, and ciphertext); the dummy seed and account label must not appear as plaintext.
4. Use Restore encrypted vault with the correct passphrase. The import confirmation warns that it replaces the current vault; confirm only in a disposable QA account.
5. Test a wrong passphrase. Restore must fail and must not partially replace the vault.
6. Modify a byte in a copy of the encrypted envelope and attempt restore. The tampered backup must be rejected.
7. Restore is owner-bound. Do not expect a backup exported by one Kevlify user to import into a different user account.
8. Hide the browser tab and confirm the vault locks. Leave the page idle for five minutes and confirm inactivity locking.
9. Reopen the page and verify that the correct passphrase unlocks the vault and a wrong passphrase does not.

## 5. Legacy-data checks

1. In Settings, inspect Legacy plaintext records. The UI should show only aggregate account/category counts, not reveal old seed values.
2. Confirm that legacy account/category/backup APIs are retired: GET /api/accounts → 410; GET /api/categories → 410; GET /api/backup/export → 410; POST /api/backup/import → 410 when the request passes CSRF middleware.
3. Do not delete legacy records just to make a QA count reach zero. On a real account, re-enrol every required authenticator from the issuer's own security settings, verify each new code, confirm a secure backup exists, and only then use the explicit legacy cleanup action.
4. The cleanup action requires the owner to type DELETE LEGACY in the UI; the API additionally validates an explicit confirmation constant and CSRF token. It is irreversible.

## 6. API and browser security checks

For the hosted deployment, these checks were verified on 14 December 2026:

| Check | Expected / observed |
|---|---:|
| Frontend homepage | 200 |
| Backend /api/health | 200 |
| /api/auth/csrf from the frontend origin | 200 |
| CORS preflight from the configured frontend | 204 |
| CORS preflight from https://untrusted.example | 403 |
| Unauthenticated GET /api/vault | 401 |
| Legacy account/category/backup endpoints | 410 |

For an interactive browser QA pass, also verify registration, login, logout, page refresh and protected-route redirects; CSRF failure on a state-changing request without the session token; login throttling after repeated failed attempts; user isolation with two synthetic users; no OTP seed in browser API payloads; HTTPS and Secure/HttpOnly session-cookie attributes; and no uncaught browser console errors.

## 7. Responsive and QR checks

1. Repeat login, vault unlock, add-account, search, and settings flows at desktop, tablet, and mobile viewport sizes.
2. Scan a QR containing only the dummy TOTP URI for QA Demo Service and the dummy seed above.
3. Allow camera permission and confirm scanning works. Deny permission and confirm a clear error is shown. Cancel the scanner and confirm the camera is stopped.
4. Repeat basic layout checks in Chrome and Edge. Firefox may be used as an additional compatibility check.

## 8. Current limitations — do not mark these as passing features

- HOTP and Steam code generation are not enabled in the current web release.
- Google OAuth is not configured on the hosted deployment; email/password is the available sign-in path.
- PIN helper code is not an active cryptographic vault lock.
- Password reset is not implemented.
- The native mobile app is a prototype: no signed APK/IPA or physical-device validation has been completed.
- Web and mobile vaults do not sync automatically.
- No independent third-party security audit has been completed.

## 9. Defect report template

For each issue, record the test ID and result (PASS, FAIL, BLOCKED, NOT AVAILABLE, or NOT TESTED); browser/OS and viewport; exact reproduction steps using synthetic data; expected and actual behavior; and sanitized screenshots/console/network errors. Remove all email addresses, cookies, passwords, TOTP seeds, codes, and backup files.