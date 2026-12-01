import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: 'tests/e2e',
    timeout: 90_000,
    expect: { timeout: 15_000 },
    fullyParallel: false,
    workers: 1,
    reporter: [['list']],
    use: {
        baseURL: 'http://127.0.0.1:4177',
        headless: true,
        viewport: { width: 390, height: 844 },
    },
    webServer: {
        command: 'npx --yes serve -l 4177 dist-e2e',
        port: 4177,
        reuseExistingServer: false,
        timeout: 120_000,
    },
});
