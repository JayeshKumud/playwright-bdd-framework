import { defineConfig } from '@playwright/test';

/**
 * Unit tests of the framework itself (src/**\/*.test.ts), not of the application: `npm run test:unit`. They need no
 * app and no env file, and run in a few seconds. The BDD scenarios use playwright.config.ts.
 */
export default defineConfig({
    testDir: 'src',
    testMatch: '**/*.test.ts',
    outputDir: 'reports/unit-results',
    reporter: [['list']],
    use: { headless: true },
});
