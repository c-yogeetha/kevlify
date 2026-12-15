import { test, expect } from '@playwright/test';

const websitePassword = 'Local-Presentation-Password-2026!';

async function register(page) {
    const email = `presentation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.invalid`;
    await page.goto('/register');
    await page.fill('#email', email);
    await page.fill('#password', websitePassword);
    await page.fill('#confirmPassword', websitePassword);
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole('heading', { name: 'Create your encrypted vault' })).toBeVisible();
    return email;
}

async function logout(page) {
    await page.getByRole('button', { name: 'User menu' }).click();
    await page.getByRole('menuitem', { name: 'Logout' }).click();
    await expect(page).toHaveURL('/');
}

test.describe('Current authentication workflow', () => {
    test('registers, creates a vault, logs in again, opens settings and logs out', async ({ page }) => {
        const email = await register(page);

        const vaultPassphrase = 'presentation-vault-passphrase-2026';
        await page.fill('#vault-passphrase', vaultPassphrase);
        await page.fill('#vault-passphrase-confirm', vaultPassphrase);
        await page.getByRole('button', { name: 'Create encrypted vault' }).click();
        await expect(page.getByRole('heading', { name: 'Your Accounts' })).toBeVisible();

        await logout(page);

        await page.goto('/login');
        await page.fill('#email', email);
        await page.fill('#password', websitePassword);
        await page.getByRole('button', { name: 'Sign In' }).click();
        await expect(page).toHaveURL(/\/app$/);
        await expect(page.getByRole('heading', { name: 'Unlock your encrypted vault' })).toBeVisible();

        await page.fill('#vault-passphrase', vaultPassphrase);
        await page.getByRole('button', { name: 'Unlock vault' }).click();
        await expect(page.getByRole('heading', { name: 'Your Accounts' })).toBeVisible();

        await page.getByRole('button', { name: 'User menu' }).click();
        await page.getByRole('menuitem', { name: 'Settings' }).click();
        await expect(page).toHaveURL(/\/settings$/);
        await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Encrypted vault backup' })).toBeVisible();

        await logout(page);
        await page.goto('/app');
        await expect(page).toHaveURL(/\/login$/);
    });

    test('login validates empty fields and malformed email before making an API request', async ({ page }) => {
        let loginRequests = 0;
        page.on('request', (request) => {
            if (request.url().endsWith('/api/auth/login') && request.method() === 'POST') {
                loginRequests += 1;
            }
        });

        await page.goto('/login');
        await page.getByRole('button', { name: 'Sign In' }).click();
        await expect(page.getByRole('alert')).toContainText('Enter your email address.');
        expect(loginRequests).toBe(0);

        await page.fill('#email', 'not-an-email');
        await page.fill('#password', 'some-password');
        await page.getByRole('button', { name: 'Sign In' }).click();
        await expect(page.getByRole('alert')).toContainText('Enter a valid email address.');
        expect(loginRequests).toBe(0);

        await page.fill('#email', 'unknown-user@example.invalid');
        await page.fill('#password', '');
        await page.getByRole('button', { name: 'Sign In' }).click();
        await expect(page.getByRole('alert')).toContainText('Enter your password.');
        expect(loginRequests).toBe(0);

        await page.fill('#password', 'incorrect-password');
        await page.getByRole('button', { name: 'Sign In' }).click();
        await expect(page.getByRole('alert')).toContainText('Invalid credentials');
        expect(loginRequests).toBe(1);
        await expect(page).toHaveURL(/\/login$/);
    });

    test('registration validates email, password length and confirmation', async ({ page }) => {
        await page.goto('/register');
        await page.getByRole('button', { name: 'Create Account' }).click();
        await expect(page.getByRole('alert')).toContainText('Enter your email address.');

        await page.fill('#email', 'bad-email');
        await page.fill('#password', 'valid-password-2026');
        await page.fill('#confirmPassword', 'valid-password-2026');
        await page.getByRole('button', { name: 'Create Account' }).click();
        await expect(page.getByRole('alert')).toContainText('Enter a valid email address.');

        await page.fill('#email', 'valid-test@example.invalid');
        await page.fill('#password', 'short');
        await page.fill('#confirmPassword', 'short');
        await page.getByRole('button', { name: 'Create Account' }).click();
        await expect(page.getByRole('alert')).toContainText('at least 8 characters');

        await page.fill('#password', 'ValidPassword2026!');
        await page.fill('#confirmPassword', 'DifferentPassword2026!');
        await page.getByRole('button', { name: 'Create Account' }).click();
        await expect(page.getByRole('alert')).toContainText('Passwords do not match');
        await expect(page).toHaveURL(/\/register$/);
    });

    test('unauthenticated users are redirected from protected pages', async ({ page }) => {
        await page.goto('/app');
        await expect(page).toHaveURL(/\/login$/);

        await page.goto('/settings');
        await expect(page).toHaveURL(/\/login$/);
    });

    test('invalid credentials leave the user on the login page with a readable message', async ({ page }) => {
        await page.goto('/login');
        await page.fill('#email', 'nobody@example.invalid');
        await page.fill('#password', 'incorrect-password');
        await page.getByRole('button', { name: 'Sign In' }).click();
        await expect(page.getByRole('alert')).toContainText('Invalid credentials');
        await expect(page).toHaveURL(/\/login$/);
    });
});