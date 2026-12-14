import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
    testDir: './tests',
    testMatch: '**/security-vault.spec.js',
    fullyParallel: false,
    workers: 1,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    workers: process.env.CI ? 1 : undefined,
    reporter: 'html',
    use: {
        baseURL: 'http://localhost:5173',
        trace: 'on-first-retry',
    },
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'], launchOptions: { channel: 'chrome' } },
        },
    ],
    webServer: {
        command: 'npm run dev',
        url: 'http://localhost:5173',
        env: { NODE_ENV: 'development', DATABASE_PATH: '/tmp/kevlify-playwright.sqlite', PORT: '3001' },
        reuseExistingServer: !process.env.CI,
    },
});
