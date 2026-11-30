import * as dotenv from 'dotenv';
import * as path from 'path';

/**
 * Test settings, read once per process from env/<TEST_ENV>.env (dev by default). Precedence, highest first:
 * a real environment variable, env/local.env (personal overrides, not committed), env/<TEST_ENV>.env.
 *
 *   TEST_ENV=ci npx playwright test          (bash)
 *   $env:TEST_ENV='ci'; npx playwright test  (PowerShell)
 */
const envName = process.env.TEST_ENV ?? 'dev';
const envDir = path.join(__dirname, '..', '..', 'env');

// dotenv never overwrites a variable that is already set, so load the highest priority file first.
dotenv.config({ path: path.join(envDir, 'local.env'), quiet: true });
dotenv.config({ path: path.join(envDir, `${envName}.env`), quiet: true });

function text(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Setting ${key} is missing: add it to env/${envName}.env or set it as an environment variable`);
  }
  return value;
}

function int(key: string, fallback: number): number {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isInteger(value)) throw new Error(`Setting ${key} must be a whole number, got "${process.env[key]}"`);
  return value;
}

function oneOf<T extends string>(key: string, values: readonly T[], fallback: T): T {
  const value = (process.env[key] || fallback).trim().toLowerCase() as T;
  if (!values.includes(value)) throw new Error(`Setting ${key} must be one of ${JSON.stringify(values)}, got "${process.env[key]}"`);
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
  baseUrl: text('BASE_URL'),
  headless: bool('HEADLESS', true),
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
  /** Screenshots are embedded in the Extent report and run summary while all of them together are at most this (MB); else linked files. */
  reportEmbedScreenshotsMb: int('REPORT_EMBED_SCREENSHOTS_MB', 5),
  /**
   * The real application (home page, windows, login), not the sample app: scenarios tagged @windows run only when
   * this is true; otherwise they are skipped. The same as agentic-qa-java, where they are not part of the CI suites.
   */
  realApp: bool('REAL_APP', false),
  /** Sign-in of the real application's login page (LoginPage.signIn); empty unless set. */
  appUsername: process.env.APP_USERNAME ?? '',
  appPassword: process.env.APP_PASSWORD ?? '',
  /** The KLM and GSN GUIs (KlmPage, GsnPage); scenarios tagged @klm / @gsn are skipped while these are empty. */
  klmUrl: process.env.KLM_URL ?? '',
  gsnUrl: process.env.GSN_URL ?? '',
  /** How long the KLM / GSN login form may take to show. */
  guiOpenTimeoutMs: int('GUI_OPEN_TIMEOUT_MS', 60_000),
  /** Folder of the test data files ("the test data is"), relative to tests/. */
  testDataDir: process.env.TEST_DATA_DIR ?? 'testdata/',
  mq: {
    host: text('MQ_HOST', 'localhost'),
    port: int('MQ_PORT', 5672),
    username: text('MQ_USERNAME', 'admin'),
    password: text('MQ_PASSWORD', 'admin'),
    receiveTimeoutMs: int('MQ_RECEIVE_TIMEOUT_MS', 10_000),
    /** Address prefixes that tell the broker queue or topic (ActiveMQ Classic: "" and "topic://"). */
    queuePrefix: process.env.MQ_QUEUE_PREFIX ?? '',
    topicPrefix: process.env.MQ_TOPIC_PREFIX ?? 'topic://',
  },
} as const;

export type Env = typeof env;
