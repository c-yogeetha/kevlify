# Kevlify — Manual QA Checklist

**Live application:** https://kevlify-client-ydg9.onrender.com  
**Backend health:** https://kevlify-backend-ydg9.onrender.com/api/health  
**Repository:** https://github.com/c-yogeetha/kevlify  
**Branch under test:** `yogeetha`

> **Important security restriction:** This is a demonstration deployment. Use dummy accounts and dummy OTP seeds only. Live OTP seeds are currently stored in the PostgreSQL database without application-level encryption. Never enter a real Google, Microsoft, GitHub, AWS, college, banking, or other production 2FA secret. The encrypted `.authpro` export protects the backup file; it does not encrypt live OTP records in the database.

## Test setup

1. Open the live application URL above. If the first request is slow, wait for the free Render service to wake, then refresh once.
2. Use a test-only email address you control or a unique `example.com` test address, and a test-only password of at least eight characters.
3. Use this dummy Base32 OTP seed for authenticator tests: `JBSWY3DPEHPK3PXP`. It is test data, not a real account secret.
4. Record the browser, device, test ID, result, and any screenshot/error text. Do not include passwords or OTP seeds in screenshots, issue reports, or public comments.
5. After testing, delete the test authenticator entries. You may keep one test login account for repeated checks, or register a fresh one per session.

Suggested result labels: **PASS**, **FAIL**, **BLOCKED**, **NOT AVAILABLE**, **NOT TESTED**.

---

## 1. Availability, routing and public pages

- [ ] **AV-01 — Homepage loads:** Open `/`. The page should render without a blank screen, broken layout, or uncaught error.
- [ ] **AV-02 — About page:** Open `/about` from the header and directly by URL. Content and images should load.
- [ ] **AV-03 — Contact page:** Open `/contact`. Developer profile, contact links, and images should render.
- [ ] **AV-04 — Login page:** Open `/login`. Email/password form should be visible.
- [ ] **AV-05 — Register page:** Open `/register`. Email, password, and confirm-password fields should be visible.
- [ ] **AV-06 — Unknown route:** Open a made-up path, such as `/this-page-does-not-exist`. It should redirect to the homepage.
- [ ] **AV-07 — Direct page refresh:** Refresh `/`, `/about`, `/contact`, `/login`, and (while logged in) `/app` and `/settings`. The SPA route should continue to load rather than showing a hosting 404.
- [ ] **AV-08 — Navigation links:** Test the header, footer, logo/home link, GitHub link, and all page transitions. Each should go to the correct destination.
- [ ] **AV-09 — Broken assets:** Check the logo, service icons, illustrations, and Contact-page photo. Note any broken image or incorrect fallback.
- [ ] **AV-10 — Initial wake-up:** After the backend has been idle, open the app and attempt a normal login. Record startup delay, timeout, or failed first request. Retry once before treating a free-tier cold start as a persistent failure.

## 2. Registration

Use a fresh test email for the valid-registration case.

- [ ] **REG-01 — Valid registration:** Enter a valid email, matching password (8+ characters), and confirmation. Submit. The account should be created and the app should navigate to `/app`.
- [ ] **REG-02 — Settings identity:** Open the user menu → Settings. The test email and `USER` role should be displayed.
- [ ] **REG-03 — Password mismatch:** Enter different password and confirmation values. Registration should be blocked with a mismatch error.
- [ ] **REG-04 — Password shorter than eight characters:** Submit a matching short password. It should be rejected with the minimum-length message.
- [ ] **REG-05 — Empty email:** Submit without an email. The form/API should reject it; no account should be created.
- [ ] **REG-06 — Invalid email format:** Try a value such as `not-an-email`. It should be rejected by validation.
- [ ] **REG-07 — Empty password:** Submit with the password fields empty. It should be rejected; no account should be created.
- [ ] **REG-08 — Duplicate email:** Log out and try to register again with the same email. It should show an already-registered error and not create a second user.
- [ ] **REG-09 — Email normalization:** Try registering with a case variation of an already-used test email. Confirm whether it is treated as the same address; record unexpected duplicates.
- [ ] **REG-10 — Double submit:** Click Create Account repeatedly while the request is processing. It should not create multiple accounts or leave the UI permanently loading.

## 3. Login, session and route protection

- [ ] **AUTH-01 — Valid login:** Log in with the registered test email/password. It should navigate to `/app`.
- [ ] **AUTH-02 — Wrong password:** Use a valid test email with the wrong password. It should remain on `/login` and show an error.
- [ ] **AUTH-03 — Unknown email:** Try an unregistered test email. It should show a generic invalid-credentials error.
- [ ] **AUTH-04 — Empty fields:** Submit with email/password missing. The server should reject the request without logging in.
- [ ] **AUTH-05 — Refresh while logged in:** Refresh `/app`. The session should be restored and the account list should load.
- [ ] **AUTH-06 — Direct protected URL while logged out:** In a private/incognito window, open `/app` and `/settings`. Both should redirect to `/login`.
- [ ] **AUTH-07 — Logout:** User menu → Logout. It should return to the homepage and show Login/Register navigation.
- [ ] **AUTH-08 — Protected route after logout:** After logout, manually open `/app` and `/settings`. Both should redirect to login.
- [ ] **AUTH-09 — Browser Back after logout:** Press Back after logout. Protected content should not become usable without a valid session.
- [ ] **AUTH-10 — Multiple tabs:** Log in in two tabs, log out in one, then make a protected request in the other. Record whether the second tab correctly loses access after its next auth check/request.
- [ ] **AUTH-11 — Session expiry/restart:** Leave a session idle and revisit it later. Record whether the 24-hour session expiry and service restart behavior are handled correctly.
- [ ] **AUTH-12 — Google sign-in visibility:** The deployed site does not currently have Google OAuth client IDs configured. A Google sign-in button is therefore not expected. Mark this **NOT AVAILABLE**, not a failed email/password test.

## 4. Authenticator account management

Use only the dummy seed from Test Setup.

- [ ] **OTP-01 — Open authenticator:** After login, open `/app`. The Your Accounts heading and empty state should display for a new user.
- [ ] **OTP-02 — Open Add Account modal:** Click + Add Account. The form should open and close using its close/cancel control.
- [ ] **OTP-03 — Add a valid TOTP entry:** Use issuer `QA Demo Service`, username `qa@example.com`, and the dummy seed. Submit. The account should appear in the list.
- [ ] **OTP-04 — Required issuer:** Leave Service Name blank and submit. The form should show an error and not create an account.
- [ ] **OTP-05 — Required secret:** Leave Secret Key blank and submit. The form should show an error and not create an account.
- [ ] **OTP-06 — Invalid Base32 secret:** Enter a deliberately malformed dummy value. Record whether a useful validation message appears or the account is saved with an `ERROR` code. Delete the malformed test entry afterwards.
- [ ] **OTP-07 — Optional username:** Add an entry without a username. It should still save and display without a username line.
- [ ] **OTP-08 — TOTP code format:** A valid TOTP entry should show the configured number of digits (default six), grouped visually as `XXX XXX`.
- [ ] **OTP-09 — TOTP refresh:** Wait across a 30-second period boundary. The code should refresh according to its period; the progress bar should count down and restart.
- [ ] **OTP-10 — Copy code:** Click the account card/code. The six-digit code without the display space should be copied, and the copied confirmation should appear. Test with clipboard permission enabled.
- [ ] **OTP-11 — Account menu:** Open the vertical-dot menu. Edit and Delete options should appear. Click outside and confirm the menu closes.
- [ ] **OTP-12 — Edit issuer:** Edit the account name and save. The new issuer should appear and remain after refresh.
- [ ] **OTP-13 — Edit username:** Add or change the username. It should display and persist after refresh.
- [ ] **OTP-14 — Assign category while editing:** Choose an existing category in the edit form and save. The account should be counted under that category.
- [ ] **OTP-15 — Cancel edit:** Open Edit, change a field, then close without saving. The original values should remain.
- [ ] **OTP-16 — Delete cancellation:** Select Delete and cancel the confirmation. The account should remain.
- [ ] **OTP-17 — Delete confirmation:** Select Delete and accept the confirmation. The account should disappear; refresh and confirm it remains deleted.
- [ ] **OTP-18 — Persistence:** Add a dummy account, refresh the page, log out/in, and confirm it still appears.
- [ ] **OTP-19 — User isolation:** Create a second test user. Its account list should not show the first user's accounts. Do not use real credentials for this test.
- [ ] **OTP-20 — Advanced TOTP options:** Add dummy entries using SHA-1, SHA-256, and SHA-512; try six, seven, and eight digits; and try valid periods (the form allows 10–120 seconds). Record which settings generate valid codes.
- [ ] **OTP-21 — Account display icon:** Try a known issuer name and an unknown issuer. A suitable service icon should load when available; otherwise the Kevlify fallback icon should appear.
- [ ] **OTP-22 — Keyboard interaction:** Tab to an account card and press Enter. Confirm copying works. Check focus visibility and whether Space behaves consistently.

**Known feature gap to check, not assume working:** The Add Account form offers TOTP, HOTP, and Steam types, but the current account-card implementation generates a TOTP code for every account type. HOTP counter advancement and Steam-specific formatting are not implemented in that component. Test those options with dummy data and record the actual behavior as a defect/unsupported feature rather than using them for real accounts.

**Not currently exposed in the account UI:** Changing an existing account's secret/algorithm/digits/period, reordering accounts, and editing/deleting accounts through a dedicated category-management screen. The current Edit Account form only exposes issuer, username, and category.

## 5. Search and categories

- [ ] **CAT-01 — Add category:** Click the + beside Categories, enter `QA Work`, and submit. It should appear in the sidebar with a count.
- [ ] **CAT-02 — Empty category name:** Submit an empty category name. It should be rejected.
- [ ] **CAT-03 — Whitespace-only category:** Enter spaces only. It should be rejected and should not create a blank category.
- [ ] **CAT-04 — Duplicate category:** Add `QA Work` again. It should show a duplicate-category error and leave only one category.
- [ ] **CAT-05 — Category assignment:** Create a dummy account and assign it to `QA Work`. The category count should increase.
- [ ] **CAT-06 — Filter category:** Select `QA Work`. Only accounts assigned to it should display.
- [ ] **CAT-07 — All filter:** Select All. Accounts from every category and uncategorized accounts should display.
- [ ] **CAT-08 — Delete category behavior:** There is no category Delete control in the current UI. Do not try to infer that this action is available. The API has a delete route; UI deletion is **NOT AVAILABLE**.
- [ ] **CAT-09 — Rename category behavior:** There is no category Rename control in the current UI. The API has an update route; UI renaming is **NOT AVAILABLE**.
- [ ] **CAT-10 — Search issuer:** Search using a full and partial issuer name. Matching accounts should remain visible.
- [ ] **CAT-11 — Search username:** Search using a full and partial username/email. Matching accounts should remain visible.
- [ ] **CAT-12 — Search case-insensitivity:** Repeat issuer/username searches with different letter casing. Results should be the same.
- [ ] **CAT-13 — No search result:** Enter a random non-matching term. The empty state should appear; clear the search and verify accounts return.
- [ ] **CAT-14 — Search plus category filter:** Apply a category and a search term together. Both filters should be respected.

## 6. QR scanning

Camera tests require HTTPS, a working camera, and browser camera permission. Use a QR code containing only the dummy seed.

Example dummy TOTP URI to turn into a QR code using a trusted/local QR generator:

```text
otpauth://totp/QA%20Demo:qa%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=QA%20Demo&algorithm=SHA1&digits=6&period=30
```

- [ ] **QR-01 — Open scanner:** Click Scan QR. The scanner modal should open and request camera access.
- [ ] **QR-02 — Allow camera:** Grant permission. The live camera preview should start.
- [ ] **QR-03 — Valid TOTP QR:** Scan the example URI above. The scanner should close and create a QA Demo entry with the correct issuer/username and TOTP parameters.
- [ ] **QR-04 — Deny camera:** Deny camera permission. A clear permission-denied message should appear.
- [ ] **QR-05 — Retry after permission:** Allow camera from browser site settings, then use Try Again. The camera should start.
- [ ] **QR-06 — Cancel scanner:** Close using Cancel while scanning. The modal should close and the camera indicator should turn off.
- [ ] **QR-07 — Reopen scanner:** Open scanner, cancel, and open it again. The second launch should work; camera should not remain stuck from the first session.
- [ ] **QR-08 — Camera unavailable:** Test in a browser/device without a camera. A readable error should appear rather than a frozen modal.
- [ ] **QR-09 — HOTP QR:** Scan a dummy `otpauth://hotp/...` QR. Record whether it imports the type and counter correctly; HOTP generation is a known implementation gap.
- [ ] **QR-10 — SHA-256 / SHA-512 / custom digits:** Scan dummy URIs using these parameters. Confirm the imported settings are reflected in generated codes.
- [ ] **QR-11 — Malformed QR contents:** Scan a QR containing ordinary text or a non-`otpauth:` URL. It should not create an account. Record whether the UI explains the rejection.
- [ ] **QR-12 — Camera cleanup:** After a successful scan or cancel, check that the camera indicator is off and the camera is no longer active.

## 7. Settings, theme and backups

- [ ] **SET-01 — Settings profile:** Confirm the signed-in email and role are correct.
- [ ] **SET-02 — Light theme:** Select Light. Verify the page updates immediately.
- [ ] **SET-03 — Dark theme:** Select Dark. Verify the page updates immediately.
- [ ] **SET-04 — System theme:** Select System. Verify the app follows the operating system's light/dark preference.
- [ ] **SET-05 — Theme persistence:** Refresh and navigate between pages. The chosen theme should persist.
- [ ] **SET-06 — Backup warning:** Confirm Settings clearly states that live OTP seeds are not encrypted in the database. This warning is intentional and must remain visible.
- [ ] **SET-07 — Encrypted export modal:** Click Export Encrypted (.authpro). The Encrypt Backup dialog and warning about the backup password should appear.
- [ ] **SET-08 — Export password empty:** Submit without a password. The operation should be blocked.
- [ ] **SET-09 — Export password too short:** Try fewer than eight characters. Export should be blocked.
- [ ] **SET-10 — Export password mismatch:** Enter different password and confirmation values. Export should be blocked with a mismatch error.
- [ ] **SET-11 — Successful encrypted export:** Use a test-only backup password of at least eight characters and confirm it. A `.authpro` file should download.
- [ ] **SET-12 — Encrypted export contents:** Open the downloaded file in a text editor. It should contain encrypted payload/metadata, not readable account names or the dummy seed. Do not upload/share the file.
- [ ] **SET-13 — Encrypted import with correct password:** Import the `.authpro` file into the same or a fresh test user and enter the exact backup password. The import should succeed.
- [ ] **SET-14 — Encrypted import with wrong password:** Try an incorrect password. Import should fail with an error and should not add partial accounts.
- [ ] **SET-15 — Cancel encrypted import:** Select a backup file, open the password modal, and cancel. No accounts should be imported.
- [ ] **SET-16 — Corrupt encrypted file:** Try a malformed `.authpro` JSON file. The app should show an error instead of crashing.
- [ ] **SET-17 — Legacy JSON export:** Click Export Legacy (.json). A JSON file should download and a success message should appear.
- [ ] **SET-18 — Legacy JSON sensitivity:** The legacy JSON export is unencrypted and can contain the raw OTP seed. Use dummy data only; delete the test file after checking it.
- [ ] **SET-19 — Legacy JSON import:** Import a valid test JSON backup. The app should report success and the imported account(s) should appear after refresh.
- [ ] **SET-20 — Invalid legacy JSON:** Import malformed JSON or a JSON object without an `authenticators` array. It should show an error and not crash.
- [ ] **SET-21 — Merge import:** Import a backup and choose Cancel at the “Replace existing accounts?” prompt (Cancel means merge). Existing accounts should remain and imported accounts should be added.
- [ ] **SET-22 — Replace import:** Import a backup and choose OK at the replacement prompt. Existing accounts/categories for the signed-in test user should be replaced by the backup contents.
- [ ] **SET-23 — Cross-user backup isolation:** Export from one test user and import into another test user. Confirm that only the importing user's data changes. Keep all data synthetic.

**Backup password reminder:** The password for `.authpro` is a separate password chosen at export time. It is not automatically your Kevlify login password.

## 8. Responsive layout and usability

Repeat the core flows in a desktop browser and a mobile browser (or device emulation).

- [ ] **UI-01 — Desktop layout:** At a wide viewport, header, account list, category sidebar, dialogs, and settings should fit without horizontal overflow.
- [ ] **UI-02 — Tablet layout:** At a medium viewport, controls should wrap/reflow without overlap.
- [ ] **UI-03 — Mobile navigation:** Open/close the hamburger navigation. Links should remain tappable and the menu should close after navigation.
- [ ] **UI-04 — Mobile registration/login:** Inputs and buttons should fit the viewport; keyboard should not hide the submit button.
- [ ] **UI-05 — Mobile authenticator:** Account cards, search, Add Account, Scan QR, and category controls should be usable without horizontal scrolling.
- [ ] **UI-06 — Mobile modals:** Add/Edit Account, Add Category, QR Scanner, and backup dialogs should fit the screen and allow scrolling where needed.
- [ ] **UI-07 — Long text:** Test long issuer names, usernames, and category names. Text should wrap or truncate without covering action buttons.
- [ ] **UI-08 — Keyboard navigation:** Navigate public pages, forms, menus, and dialogs using Tab/Shift+Tab/Enter/Escape. Focus should remain visible and controls should be reachable.
- [ ] **UI-09 — Browser compatibility:** Repeat login, add account, TOTP, copy, and theme checks in Edge and Chrome. Test Firefox if available.
- [ ] **UI-10 — Images and animations:** Confirm scroll-reveal content becomes visible and no section remains hidden after scrolling.

## 9. Error handling and service behavior

- [ ] **ERR-01 — API health:** Open the backend health URL. Expected JSON: `{"status":"ok"}`.
- [ ] **ERR-02 — Unauthenticated API:** While logged out, protected account/category/backup routes should reject requests.
- [ ] **ERR-03 — Expired session:** Use a stale/expired session if available. The app should return to login rather than display private data.
- [ ] **ERR-04 — Temporary network interruption:** Briefly disable the network during a harmless page load. The UI should not crash; restore the network and retry.
- [ ] **ERR-05 — API unavailable:** If the backend is temporarily unavailable, record the error and recovery behavior. Do not repeatedly spam refreshes on the free service.
- [ ] **ERR-06 — Database persistence:** Add a dummy category/account, log out and back in, and verify it persists. Do not test by deleting production data.
- [ ] **ERR-07 — Browser console:** Open DevTools Console and note uncaught errors, failed network requests, CORS errors, and missing assets. Redact all credentials, cookies, and OTP values before sharing.
- [ ] **ERR-08 — Network panel:** Confirm UI actions call the expected API routes and return successful status codes. Do not copy/share request payloads containing OTP seeds.

## 10. Security and access-control checks

These checks are limited to safe verification using dummy data. Do not attempt destructive penetration tests against the public service.

- [ ] **SEC-01 — Transport:** Confirm the frontend and backend use HTTPS.
- [ ] **SEC-02 — Session cookie:** In browser DevTools, inspect the session cookie attributes. It should be Secure and HttpOnly in production; do not copy the cookie value.
- [ ] **SEC-03 — Route protection:** Confirm logged-out users cannot open `/app` or `/settings`.
- [ ] **SEC-04 — User data isolation:** Use two synthetic users. One user must not see the other user's authenticator accounts/categories.
- [ ] **SEC-05 — Admin API restriction:** A normal `USER` session should receive 403 from the admin users endpoint. There is no admin-management UI for normal users.
- [ ] **SEC-06 — HTML escaping:** Use harmless text such as `<b>QA</b>` as an issuer/category label. It should render as text, not execute as HTML.
- [ ] **SEC-07 — No real secrets:** Verify that every account used in this QA session is synthetic and delete the dummy authenticator entries after testing.
- [ ] **SEC-08 — Security disclosure:** Confirm Home, About, Settings, README, and `docs/security.md` accurately state that live OTP seeds are not encrypted at application level.

---

## Features not currently available or not verified as working

These are known gaps from the current source, not instructions to spend time searching for hidden controls:

1. **Live OTP vault encryption:** Not implemented. Live OTP seed values are stored in the database without application-level encryption. Do not use real OTP seeds.
2. **HOTP and Steam generation:** The account UI offers these types, but the account card currently uses the TOTP generator. Treat these as unsupported until corrected and independently tested.
3. **Google sign-in:** Code exists, but the current Render deployment has no Google OAuth client configuration. Email/password is the configured login path.
4. **PIN lock:** PIN-related context and helper code exist, but the current app route tree does not wire a PIN-lock screen/provider into the active UI. Do not assume PIN protection is active.
5. **Category rename/delete UI:** API routes exist, but the current Authenticator page exposes category creation/filtering only.
6. **Account secret editing/reordering:** The current Edit Account form exposes issuer, username, and category only. It does not expose secret/algorithm/digits/period changes or account reordering.
7. **Password reset:** No password-reset flow is exposed in the current pages.

## Defect report template

For each failure, record:

- **Test ID:**
- **Result:** PASS / FAIL / BLOCKED / NOT AVAILABLE
- **Browser + version / device:**
- **Exact steps:**
- **Expected result:**
- **Actual result:**
- **Screenshot or short screen recording:** redact email if personal, and never show passwords, cookies, or OTP seeds.
- **Approximate time (IST):**
- **Does it reproduce after a refresh?**

Do not include real credentials, production OTP seeds, session cookies, backup passwords, or unencrypted backup files in bug reports.
