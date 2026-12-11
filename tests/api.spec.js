import { test, expect } from '@playwright/test';

const password = 'TestPassword123!';

async function registerUser(page) {
    const email = `api-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
    await page.goto('/register');
    await page.fill('#email', email);
    await page.fill('#password', password);
    await page.fill('#confirmPassword', password);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL('/app');
    return email;
}

test.describe('API and category management', () => {
    test('health endpoint reports the service as ready', async ({ request }) => {
        const response = await request.get('/api/health');
        expect(response.status()).toBe(200);
        expect(await response.json()).toEqual({ status: 'ok' });
    });

    test('protected endpoints reject unauthenticated requests', async ({ request }) => {
        const accounts = await request.get('/api/accounts');
        const adminUsers = await request.get('/api/admin/users');
        expect(accounts.status()).toBe(401);
        expect(adminUsers.status()).toBe(401);
    });

    test('authenticated user can create, rename and delete a category', async ({ page }) => {
        await registerUser(page);

        const created = await page.request.post('/api/categories', {
            data: { name: 'Work' }
        });
        expect(created.status()).toBe(201);
        const { category } = await created.json();
        expect(category.name).toBe('Work');

        const renamed = await page.request.put(`/api/categories/${category.id}`, {
            data: { name: 'Personal' }
        });
        expect(renamed.status()).toBe(200);
        expect((await renamed.json()).category.name).toBe('Personal');

        const deleted = await page.request.delete(`/api/categories/${category.id}`);
        expect(deleted.status()).toBe(200);

        const listed = await page.request.get('/api/categories');
        expect((await listed.json()).categories).toHaveLength(0);
    });

    test('regular user cannot access administrator endpoints', async ({ page }) => {
        await registerUser(page);
        const response = await page.request.get('/api/admin/users');
        expect(response.status()).toBe(403);
    });

    test('category created from the UI appears in the sidebar', async ({ page }) => {
        await registerUser(page);
        await page.getByRole('button', { name: 'Add Category' }).click();
        await expect(page.locator('.modal-content h2')).toContainText('Add Category');
        await page.fill('#category-name', 'College');
        await page.getByRole('button', { name: 'Add Category' }).last().click();
        await expect(page.getByRole('button', { name: /College \(0\)/ })).toBeVisible();
    });
});
