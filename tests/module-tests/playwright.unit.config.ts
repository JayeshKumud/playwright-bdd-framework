import { defineConfig } from '@playwright/test';
import * as path from 'path';

/**
 * Unit tests of the framework itself (src/**\/*.test.ts), not of the application: `npm run bdd:test:unit`. They need no
 * app and no env file, and run in a few seconds. The BDD scenarios use playwright.config.ts.
 */
export default defineConfig({
    testDir: 'src',
    testMatch: '**/*.test.ts',
    outputDir: path.join(__dirname, 'reports', 'unit-results'),
    reporter: [['list']],
    use: { headless: true },
});
