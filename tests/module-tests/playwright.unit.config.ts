import { defineConfig } from '@playwright/test';
import * as path from 'path';

/** The framework's unit tests (src/**\/*.test.ts): no app or env file needed. */
export default defineConfig({
    testDir: 'src',
    testMatch: '**/*.test.ts',
    outputDir: path.join(__dirname, 'reports', 'unit-results'),
    reporter: [['list']],
    // the installed Edge, like the scenarios (BROWSER_CHANNEL= for Playwright's own Chromium)
    use: { headless: true, channel: (process.env.BROWSER_CHANNEL ?? 'msedge') || undefined },
});
