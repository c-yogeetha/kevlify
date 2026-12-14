const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const databasePath = '/tmp/kevlify-security-api-tests.sqlite';
try { fs.unlinkSync(databasePath); } catch {}

process.env.NODE_ENV = 'development';
process.env.DATABASE_PATH = databasePath;
process.env.SESSION_SECRET = 'unit-test-only-session-secret-change-me';
delete process.env.DATABASE_URL;
delete process.env.CORS_ORIGINS;

const { app } = require('../server');
const { initDatabase, prepare } = require('../db/database');
const request = require('supertest');

let userA;
let userB;
let agentA;
let agentB;

function makeEnvelope() {
    return {
        version: 1,
        vaultId: '123e4567-e89b-42d3-a456-426614174000',
        ownerId: userA.id,
        kdf: 'PBKDF2-SHA-256',
        iterations: 600000,
        salt: Buffer.alloc(16, 1).toString('base64'),
        wrappedKeyIv: Buffer.alloc(12, 2).toString('base64'),
        wrappedKey: Buffer.alloc(48, 3).toString('base64'),
        dataIv: Buffer.alloc(12, 4).toString('base64'),
        encryptedData: Buffer.alloc(64, 5).toString('base64'),
    };
}

async function csrf(agent) {
    const response = await agent.get('/api/auth/csrf').expect(200);
    assert.equal(typeof response.body.csrfToken, 'string');
    return { token: response.body.csrfToken, cookie: response.headers['set-cookie']?.find((value) => value.startsWith('kevlify.sid.v2=')) };
}

async function register(agent, email) {
    const before = await csrf(agent);
    assert.ok(before.cookie, 'anonymous session cookie must be issued before registration');
    const response = await agent
        .post('/api/auth/register')
        .set('X-CSRF-Token', before.token)
        .send({ email, password: 'Local-test-password-2026!' })
        .expect(201);
    assert.ok(response.body.user);
    const afterCookie = response.headers['set-cookie']?.find((value) => value.startsWith('kevlify.sid.v2='));
    assert.ok(afterCookie, 'a new authenticated session cookie must be issued');
    assert.notEqual(before.cookie.split(';')[0], afterCookie.split(';')[0], 'session ID must change after registration');
    return response.body.user;
}

before(async () => {
    await initDatabase();
    agentA = request.agent(app);
    agentB = request.agent(app);
    userA = await register(agentA, 'vault-test-a@example.invalid');
    userB = await register(agentB, 'vault-test-b@example.invalid');
});

after(() => {
    try { fs.unlinkSync(databasePath); } catch {}
});

test('successful password login rotates the anonymous session ID', async () => {
    const agent = request.agent(app);
    const before = await csrf(agent);
    assert.ok(before.cookie);
    const response = await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', before.token)
        .send({ email: 'vault-test-a@example.invalid', password: 'Local-test-password-2026!' })
        .expect(200);
    assert.ok(response.body.user);
    const afterCookie = response.headers['set-cookie']?.find((value) => value.startsWith('kevlify.sid.v2='));
    assert.ok(afterCookie);
    assert.notEqual(before.cookie.split(';')[0], afterCookie.split(';')[0]);
    await request(app).get('/api/auth/me').set('Cookie', before.cookie.split(';')[0]).expect(401);
    await agent.get('/api/auth/me').expect(200);
});

test('untrusted browser origins are rejected by CORS', async () => {
    await request(app)
        .options('/api/vault')
        .set('Origin', 'https://untrusted.example')
        .set('Access-Control-Request-Method', 'GET')
        .expect(403);
});

test('unauthenticated requests cannot read the encrypted vault', async () => {
    await request(app).get('/api/vault').expect(401);
});

test('state-changing requests require a session-bound CSRF token', async () => {
    await request(app)
        .put('/api/vault')
        .send({ envelope: makeEnvelope() })
        .expect(403);
});

test('server accepts a structurally valid ciphertext envelope', async () => {
    const { token } = await csrf(agentA);
    await agentA
        .put('/api/vault')
        .set('X-CSRF-Token', token)
        .send({ envelope: makeEnvelope() })
        .expect(200, { saved: true });
});

test('server rejects plaintext or extra fields in the vault payload', async () => {
    const { token } = await csrf(agentA);
    const invalid = { ...makeEnvelope(), otpSecret: 'NOT-A-REAL-SECRET' };
    await agentA
        .put('/api/vault')
        .set('X-CSRF-Token', token)
        .send({ envelope: invalid })
        .expect(400);
    await agentA
        .put('/api/vault')
        .set('X-CSRF-Token', token)
        .send({ envelope: { accounts: [{ secret: 'PLAINTEXT' }] } })
        .expect(400);
    await agentA
        .put('/api/vault')
        .set('X-CSRF-Token', token)
        .send({ envelope: { ...makeEnvelope(), ownerId: userB.id } })
        .expect(400);
});

test('vault reads return ciphertext envelope only and are user-scoped', async () => {
    const readA = await agentA.get('/api/vault').expect(200);
    assert.equal(readA.body.vault.version, 1);
    assert.equal(JSON.stringify(readA.body).includes('PLAINTEXT'), false);

    const readB = await agentB.get('/api/vault').expect(200);
    assert.equal(readB.body.vault, null);
    assert.notEqual(userA.id, userB.id);
});

test('legacy account, category and backup routes are shut down', async () => {
    await agentA.get('/api/accounts').expect(410);
    const token = (await csrf(agentA)).token;
    await agentA.post('/api/accounts').set('X-CSRF-Token', token).expect(410);
    await agentA.get('/api/categories').expect(410);
    await agentA.get('/api/backup/export').expect(410);
    await agentA.post('/api/backup/import').set('X-CSRF-Token', token).expect(410);
});

test('legacy rows are counted and deletion requires typed confirmation', async () => {
    await prepare(
        'INSERT INTO accounts (user_id, issuer, secret_encrypted, type) VALUES (?, ?, ?, ?)'
    ).run(userA.id, 'Legacy QA', 'SYNTHETIC-DUMMY-SEED', 2);

    const status = await agentA.get('/api/vault/legacy-status').expect(200);
    assert.equal(status.body.legacyAccountCount, 1);

    const { token } = await csrf(agentA);
    await agentA
        .delete('/api/vault/legacy')
        .set('X-CSRF-Token', token)
        .send({ confirm: 'no' })
        .expect(400);

    await agentA
        .delete('/api/vault/legacy')
        .set('X-CSRF-Token', token)
        .send({ confirm: 'DELETE_MY_LEGACY_PLAINTEXT_RECORDS' })
        .expect(200, { deletedLegacyAccounts: 1, deletedLegacyCategories: 0 });

    const afterStatus = await agentA.get('/api/vault/legacy-status').expect(200);
    assert.equal(afterStatus.body.legacyAccountCount, 0);
});

test('login failures are throttled after the configured threshold', async () => {
    const agent = request.agent(app);
    const { token } = await csrf(agent);
    const statuses = [];
    for (let attempt = 0; attempt < 9; attempt += 1) {
        const response = await agent
            .post('/api/auth/login')
            .set('X-CSRF-Token', token)
            .send({
                email: 'no-such-user@example.invalid',
                password: 'incorrect-local-test-password',
            });
        statuses.push(response.status);
    }
    assert.deepEqual(statuses.slice(0, 8), Array(8).fill(401));
    assert.equal(statuses[8], 429);
});
