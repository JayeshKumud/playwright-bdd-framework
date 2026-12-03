import { expect, test } from '@playwright/test';
import { SharedElements } from './SharedElements';

/**
 * SharedElements.waitUntilReady on real pages (page.setContent), without the application: a page that draws itself
 * late, a loader that goes away, a hidden loader, and the two ways it fails.
 */

/** A page that shows its heading only after `ms`, the way a single-page app draws itself after its scripts run. */
const drawnAfter = (ms: number) =>
    `<div id="app"></div><script>setTimeout(() => { document.getElementById('app').innerHTML = '<h1>Ready</h1>'; }, ${ms});</script>`;

/** A page with a heading and a visible loader that is removed after `ms`. */
const loaderFor = (ms: number, loader = '<div class="spinner" style="width: 20px; height: 20px"></div>') =>
    `<h1>Page</h1>${loader}<script>setTimeout(() => document.querySelector('#loader > *').remove(), ${ms});</script>`.replace(
        loader,
        `<div id="loader">${loader}</div>`,
    );

test.describe('SharedElements.waitUntilReady', () => {
    test('waits for a page that draws itself after it has loaded', async ({ page }) => {
        await page.setContent(drawnAfter(500));
        const start = Date.now();
        await new SharedElements(page).waitUntilReady(5_000);
        expect(Date.now() - start).toBeGreaterThanOrEqual(400);
        await expect(page.locator('h1')).toBeVisible();
    });

    test('waits until a visible loader has gone', async ({ page }) => {
        await page.setContent(loaderFor(500));
        const start = Date.now();
        await new SharedElements(page).waitUntilReady(5_000);
        expect(Date.now() - start).toBeGreaterThanOrEqual(400);
        await expect(page.locator('.spinner')).toHaveCount(0);
    });

    test('recognises a loader by its attribute or tag, not only its class', async ({ page }) => {
        for (const loader of [
            '<section aria-busy="true" style="display: block; height: 20px">loading</section>',
            '<mat-progress-bar style="display: block; height: 4px"></mat-progress-bar>',
        ]) {
            await page.setContent(loaderFor(400, loader));
            const start = Date.now();
            await new SharedElements(page).waitUntilReady(5_000);
            expect(Date.now() - start, loader).toBeGreaterThanOrEqual(300);
        }
    });

    test('passes at once on a ready page, and ignores a loader the page keeps hidden', async ({ page }) => {
        await page.setContent('<h1>Page</h1><div class="loading" style="display: none">Loading...</div>');
        const start = Date.now();
        await new SharedElements(page).waitUntilReady(5_000);
        expect(Date.now() - start).toBeLessThan(2_000);
    });

    test('fails when a loader stays visible', async ({ page }) => {
        await page.setContent(
            '<h1>Page</h1><mat-spinner style="display: block; width: 20px; height: 20px"></mat-spinner>',
        );
        await expect(new SharedElements(page).waitUntilReady(1_000)).rejects.toThrow(/has finished loading/);
    });

    test('fails when the page stays blank', async ({ page }) => {
        await page.setContent('<div id="app"></div>');
        await expect(new SharedElements(page).waitUntilReady(1_000)).rejects.toThrow(/shows something/);
    });
});
