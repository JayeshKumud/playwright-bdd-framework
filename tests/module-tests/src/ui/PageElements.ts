import * as fs from 'fs';
import * as path from 'path';
import { Locator, Page } from '@playwright/test';
import { ElementDefinition, Healer } from '../healing/Healer';
import { healingLocator } from '../healing/HealingLocator';
import { plainPage } from '../healing/HealingPage';

/** The locator files' folder. */
export const LOCATORS_DIR = path.resolve(__dirname, '..', 'pages', 'locators');

/** Locator files read so far, once per worker. */
const loaded = new Map<string, LocatorFile>();

/** A locator file entry: a selector, or one with a description and `heal` (false for elements that may be missing). */
export type LocatorDefinition = string | { selector: string; description?: string; heal?: boolean };

/** A locator file: name to entry. Keys starting with "_" are ignored. */
export type LocatorFile = Record<string, LocatorDefinition>;

/**
 * Elements looked up by name in a locator file (src/pages/locators/<name>.json). Upper-case placeholders are replaced
 * by `get()`'s values. `get()` heals unless the entry says `"heal": false`.
 *
 * @example
 * this.el = new PageElements(page, 'items');
 * await this.el.get('row', { NAME: name }).click();
 */
export class PageElements {
    /** The file's name, the keys' first part. */
    private readonly pageName: string;
    /** The file, for messages. */
    private readonly fileName: string;
    /** The file's entries. */
    private readonly locators: LocatorFile;
    /** The window (always the plain page). */
    readonly page: Page;

    /**
     * @param page - the window
     * @param locators - the file's name without .json, or the entries (tests)
     * @param options - `heal`: the default (true); `name`: the keys' first part for given entries
     * @throws Error if there is no such file
     */
    constructor(
        page: Page,
        locators: string | LocatorFile,
        private readonly options: { heal?: boolean; name?: string } = {},
    ) {
        this.page = plainPage(page);
        this.pageName = typeof locators === 'string' ? locators : (options.name ?? 'locator file');
        this.fileName = `locators/${this.pageName}.json`;
        this.locators = typeof locators === 'string' ? locatorFile(locators) : locators;
    }

    /** Whether the file has an element. */
    has(name: string): boolean {
        return !name.startsWith('_') && this.locators[name] !== undefined;
    }

    /**
     * An element's locator.
     *
     * @param name - its name in the file
     * @param params - placeholder values, like `{ OPTION: 'Unique Window' }`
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
     * An element's selector, to build other selectors. Never healed.
     *
     * @param name - its name in the file
     * @param params - placeholder values
     * @throws Error if the file has no such element
     */
    selector(name: string, params: Record<string, string> = {}): string {
        let selector = this.entry(name).selector;
        for (const [placeholder, value] of Object.entries(params)) {
            selector = selector.split(placeholder).join(value.replace(/'/g, "\\'"));
        }
        return selector;
    }

    /** An element's description, or its name. */
    describe(name: string): string {
        return this.entry(name).description ?? name;
    }

    /**
     * An element as the healer sees it; each placeholder value gets its own key.
     *
     * @param name - its name in the file
     * @param params - placeholder values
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

    /** An element's entry, as `{ selector, ... }`. */
    private entry(name: string): { selector: string; description?: string; heal?: boolean } {
        const definition = this.locators[name];
        if (definition === undefined || name.startsWith('_')) {
            throw new Error(`"${name}" is not in the ${this.fileName}; add it there`);
        }
        return typeof definition === 'string' ? { selector: definition } : definition;
    }
}

/**
 * Reads a locator file, once per worker.
 *
 * @throws Error if it is missing or not valid JSON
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
