# Kevlify MCP — Telegram-approved TOTP access

This is a **local-only MCP server** for the encrypted Kevlify web vault. It lets an MCP-capable AI client request one current TOTP code, but the code is released only after the paired Telegram user approves that exact request.

It does not expose an HTTP listener, connect to the Kevlify backend, or sync accounts automatically. It reads a local encrypted `.authpro` export, decrypts it locally after a hidden terminal passphrase prompt, and keeps the TOTP material in the local process.

## What the AI client can do

| MCP tool | Behavior |
|---|---|
| `list_authenticators` | Returns account IDs, issuer, label, algorithm, digits and period. No seed or code. |
| `request_totp_access` | Sends a Telegram approval prompt for one named account and a stated purpose. Returns a request ID, never a code. |
| `get_approved_totp_code` | Returns one current code only after Telegram approves the matching request. A request cannot be replayed. |

A Telegram message shows the account issuer, account label, stated purpose and expiry. The buttons are **Approve one code** and **Deny**. The code is never sent to Telegram. A different Telegram user, a group chat, a stale button, an expired request, or a replayed approval cannot release a code.

## Approval controls

- Every `get_approved_totp_code` request requires an explicit Telegram approval for the exact request ID.
- Pending requests expire after 90 seconds. An approval is consumable for 45 seconds.
- Each approval is one-time and consumed before TOTP generation.
- The bridge rejects a code when fewer than five seconds remain in its TOTP period; request a fresh approval instead.
- Per-account and global request throttles limit repeated prompts.
- Telegram pairing uses a random five-minute challenge sent to the bot in a private chat. Only that paired Telegram user ID and private chat ID can approve.
- The pairing file is stored locally with mode `0600` in a directory with mode `0700` on POSIX filesystems.
- Audit output contains request IDs, account IDs, decisions and timestamps. It does not log seeds, codes, bot tokens or approval reasons.
- The TOTP data and approval state live only in process memory. Restarting the bridge invalidates pending approvals.

## Requirements

- Node.js 20 or newer.
- A local Kevlify encrypted-vault `.authpro` export and its vault passphrase.
- A dedicated Telegram bot created through [@BotFather](https://t.me/BotFather).
- An interactive local terminal for the hidden vault-passphrase prompt.
- An MCP-capable client. Gemini CLI supports local stdio MCP servers. ChatGPT custom MCP availability is plan/workspace dependent; see the integration notes below.

## 1. Export an encrypted vault backup

1. Open the deployed Kevlify web app: https://kevlify-client-ydg9.onrender.com
2. Sign in and unlock the encrypted vault.
3. Open **Settings** and export the **encrypted vault** as a `.authpro` file.
4. Save it locally. Do not upload it to GitHub, attach it to an issue, or send it to an AI chat.
5. Remember the vault passphrase. This local bridge prompts for it in the terminal each time it starts; it is not stored in `.env`.

The export is a snapshot. If you add, remove or change a TOTP account later, export a fresh `.authpro` file and restart the MCP process. The bridge does not sync with the web app.

## 2. Create a dedicated Telegram bot

1. Open [@BotFather](https://t.me/BotFather) in Telegram.
2. Run `/newbot` and follow its instructions.
3. Copy the bot token into your local password manager. **Never paste it into this repository, an AI chat, or a screenshot.**
4. Use a dedicated bot for Kevlify. Pairing sets its webhook to polling mode; do not reuse a bot that another service depends on.

## 3. Configure the local bridge

From the repository root:

~~~bash
cd mcp-server
npm ci
cp .env.example .env
~~~

Edit `mcp-server/.env` locally:

~~~dotenv
TELEGRAM_BOT_TOKEN=your_bot_token_from_botfather
KEVLIFY_VAULT_BACKUP=/absolute/path/to/your-export.authpro
KEVLIFY_PAIRING_FILE=~/.config/kevlify-mcp/telegram-pairing.json
~~~

Use forward slashes in Windows paths, for example `C:/Users/you/Documents/kevlify.authpro`. Do not add the vault passphrase to this file. The real `.env`, pairing data and `.authpro` files are ignored by Git.

## 4. Pair Telegram once

With `mcp-server` as the working directory:

~~~bash
npm run pair
~~~

The terminal displays a one-time command such as `/pair <challenge>`. Open a **private chat** with your new bot and send the exact command. The challenge expires after five minutes. The bot confirms pairing, and the local identity file is saved with restrictive permissions.

Only this paired Telegram account can approve requests. A group message or a different Telegram account is rejected.

## 5. Run the local tests

~~~bash
npm test
npm audit --audit-level=high
~~~

The tests cover real MCP v2 client/server tool exchanges, interoperability with the browser's actual vault encryption function, wrong-passphrase and tamper rejection, Telegram pairing and identity checks, request denial, expiry, rate limiting, one-use approval and replay rejection.

## 6. Connect Gemini CLI

This is the documented Gemini CLI path, not a claim that the consumer Gemini web or mobile app accepts arbitrary local MCP servers. Install the CLI if it is not already installed:

~~~bash
npm install --global @google/gemini-cli
gemini --version
~~~

Gemini CLI's MCP integration supports local stdio servers. Edit `~/.gemini/settings.json` and merge this entry into its existing JSON (do not delete other settings):

~~~json
{
  "mcpServers": {
    "kevlify-totp": {
      "command": "node",
      "args": ["/absolute/path/to/kevlify/mcp-server/src/cli.js", "stdio"],
      "cwd": "/absolute/path/to/kevlify/mcp-server",
      "timeout": 600000,
      "trust": false
    }
  }
}
~~~

Replace both paths with the actual absolute path to your clone. Keep `trust` set to `false`; it preserves Gemini CLI's own tool-call confirmation rather than bypassing it.

Start Gemini CLI from a normal interactive terminal. The MCP process opens a hidden passphrase prompt through the controlling terminal. Verify connection with:

~~~text
/mcp
~~~

The Kevlify server should appear connected with these tools:
- `list_authenticators`
- `request_totp_access`
- `get_approved_totp_code`

If the current project folder is untrusted, Gemini CLI may require `gemini trust` before it connects a stdio server. Do not mark the server trusted merely to bypass its tool confirmations.

### Run a supervised test

Ask Gemini CLI to list the available Kevlify authenticators. It should see account labels and settings, not secret seeds or codes.

Then ask it to request one code for a test account with a clear reason. The expected sequence is:

1. Gemini calls `request_totp_access`.
2. The MCP server returns `pending` and a request ID; no code is returned.
3. Telegram sends a private approval prompt containing the account and purpose.
4. Tap **Approve one code** in Telegram.
5. Gemini calls `get_approved_totp_code` with that request ID.
6. The MCP server returns one current code and its validity window.
7. Calling the same request ID again returns no code.

Tap **Deny** instead during a separate test. The tool must report denied and must not return a code. Do not test with a production account's secret.

## 7. ChatGPT connection notes

ChatGPT does not directly connect to a local stdio process. OpenAI's documented path for a local/private MCP server is **Secure MCP Tunnel**. ChatGPT custom MCP connections are currently available on ChatGPT Business and Enterprise/Edu workspaces on the web; they are not available on a personal Free account. A Platform tunnel ID, a runtime API key, tunnel permissions, and an eligible ChatGPT workspace are also required. See the official [ChatGPT custom MCP guide](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) and [Secure MCP Tunnel guide](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels).

To configure that route after obtaining the required workspace and Platform permissions:

1. In OpenAI Platform, create a Secure MCP Tunnel and note its `tunnel_id`.
2. Create a runtime API key for `tunnel-client`. Keep it local; do not paste it into chat or commit it.
3. Install the current `tunnel-client` release from the download link in Platform tunnel settings.
4. From an interactive terminal, set the runtime key and configure a local stdio profile:

~~~bash
export CONTROL_PLANE_API_KEY="your_runtime_api_key"
tunnel-client init \
  --sample sample_mcp_stdio_local \
  --profile kevlify-local \
  --tunnel-id "your_tunnel_id" \
  --mcp-command "node /absolute/path/to/kevlify/mcp-server/src/cli.js stdio"
tunnel-client doctor --profile kevlify-local --explain
tunnel-client run --profile kevlify-local
~~~

5. Keep `tunnel-client run` running. In ChatGPT web, open **Plugins → + → Add custom MCP server**, choose **Tunnel** for Connection, select/paste the tunnel ID, configure authentication as applicable, review the risk warning, then create and test the plugin.

The tunnel is not configured by this repository, and no tunnel ID/runtime key was supplied or provisioned during this implementation. Do not expose the TOTP bridge through a public HTTP endpoint. The passphrase prompt still requires an interactive controlling terminal; confirm that behavior with the tunnel client on your machine before relying on the ChatGPT route.

## Security boundary — read before using

**Telegram approval controls whether a code is released; it does not keep that code hidden from the AI provider.** After you approve a request, the returned TOTP code becomes part of that AI client's tool result/conversation context. The AI provider may process it under that provider's own data and retention terms. Telegram receives account metadata and the approval decision, never the code or secret.

Use this only with a provider/account and tool client you trust. For highly sensitive services (financial, work-admin, cloud-root, or recovery accounts), manual code entry is safer than passing the code into a model context. Never approve an unclear request, and do not treat the model's explanation as proof that a login is legitimate.

The bridge decrypts the local backup and holds TOTP material in process memory. JavaScript cannot guarantee zeroization of immutable strings. No real BotFather pairing or provider-hosted MCP connection has been verified as part of the automated test run; those require your local bot token, paired Telegram identity and (for ChatGPT) eligible workspace/tunnel credentials.

## Stop and revoke

1. Exit the AI client or disconnect the MCP server. Its stdio process should close.
2. Remove the Gemini entry with `gemini mcp remove kevlify-totp`, or delete only that entry from `~/.gemini/settings.json`.
3. Revoke/rotate the bot token with BotFather if it may have been exposed.
4. Delete the local pairing file if you no longer want that Telegram identity paired.
5. Securely delete old `.authpro` snapshots when no longer needed.

## Troubleshooting

- **Missing configuration:** check `mcp-server/.env` and the spelling of the two required values.
- **Pair challenge timeout:** run `npm run pair` again and send the newly printed command from the paired private Telegram account.
- **Telegram does not deliver approvals:** verify the bot token, internet connection, and that the bot chat has been started. Check that another webhook-based app is not sharing this bot.
- **Wrong passphrase / backup rejected:** export a fresh encrypted `.authpro` file and verify the vault passphrase. Plaintext legacy JSON backups are rejected.
- **No account list:** verify that the export contains at least one supported TOTP account. HOTP and Steam entries are not exposed.
- **No TTY:** start the MCP client from an interactive terminal; headless services without a controlling terminal cannot unlock the local backup.
- **No code after approval:** the request may have expired, already been consumed, been denied, or have fewer than five seconds remaining in the current TOTP period. Request a new approval.
