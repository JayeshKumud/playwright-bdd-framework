import { BrowserContext, Page } from '@playwright/test';
import { env } from '../config/env';
import { Logger } from '../core/log';

const log = Logger.of(__filename);

/**
 * Whether windows are maximized: `MAXIMIZE=true` and a headed run. Uses the `headless` fixture, which sees
 * `--headed`.
 *
 * @param headless - Playwright's headless fixture
 */
export function maximizes(headless: boolean): boolean {
    return env.maximize && !headless;
}

/**
 * Maximizes every window of a context, now and as popups open. Chromium only.
 *
 * @example
 * if (maximizes(headless)) await maximizeWindows(page.context());
 */
export async function maximizeWindows(context: BrowserContext): Promise<void> {
    if (context.browser()?.browserType().name() !== 'chromium') return;
    context.on('page', (window) => void maximize(window));
    await Promise.all(context.pages().map(maximize));
}

/** Maximizes one window; failures are only logged. */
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
