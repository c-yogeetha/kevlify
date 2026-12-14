import crypto from 'node:crypto';

const REQUEST_TTL_MS = 90_000;
const APPROVAL_USE_TTL_MS = 45_000;
const ACCOUNT_WINDOW_MS = 5 * 60_000;
const MAX_REQUESTS_PER_ACCOUNT = 3;
const MAX_PENDING_REQUESTS = 4;
const MAX_GLOBAL_REQUESTS_PER_MINUTE = 8;

function safeText(value, maximum = 120) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximum);
}

export class ApprovalBroker {
  constructor({ accounts, telegram, now = () => Date.now(), audit = () => {} }) {
    this.accounts = accounts;
    this.telegram = telegram;
    this.now = now;
    this.audit = audit;
    this.requests = new Map();
    this.accountHistory = new Map();
    this.globalHistory = [];
  }

  prune() {
    const now = this.now();
    for (const [id, request] of this.requests) {
      const end = request.status === 'approved'
        ? request.approvedUntil
        : request.expiresAt;
      if (request.status === 'consumed' || now >= end) {
        this.requests.delete(id);
      }
    }
    this.globalHistory = this.globalHistory.filter((time) => now - time < 60_000);
    for (const [accountId, times] of this.accountHistory) {
      const fresh = times.filter((time) => now - time < ACCOUNT_WINDOW_MS);
      if (fresh.length) this.accountHistory.set(accountId, fresh);
      else this.accountHistory.delete(accountId);
    }
  }

  getAccount(accountId) {
    return this.accounts.find((account) => account.id === accountId);
  }

  async requestCode({ accountId, purpose }) {
    this.prune();
    const account = this.getAccount(accountId);
    if (!account) throw new Error('Unknown authenticator account ID.');
    if (this.requests.size >= MAX_PENDING_REQUESTS) {
      throw new Error('There are already several active approval requests. Resolve one before requesting another.');
    }

    const accountHistory = this.accountHistory.get(accountId) || [];
    if (accountHistory.length >= MAX_REQUESTS_PER_ACCOUNT ||
        this.globalHistory.length >= MAX_GLOBAL_REQUESTS_PER_MINUTE) {
      throw new Error('Too many 2FA access requests. Wait before trying again.');
    }

    const requestId = crypto.randomUUID();
    const createdAt = this.now();
    const request = {
      id: requestId,
      accountId,
      account,
      purpose: safeText(purpose, 160) || '2FA sign-in',
      status: 'pending',
      createdAt,
      expiresAt: createdAt + REQUEST_TTL_MS,
      approvedUntil: null,
    };
    this.requests.set(requestId, request);
    this.accountHistory.set(accountId, [...accountHistory, createdAt]);
    this.globalHistory.push(createdAt);

    try {
      await this.telegram.sendApproval({
        requestId,
        issuer: safeText(account.issuer, 100),
        username: safeText(account.username, 100),
        purpose: request.purpose,
        expiresAt: request.expiresAt,
      });
    } catch {
      this.requests.delete(requestId);
      throw new Error('Telegram could not deliver the approval request. No code was generated.');
    }

    this.audit({ requestId, accountId, decision: 'requested', timestamp: new Date(createdAt).toISOString() });
    return { requestId, status: 'pending', expiresAt: new Date(request.expiresAt).toISOString() };
  }

  decide(requestId, decision) {
    this.prune();
    const request = this.requests.get(requestId);
    if (!request || request.status !== 'pending' || !['approved', 'denied'].includes(decision)) {
      return false;
    }
    if (this.now() >= request.expiresAt) {
      this.requests.delete(requestId);
      this.audit({ requestId, accountId: request.accountId, decision: 'expired', timestamp: new Date(this.now()).toISOString() });
      return false;
    }

    request.status = decision;
    if (decision === 'approved') request.approvedUntil = this.now() + APPROVAL_USE_TTL_MS;
    this.audit({ requestId, accountId: request.accountId, decision, timestamp: new Date(this.now()).toISOString() });
    return true;
  }

  checkRequest(requestId) {
    this.prune();
    const request = this.requests.get(requestId);
    if (!request) return { status: 'expired_or_unknown' };
    return {
      status: request.status,
      account: request.status === 'pending' ? request.account.issuer : undefined,
      expiresAt: new Date(request.status === 'approved' ? request.approvedUntil : request.expiresAt).toISOString(),
    };
  }

  consumeApprovedCode(requestId) {
    this.prune();
    const request = this.requests.get(requestId);
    if (!request) return { status: 'expired_or_unknown' };
    if (request.status === 'pending') {
      return { status: 'pending', expiresAt: new Date(request.expiresAt).toISOString() };
    }
    if (request.status === 'denied') {
      this.requests.delete(requestId);
      return { status: 'denied' };
    }
    if (request.status !== 'approved') return { status: 'expired_or_unknown' };
    if (this.now() >= request.approvedUntil) {
      this.requests.delete(requestId);
      return { status: 'expired_or_unknown' };
    }

    // Consume before code generation so concurrent/replayed calls cannot reuse approval.
    this.requests.delete(requestId);
    const nowMs = this.now();
    const nowSeconds = nowMs / 1000;
    const validForMs = (request.account.period - (nowSeconds % request.account.period)) * 1000;
    if (validForMs < 5_000) {
      return { status: 'code_window_too_short', retry: 'Request a fresh approval.' };
    }
    const code = request.account.totp.generate();
    return {
      status: 'approved',
      account: request.account.issuer,
      code,
      validForSeconds: Math.floor(validForMs / 1000),
      validUntil: new Date(nowMs + validForMs).toISOString(),
    };
  }
}
