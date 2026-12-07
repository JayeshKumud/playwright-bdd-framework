import * as fs from 'fs';
import { expect, Locator, Page, test } from '@playwright/test';
import { PageComponent } from '../pages/PageComponent';
import { FingerprintStore } from './FingerprintStore';
import { HealingSettings, Healer } from './Healer';
import { plainLocator } from './HealingLocator';
import { plainPage } from './HealingPage';

/** Healing of locators written in page objects: capture, heal reports, and what never heals. */

/** A page object written with Playwright locators. */
class SearchPage extends PageComponent {
    readonly searchButton = this.page.getByRole('button', { name: 'Search' }).describe('search button');
    readonly email = this.page.getByLabel('Email');
    readonly save = this.page.getByTestId('save');
    readonly noResults = this.plainPage.getByText('No customers found');

    deleteButton(name: string): Locator {
        return this.page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Delete' });
    }
}

const FORM = `
  <title>Customers</title>
  <form onsubmit="return false">
    <label for="email">Email</label><input id="email" name="email" type="email">
    <button id="search-button" type="submit" onclick="this.dataset.clicked = 'yes'">Search</button>
    <button id="add-button" type="submit">Add Customer</button>
    <button data-testid="save" title="Save the customer">Save</button>
  </form>
  <table>
    <tr><td>Ada Lovelace</td><td><button id="delete-ada">Delete</button></td></tr>
    <tr><td>Alan Turing</td><td><button id="delete-alan">Delete</button></td></tr>
  </table>`;

/** The line of this file holding `text`, as heals report it. */
function lineOf(text: string): string {
    const lines = fs.readFileSync(__filename, 'utf8').split('\n');
    return `src/healing/HealingPage.test.ts:${lines.findIndex((l) => l.includes(text)) + 1}`;
}

function setUp(page: Page, settings: Partial<HealingSettings> = {}) {
    const store = FingerprintStore.inMemory();
    const healer = new Healer(store, {
        enabled: true,
        probeTimeoutMs: 300,
        minScore: 0.6,
        minMargin: 0.15,
        reportDir: test.info().outputPath('healing'),
        ...settings,
    }).attachTo(page.context());
    return { healer, store, search: new SearchPage(page) };
}

const BUTTON_KEY = "SearchPage > getByRole('button', { name: 'Search' })";

test.describe('Locators written in page objects', () => {
    test('a getByRole button heals when its name changes; the heal names the line and gives the new locator', async ({
        page,
    }) => {
        const { healer, store, search } = setUp(page);
        await page.setContent(FORM);
        await search.searchButton.click();
        expect(store.get(BUTTON_KEY)).toEqual({
            tag: 'button',
            id: 'search-button',
            type: 'submit',
            text: 'Search',
            role: 'button',
            accessibleName: 'Search',
            container: 'form',
        });

        // a release renames the button
        await page.setContent(FORM.replace('>Search</button>', '>Find</button>'));
        await search.searchButton.click();
        await expect(page.locator('#search-button')).toHaveAttribute('data-clicked', 'yes');

        const [heal, ...more] = healer.events();
        expect(more).toEqual([]);
        expect(heal).toMatchObject({
            key: BUTTON_KEY,
            description: 'search button',
            file: lineOf('readonly searchButton'),
            oldSelector: "getByRole('button', { name: 'Search' })",
            newSelector: "getByRole('button', { name: 'Find', exact: true })",
            code: true,
        });
        // the heal is reused, and assertions heal too
        await expect(search.searchButton).toHaveText('Find');
        expect(healer.events()).toHaveLength(1);
    });

    test('getByLabel heals when the label changes', async ({ page }) => {
        const { healer, search } = setUp(page);
        await page.setContent(FORM);
        await search.email.fill('ada@example.com');
        await page.setContent(FORM.replace('>Email</label>', '>E-mail address</label>'));
        await search.email.fill('grace@example.com');
        await expect(page.locator('#email')).toHaveValue('grace@example.com');
        expect(healer.events().map((h) => h.newSelector)).toEqual([
            "getByRole('textbox', { name: 'E-mail address', exact: true })",
        ]);
    });

    test('getByTestId heals when the test id changes, by the fingerprint of the test id, title and text', async ({
        page,
    }) => {
        const { healer, store, search } = setUp(page);
        await page.setContent(FORM);
        await search.save.click();
        expect(store.get("SearchPage > getByTestId('save')")).toEqual({
            tag: 'button',
            text: 'Save',
            role: 'button',
            title: 'Save the customer',
            testId: 'save',
            accessibleName: 'Save',
            container: 'form',
        });
        await page.setContent(FORM.replace('data-testid="save"', 'data-testid="save-customer"'));
        await search.save.click();
        expect(healer.events().map((h) => h.newSelector)).toEqual(["getByTestId('save-customer')"]);
    });

    test('a chain is one element: its key is the whole chain, and each value has its own', async ({ page }) => {
        const { store, search } = setUp(page);
        await page.setContent(FORM);
        await search.deleteButton('Ada').click();
        await search.deleteButton('Alan').click();
        expect(store.keys()).toEqual([
            "SearchPage > getByRole('row').filter({ hasText: 'Ada' }).getByRole('button', { name: 'Delete' })",
            "SearchPage > getByRole('row').filter({ hasText: 'Alan' }).getByRole('button', { name: 'Delete' })",
        ]);
        // the button's fingerprint, not the row's
        expect(store.get(store.keys()[0])?.id).toBe('delete-ada');
    });

    test('describe() names the element and keeps its key', async ({ page }) => {
        const { store, search } = setUp(page);
        await page.setContent(FORM);
        await search.page.getByRole('button', { name: 'Search' }).click();
        await search.searchButton.click();
        expect(store.keys()).toEqual([BUTTON_KEY]);
        expect(String(search.searchButton)).toBe('search button');
    });

    test('counts, "not" and "hidden" checks never start a heal', async ({ page }) => {
        const { healer, search } = setUp(page);
        await page.setContent(FORM);
        await search.searchButton.click();
        await page.setContent(FORM.replace('>Search</button>', '>Find</button>'));
        await expect(search.searchButton).toHaveCount(0);
        await expect(search.searchButton).toBeHidden();
        await expect(search.searchButton).not.toBeVisible();
        expect(await search.searchButton.isVisible()).toBe(false);
        expect(healer.events()).toEqual([]);
    });

    test('plainPage locators never heal and are never captured', async ({ page }) => {
        const { healer, store, search } = setUp(page);
        await page.setContent('<p>No customers found</p>');
        await expect(search.noResults).toBeVisible();
        expect(store.keys()).toEqual([]);
        expect(healer.lookups()).toEqual([]);
        expect(plainLocator(search.noResults)).toBe(search.noResults);
    });

    test('without a baseline nothing heals and the step fails with the normal error', async ({ page }) => {
        const { healer, search } = setUp(page);
        await page.setContent(FORM.replace('>Search</button>', '>Find</button>'));
        await expect(search.searchButton.click({ timeout: 500 })).rejects.toThrow(
            "waiting for getByRole('button', { name: 'Search' })",
        );
        expect(healer.events()).toEqual([]);
        expect(healer.lookups().at(-1)?.outcome).toContain('no baseline fingerprint');
    });

    test('HEALING_ENABLED=false makes them plain Playwright locators', async ({ page }) => {
        const { store, search } = setUp(page, { enabled: false });
        await page.setContent(FORM);
        await search.searchButton.click();
        expect(plainLocator(search.searchButton)).toBe(search.searchButton);
        expect(store.keys()).toEqual([]);
    });

    test('the page is still the window: its own methods, expect(page), window() and plainPage', async ({ page }) => {
        const { search } = setUp(page);
        await search.page.setContent(FORM);
        await expect(search.page).toHaveTitle('Customers');
        expect(search.window()).toBe(page);
        expect(search.plainPage).toBe(page);
        expect(plainPage(search.page)).toBe(page);
        expect(search.page.url()).toBe('about:blank');
    });

    test('a failed step shows the locator code it looked for, counted again', async ({ page }) => {
        const { healer, search } = setUp(page);
        await page.setContent(FORM);
        await search.searchButton.click();
        const text = await healer.describeLookups();
        expect(text).toContain(`${BUTTON_KEY} (search button)`);
        expect(text).toContain('1 element matches on about:blank');
    });
});
