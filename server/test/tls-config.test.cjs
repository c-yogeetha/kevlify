const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { getVerifiedPgConfig } = require('../db/verified-pg-config');

test('PostgreSQL configuration enforces certificate and hostname verification', () => {
    const input = 'postgresql://test-role:test-password@ep-test.us-east-1.aws.neon.tech/kevlify?sslmode=require&channel_binding=require';
    const config = getVerifiedPgConfig(input);
    const parsed = new URL(config.connectionString);
    const client = new Client(config);

    assert.equal(parsed.searchParams.has('sslmode'), false);
    assert.equal(parsed.searchParams.get('channel_binding'), 'require');
    assert.equal(client.connectionParameters.ssl.rejectUnauthorized, true);
    assert.equal(config.keepAlive, true);
});

test('TLS config rejects an invalid or non-PostgreSQL URL', () => {
    assert.throws(() => getVerifiedPgConfig('https://example.com'), /PostgreSQL protocol/);
    assert.throws(() => getVerifiedPgConfig(''), /connection string/);
});
