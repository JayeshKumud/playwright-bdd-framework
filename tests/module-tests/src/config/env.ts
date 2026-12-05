import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Test settings, read once per process. Precedence, highest first: a real environment variable, env/local.env
 * (personal overrides, not committed), env/<TEST_ENV>.env (what differs per environment: dev-z, the default, or
 * kt-1), env/common.env (what every environment shares).
 *
 * @example
 * TEST_ENV=kt-1 npm run bdd:test               (bash, anywhere in the repository)
 * $env:TEST_ENV='kt-1'; npm.cmd run bdd:test   (PowerShell)
 */
const envName = process.env.TEST_ENV || 'dev-z';
/** The tests/module-tests/ folder: relative paths in the settings start here. */
const root = path.join(__dirname, '..', '..');
const envDir = path.join(root, 'env');
if (!fs.existsSync(path.join(envDir, `${envName}.env`)))
    throw new Error(`TEST_ENV=${envName}: there is no env/${envName}.env (the environments are dev-z and kt-1)`);

// dotenv never overwrites a variable that is already set, so load the highest priority file first.
dotenv.config({ path: path.join(envDir, 'local.env'), quiet: true });
dotenv.config({ path: path.join(envDir, `${envName}.env`), quiet: true });
dotenv.config({ path: path.join(envDir, 'common.env'), quiet: true });

/**
 * A text setting.
 *
 * @param key - the setting's name, like `BASE_DOMAIN`
 * @returns its value, trimmed; empty when it is not set
 */
function text(key: string): string {
    return (process.env[key] ?? '').trim();
}

/**
 * The modules' settings (url.<moduleName> in Java): every key that starts with `FE_` (a front-end module, a GUI) or
 * `BE_` (a back-end module, an API).
 *
 * A key with an empty value still declares the module: the environment has it (dev-z composes every URL from
 * NAMESPACE, so its front ends are `FE_MODULE01=`).
 *
 * @returns each module's part of its host name, by its full key in upper case: `FE_MODULE=fe-module-app` gives
 *          `{ FE_MODULE: 'fe-module-app' }`
 */
function modules(): Record<string, string> {
    return Object.fromEntries(
        Object.keys(process.env)
            .filter((key) => /^(FE|BE)_/i.test(key))
            .map((key) => [key.toUpperCase(), text(key)]),
    );
}

function int(key: string, fallback: number): number {
    const value = Number(process.env[key] ?? fallback);
    if (!Number.isInteger(value)) throw new Error(`Setting ${key} must be a whole number, got "${process.env[key]}"`);
    return value;
}

function decimal(key: string, fallback: number): number {
    const value = Number(process.env[key] || fallback);
    if (!Number.isFinite(value)) throw new Error(`Setting ${key} must be a number, got "${process.env[key]}"`);
    return value;
}

function oneOf<T extends string>(key: string, values: readonly T[], fallback: T): T {
    const value = (process.env[key] || fallback).trim().toLowerCase() as T;
    if (!values.includes(value))
        throw new Error(`Setting ${key} must be one of ${JSON.stringify(values)}, got "${process.env[key]}"`);
    return value;
}

/** A comma-separated list of tags, each with its @: "CustomerSuite, @PriceSuite" -> ["@CustomerSuite", "@PriceSuite"]. */
function tags(key: string): string[] {
    return (process.env[key] ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('@') ? t : `@${t}`));
}

function bool(key: string, fallback: boolean): boolean {
    const value = process.env[key];
    return value === undefined ? fallback : value.toLowerCase() === 'true';
}

/** The settings of this run. */
export const env = {
    name: envName,
    /**
     * The pieces of the module URLs, which src/config/urls.ts composes: use `getUrl(moduleName)` and `baseUrl` from
     * there, not these.
     */
    urls: {
        /** dev-z only: the namespace to test, from the shell (`$env:NAMESPACE="my-namespace"`) or env/dev-z.env. */
        namespace: text('NAMESPACE'),
        /** What follows the host name's other parts, with its dot, like `.apps.dev.aviation` (baseUrl in Java). */
        domain: text('BASE_DOMAIN'),
        /**
         * The modules this environment has, each with its part of its host name, by key: the front ends from
         * env/<TEST_ENV>.env (`FE_MODULE`, `FE_MODULE01`, ...), the back ends from env/common.env (`BE_MODULE01`, ...).
         */
        modules: modules(),
        /** The module whose URL is Playwright's base URL (`BASE_MODULE`, env/<TEST_ENV>.env); FE_MODULE when not set. */
        baseModule: (text('BASE_MODULE') || 'FE_MODULE').toUpperCase(),
        /** A full URL used as Playwright's base URL instead of the base module's, while NAMESPACE is empty (the sample app). */
        baseUrlOverride: text('BASE_URL'),
    },
    headless: bool('HEADLESS', true),
    /**
     * Real, maximized windows (the first window and every popup) instead of the viewport, the same as
     * agentic-qa-java's `ui.maximize`. Headed runs only (`HEADLESS=false` or `--headed`): a headless browser has no
     * window, so it keeps VIEWPORT_WIDTH x VIEWPORT_HEIGHT. Screenshots and videos then have each machine's screen
     * size. See maximizes() in ui/maximize.ts.
     */
    maximize: bool('MAXIMIZE', false),
    /**
     * The browser: empty for Playwright's own Chromium (needs `npx playwright install chromium`), `msedge` for the
     * Microsoft Edge installed on the machine, `chrome` for the installed Google Chrome. The installed ones need no
     * download, for machines that can't reach Playwright's download server.
     */
    browserChannel: oneOf('BROWSER_CHANNEL', ['', 'msedge', 'chrome'] as const, ''),
    /**
     * Video of the scenario: `retain-on-failure` keeps it for failed scenarios, `on` for all, `off` records none.
     * Recording needs Playwright's ffmpeg, downloaded by `npx playwright install chromium`: use `off` where that
     * download is blocked. The trace of a failed scenario is kept either way.
     */
    video: oneOf('VIDEO', ['retain-on-failure', 'on', 'off'] as const, 'retain-on-failure'),
    viewport: { width: int('VIEWPORT_WIDTH', 1440), height: int('VIEWPORT_HEIGHT', 900) },
    actionTimeoutMs: int('ACTION_TIMEOUT_MS', 10_000),
    navigationTimeoutMs: int('NAVIGATION_TIMEOUT_MS', 30_000),
    expectTimeoutMs: int('EXPECT_TIMEOUT_MS', 10_000),
    testTimeoutMs: int('TEST_TIMEOUT_MS', 120_000),
    workers: int('WORKERS', 4),
    /**
     * A Cucumber tag expression: only the matching scenarios are generated, so only they run, the same as
     * agentic-qa-java's -Dcucumber.filter.tags. For example "@api and not @smoke", "(@ui or @api) and @CustomerSuite".
     * Empty: every scenario.
     */
    tags: (process.env.TAGS ?? '').trim(),
    /** Mode of scenarios tagged neither @Parallel nor @Sequential (src/config/execution.ts). */
    executionMode: oneOf('EXECUTION_MODE', ['sequential', 'parallel'] as const, 'sequential'),
    /** Suites that run at the same time, for pipelines: "@CustomerSuite,@PriceSuite". Empty: feature mode. */
    suites: tags('SUITES'),
    /** Workers of each suite in suite mode: 1 runs a suite's scenarios one at a time. */
    suiteWorkers: int('SUITE_WORKERS', 1),
    /** Lowest level of log lines written (core/log.ts): debug, info, warn or error. */
    logLevel: oneOf('LOG_LEVEL', ['debug', 'info', 'warn', 'error'] as const, 'info'),
    /** Log lines also printed to the console (they always go to reports/logs/run.log and the scenario's report). */
    logToConsole: bool('LOG_TO_CONSOLE', true),
    retries: int('RETRIES', 0),
    /** Attach a screenshot of the current window after every GUI step (a full-page one is always taken on failure). */
    screenshotEveryStep: bool('SCREENSHOT_EVERY_STEP', true),
    /** Screenshots are embedded in the run summary while all of them together are at most this (MB); else linked files. The Extent report always embeds them. */
    reportEmbedScreenshotsMb: int('REPORT_EMBED_SCREENSHOTS_MB', 5),
    /**
     * Publishing the reports at the end of the run (src/reporting/publish/), the same as agentic-qa-java's
     * TestRunner.afterSuite: the Allure results to Allure Docker Service, the Extent report zipped to JFrog Artifactory.
     * `PUBLISH_REPORTS`: empty publishes in a pipeline only (CI is set), true always, false never. A publisher whose
     * URL is empty is skipped. Passwords and tokens go in env/local.env or CI secrets, never in a committed file.
     */
    publish: {
        reports: text('PUBLISH_REPORTS').toLowerCase(),
        allure: {
            /** The service's API, with its path: http://allure:5050/allure-docker-service */
            url: text('ALLURE_SERVICE_URL'),
            projectId: text('ALLURE_PROJECT_ID') || 'module-tests',
            username: text('ALLURE_USERNAME'),
            password: text('ALLURE_PASSWORD'),
        },
        artifactory: {
            /** The Artifactory, without the repository: https://company.jfrog.io/artifactory */
            url: text('ARTIFACTORY_URL'),
            repository: text('ARTIFACTORY_REPO'),
            /** The folder in the repository; the zip goes to <path>/<env>/extent-report-<env>-<run id>.zip. */
            path: text('ARTIFACTORY_PATH') || 'module-tests/reports',
            /** An access token (sent as Bearer), or else a user and password (Basic). */
            token: text('ARTIFACTORY_TOKEN'),
            username: text('ARTIFACTORY_USER'),
            password: text('ARTIFACTORY_PASSWORD'),
        },
    },
    /**
     * The real application (home page, windows, login), not the sample app: scenarios tagged @windows run only when
     * this is true; otherwise they are skipped. The same as agentic-qa-java, where they are not part of the CI suites.
     */
    realApp: bool('REAL_APP', false),
    /** Sign-in of the real application's login page (LoginPage.signIn); empty unless set. */
    appUsername: process.env.APP_USERNAME ?? '',
    appPassword: process.env.APP_PASSWORD ?? '',
    /** How long the KLM / GSN login form may take to show. */
    guiOpenTimeoutMs: int('GUI_OPEN_TIMEOUT_MS', 60_000),
    /** Folder of the test data files ("the test data is"), relative to tests/module-tests/. */
    testDataDir: process.env.TEST_DATA_DIR ?? 'testdata/',
    /** Self-healing locators (src/healing/, docs/healing.md), the same keys as agentic-qa-java's healing.* settings. */
    healing: {
        /** false: every element is a plain Playwright locator; nothing is captured or healed. */
        enabled: bool('HEALING_ENABLED', true),
        /** How long an element's own selector may take to appear before healing starts (ms). */
        probeTimeoutMs: int('HEALING_PROBE_TIMEOUT_MS', 2_000),
        /** The lowest similarity (0..1) a replacement must reach. */
        minScore: decimal('HEALING_MIN_SCORE', 0.6),
        /** The best match must beat the second best by at least this much (0..1); 0.15 is hard-coded in Java. */
        minMargin: decimal('HEALING_MIN_MARGIN', 0.15),
        /** The baseline of fingerprints, relative to tests/module-tests/. Keep it in git. */
        fingerprintsFile: path.resolve(root, process.env.HEALING_FINGERPRINTS_FILE || 'healing/fingerprints.json'),
        /** false: the run reads the baseline but never writes it (for pipelines that must not change files). */
        updateBaseline: bool('HEALING_UPDATE_BASELINE', true),
        /** heals.jsonl, the healing report and this run's captured fingerprints, relative to tests/module-tests/. */
        reportDir: path.resolve(root, process.env.HEALING_REPORT_DIR || 'reports/healing'),
    },
} as const;

export type Env = typeof env;
