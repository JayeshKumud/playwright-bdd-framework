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

/** The framework's per-scenario fixtures. */
type TestFixtures = {
    /** Attaches the scenario's log lines. Automatic. */
    scenarioLog: void;
    /** Data the steps share, under typed keys. */
    data: ScenarioState;
    /** Clean-up actions, run after the scenario. */
    cleanup: Cleanup;
    /** Which window the scenario is on. */
    ui: UiState;
    /** The scenario's self-healing; attaches its heals to the reports. */
    healer: Healer;
    /** Moves between the app's windows. */
    windows: WindowNavigator;
    /** The scenario's page objects: `pages.price()`. */
    pages: Pages;
    /** Records the scenario's API calls. */
    apiLog: ApiLog;
    /** Any REST API; deletes what it registered after the scenario. */
    api: ApiClient;
    /** The sample app's typed API client. */
    customersApi: CustomersApi;
};

/** Worker-scoped fixtures: none yet. */
type WorkerFixtures = {};

const scenarioLogger = Logger.of('Scenario');
const healingLogger = Logger.of('Healer');

const failed = (info: { status?: string; expectedStatus: string }) => info.status !== info.expectedStatus;

/** Playwright's test with the fixtures above, created only when used. */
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

    // MAXIMIZE=true in a headed run: no viewport. Decided here, since the config does not see --headed.
    viewport: async ({ viewport, headless }, use) => {
        await use(maximizes(headless) ? null : viewport);
    },

    // Playwright's page, registered as the first window; maximized with MAXIMIZE=true.
    page: async ({ page, ui, headless }, use) => {
        ui.current ??= page;
        if (maximizes(headless)) await maximizeWindows(page.context());
        await use(page);
    },

    healer: async ({ page }, use, testInfo) => {
        const healer = new Healer().attachTo(page.context());
        healer.scenario = testInfo.title;
        await use(healer);
        // Torn down before the page closes, so failed lookups can be counted again.
        const heals = healer.events();
        if (heals.length) {
            const text = heals.map((h) => `${summary(h)} - update ${h.file}`).join('\n');
            await testInfo.attach('self-healing', {
                body: `Locators healed - update the locator file (src/pages/locators) or the page object's line:\n${text}`,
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

    // Creates the page object of every window it opens through the scenario's Pages.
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

    // Every API call is attached at the step that made it.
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

/** Before every step: attaches its data table (CSV) or doc string. */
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

/** After every step: a JPEG of the current window, with SCREENSHOT_EVERY_STEP and an open page. */
AfterStep(async ({ ui, $testInfo, $step }) => {
    if (!env.screenshotEveryStep || !ui.current || ui.current.isClosed()) return;
    if (ui.current.url() === 'about:blank') return; // nothing opened yet, for example after an API step
    const jpeg = await ui.current.screenshot({ type: 'jpeg', quality: STEP_SCREENSHOT_QUALITY }).catch(() => undefined);
    if (jpeg) await $testInfo.attach($step.title || 'step', { body: jpeg, contentType: 'image/jpeg' });
});

/** JPEG quality of step screenshots. */
const STEP_SCREENSHOT_QUALITY = 75;
