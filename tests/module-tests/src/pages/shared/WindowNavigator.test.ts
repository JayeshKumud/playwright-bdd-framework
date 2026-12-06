import { expect, test } from '@playwright/test';
import { Page } from '@playwright/test';
import { HomePage } from '../fe-module/HomePage';
import { PricePage } from '../fe-module/PricePage';
import { Pages } from '../Pages';
import { CustomersPage } from '../sample/CustomersPage';
import { Window } from '../Window';
import { GenericPage } from './GenericPage';
import { UiState, WindowNavigator } from './WindowNavigator';

/**
 * WindowNavigator on real pages (page.setContent), without the application: whichever way the next page opens,
 * open() returns it only once it has finished loading (SharedElements.waitUntilReady), and current() is the page
 * object of the window the scenario is on.
 */

/** @returns a WindowNavigator for a scenario whose first window is `page` */
const navigatorOn = (page: Page) => new WindowNavigator(page, new Pages(page), new UiState());

/**
 * Script that fills `doc` and shows a spinner in it that it removes after 500 ms, as an app does while it loads its
 * data.
 */
const LOAD = (doc: string, html = '<h1>Next</h1>') =>
    `${doc}.body.innerHTML = '${html}<div class="spinner" style="width: 20px; height: 20px"></div>';` +
    `setTimeout(() => ${doc}.querySelector('.spinner').remove(), 500);`;

test.describe('WindowNavigator.open waits until the next page has loaded', () => {
    test('a new window', async ({ page }) => {
        await page.setContent(
            `<button onclick="next()">open</button><script>function next() { const w = window.open('', '_blank'); w.document.title = 'Next'; ${LOAD('w.document')} }</script>`,
        );
        const windows = navigatorOn(page);
        const next = await windows.open(() => page.locator('button').click(), 'Next');
        expect(next).not.toBe(page);
        expect(await next.locator('.spinner').count(), 'spinners left when open() returned').toBe(0);
        expect(windows.current().window(), 'the current window').toBe(next);
        expect(windows.current(), 'a window with no page object of its own').toBeInstanceOf(GenericPage);
    });

    test('a page replaced in the same window', async ({ page }) => {
        await page.setContent(
            `<title>First</title><button onclick="next()">replace</button><script>function next() { document.title = 'Next'; ${LOAD('document')} }</script>`,
        );
        const windows = navigatorOn(page);
        const next = await windows.open(() => page.locator('button').click(), 'Next');
        expect(next).toBe(page);
        expect(await next.locator('.spinner').count(), 'spinners left when open() returned').toBe(0);
    });
});

/**
 * The home page with the app's dropdown (locators/common.json): its "Price Booking" option opens the Price window,
 * with its Search Data button (locators/price.json), which loads for 500 ms.
 */
const SEARCH_DATA = `<button type="button" data-testid="search"><div>Search Data</div></button>`;
const HOME_WITH_DROPDOWN =
    `<title>${HomePage.TITLE}</title><h1>Home</h1>` +
    `<button data-testid="dropdown-menu-home" onclick="document.getElementById('menu').hidden = false">Add tool</button>` +
    `<ul aria-label="Dropdown Menu" id="menu" hidden><li onclick="openPrice()"><span>Price Booking</span></li></ul>` +
    `<script>window.opened = 0; function openPrice() { window.opened++; const w = window.open('', '_blank'); ` +
    `w.document.title = 'Price Booking'; ${LOAD('w.document', SEARCH_DATA)} }</script>`;

test.describe('WindowNavigator.switchToWindow', () => {
    test('opens a window from the dropdown, waits until it has loaded, and switches back without a click', async ({
        page,
    }) => {
        await page.setContent(HOME_WITH_DROPDOWN);
        const pages = new Pages(page);
        const windows = new WindowNavigator(page, pages, new UiState());
        expect(windows.current(), 'before any switch').toBe(pages.home());

        const price = await windows.switchToWindow<PricePage>(Window.PRICE_BOOKING);
        expect(price, "the Price window's page object").toBeInstanceOf(PricePage);
        expect(price.window()).not.toBe(page);
        await expect(price.window()).toHaveTitle('Price Booking');
        expect(await price.window().locator('.spinner').count(), 'spinners left when switchToWindow returned').toBe(0);
        expect(windows.current(), 'the current page').toBe(price);
        expect(pages.price(), 'pages.price() after the switch').toBe(price);

        expect(await windows.switchToWindow(Window.HOME)).toBe(pages.home());
        expect(windows.current().window()).toBe(page);
        expect(await windows.switchToWindow(Window.PRICE_BOOKING)).toBe(price);
        expect(await page.evaluate(() => (window as unknown as { opened: number }).opened), 'times opened').toBe(1);
    });
});

test.describe('WindowNavigator.makeCurrent', () => {
    test('a page opened by its URL becomes the current page, and the grid steps read its own table', async ({
        page,
    }) => {
        await page.setContent(
            `<title>${CustomersPage.TITLE}</title><input id="search-input">` +
                `<table id="customers-table"><thead><tr><th>Name</th><th>Status</th></tr></thead><tbody>` +
                `<tr class="customer-row"><td>Ada Lovelace 3f9c2a1b</td><td>active</td></tr></tbody></table>`,
        );
        const pages = new Pages(page);
        const windows = new WindowNavigator(page, pages, new UiState());

        await windows.makeCurrent(pages.customers());
        const current = windows.current();
        expect(current, 'the current page').toBe(pages.customers());
        expect(current.uniqueColumns, 'columns with unique names').toEqual(['Name']);
        const grid = await current.grid().waitUntilLoaded(); // the plain table, not AG Grid
        expect(await grid.columnValues('Status')).toEqual(['active']);
    });
});

/**
 * The Price window as a page opened by its URL would show it: its title, its Search Data button, and its dropdown,
 * whose "Customer Window" option opens the Customer window.
 */
const PRICE_BY_URL =
    `<title>${PricePage.TITLE}</title>${SEARCH_DATA}` +
    `<button data-testid="dropdown-menu-price" onclick="document.getElementById('menu').hidden = false">Price Booking</button>` +
    `<ul aria-label="Dropdown Menu" id="menu" hidden><li onclick="openCustomer()"><span>Customer Window</span></li></ul>` +
    `<script>window.opened = 0; function openCustomer() { window.opened++; const w = window.open('', '_blank'); ` +
    `w.document.title = 'Customer Window'; ${LOAD('w.document')} }</script>`;

test.describe('WindowNavigator with a window opened without it (page.goto)', () => {
    test('in the first window: switchTo gives its page object, and its dropdown opens the next window', async ({
        page,
    }) => {
        await page.setContent(PRICE_BY_URL); // as page.goto(priceUrl) would show it
        const pages = new Pages(page);
        const windows = new WindowNavigator(page, pages, new UiState());

        await windows.switchTo(PricePage.TITLE);
        const price = windows.current();
        expect(price, 'the current page after switchTo').toBeInstanceOf(PricePage);
        expect(price.window()).toBe(page);
        expect(pages.price(), 'pages.price() is the same object').toBe(price);
        expect(await windows.switchToWindow(Window.PRICE_BOOKING), 'switchToWindow, without a click').toBe(price);

        const customer = await windows.switchToWindow(Window.CUSTOMER_WINDOW); // from the Price window's dropdown
        await expect(customer.window()).toHaveTitle('Customer Window');
        expect(customer.window()).not.toBe(page);
        expect(await page.evaluate(() => (window as unknown as { opened: number }).opened), 'times opened').toBe(1);

        expect(await windows.switchToWindow(Window.PRICE_BOOKING), 'back to Price').toBe(price);
    });

    test('in a new tab: switchTo gives its page object, and switchToWindow finds it', async ({ page, context }) => {
        const pages = new Pages(page);
        const windows = new WindowNavigator(page, pages, new UiState());
        const tab = await context.newPage();
        await tab.setContent(PRICE_BY_URL);

        await windows.switchTo(PricePage.TITLE);
        const price = windows.current();
        expect(price, 'the current page after switchTo').toBeInstanceOf(PricePage);
        expect(price.window()).toBe(tab);
        expect(await windows.switchToWindow(Window.HOME)).toBe(pages.home());
        expect(await windows.switchToWindow(Window.PRICE_BOOKING), 'switchToWindow, without a click').toBe(price);
    });
});
