const express = require('express');
const { prepare } = require('../db/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const REQUIRED_FIELDS = [
    'version',
    'vaultId',
    'ownerId',
    'kdf',
    'iterations',
    'salt',
    'wrappedKeyIv',
    'wrappedKey',
    'dataIv',
    'encryptedData'
];

function decodeBase64(value, maxBytes) {
    if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
        return null;
    }
    const buffer = Buffer.from(value, 'base64');
    if (buffer.length > maxBytes || buffer.toString('base64') !== value) return null;
    return buffer;
}

function validateEnvelope(envelope) {
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) return false;
    const keys = Object.keys(envelope).sort();
    if (keys.length !== REQUIRED_FIELDS.length ||
        keys.some((key, index) => key !== [...REQUIRED_FIELDS].sort()[index])) {
        return false;
    }
    if (!Number.isSafeInteger(envelope.ownerId) || envelope.ownerId < 1 ||
        envelope.version !== 1 ||
        envelope.kdf !== 'PBKDF2-SHA-256' ||
        envelope.iterations !== 600000 ||
        typeof envelope.vaultId !== 'string' ||
        !/^[0-9a-f-]{36}$/i.test(envelope.vaultId)) {
        return false;
    }

    const salt = decodeBase64(envelope.salt, 16);
    const wrappedKeyIv = decodeBase64(envelope.wrappedKeyIv, 12);
    const wrappedKey = decodeBase64(envelope.wrappedKey, 48);
    const dataIv = decodeBase64(envelope.dataIv, 12);
    const encryptedData = decodeBase64(envelope.encryptedData, 1024 * 1024);

    return salt?.length === 16 &&
        wrappedKeyIv?.length === 12 &&
        wrappedKey?.length === 48 &&
        dataIv?.length === 12 &&
        encryptedData?.length >= 16;
}

router.get('/legacy-status', async (req, res) => {
    try {
        const accountCount = await prepare(
            'SELECT COUNT(*) AS count FROM accounts WHERE user_id = ?'
        ).get(req.session.userId);
        const categoryCount = await prepare(
            'SELECT COUNT(*) AS count FROM categories WHERE user_id = ?'
        ).get(req.session.userId);
        res.setHeader('Cache-Control', 'no-store');
        return res.json({
            legacyAccountCount: Number(accountCount?.count || 0),
            legacyCategoryCount: Number(categoryCount?.count || 0),
        });
    } catch (error) {
        console.error('Legacy vault inventory failed:', error.message);
        return res.status(500).json({ error: 'Could not inspect legacy vault records.' });
    }
});

router.delete('/legacy', async (req, res) => {
    if (req.body?.confirm !== 'DELETE_MY_LEGACY_PLAINTEXT_RECORDS') {
        return res.status(400).json({ error: 'Explicit confirmation is required to delete legacy records.' });
    }

    try {
        const accounts = await prepare(
            'DELETE FROM accounts WHERE user_id = ?'
        ).run(req.session.userId);
        const categories = await prepare(
            'DELETE FROM categories WHERE user_id = ?'
        ).run(req.session.userId);
        return res.json({
            deletedLegacyAccounts: accounts.changes,
            deletedLegacyCategories: categories.changes,
        });
    } catch (error) {
        console.error('Legacy vault cleanup failed:', error.message);
        return res.status(500).json({ error: 'Could not remove legacy vault records.' });
    }
});

router.get('/', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    try {
        const row = await prepare(
            'SELECT envelope_json FROM vaults WHERE user_id = ?'
        ).get(req.session.userId);

        if (!row) return res.json({ vault: null });

        const envelope = JSON.parse(row.envelope_json);
        if (!validateEnvelope(envelope) || envelope.ownerId !== Number(req.session.userId)) {
            console.error('Stored vault envelope failed structural validation for user id', req.session.userId);
            return res.status(500).json({ error: 'Stored vault data is invalid. Contact support without sharing vault contents.' });
        }

        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Pragma', 'no-cache');
        return res.json({ vault: envelope });
    } catch (error) {
        console.error('Fetch encrypted vault failed:', error.message);
        return res.status(500).json({ error: 'Failed to fetch encrypted vault' });
    }
});

router.put('/', async (req, res) => {
    const bodyKeys = Object.keys(req.body || {});
    if (bodyKeys.length !== 1 || bodyKeys[0] !== 'envelope' || !validateEnvelope(req.body.envelope) || req.body.envelope.ownerId !== Number(req.session.userId)) {
        return res.status(400).json({ error: 'Invalid encrypted vault envelope. Plaintext account data is not accepted.' });
    }

    try {
        const envelopeJson = JSON.stringify(req.body.envelope);
        await prepare(`
            INSERT INTO vaults (user_id, vault_id, version, envelope_json, updated_at)
            VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT (user_id) DO UPDATE SET
                vault_id = EXCLUDED.vault_id,
                version = EXCLUDED.version,
                envelope_json = EXCLUDED.envelope_json,
                updated_at = CURRENT_TIMESTAMP
        `).run(
            req.session.userId,
            req.body.envelope.vaultId,
            req.body.envelope.version,
            envelopeJson
        );

        res.setHeader('Cache-Control', 'no-store');
        return res.json({ saved: true });
    } catch (error) {
        console.error('Save encrypted vault failed:', error.message);
        return res.status(500).json({ error: 'Failed to save encrypted vault' });
    }
});

module.exports = router;
