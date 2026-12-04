import { BrowserContext, Page } from '@playwright/test';
import { env } from '../config/env';
import { Logger } from '../core/log';

const log = Logger.of(__filename);

/**
 * Whether the scenario's windows are real, maximized windows instead of the fixed viewport, the same as
 * agentic-qa-java's BrowserPool.maximized(): `MAXIMIZE=true` and a headed run. A headless browser has no window to
 * maximize, so it keeps the viewport and screenshots are the same size on every machine.
 *
 * It takes Playwright's `headless` fixture, not HEADLESS from the env files: `--headed` (the VS Code debug
 * configurations, `npm run bdd:test:headed`, "Show browser" in the Playwright extension) is applied after
 * playwright.config.ts is read, so only the fixtures see it.
 *
 * @param headless - Playwright's headless fixture: whether this run's browser is headless
 * @returns true if MAXIMIZE is on and the browser is headed
 */
export function maximizes(headless: boolean): boolean {
    return env.maximize && !headless;
}

/**
 * Maximizes every window of a browser context: the windows open now and every window opened after this, the first
 * window and each popup. agentic-qa-java maximizes the first window only (`--start-maximized`); Chromium gives a
 * popup the size the app asked for in `window.open`, or its own default, so each window is maximized when it opens.
 * Chromium (Edge, Chrome) only: other browsers keep their windows as they are.
 *
 * @param context - the scenario's browser context
 *
 * @example
 * if (maximizes(headless)) await maximizeWindows(page.context());
 */
export async function maximizeWindows(context: BrowserContext): Promise<void> {
    if (context.browser()?.browserType().name() !== 'chromium') return;
    context.on('page', (window) => void maximize(window));
    await Promise.all(context.pages().map(maximize));
}

/**
 * Maximizes one window through Chromium's DevTools protocol. Never fails the scenario: a window that closes at once,
 * or a browser that refuses, is only logged.
 *
 * @param window - the window
 */
export async function maximize(window: Page): Promise<void> {
    try {
        const cdp = await window.context().newCDPSession(window);
        const { windowId } = await cdp.send('Browser.getWindowForTarget');
        await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'maximized' } });
        await cdp.detach();
    } catch (e) {
        if (!window.isClosed()) log.warn('Could not maximize the window "{}": {}', window.url(), (e as Error).message);
    }
}
