import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
    testDir: './tests',
    testMatch: ['**/auth.spec.js', '**/presentation.spec.js', '**/security-vault.spec.js', '**/account-management.spec.js'],
    fullyParallel: false,
    workers: 1,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    reporter: 'html',
    use: {
        baseURL: 'http://localhost:5173',
        trace: 'on-first-retry',
    },
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
        },
    ],
    webServer: {
        command: 'npm run dev',
        url: 'http://localhost:5173',
        env: { NODE_ENV: 'development', DATABASE_PATH: '/tmp/kevlify-playwright.sqlite', PORT: '3001' },
        reuseExistingServer: !process.env.CI,
    },
});