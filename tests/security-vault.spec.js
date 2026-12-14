import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const websitePassword = 'Local-E2E-Website-Password-2026!';
const vaultPassphrase = 'strong-vault-passphrase-for-2026';

test('web client keeps OTP seeds out of API traffic and supports encrypted vault lifecycle', async ({ page }) => {
    const email = `encrypted-vault-${Date.now()}@example.invalid`;
    const syntheticSeed = 'JBSWY3DPEHPK3PXP';
    const apiTraffic = [];

    page.on('request', (request) => {
        if (request.url().includes('/api/')) {
            apiTraffic.push({ direction: 'request', body: request.postData() || '' });
        }
    });
    page.on('response', async (response) => {
        if (!response.url().includes('/api/')) return;
        try {
            apiTraffic.push({ direction: 'response', body: await response.text() });
        } catch {
            apiTraffic.push({ direction: 'response', body: '' });
        }
    });

    await page.goto('/register');
    await page.fill('#email', email);
    await page.fill('#password', websitePassword);
    await page.fill('#confirmPassword', websitePassword);
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/app$/);

    await expect(page.getByRole('heading', { name: 'Create your encrypted vault' })).toBeVisible();
    await page.fill('#vault-passphrase', vaultPassphrase);
    await page.fill('#vault-passphrase-confirm', vaultPassphrase);
    await page.getByRole('button', { name: 'Create encrypted vault' }).click();
    await expect(page.getByRole('heading', { name: 'Your Accounts' })).toBeVisible();

    await page.getByRole('button', { name: 'Add new account' }).click();
    await page.fill('#issuer', 'Synthetic QA Service');
    await page.fill('#username', 'qa@example.invalid');
    await page.fill('#secret', syntheticSeed);
    await page.getByRole('button', { name: 'Add Account', exact: true }).click();

    await expect(page.locator('.account_box')).toBeVisible();
    await expect(page.locator('.auth_code')).toHaveText(/^\d{3} \d{3}$/);

    expect(apiTraffic.length).toBeGreaterThan(0);
    for (const entry of apiTraffic) {
        expect(entry.body, `${entry.direction} API payload must not reveal a seed`).not.toContain(syntheticSeed);
    }

    await page.getByRole('button', { name: 'Lock encrypted vault' }).click();
    await expect(page.getByRole('heading', { name: 'Unlock your encrypted vault' })).toBeVisible();

    await page.fill('#vault-passphrase', 'incorrect passphrase for test');
    await page.getByRole('button', { name: 'Unlock vault' }).click();
    await expect(page.getByRole('alert').first()).toContainText('Could not unlock');

    await page.fill('#vault-passphrase', vaultPassphrase);
    await page.getByRole('button', { name: 'Unlock vault' }).click();
    await expect(page.locator('.account_box')).toBeVisible();

    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Encrypted vault backup' })).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export encrypted vault' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.authpro$/);
    const downloadPath = await download.path();
    const backupContents = fs.readFileSync(downloadPath, 'utf8');
    expect(backupContents).not.toContain(syntheticSeed);
    expect(backupContents).toContain('kevlify-encrypted-vault');

    page.on('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Import encrypted vault backup' }).click();
    await page.locator('#import-encrypted-vault').setInputFiles(downloadPath);
    await expect(page.getByLabel('Vault Passphrase')).toBeVisible();
    await page.getByLabel('Vault Passphrase').fill('incorrect passphrase value');
    await page.getByRole('button', { name: 'Unlock & Restore' }).click();
    await expect(page.getByRole('alert').first()).toContainText('Could not unlock this vault');
    await page.getByLabel('Vault Passphrase').fill(vaultPassphrase);
    await page.getByRole('button', { name: 'Unlock & Restore' }).click();
    await expect(page.locator('.success-message')).toContainText('restored and unlocked');
    await page.goto('/app');
    await expect(page.getByRole('heading', { name: 'Unlock your encrypted vault' })).toBeVisible();
    await page.fill('#vault-passphrase', vaultPassphrase);
    await page.getByRole('button', { name: 'Unlock vault' }).click();
    await expect(page.locator('.account-issuer')).toContainText('Synthetic QA Service');
});
