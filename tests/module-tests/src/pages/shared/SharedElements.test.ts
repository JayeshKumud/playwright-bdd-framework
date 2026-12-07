import { expect, test } from '@playwright/test';
import { env } from '../../config/env';
import { FingerprintStore } from '../../healing/FingerprintStore';
import { Healer } from '../../healing/Healer';
import { expectSameElement } from '../expectSameElement';
import { SharedElements } from './SharedElements';

/** SharedElements.waitUntilReady: late pages, loaders, and how it fails. */

/** A page that shows its heading after `ms`. */
const drawnAfter = (ms: number) =>
    `<div id="app"></div><script>setTimeout(() => { document.getElementById('app').innerHTML = '<h1>Ready</h1>'; }, ${ms});</script>`;

/** A page with a loader removed after `ms`. */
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

/** Each locator finds the element its old CSS selector found, and not the look-alikes with similar text. */
const APP = `
  <button aria-label="Help">?</button>
  <button aria-label="Keyboard shortcuts">K</button>
  <button aria-label="Help center">?</button>
  <button type="button" data-testid="button"><div>Log Out</div></button>
  <button type="button" data-testid="button"><div>Log Out now</div></button>
  <button data-testid="dropdown-menu-price">Price Booking</button>
  <div data-testid="dropdown-menu-list">
    <ul aria-label="Dropdown Menu"><li><span>Price Booking</span></li><li><span>Price Booking Copy</span></li></ul>
  </div>
  <div class="main-heading_filter_item">
    <div class="dropdownV2-container"><p class="dropdownV2-label">TEST1</p><input data-testid="dropdown-v2-input"></div>
    <div class="dropdownV2-container"><p class="dropdownV2-label">TEST10</p><input data-testid="dropdown-v2-input"></div>
  </div>`;

test.describe('SharedElements locators', () => {
    test.beforeEach(async ({ page }) => {
        // healing on, with an in-memory baseline
        new Healer(FingerprintStore.inMemory(), { ...env.healing, enabled: true }).attachTo(page.context());
        await page.setContent(APP);
    });

    test('find the same elements as the old selectors', async ({ page }) => {
        const shared = new SharedElements(page);
        await expectSameElement(page, shared.helpButton(), "button[aria-label='Help']");
        await expectSameElement(page, shared.keyboardShortcutsButton(), "button[aria-label='Keyboard shortcuts']");
        await expectSameElement(
            page,
            shared.textButton('Log Out'),
            "button[type='button'][data-testid='button']:has(div:text-is('Log Out'))",
        );
        await expectSameElement(page, shared.dropdownButton(), "button[data-testid^='dropdown-menu']");
        await expectSameElement(
            page,
            shared.dropdownOption('Price Booking'),
            "ul[aria-label='Dropdown Menu'] li span:text-is('Price Booking')",
        );
        await expectSameElement(
            page,
            shared.filterDropdownInput('TEST1'),
            ".main-heading_filter_item .dropdownV2-container:has(p.dropdownV2-label:text-is('TEST1')) input[data-testid='dropdown-v2-input']",
        );
    });

    test('heal, named after SharedElements and the value they were given', async ({ page }) => {
        const shared = new SharedElements(page);
        await shared.textButton('Log Out').click();
        await shared.dropdownOption('Price Booking').click();
        const healer = Healer.of(page);
        const code = [
            "getByRole('button', { name: 'Log Out', exact: true })",
            "getByRole('list', { name: 'Dropdown Menu' }).getByText('Price Booking', { exact: true })",
        ];
        expect(healer.lookups().map((l) => l.key)).toEqual(code.map((c) => `SharedElements > ${c}`));
        // without describe(), reports name an element by its code
        expect(healer.lookups().map((l) => l.description)).toEqual(code);
    });
});
