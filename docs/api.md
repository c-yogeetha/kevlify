# API documentation — current encrypted-vault contract

Base path: /api. JSON is used for request and response bodies. Authentication is session-cookie based.

## Request security and authentication

GET /api/auth/csrf creates or returns a session-bound CSRF token and persists the session. Keep the returned session cookie and send the token in X-CSRF-Token for every state-changing request (POST, PUT, PATCH, DELETE). The frontend handles this automatically.

- POST /api/auth/register — create an account using email and password.
- POST /api/auth/login — authenticate using email and password.
- GET /api/auth/me — get the current signed-in user.
- POST /api/auth/logout — end the current session.

Login and registration are rate limited. Successful authentication rotates the session ID. A CSRF token is required for state-changing routes.

## Encrypted vault

All routes below require an authenticated session.

GET /api/vault returns {"vault":null} if no encrypted vault exists, or an encrypted envelope if one exists. Responses are marked no-store.

PUT /api/vault accepts a request body containing exactly one property, envelope. The envelope includes the version, vault ID, owner ID, KDF metadata, salt, wrapped data key, IVs, and encrypted vault data. The server validates the envelope shape, owner binding, size limits, KDF settings, and encodings. Plaintext account records or additional request fields are rejected.

Example shape (values are placeholders, not usable key material):

~~~json
{
  "envelope": {
    "version": 1,
    "vaultId": "00000000-0000-4000-8000-000000000000",
    "ownerId": 1,
    "kdf": "PBKDF2-SHA-256",
    "iterations": 600000,
    "salt": "<base64>",
    "wrappedKeyIv": "<base64>",
    "wrappedKey": "<base64>",
    "dataIv": "<base64>",
    "encryptedData": "<base64>"
  }
}
~~~

The server stores and returns the ciphertext envelope; decryption takes place in the user's browser.

GET /api/vault/legacy-status returns aggregate counts for the signed-in user's old plaintext accounts and categories rows. It does not return record content or OTP seeds.

DELETE /api/vault/legacy requires a valid CSRF token and this request body:

~~~json
{
  "confirm": "DELETE_MY_LEGACY_PLAINTEXT_RECORDS"
}
~~~

This permanently deletes the signed-in user's legacy account/category rows. The user-facing Settings flow additionally requires typing DELETE LEGACY. Do not call this until all needed authenticators have been re-enrolled from their issuing services and verified in the encrypted vault.

## Retired legacy routes

The old plaintext APIs have been disabled and return HTTP 410 Gone: /api/accounts, /api/categories, /api/backup/export, and /api/backup/import. Do not build integrations against these routes. They do not accept, return, or migrate OTP seed values.