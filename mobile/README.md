# Kevlify Mobile — local vault prototype

This is a native Android/iOS application built with Expo and React Native. It is intentionally **offline-only** in this first implementation: it does not call the Kevlify website or backend and has no cloud-sync feature.

## What is implemented

- TOTP QR scanning with the device rear camera.
- Review screen before a scanned account is added.
- Manual TOTP seed entry.
- Local TOTP generation for SHA-1, SHA-256, and SHA-512; 6, 7, or 8 digits.
- AES-256-GCM encryption of the entire local vault before writing it to SQLite.
- A randomly generated 256-bit vault key held in Expo SecureStore with device authentication required.
- Automatic in-memory lock when the app leaves the foreground.
- Screen-capture prevention requested while the vault is unlocked.
- Encrypted backup export and restore using a separate 14+ character backup passphrase, PBKDF2-HMAC-SHA-256 (600,000 iterations), and AES-256-GCM.
- No analytics, telemetry, remote API, or third-party authentication service in the mobile app.

## Security boundaries and limitations

This is a prototype, not a security certification or release-ready authenticator.

- The vault key is held in application memory while unlocked because TOTP must be generated locally. A compromised device or malicious code executing inside the app can access the unlocked vault.
- SecureStore relies on Android Keystore-backed encrypted storage and iOS Keychain. It is not a substitute for a device passcode, OS updates, malware protection, or an independently reviewed app binary.
- The SQLite database stores ciphertext only; metadata such as row count and update time can still be observed by someone with filesystem access.
- There is no automatic cloud sync, account login, or web/mobile synchronization. Users must create and store encrypted backup files themselves; the backup passphrase must be stored separately from the file.
- The app requires enrolled biometric authentication for vault creation and unlock. Test on a physical device using a development/release build; Expo Go is not sufficient to verify biometric-protected SecureStore behavior.
- Encrypted backups can be restored on a new device by selecting the backup while the vault is locked.
- The current implementation intentionally imports TOTP only. It rejects HOTP and Steam entries instead of incorrectly generating TOTP codes for them.
- Before using production OTP seeds, complete physical-device restore/unlock tests, signed build validation, secure key-replacement failure testing, and an independent security review.

## Run locally

```bash
cd mobile
npm install
npm run typecheck
npm test
npx expo start
```

A native development build is required to validate SecureStore's biometric behavior. Build Android and iOS separately with the configured Expo development/release workflow.

## Local storage model

- SQLite: AES-GCM ciphertext, IV, schema version, update timestamp.
- SecureStore: random 32-byte vault key with device authentication required.
- AES-256-GCM: a fresh 12-byte nonce is generated for each vault write. The application uses authenticated additional data to bind ciphertext to the local vault format version.
- Secrets are decrypted only into memory after device authentication and are cleared from React state when the app is backgrounded.
