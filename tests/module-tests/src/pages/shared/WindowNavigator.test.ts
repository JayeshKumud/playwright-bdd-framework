import { expect, test } from '@playwright/test';
import { UiState, WindowNavigator } from './WindowNavigator';

/**
 * WindowNavigator.open on real pages (page.setContent), without the application: whichever way the next page opens,
 * open() returns it only once it has finished loading (SharedElements.waitUntilReady).
 */

/** Script that shows a spinner in `doc` and removes it after 500 ms, as an app does while it loads its data. */
const LOAD = (doc: string) =>
    `${doc}.body.innerHTML = '<h1>Next</h1><div class="spinner" style="width: 20px; height: 20px"></div>';` +
    `setTimeout(() => ${doc}.querySelector('.spinner').remove(), 500);`;

test.describe('WindowNavigator.open waits until the next page has loaded', () => {
    test('a new window', async ({ page }) => {
        await page.setContent(
            `<button onclick="next()">open</button><script>function next() { const w = window.open('', '_blank'); w.document.title = 'Next'; ${LOAD('w.document')} }</script>`,
        );
        const windows = new WindowNavigator(page, new UiState());
        const next = await windows.open(() => page.locator('button').click(), 'Next');
        expect(next).not.toBe(page);
        expect(await next.locator('.spinner').count(), 'spinners left when open() returned').toBe(0);
        expect(windows.current).toBe(next);
    });

    test('a page replaced in the same window', async ({ page }) => {
        await page.setContent(
            `<title>First</title><button onclick="next()">replace</button><script>function next() { document.title = 'Next'; ${LOAD('document')} }</script>`,
        );
        const windows = new WindowNavigator(page, new UiState());
        const next = await windows.open(() => page.locator('button').click(), 'Next');
        expect(next).toBe(page);
        expect(await next.locator('.spinner').count(), 'spinners left when open() returned').toBe(0);
    });
});
