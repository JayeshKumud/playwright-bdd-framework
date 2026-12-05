import * as path from 'path';
import { test as bddTest, createBdd } from 'playwright-bdd';
import { ApiClient } from '../api/ApiClient';
import { ApiLog } from '../api/ApiLog';
import { CustomersApi } from '../api/CustomersApi';
import { env } from '../config/env';
import { endScenarioLog, Logger, startScenarioLog } from '../core/log';
import { Cleanup } from '../core/Cleanup';
import { ScenarioState } from '../core/ScenarioState';
import { Healer } from '../healing/Healer';
import { HEALS_ATTACHMENT, summary } from '../healing/HealEvent';
import { Pages } from '../pages/Pages';
import { UiState, WindowNavigator } from '../pages/shared/WindowNavigator';
import { readStepData, tableAsCsv } from '../reporting/stepDataReader';
import { maximizes, maximizeWindows } from '../ui/maximize';

/**
 * What a scenario's steps can ask for, besides Playwright's own fixtures (page, context, ...): the test-scoped
 * fixtures, created new for every test (with playwright-bdd, every scenario). The worker-scoped ones are in
 * WorkerFixtures. The names follow Playwright's convention: test.extend<TestFixtures, WorkerFixtures>.
 */
type TestFixtures = {
    /** Collects the scenario's log lines (core/log.ts) and attaches them to its report as "log". Automatic. */
    scenarioLog: void;
    /** Data the steps of the scenario share, under typed keys (core/keys.ts). */
    data: ScenarioState;
    /** Clean-up actions for resources outside the browser (messages, files ...), run after the scenario. */
    cleanup: Cleanup;
    /** Which window the scenario is on; no browser of its own, so hooks can read it in API-only scenarios. */
    ui: UiState;
    /**
     * Self-healing of the scenario's locators (src/healing/, docs/healing.md): every page object's elements on any
     * window of the scenario heal through it. Attaches the heals to the scenario's reports.
     */
    healer: Healer;
    /** Moves between the app's windows (popups); `windows.current()` is the page the scenario is on. */
    windows: WindowNavigator;
    /** The scenario's page objects, the same as agentic-qa-java's Pages: `pages.customers()`, `pages.price()`. */
    pages: Pages;
    /** Sends and records the scenario's API calls: each request and response is attached to the step that made it. */
    apiLog: ApiLog;
    /** Any REST API, without a class of its own (api/ApiClient.ts); deletes what it registered after the scenario. */
    api: ApiClient;
    /** The customers API, on the scenario's browser context: same cookies and session as the GUI steps. */
    customersApi: CustomersApi;
};

/** Fixtures shared by all the scenarios of one worker process (`{ scope: 'worker' }`): none of the framework's own yet. */
type WorkerFixtures = {};

const scenarioLogger = Logger.of('Scenario');
const healingLogger = Logger.of('Healer');

const failed = (info: { status?: string; expectedStatus: string }) => info.status !== info.expectedStatus;

/**
 * The framework's test object: Playwright's test (via playwright-bdd) extended with the fixtures above. Each
 * scenario gets new instances, so parallel scenarios share nothing. A fixture is only created when a step or hook
 * asks for it: an API-only scenario never starts a browser page.
 */
export const test = bddTest.extend<TestFixtures, WorkerFixtures>({
    scenarioLog: [
        async ({}, use, testInfo) => {
            startScenarioLog(testInfo.title);
            await use();
            for (const error of testInfo.errors)
                scenarioLogger.error('{}', (error.message ?? String(error.value)).split('\n')[0]);
            const lines = endScenarioLog(testInfo.title, testInfo.status ?? 'unknown');
            if (lines.length) await testInfo.attach('log', { body: lines.join('\n'), contentType: 'text/plain' });
        },
        { auto: true },
    ],

    data: async ({}, use) => {
        await use(new ScenarioState());
    },

    cleanup: async ({}, use, testInfo) => {
        const cleanup = new Cleanup();
        await use(cleanup);
        const failures = await cleanup.runAll();
        if (failures.length)
            await testInfo.attach('clean-up failures', { body: failures.join('\n'), contentType: 'text/plain' });
    },

    ui: async ({}, use) => {
        await use(new UiState());
    },

    // MAXIMIZE=true in a headed run (HEADLESS=false or --headed): no viewport, so pages use the real window size,
    // the same as agentic-qa-java. Decided here, not in playwright.config.ts, which does not see --headed.
    viewport: async ({ viewport, headless }, use) => {
        await use(maximizes(headless) ? null : viewport);
    },

    // Playwright's page, registered as the scenario's first window as soon as anything uses it. With MAXIMIZE=true
    // in a headed run, it and every window opened after it are maximized.
    page: async ({ page, ui, headless }, use) => {
        ui.current ??= page;
        if (maximizes(headless)) await maximizeWindows(page.context());
        await use(page);
    },

    healer: async ({ page }, use, testInfo) => {
        const healer = new Healer().attachTo(page.context());
        healer.scenario = testInfo.title;
        await use(healer);
        // Torn down before the page closes, so a failed scenario's lookups can be counted again on the page.
        const heals = healer.events();
        if (heals.length) {
            const text = heals.map(summary).join('\n');
            await testInfo.attach('self-healing', {
                body: `Locators healed - update the locator file (src/pages/locators):\n${text}`,
                contentType: 'text/plain',
            });
            await testInfo.attach(HEALS_ATTACHMENT, {
                body: JSON.stringify(heals, null, 2),
                contentType: 'application/json',
            });
        }
        if (failed(testInfo) && healer.lookups().length) {
            const lookups = await healer.describeLookups();
            healingLogger.info('Elements looked up last (newest first):\n{}', lookups);
            await testInfo.attach('element lookups', { body: lookups, contentType: 'text/plain' });
        }
    },

    // The same as agentic-qa-java's WindowNavigator(session, pages), the page standing in for session.page(): it
    // creates the page object of every window it opens through the scenario's Pages.
    windows: async ({ page, pages, ui }, use, testInfo) => {
        await use(new WindowNavigator(page, pages, ui));
        // Torn down before the page closes: a full-page screenshot of the window the scenario ended on.
        const window = ui.current;
        if (failed(testInfo) && window && !window.isClosed()) {
            const png = await window.screenshot({ fullPage: true }).catch(() => undefined);
            if (png) await testInfo.attach('failure screenshot', { body: png, contentType: 'image/png' });
        }
    },

    pages: async ({ page, healer: _healer }, use) => {
        await use(new Pages(page));
    },

    // Every API call is attached at the step that made it: "Request: ..." and "Response: ..." (src/api/ApiLog.ts).
    apiLog: async ({}, use, testInfo) => {
        await use(new ApiLog((name, text) => testInfo.attach(name, { body: text, contentType: 'text/plain' })));
    },

    api: async ({ context, apiLog }, use, testInfo) => {
        const api = new ApiClient(context.request, apiLog);
        await use(api);
        // Torn down before the context closes, so the deletes still have the scenario's session.
        const failures = await api.runDeletes();
        if (failures.length)
            await testInfo.attach('clean-up failures', { body: failures.join('\n'), contentType: 'text/plain' });
    },

    customersApi: async ({ context, apiLog }, use, testInfo) => {
        const api = new CustomersApi(context.request, apiLog);
        await use(api);
        // Torn down before the context closes, so the deletes still have the scenario's session.
        const failures = await api.deleteTracked();
        if (failures.length)
            await testInfo.attach('clean-up failures', { body: failures.join('\n'), contentType: 'text/plain' });
    },
});

export const { Given, When, Then, Step, Before, After, BeforeStep, AfterStep } = createBdd(test);
export { expect } from '@playwright/test';

/**
 * Before every step: its data table (as CSV, which Allure shows as a table) or doc string, attached to the step, so
 * the reports show what the step was given. playwright-bdd passes them to the step function only, so they are read
 * from the feature file (src/reporting/stepDataReader.ts).
 */
BeforeStep(async ({ $bddContext, $testInfo }) => {
    const { config, featureUri, bddTestData, stepIndex } = $bddContext;
    const step = bddTestData.steps[stepIndex];
    if (!step) return;
    const data = readStepData(path.resolve(config.configDir, featureUri), step.gherkinStepLine, bddTestData.pickleLine);
    if (data?.kind === 'table') {
        await $testInfo.attach('Data table', { body: tableAsCsv(data.rows), contentType: 'text/csv' });
    } else if (data) {
        await $testInfo.attach('Doc string', { body: data.text, contentType: 'text/plain' });
    }
});

/**
 * After every step: a screenshot of the window the scenario is on (not always the first window), when
 * SCREENSHOT_EVERY_STEP is on and the scenario has opened a page. API steps before any page get none. JPEG, several
 * times smaller than PNG, because every step's screenshot is embedded in the Extent report; the failure screenshot
 * stays PNG.
 */
AfterStep(async ({ ui, $testInfo, $step }) => {
    if (!env.screenshotEveryStep || !ui.current || ui.current.isClosed()) return;
    if (ui.current.url() === 'about:blank') return; // nothing opened yet, for example after an API step
    const jpeg = await ui.current.screenshot({ type: 'jpeg', quality: STEP_SCREENSHOT_QUALITY }).catch(() => undefined);
    if (jpeg) await $testInfo.attach($step.title || 'step', { body: jpeg, contentType: 'image/jpeg' });
});

/** JPEG quality of the step screenshots: text stays readable at a fraction of the PNG's size. */
const STEP_SCREENSHOT_QUALITY = 75;
