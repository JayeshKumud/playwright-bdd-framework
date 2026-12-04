import { expect, test } from '@playwright/test';
import { Window } from '../Window';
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

/** The app's dropdown (locators/common.json): its "Price Booking" option opens the Price window, which loads for 500 ms. */
const HOME_WITH_DROPDOWN =
    `<title>Home</title><h1>Home</h1>` +
    `<button data-testid="dropdown-menu-home" onclick="document.getElementById('menu').hidden = false">Add tool</button>` +
    `<ul aria-label="Dropdown Menu" id="menu" hidden><li onclick="openPrice()"><span>Price Booking</span></li></ul>` +
    `<script>window.opened = 0; function openPrice() { window.opened++; const w = window.open('', '_blank'); ` +
    `w.document.title = 'Price Booking'; ${LOAD('w.document')} }</script>`;

test.describe('WindowNavigator.switchToWindow', () => {
    test('opens a window from the dropdown, waits until it has loaded, and switches back without a click', async ({
        page,
    }) => {
        await page.setContent(HOME_WITH_DROPDOWN);
        const windows = new WindowNavigator(page, new UiState());

        const price = await windows.switchToWindow(Window.PRICE_BOOKING);
        expect(price).not.toBe(page);
        await expect(price).toHaveTitle('Price Booking');
        expect(await price.locator('.spinner').count(), 'spinners left when switchToWindow returned').toBe(0);

        expect(await windows.switchToWindow(Window.HOME)).toBe(page);
        expect(await windows.switchToWindow(Window.PRICE_BOOKING)).toBe(price);
        expect(await page.evaluate(() => (window as unknown as { opened: number }).opened), 'times opened').toBe(1);
    });
});
