import * as fs from 'fs';
import * as path from 'path';
import { expect, Page, test } from '@playwright/test';
import { LocatorFile, PageElements } from '../ui/PageElements';
import { FingerprintStore } from './FingerprintStore';
import { HealingSettings, Healer } from './Healer';

/** The healer on real pages: capture, heal, and every way it refuses. */

const LOCATORS: LocatorFile = {
    searchInput: { selector: '#search-input', description: 'search input' },
    searchButton: { selector: '#search-button', description: 'search button' },
    addButton: { selector: '#add-customer-button', description: 'add customer button' },
    noResults: { selector: '#no-results', description: 'no results message', heal: false },
    option: { selector: "li:text-is('OPTION')", description: 'option OPTION' },
};

const FORM = `
  <form><input type="text" name="q" id="search-input" placeholder="Search by name"><button type="submit" id="search-button">Search</button></form>
  <form><input type="text" name="name" id="new-customer-name" placeholder="Name"><button type="submit" id="add-customer-button">Add Customer</button></form>`;

const renamed = (from: string, to: string) => FORM.replace(`id="${from}"`, `id="${to}"`);

function setUp(page: Page, settings: Partial<HealingSettings> = {}, store = FingerprintStore.inMemory()) {
    const reportDir = test.info().outputPath('healing');
    const healer = new Healer(store, {
        enabled: true,
        probeTimeoutMs: 300,
        minScore: 0.6,
        minMargin: 0.15,
        reportDir,
        ...settings,
    });
    healer.attachTo(page.context());
    return { healer, store, reportDir, el: new PageElements(page, LOCATORS, { name: 'test' }) };
}

test.describe('Healer', () => {
    test('captures the fingerprint while the selector works, and heals a renamed id with it', async ({ page }) => {
        const { healer, store, reportDir, el } = setUp(page);
        await page.setContent(FORM);
        await el.get('searchInput').fill('Ada');
        expect(store.get('test.searchInput')).toEqual({
            tag: 'input',
            id: 'search-input',
            name: 'q',
            type: 'text',
            placeholder: 'Search by name',
            role: 'textbox',
            accessibleName: 'Search by name',
            container: 'form',
        });
        expect(healer.events()).toEqual([]);

        await page.setContent(renamed('search-input', 'customer-search'));
        await el.get('searchInput').fill('Grace');
        await expect(page.locator('#customer-search')).toHaveValue('Grace');

        const [heal, ...more] = healer.events();
        expect(more).toEqual([]);
        expect(heal).toMatchObject({
            key: 'test.searchInput',
            description: 'search input',
            file: 'locators/test.json',
            oldSelector: '#search-input',
            newSelector: '#customer-search',
            score: 0.88,
            runnerUp: 0.42,
        });
        // heals never change the baseline
        expect(store.get('test.searchInput')?.id).toBe('search-input');
        // one JSON line per heal
        const lines = fs.readFileSync(path.join(reportDir, 'heals.jsonl'), 'utf8').trim().split('\n');
        expect(lines.map((l) => JSON.parse(l).newSelector)).toEqual(['#customer-search']);
    });

    test('a healed selector is reused for the rest of the scenario, and assertions heal too', async ({ page }) => {
        const { healer, el } = setUp(page);
        await page.setContent(FORM);
        await expect(el.get('addButton')).toHaveText('Add Customer');
        await page.setContent(renamed('add-customer-button', 'create-customer'));
        await expect(el.get('addButton')).toBeVisible();
        await expect(el.get('addButton')).toHaveText('Add Customer');
        await el.get('addButton').click();
        expect(healer.events().map((h) => h.newSelector)).toEqual(['#create-customer']);
        expect(healer.lookups().at(-1)?.outcome).toContain('healed earlier in this scenario');
    });

    test('chained locators heal their element first', async ({ page }) => {
        const { healer, el } = setUp(page);
        await page.setContent(FORM);
        await el.get('searchInput').first().fill('x');
        await page.setContent(renamed('search-input', 'customer-search'));
        await el.get('searchInput').first().fill('y');
        expect(healer.events()).toHaveLength(1);
    });

    test('without a baseline nothing heals and the step fails with the normal error', async ({ page }) => {
        const { healer, el } = setUp(page);
        await page.setContent(renamed('search-input', 'customer-search'));
        await expect(el.get('searchInput').fill('x', { timeout: 500 })).rejects.toThrow(/#search-input/);
        expect(healer.events()).toEqual([]);
        expect(healer.lookups().at(-1)?.outcome).toContain('no baseline fingerprint');
    });

    test('two look-alikes are too similar to choose safely', async ({ page }) => {
        const { healer, el } = setUp(page);
        await page.setContent(FORM);
        await el.get('searchInput').fill('x');
        await page.setContent(
            FORM.replace('id="search-input"', 'id="find-a"') +
                '<input type="text" name="q" id="find-b" placeholder="Search by name">',
        );
        await expect(el.get('searchInput').fill('x', { timeout: 500 })).rejects.toThrow();
        expect(healer.events()).toEqual([]);
        expect(healer.lookups().at(-1)?.outcome).toContain('too similar');
    });

    test('a poor match is below the minimum score', async ({ page }) => {
        const { healer, el } = setUp(page);
        await page.setContent(FORM);
        await el.get('searchInput').fill('x');
        await page.setContent('<textarea id="notes"></textarea><p>nothing like it</p>');
        await expect(el.get('searchInput').fill('x', { timeout: 500 })).rejects.toThrow();
        expect(healer.events()).toEqual([]);
        expect(healer.lookups().at(-1)?.outcome).toContain('below the minimum');
    });

    test('counts, "not" and "hidden" checks never start a heal', async ({ page }) => {
        const { healer, el } = setUp(page);
        await page.setContent(FORM);
        await el.get('searchInput').fill('x');
        await page.setContent(renamed('search-input', 'customer-search'));
        expect(await el.get('searchInput').count()).toBe(0);
        expect(await el.get('searchInput').isVisible()).toBe(false);
        await expect(el.get('searchInput')).toBeHidden();
        await expect(el.get('searchInput')).not.toBeVisible();
        await expect(el.get('searchInput')).toHaveCount(0);
        expect(healer.events()).toEqual([]);
    });

    test('elements marked "heal": false are plain locators', async ({ page }) => {
        const { healer, store, el } = setUp(page);
        await page.setContent('<p id="no-results">No customers found.</p>');
        await expect(el.get('noResults')).toBeVisible();
        expect(store.get('test.noResults')).toBeUndefined();
        expect(healer.lookups().at(-1)?.outcome).toContain('"heal": false');
    });

    test('HEALING_ENABLED=false makes every element a plain locator', async ({ page }) => {
        const { healer, store, el } = setUp(page, { enabled: false });
        await page.setContent(FORM);
        await el.get('searchInput').fill('x');
        expect(store.keys()).toEqual([]);
        expect(healer.events()).toEqual([]);
    });

    test('each placeholder value has its own key and fingerprint', async ({ page }) => {
        const { store, el } = setUp(page);
        await page.setContent('<ul><li>Price Booking</li><li>Unique</li></ul>');
        await el.get('option', { OPTION: 'Price Booking' }).click();
        await el.get('option', { OPTION: 'Unique' }).click();
        expect(store.keys()).toEqual(['test.option.Price Booking', 'test.option.Unique']);
        expect(el.definition('option', { OPTION: 'Unique' }).description).toBe('option Unique');
    });

    test('a failed step can show what it looked for', async ({ page }) => {
        const { healer, el } = setUp(page);
        await page.setContent(FORM);
        await el.get('searchInput').fill('x');
        const text = await healer.describeLookups();
        expect(text).toContain('test.searchInput (search input)');
        expect(text).toContain('1 element matches on about:blank');
    });
});

test.describe('FingerprintStore', () => {
    test("merges the workers' captures: the newest wins, unchanged ones are not reported", () => {
        const dir = test.info().outputPath('captures');
        fs.mkdirSync(dir, { recursive: true });
        const capture = (fingerprint: object, at: string) => ({ fingerprint, at, url: '' });
        fs.writeFileSync(
            path.join(dir, 'worker-1.json'),
            JSON.stringify({
                'p.a': capture({ id: 'old' }, '2026-01-01T00:00:00Z'),
                'p.b': capture({ id: 'b' }, '2026-01-01T00:00:00Z'),
            }),
        );
        fs.writeFileSync(
            path.join(dir, 'worker-2.json'),
            JSON.stringify({ 'p.a': capture({ id: 'new' }, '2026-01-02T00:00:00Z') }),
        );
        fs.writeFileSync(path.join(dir, 'worker-3.json'), '{ cut off');

        const changes = FingerprintStore.mergeCaptures({ 'p.a': { id: 'before' }, 'p.b': { id: 'b' } }, dir);
        expect(changes.added).toEqual([]);
        expect(changes.updated).toEqual(['p.a']);
        expect(changes.fingerprints['p.a']).toEqual({ id: 'new' });
    });

    test('writes the baseline sorted by key, without empty values', () => {
        const file = test.info().outputPath('fingerprints.json');
        FingerprintStore.write(file, { 'z.b': { tag: 'b', classes: [] }, 'a.a': { tag: 'a', text: '' } });
        expect(fs.readFileSync(file, 'utf8')).toBe(
            '{\n  "a.a": {\n    "tag": "a"\n  },\n  "z.b": {\n    "tag": "b"\n  }\n}\n',
        );
        expect(FingerprintStore.read(file)).toEqual({ 'a.a': { tag: 'a' }, 'z.b': { tag: 'b' } });
    });

    test('a put only reports a change when the fingerprint is different', () => {
        const store = FingerprintStore.inMemory({ 'p.a': { tag: 'input', id: 'a' } });
        expect(store.put('p.a', { id: 'a', tag: 'input' })).toBe(false);
        expect(store.put('p.a', { tag: 'input', id: 'b' })).toBe(true);
    });
});
