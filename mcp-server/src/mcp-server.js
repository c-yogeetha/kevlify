import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

function textResult(value, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(value) }],
    structuredContent: value,
    ...(isError ? { isError: true } : {}),
  };
}

export function createKevlifyMcpServer({ accounts, broker }) {
  const server = new McpServer({
    name: 'kevlify-totp-telegram-approval',
    version: '1.0.0',
  });

  server.registerTool('list_authenticators', {
    title: 'List available TOTP authenticators',
    description: 'List TOTP account labels and settings only. Never returns OTP seeds or current codes.',
    inputSchema: z.object({}),
    outputSchema: z.object({
      accounts: z.array(z.object({
        account_id: z.string(),
        issuer: z.string(),
        account: z.string(),
        algorithm: z.string(),
        digits: z.number(),
        period: z.number(),
      })),
    }),
  }, async () => {
    const result = {
      accounts: accounts.map(({ id, issuer, username, algorithm, digits, period }) => ({
        account_id: id, issuer, account: username, algorithm, digits, period,
      })),
    };
    return textResult(result);
  });

  server.registerTool('request_totp_access', {
    title: 'Request one-time TOTP access',
    description: 'Ask the paired owner to approve one current TOTP code in their private Telegram chat. This call never returns a code; it returns a request ID that must be checked after Telegram approval.',
    inputSchema: z.object({
      account_id: z.string().min(1).max(128),
      purpose: z.string().min(3).max(160),
    }).strict(),
  }, async ({ account_id, purpose }) => {
    try {
      return textResult(await broker.requestCode({ accountId: account_id, purpose }));
    } catch (error) {
      return textResult({ status: 'rejected', reason: error.message }, true);
    }
  });

  server.registerTool('get_approved_totp_code', {
    title: 'Get a Telegram-approved one-time TOTP code',
    description: 'Check a request and return one current TOTP code only if the owner approved that exact request in Telegram. The approval and code are single-use and expire quickly. Without approval, this tool never returns a code.',
    inputSchema: z.object({ request_id: z.string().uuid() }).strict(),
  }, async ({ request_id }) => {
    try {
      return textResult(broker.consumeApprovedCode(request_id));
    } catch (error) {
      return textResult({ status: 'rejected', reason: error.message }, true);
    }
  });

  return server;
}
