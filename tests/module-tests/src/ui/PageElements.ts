import * as fs from 'fs';
import * as path from 'path';
import { Locator, Page } from '@playwright/test';
import { ElementDefinition, Healer } from '../healing/Healer';
import { healingLocator } from '../healing/HealingLocator';

/** Where the locator files are: src/pages/locators/<name>.json. */
export const LOCATORS_DIR = path.resolve(__dirname, '..', 'pages', 'locators');

/** The locator files read so far, by name: each is read once per worker. */
const loaded = new Map<string, LocatorFile>();

/**
 * One entry of a locator file: a selector, or a selector with a description and `heal`. `heal` (default true) makes
 * the element self-healing (docs/healing.md); set it to false for elements that may legitimately be missing, such
 * as result rows or a "nothing found" message.
 */
export type LocatorDefinition = string | { selector: string; description?: string; heal?: boolean };

/** A locator file: element name -> definition. Keys starting with "_" are comments and ignored. */
export type LocatorFile = Record<string, LocatorDefinition>;

/**
 * The elements of one page object, looked up by name in its locator file (src/pages/locators/<name>.json), so
 * selectors live in one place and never in steps. The same as agentic-qa-java's PageElements: the page object
 * passes only the file's name (its LOCATORS) and the file is read here. A selector can hold placeholders in upper
 * case; get() replaces each with the given value.
 *
 * **Self-healing.** `get()` returns a Locator that heals itself (src/healing/): when its selector stops matching,
 * the element that best matches its last known fingerprint is used, and the heal is reported so the locator file
 * gets updated. Elements with `"heal": false`, and selectors from `selector()`, are plain Playwright locators.
 *
 * @example
 * static readonly LOCATORS = 'customers';
 * this.el = new PageElements(page, CustomersPage.LOCATORS);   // src/pages/locators/customers.json
 * await this.el.get('searchInput').fill(name);
 * await this.el.get('row', { NAME: name }).click();   // "tr:has(td:text-is('NAME'))" with NAME replaced
 */
export class PageElements {
    /** The locator file's name without folder and .json ("customers"), the first part of every element key. */
    private readonly pageName: string;
    /** The locator file, for messages ("locators/customers.json"). */
    private readonly fileName: string;
    /** The locator file's entries. */
    private readonly locators: LocatorFile;

    /**
     * @param page - the window the elements are on
     * @param locators - the locator file's name without .json, as in src/pages/locators/ (`customers`); or, for unit
     *                   tests, the entries themselves
     * @param options - `heal`: the default for entries that do not say (true; GridLibrary passes false, because grid
     *                  rows and cells may legitimately be missing); `name`: the name of entries given as an object,
     *                  the first part of their element keys
     * @throws Error if there is no locator file with that name (the message lists the files there are)
     */
    constructor(
        readonly page: Page,
        locators: string | LocatorFile,
        private readonly options: { heal?: boolean; name?: string } = {},
    ) {
        this.pageName = typeof locators === 'string' ? locators : (options.name ?? 'locator file');
        this.fileName = `locators/${this.pageName}.json`;
        this.locators = typeof locators === 'string' ? locatorFile(locators) : locators;
    }

    /**
     * @param name - an element's name
     * @returns whether the locator file has it, for optional elements (a grid's loading overlay)
     */
    has(name: string): boolean {
        return !name.startsWith('_') && this.locators[name] !== undefined;
    }

    /**
     * An element of the page.
     *
     * @param name - the element's name in the locator file
     * @param params - placeholder values, for example `{ OPTION: 'Price Booking' }`
     * @returns the element's locator, self-healing unless the file says `"heal": false`
     * @throws Error if the file has no such element
     */
    get(name: string, params: Record<string, string> = {}): Locator {
        const element = this.definition(name, params);
        const healer = Healer.of(this.page);
        if (!element.heal || !healer.settings.enabled) {
            healer.record(
                this.page,
                element,
                element.selector,
                element.heal
                    ? 'healing is off (HEALING_ENABLED=false)'
                    : 'plain locator ("heal": false in the locator file)',
            );
            return this.page.locator(element.selector);
        }
        return healingLocator(this.page.locator(element.selector), (mode) => healer.resolve(this.page, element, mode));
    }

    /**
     * The selector of an element. Never healed: use it to build other selectors.
     *
     * @param name - the element's name in the locator file
     * @param params - placeholder values, for example `{ OPTION: 'Price Booking' }`
     * @returns the selector, placeholders replaced
     * @throws Error if the file has no such element
     */
    selector(name: string, params: Record<string, string> = {}): string {
        let selector = this.entry(name).selector;
        for (const [placeholder, value] of Object.entries(params)) {
            selector = selector.split(placeholder).join(value.replace(/'/g, "\\'"));
        }
        return selector;
    }

    /**
     * The description of an element, for readable failure messages.
     *
     * @param name - the element's name in the locator file
     * @returns its `description`, or the name when it has none
     * @throws Error if the file has no such element
     */
    describe(name: string): string {
        return this.entry(name).description ?? name;
    }

    /**
     * An element as the healer sees it. The key includes the placeholder values (`common.dropdownOption.Price
     * Booking`), so each value keeps its own fingerprint and a heal can never return another option's element.
     *
     * @param name - the element's name in the locator file
     * @param params - placeholder values, for example `{ OPTION: 'Price Booking' }`
     * @returns its key, description, selector, file and whether it heals
     * @throws Error if the file has no such element
     */
    definition(name: string, params: Record<string, string> = {}): ElementDefinition {
        const entry = this.entry(name);
        let description = entry.description ?? name;
        for (const [placeholder, value] of Object.entries(params))
            description = description.split(placeholder).join(value);
        const values = Object.values(params);
        return {
            key: [this.pageName, name, ...values].join('.'),
            description,
            selector: this.selector(name, params),
            file: this.fileName,
            heal: entry.heal ?? this.options.heal ?? true,
        };
    }

    /**
     * @param name - the element's name in the locator file
     * @returns its entry, a plain selector turned into `{ selector }`
     * @throws Error if the file has no such element, or the name is a comment (starts with `_`)
     */
    private entry(name: string): { selector: string; description?: string; heal?: boolean } {
        const definition = this.locators[name];
        if (definition === undefined || name.startsWith('_')) {
            throw new Error(`"${name}" is not in the ${this.fileName}; add it there`);
        }
        return typeof definition === 'string' ? { selector: definition } : definition;
    }
}

/**
 * Reads a locator file once per worker.
 *
 * @param name - its name without .json, as in src/pages/locators/
 * @returns its entries
 * @throws Error if there is no such file (the message lists the files there are), or it is not valid JSON
 */
function locatorFile(name: string): LocatorFile {
    let file = loaded.get(name);
    if (file) return file;
    const at = path.join(LOCATORS_DIR, `${name}.json`);
    if (!fs.existsSync(at)) {
        const known = fs
            .readdirSync(LOCATORS_DIR)
            .filter((f) => f.endsWith('.json'))
            .map((f) => f.slice(0, -'.json'.length));
        throw new Error(`No locator file "${name}": src/pages/locators/ has ${known.join(', ')}`);
    }
    try {
        file = JSON.parse(fs.readFileSync(at, 'utf8')) as LocatorFile;
    } catch (e) {
        throw new Error(`src/pages/locators/${name}.json is not valid JSON: ${(e as Error).message}`);
    }
    loaded.set(name, file);
    return file;
}
