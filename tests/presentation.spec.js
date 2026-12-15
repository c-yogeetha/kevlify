import { test, expect } from '@playwright/test';

const publicRoutes = [
    { path: '/', heading: 'Secure YourDigital Identity' },
    { path: '/about', heading: 'Building security for everyone' },
    { path: '/contact', heading: 'Meet the developer' },
    { path: '/login', heading: 'Welcome Back' },
    { path: '/register', heading: 'Create Account' },
];

test('all public pages load with working local images and no runtime errors', async ({ page }) => {
    const pageErrors = [];
    const failedLocalRequests = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('requestfailed', (request) => {
        if (new URL(request.url()).origin === 'http://localhost:5173') {
            failedLocalRequests.push(request.url());
        }
    });

    for (const route of publicRoutes) {
        await page.goto(route.path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toContainText(route.heading);
        await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
        await expect(page.getByRole('contentinfo')).toBeVisible();
        const brokenImages = await page.locator('img').evaluateAll((images) =>
            images
                .filter((image) => !image.complete || image.naturalWidth === 0)
                .map((image) => image.getAttribute('src') || image.getAttribute('alt'))
        );
        expect(brokenImages, `Broken images on ${route.path}`).toEqual([]);
    }

    expect(pageErrors).toEqual([]);
    expect(failedLocalRequests).toEqual([]);
});

test('public navigation works and mobile menu closes after navigation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveClass(/open/);
    await page.getByRole('link', { name: 'About', exact: true }).first().click();
    await expect(page).toHaveURL(/\/about$/);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).not.toHaveClass(/open/);

    await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
    await page.getByRole('link', { name: 'Contact', exact: true }).first().click();
    await expect(page).toHaveURL(/\/contact$/);
    await expect(page.getByRole('heading', { name: 'Meet the developer' })).toBeVisible();
});

test('public and authentication pages fit common mobile and desktop viewports', async ({ page }) => {
    for (const viewport of [
        { width: 390, height: 844 },
        { width: 768, height: 1024 },
        { width: 1366, height: 768 },
    ]) {
        await page.setViewportSize(viewport);
        for (const route of ['/', '/about', '/contact', '/login', '/register']) {
            await page.goto(route);
            const dimensions = await page.evaluate(() => ({
                viewport: document.documentElement.clientWidth,
                document: document.documentElement.scrollWidth,
            }));
            expect(
                dimensions.document,
                `Horizontal overflow on ${route} at ${viewport.width}px`
            ).toBeLessThanOrEqual(dimensions.viewport + 1);
        }
    }
});

test('public security copy accurately describes the encrypted TOTP release', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(/AES-256-GCM/)).toBeVisible();
    await expect(page.getByText(/server stores ciphertext/i)).toBeVisible();
    await expect(page.getByText(/stored in the server-side database without/i)).toHaveCount(0);
    await expect(page.getByText(/HOTP and Steam authenticators/i)).toHaveCount(0);

    await page.goto('/about');
    await expect(page.getByText(/web-based TOTP authenticator/i)).toBeVisible();
    await expect(page.getByText(/Live OTP seeds are currently stored/i)).toHaveCount(0);
    await expect(page.getByText(/third-party security audit has not been completed/i)).toBeVisible();
});