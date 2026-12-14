import { describe, expect, it } from 'vitest';
import {
    createVaultEnvelope,
    encryptVaultUpdate,
    unlockVaultEnvelope,
    validateVaultEnvelope,
} from './vaultCrypto';

const sample = {
    accounts: [{
        id: 'account-1',
        issuer: 'QA Service',
        username: 'qa@example.com',
        secret: 'JBSWY3DPEHPK3PXP',
        algorithm: 0,
        digits: 6,
        period: 30,
    }],
    categories: [{ id: 'cat-1', name: 'QA' }],
};
const passphrase = 'correct horse battery staple 2026';
const ownerId = 42;

describe('end-to-end vault envelope', () => {
    it('encrypts the complete vault and unlocks it with the right passphrase', async () => {
        const created = await createVaultEnvelope(sample, passphrase, ownerId);
        expect(created.envelope.encryptedData).not.toContain(sample.accounts[0].secret);
        expect(created.envelope.wrappedKey).not.toContain(sample.accounts[0].secret);
        const unlocked = await unlockVaultEnvelope(created.envelope, passphrase, ownerId);
        expect(unlocked.data).toEqual(sample);
    });

    it('rejects an incorrect vault passphrase', async () => {
        const created = await createVaultEnvelope(sample, passphrase, ownerId);
        await expect(unlockVaultEnvelope(created.envelope, 'incorrect passphrase value', ownerId))
            .rejects.toThrow(/Could not unlock/);
    });

    it('creates a fresh data nonce for each save and authenticates the ciphertext', async () => {
        const created = await createVaultEnvelope(sample, passphrase, ownerId);
        const updated = await encryptVaultUpdate(created.envelope, {
            accounts: [...sample.accounts, { ...sample.accounts[0], id: 'account-2' }],
            categories: sample.categories,
        }, created.vaultKey);
        expect(updated.dataIv).not.toBe(created.envelope.dataIv);
        expect((await unlockVaultEnvelope(updated, passphrase, ownerId)).data.accounts).toHaveLength(2);
    });

    it('rejects ciphertext and authenticated metadata tampering', async () => {
        const created = await createVaultEnvelope(sample, passphrase, ownerId);
        const tampered = {
            ...created.envelope,
            encryptedData: created.envelope.encryptedData.slice(0, -4) + 'AAAA',
        };
        await expect(unlockVaultEnvelope(tampered, passphrase, ownerId)).rejects.toThrow(/Could not unlock/);
        const swapped = { ...created.envelope, vaultId: '00000000-0000-4000-8000-000000000000' };
        await expect(unlockVaultEnvelope(swapped, passphrase, ownerId)).rejects.toThrow(/Could not unlock/);
    });

    it('binds the encrypted vault to its owning account ID', async () => {
        const created = await createVaultEnvelope(sample, passphrase, ownerId);
        await expect(unlockVaultEnvelope(created.envelope, passphrase, ownerId + 1))
            .rejects.toThrow(/different account/);
    });

    it('rejects weakened KDF parameters and malformed envelopes', async () => {
        const created = await createVaultEnvelope(sample, passphrase, ownerId);
        expect(() => validateVaultEnvelope({ ...created.envelope, iterations: 1 }))
            .toThrow(/Unsupported vault version/);
        expect(() => validateVaultEnvelope({ ...created.envelope, wrappedKeyIv: 'AA==' }))
            .toThrow(/incomplete or invalid/);
    });

    it('rejects short vault passphrases', async () => {
        await expect(createVaultEnvelope(sample, 'short', ownerId)).rejects.toThrow(/at least 14 characters/);
    });
});
