import { Locator, Page } from '@playwright/test';
import { ElementDefinition, Healer } from '../../healing/Healer';
import { healingLocator } from '../../healing/HealingLocator';

/**
 * One entry of a locator file: a selector, or a selector with a description and `heal`. `heal` (default true) makes
 * the element self-healing (docs/healing.md); set it to false for elements that may legitimately be missing, such
 * as result rows or a "nothing found" message.
 */
export type LocatorDefinition = string | { selector: string; description?: string; heal?: boolean };

/** A locator file: element name -> definition. Keys starting with "_" are comments and ignored. */
export type LocatorFile = Record<string, LocatorDefinition>;

/**
 * The elements of one page object, looked up by name in its locator file (src/pages/locators/<page>.json), so
 * selectors live in one place and never in steps. A selector can hold placeholders in upper case; get() replaces
 * each with the given value.
 *
 * **Self-healing.** `get()` returns a Locator that heals itself (src/healing/): when its selector stops matching,
 * the element that best matches its last known fingerprint is used, and the heal is reported so the locator file
 * gets updated. Elements with `"heal": false`, and selectors from `selector()`, are plain Playwright locators.
 *
 * @example
 * private readonly el = new PageElements(page, locators, 'locators/customers.json');
 * await this.el.get('searchInput').fill(name);
 * await this.el.get('row', { NAME: name }).click();   // "tr:has(td:text-is('NAME'))" with NAME replaced
 */
export class PageElements {
    /** The locator file's name without folder and .json ("customers"), the first part of every element key. */
    private readonly pageName: string;

    /**
     * @param page - the window the elements are on
     * @param locators - the locator file
     * @param fileName - its name, for messages and element keys (`locators/customers.json`)
     * @param options - `heal`: the default for entries that do not say (true; GridLibrary passes false, because grid
     *                  rows and cells may legitimately be missing)
     */
    constructor(
        readonly page: Page,
        private readonly locators: LocatorFile,
        private readonly fileName = 'locator file',
        private readonly options: { heal?: boolean } = {},
    ) {
        this.pageName = fileName.replace(/^.*[\\/]/, '').replace(/\.json$/, '');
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
