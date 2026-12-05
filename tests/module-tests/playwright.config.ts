import { defineConfig } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';
import * as path from 'path';
import { env } from './src/config/env';
import { executionProjects } from './src/config/execution';
import { baseUrl } from './src/config/urls';

/**
 * The Cucumber features (features/**) are turned into Playwright tests by `bddgen` (into .features-gen) and run by
 * Playwright Test: parallel workers, retries, traces, videos and reports come from Playwright. The steps use the
 * fixtures of src/fixtures/test.ts (test.extend), so every scenario gets its own browser context, shared by its GUI
 * and API steps.
 */
const testDir = defineBddConfig({
    features: 'features/**/*.feature',
    steps: ['src/fixtures/test.ts', 'src/steps/**/*.ts'],
    outputDir: '.features-gen',
    missingSteps: 'fail-on-gen',
    // TAGS="@api and not @smoke": only the matching scenarios are generated (-Dcucumber.filter.tags in Java)
    tags: env.tags || undefined,
});

/** @Parallel / @Sequential per feature, or suites side by side (SUITES): see src/config/execution.ts. */
const execution = executionProjects();

/**
 * A path under this folder's reports/. Absolute, because the npm scripts start Playwright from the repository root
 * (where package.json is) and some reporters resolve relative paths from there.
 */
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
        // the Extent-style report and the run summary, the same as agentic-qa-java's (src/reporting/)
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
        // the self-healing report (reports/healing/) and the baseline update (healing/fingerprints.json), docs/healing.md
        ['./src/reporting/HealingReporter.ts'],
        // last, so every report above is written: publishes them in a pipeline (src/reporting/publish/), the same as
        // agentic-qa-java's TestRunner.afterSuite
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
        // MAXIMIZE=true in a headed run: the fixtures drop the viewport and maximize every window (src/ui/maximize.ts)
        viewport: env.viewport,
        actionTimeout: env.actionTimeoutMs,
        navigationTimeout: env.navigationTimeoutMs,
        // Screenshots are taken by the framework (src/fixtures/test.ts): after every step and on failure, of the
        // window the scenario is on, not only the first page.
        screenshot: 'off',
        trace: 'retain-on-failure',
        // VIDEO setting: off where Playwright's ffmpeg can't be downloaded (env/dev.env)
        video: env.video,
    },
    projects: execution.projects,
});
