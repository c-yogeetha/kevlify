import { test, expect } from '@playwright/test';

const websitePassword = 'Local-Presentation-Password-2026!';
const vaultPassphrase = 'presentation-vault-passphrase-2026';

test('creates a category, adds an authenticator, edits it, filters it and deletes it', async ({ page }) => {
    const email = `account-management-${Date.now()}@example.invalid`;

    await page.goto('/register');
    await page.fill('#email', email);
    await page.fill('#password', websitePassword);
    await page.fill('#confirmPassword', websitePassword);
    await page.getByRole('button', { name: 'Create Account' }).click();

    await expect(page).toHaveURL(/\/app$/);
    await page.fill('#vault-passphrase', vaultPassphrase);
    await page.fill('#vault-passphrase-confirm', vaultPassphrase);
    await page.getByRole('button', { name: 'Create encrypted vault' }).click();
    await expect(page.getByRole('heading', { name: 'Your Accounts' })).toBeVisible();

    await page.getByRole('button', { name: 'Add Category' }).click();
    await expect(page.locator('.modal-content h2')).toContainText('Add Category');
    await page.fill('#category-name', 'Presentation Demo');
    await page.getByRole('button', { name: 'Add Category' }).last().click();
    await expect(page.getByRole('button', { name: /Presentation Demo \(0\)/ })).toBeVisible();

    await page.getByRole('button', { name: 'Add new account' }).click();
    await page.fill('#issuer', 'Demo Authenticator');
    await page.fill('#username', 'demo@example.invalid');
    await page.fill('#secret', 'JBSWY3DPEHPK3PXP');
    await page.selectOption('#category_id', { label: 'Presentation Demo' });
    await page.getByRole('button', { name: 'Add Account', exact: true }).click();

    const account = page.locator('.account_box');
    await expect(account).toHaveCount(1);
    await expect(account.locator('.account-issuer')).toHaveText('Demo Authenticator');
    await expect(account.locator('.auth_code')).toHaveText(/^\d{3} \d{3}$/);
    await expect(page.getByRole('button', { name: /Presentation Demo \(1\)/ })).toBeVisible();

    await account.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await page.fill('#edit-issuer', 'Updated Demo Authenticator');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(account.locator('.account-issuer')).toHaveText('Updated Demo Authenticator');

    await page.getByRole('button', { name: /Presentation Demo \(1\)/ }).click();
    await expect(account).toHaveCount(1);
    await page.getByRole('searchbox', { name: 'Search accounts' }).fill('not-a-match');
    await expect(page.getByText('No accounts found')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search accounts' }).fill('');

    page.once('dialog', (dialog) => dialog.accept());
    await account.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(account).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Presentation Demo \(0\)/ })).toBeVisible();

    await page.context().grantPermissions([], { origin: 'http://localhost:5173' });
    await page.getByRole('button', { name: 'Scan QR code' }).click();
    await expect(page.locator('.qr-error')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText(/Camera access denied|Failed to start camera/);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.modal-content')).toHaveCount(0);
});