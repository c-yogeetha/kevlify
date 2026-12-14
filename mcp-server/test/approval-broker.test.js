import test from 'node:test';
import assert from 'node:assert/strict';
import { ApprovalBroker } from '../src/approval-broker.js';

function createHarness() {
  let now = 1_800_000_000_000;
  const calls = [];
  const account = {
    id: 'account-test-01',
    issuer: 'Mail',
    username: 'person@example.test',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    totp: { generate: () => '123456' },
  };
  const telegram = {
    async sendApproval(request) { calls.push(request); },
  };
  const audit = [];
  const broker = new ApprovalBroker({
    accounts: [account],
    telegram,
    now: () => now,
    audit: (event) => audit.push(event),
  });
  return {
    broker, calls, audit, account,
    advance: (ms) => { now += ms; },
  };
}

test('no code is returned until Telegram approves the exact request', async () => {
  const h = createHarness();
  const request = await h.broker.requestCode({ accountId: h.account.id, purpose: 'Sign in to the mail dashboard' });
  assert.equal(request.status, 'pending');
  assert.equal(h.calls.length, 1);
  assert.equal(h.broker.consumeApprovedCode(request.requestId).status, 'pending');

  assert.equal(h.broker.decide(request.requestId, 'approved'), true);
  const granted = h.broker.consumeApprovedCode(request.requestId);
  assert.equal(granted.status, 'approved');
  assert.equal(granted.code, '123456');
  assert.equal(granted.validForSeconds > 0, true);
  assert.deepEqual(h.broker.consumeApprovedCode(request.requestId), { status: 'expired_or_unknown' });
  assert.equal(h.audit.some((event) => Object.hasOwn(event, 'code')), false);
});

test('denial is terminal and never returns a TOTP code', async () => {
  const h = createHarness();
  const request = await h.broker.requestCode({ accountId: h.account.id, purpose: 'Approve login' });
  assert.equal(h.broker.decide(request.requestId, 'denied'), true);
  assert.deepEqual(h.broker.consumeApprovedCode(request.requestId), { status: 'denied' });
});

test('expired and replayed approvals fail closed', async () => {
  const h = createHarness();
  const request = await h.broker.requestCode({ accountId: h.account.id, purpose: 'Approve sign in' });
  h.advance(90_001);
  assert.equal(h.broker.decide(request.requestId, 'approved'), false);
  assert.deepEqual(h.broker.consumeApprovedCode(request.requestId), { status: 'expired_or_unknown' });
});

test('an approval expires quickly if the AI client does not consume it', async () => {
  const h = createHarness();
  const request = await h.broker.requestCode({ accountId: h.account.id, purpose: 'Approve login' });
  assert.equal(h.broker.decide(request.requestId, 'approved'), true);
  h.advance(45_001);
  assert.deepEqual(h.broker.consumeApprovedCode(request.requestId), { status: 'expired_or_unknown' });
});

test('unknown accounts are rejected without sending a Telegram message', async () => {
  const h = createHarness();
  await assert.rejects(
    h.broker.requestCode({ accountId: 'not-an-account', purpose: 'test' }),
    /Unknown authenticator/,
  );
  assert.equal(h.calls.length, 0);
});

test('per-account request rate limit blocks repeated Telegram prompts', async () => {
  const h = createHarness();
  for (let i = 0; i < 3; i += 1) {
    await h.broker.requestCode({ accountId: h.account.id, purpose: 'Testing approval rate limit' });
  }
  await assert.rejects(
    h.broker.requestCode({ accountId: h.account.id, purpose: 'One more request' }),
    /Too many/,
  );
  assert.equal(h.calls.length, 3);
});

test('Telegram delivery failure does not leave an approvable request', async () => {
  const h = createHarness();
  h.broker.telegram.sendApproval = async () => { throw new Error('network unavailable'); };
  await assert.rejects(
    h.broker.requestCode({ accountId: h.account.id, purpose: 'Approval message failure test' }),
    /Telegram could not deliver/,
  );
});
