import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Test settings. Highest first: environment variables, env/local.env, env/<TEST_ENV>.env (dev-z by default),
 * env/common.env. TEST_ENV itself may also be set in env/local.env.
 *
 * @example
 * TEST_ENV=kt-1 npm run bdd:test               (bash, anywhere in the repository)
 * $env:TEST_ENV='kt-1'; npm.cmd run bdd:test   (PowerShell)
 */
/** Relative paths in the settings start here. */
const root = path.join(__dirname, '..', '..');
const envDir = path.join(root, 'env');
const localFile = path.join(envDir, 'local.env');
// TEST_ENV from the shell, else env/local.env (also for the VS Code Testing view), else dev-z
const envName =
    process.env.TEST_ENV || (fs.existsSync(localFile) && dotenv.parse(fs.readFileSync(localFile)).TEST_ENV) || 'dev-z';
if (!fs.existsSync(path.join(envDir, `${envName}.env`)))
    throw new Error(`TEST_ENV=${envName}: there is no env/${envName}.env (the environments are dev-z and kt-1)`);

// dotenv never overwrites a set variable, so load the highest priority first
dotenv.config({ path: localFile, quiet: true });
dotenv.config({ path: path.join(envDir, `${envName}.env`), quiet: true });
dotenv.config({ path: path.join(envDir, 'common.env'), quiet: true });

/** A text setting, trimmed; empty when not set. */
function text(key: string): string {
    return (process.env[key] ?? '').trim();
}

/**
 * Every `FE_` / `BE_` key, by key: `{ FE_MODULE: 'fe-module-app' }`. An empty value still declares the module.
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

/** A comma-separated tag list, each with its @: "ApiSuite, @PriceSuite" -> ["@ApiSuite", "@PriceSuite"]. */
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

/** Whether this run is a pipeline's: CI is set (every pipeline sets it) and not "false" or "0". */
const inPipeline = !['', 'false', '0'].includes((process.env.CI ?? '').trim().toLowerCase());

/** The settings of this run. */
export const env = {
    name: envName,
    /** Pieces of the module URLs; use `getUrl()` and `baseUrl` from src/config/urls.ts instead. */
    urls: {
        /** dev-z only: the namespace to test. */
        namespace: text('NAMESPACE'),
        /** The host name's ending, with its dot, like `.apps.dev.aviation`. */
        domain: text('BASE_DOMAIN'),
        /** This environment's modules, by key. */
        modules: modules(),
        /** The module of Playwright's base URL; FE_MODULE when not set. */
        baseModule: (text('BASE_MODULE') || 'FE_MODULE').toUpperCase(),
        /** A base URL used while NAMESPACE is empty (the sample app). */
        baseUrlOverride: text('BASE_URL'),
    },
    headless: bool('HEADLESS', true),
    /** Maximized windows instead of the viewport; headed runs only. */
    maximize: bool('MAXIMIZE', false),
    /** The browser: `msedge` or `chrome` (installed, no download), or empty for Playwright's Chromium. */
    browserChannel: oneOf('BROWSER_CHANNEL', ['', 'msedge', 'chrome'] as const, ''),
    /** Video: `retain-on-failure`, `on` or `off` (recording needs Playwright's ffmpeg). */
    video: oneOf('VIDEO', ['retain-on-failure', 'on', 'off'] as const, 'retain-on-failure'),
    viewport: { width: int('VIEWPORT_WIDTH', 1440), height: int('VIEWPORT_HEIGHT', 900) },
    actionTimeoutMs: int('ACTION_TIMEOUT_MS', 10_000),
    navigationTimeoutMs: int('NAVIGATION_TIMEOUT_MS', 30_000),
    expectTimeoutMs: int('EXPECT_TIMEOUT_MS', 10_000),
    testTimeoutMs: int('TEST_TIMEOUT_MS', 120_000),
    workers: int('WORKERS', 4),
    /** A tag expression of the scenarios to run, like "@api and not @smoke". Empty: all. */
    tags: (process.env.TAGS ?? '').trim(),
    /** Mode of scenarios tagged neither @Parallel nor @Sequential (src/config/execution.ts). */
    executionMode: oneOf('EXECUTION_MODE', ['sequential', 'parallel'] as const, 'sequential'),
    /** Suites that run at the same time, like "@ApiSuite,@PriceSuite". Empty: feature mode. */
    suites: tags('SUITES'),
    /** Workers per suite in suite mode. */
    suiteWorkers: int('SUITE_WORKERS', 1),
    /** Lowest log level: debug, info, warn or error. */
    logLevel: oneOf('LOG_LEVEL', ['debug', 'info', 'warn', 'error'] as const, 'info'),
    /** Also print log lines to the console. */
    logToConsole: bool('LOG_TO_CONSOLE', true),
    retries: int('RETRIES', 0),
    /** Attach a screenshot after every GUI step. */
    screenshotEveryStep: bool('SCREENSHOT_EVERY_STEP', true),
    /** Most MB of screenshots the run summary embeds; above it they are linked. */
    reportEmbedScreenshotsMb: int('REPORT_EMBED_SCREENSHOTS_MB', 5),
    /**
     * Publishing reports after the run: Allure results to Allure Docker Service, the Extent zip to Artifactory.
     * `PUBLISH_REPORTS`: empty in CI only, true always, false never. Secrets go in env/local.env or CI secrets.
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
            /** The repository folder of <env>/extent-report-<env>-<run id>.zip. */
            path: text('ARTIFACTORY_PATH') || 'module-tests/reports',
            /** An access token (sent as Bearer), or else a user and password (Basic). */
            token: text('ARTIFACTORY_TOKEN'),
            username: text('ARTIFACTORY_USER'),
            password: text('ARTIFACTORY_PASSWORD'),
        },
    },
    /** Whether the real application is there: @windows scenarios are skipped otherwise. */
    realApp: bool('REAL_APP', false),
    /** The application's sign-in. */
    appUsername: process.env.APP_USERNAME ?? '',
    appPassword: process.env.APP_PASSWORD ?? '',
    /** How long the KLM / GSN login form may take to show. */
    guiOpenTimeoutMs: int('GUI_OPEN_TIMEOUT_MS', 60_000),
    /** The test data folder. */
    testDataDir: process.env.TEST_DATA_DIR ?? 'testdata/',
    /** Self-healing (docs/healing.md). */
    healing: {
        /** false: nothing is captured or healed. */
        enabled: bool('HEALING_ENABLED', true),
        /** How long a locator may take before healing starts (ms). */
        probeTimeoutMs: int('HEALING_PROBE_TIMEOUT_MS', 2_000),
        /** The lowest similarity (0..1) a replacement must reach. */
        minScore: decimal('HEALING_MIN_SCORE', 0.6),
        /** How much the best match must beat the second (0..1). */
        minMargin: decimal('HEALING_MIN_MARGIN', 0.15),
        /** The environment's fingerprint baseline, healing/fingerprints.<TEST_ENV>.json. Keep it in git. */
        fingerprintsFile: path.resolve(
            root,
            process.env.HEALING_FINGERPRINTS_FILE || `healing/fingerprints.${envName}.json`,
        ),
        /** false: the baseline is read, never written. Local runs write it; a pipeline's (CI set) do not. */
        updateBaseline: bool('HEALING_UPDATE_BASELINE', !inPipeline),
        /** Where heals.jsonl, the healing report and captured fingerprints go. */
        reportDir: path.resolve(root, process.env.HEALING_REPORT_DIR || 'reports/healing'),
    },
} as const;

export type Env = typeof env;
