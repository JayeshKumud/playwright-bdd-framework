import { defineConfig } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';
import * as path from 'path';
import { env } from './src/config/env';
import { executionProjects } from './src/config/execution';
import { baseUrl } from './src/config/urls';

/** The features, generated into Playwright tests by `bddgen` and run with the fixtures of src/fixtures/test.ts. */
const testDir = defineBddConfig({
    features: 'features/**/*.feature',
    steps: ['src/fixtures/test.ts', 'src/steps/**/*.ts'],
    outputDir: '.features-gen',
    missingSteps: 'fail-on-gen',
    // TAGS="@api and not @smoke": only matching scenarios are generated
    tags: env.tags || undefined,
});

/** Projects and workers: see src/config/execution.ts. */
const execution = executionProjects();

/** An absolute path under reports/ (npm scripts run from the repository root). */
const reports = (...parts: string[]) => path.join(__dirname, 'reports', ...parts);

export default defineConfig({
    testDir,
    forbidOnly: !!process.env.CI,
    workers: execution.workers,
    retries: env.retries,
    timeout: env.testTimeoutMs,
    expect: { timeout: env.expectTimeoutMs },
    outputDir: reports('test-results'),
    reporter: [
        ['list'],
        ['html', { outputFolder: reports('html'), open: 'never' }],
        [
            'allure-playwright',
            {
                resultsDir: reports('allure-results'),
                detail: true,
                suiteTitle: true,
                environmentInfo: {
                    env: env.name,
                    baseUrl,
                    execution: execution.description,
                    node: process.version,
                },
                categories: [
                    {
                        name: 'Failed checks',
                        messageRegex: '.*(expect|toBe|toHave|toEqual|toMatch|toContain).*',
                        matchedStatuses: ['failed'],
                    },
                    {
                        name: 'Timeouts',
                        messageRegex: '.*(Timeout|timed out|exceeded).*',
                        matchedStatuses: ['failed', 'broken'],
                    },
                    {
                        name: 'Not reachable (app)',
                        messageRegex: '.*(ECONNREFUSED|Cannot connect|net::ERR).*',
                        matchedStatuses: ['failed', 'broken'],
                    },
                    { name: 'Skipped (needs the real application)', matchedStatuses: ['skipped'] },
                ],
            },
        ],
        // the Extent-style report and the run summary
        [
            './src/reporting/ExtentReporter.ts',
            {
                outputFile: reports('extent/index.html'),
                title: 'Playwright BDD - test report',
            },
        ],
        [
            './src/reporting/SummaryReporter.ts',
            { outputDir: reports(), embedScreenshotsUpToMb: env.reportEmbedScreenshotsMb },
        ],
        // the self-healing report and baseline update
        ['./src/reporting/HealingReporter.ts'],
        // last, so every report above is written: publishes them in CI
        [
            './src/reporting/PublishReporter.ts',
            {
                allureResultsDir: reports('allure-results'),
                extentDir: reports('extent'),
                summaryFile: reports('test-execution-summary.json'),
            },
        ],
    ],
    use: {
        baseURL: baseUrl,
        headless: env.headless,
        // MAXIMIZE=true in a headed run: the fixtures drop the viewport
        viewport: env.viewport,
        actionTimeout: env.actionTimeoutMs,
        navigationTimeout: env.navigationTimeoutMs,
        // the framework takes screenshots of the current window (src/fixtures/test.ts)
        screenshot: 'off',
        trace: 'retain-on-failure',
        // VIDEO setting: off where Playwright's ffmpeg can't be downloaded (env/dev.env)
        video: env.video,
    },
    projects: execution.projects,
});
