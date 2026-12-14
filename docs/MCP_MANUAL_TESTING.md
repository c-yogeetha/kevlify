# Kevlify MCP manual test workflow

The complete implementation and setup guide is in [mcp-server/README.md](../mcp-server/README.md). This file is a short pass/fail checklist.

## Preconditions

- A dedicated Telegram bot has been created and paired through `npm run pair`.
- `mcp-server/.env` points to a local encrypted `.authpro` export.
- Gemini CLI (or another stdio MCP client) is launched from an interactive terminal.
- No live production 2FA seeds are used during initial testing.

## Test checklist

| ID | Test | Expected result |
|---|---|---|
| MCP-01 | Run `cd mcp-server && npm test` | All MCP tests pass. |
| MCP-02 | Run `npm audit --audit-level=high` | No high/critical dependency vulnerability. |
| MCP-03 | Start the MCP client from an interactive terminal | Hidden vault passphrase prompt appears; passphrase is not echoed. |
| MCP-04 | List available authenticators | Issuer/account labels and TOTP settings appear; no secret or code. |
| MCP-05 | Request one TOTP code | Tool returns pending request ID; Telegram prompt arrives; no code is returned yet. |
| MCP-06 | Tap Deny in Telegram | Request ends denied; no code is returned. |
| MCP-07 | Request again and tap Approve one code | A single current code is returned with its remaining validity time. |
| MCP-08 | Call get_approved_totp_code again with the same request ID | No code; replay is rejected. |
| MCP-09 | Ignore a Telegram request until it expires | Approval is rejected after 90 seconds. |
| MCP-10 | Approve but do not consume within 45 seconds | Approval expires; no code is returned. |
| MCP-11 | Try approval from another Telegram user or a group | Callback is rejected. |
| MCP-12 | Modify a byte in a disposable .authpro copy or enter a wrong vault passphrase | Vault unlock fails closed. |
| MCP-13 | Export a new vault and restart the MCP process | Updated account metadata appears; previous process snapshot is not reused. |
| MCP-14 | Stop the MCP client | Local process exits and in-memory approvals are lost. |

## Result handling

Record each item as PASS, FAIL, BLOCKED or NOT TESTED. The automated suite uses a generated synthetic vault and a mocked Telegram Bot API; it does not consume real account secrets or send messages to your real Telegram bot.

A successful local test does not verify a real Telegram network pairing or a ChatGPT/Gemini provider connection. Those are separate steps described in the README.