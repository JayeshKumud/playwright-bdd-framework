import { Locator, Page } from '@playwright/test';
import { plainLocator } from '../healing/HealingLocator';
import { healingPage, plainPage } from '../healing/HealingPage';
import { GridLibrary } from '../ui/GridLibrary';
import { SharedElements } from './shared/SharedElements';

/**
 * A page object. Elements are found on `this.page` (self-healing) or `this.plainPage` (never heals). Override
 * {@link verifyDisplayed}.
 *
 * @example
 * export class OrdersPage extends PageComponent {
 *     readonly search = this.page.getByPlaceholder('Search by name');
 *     readonly noOrders = this.plainPage.getByText('No orders found');
 * }
 */
export abstract class PageComponent {
    /** Columns where grid steps add the scenario's unique suffix. None by default. */
    readonly uniqueColumns: readonly string[] = [];

    /** The window; its `locator()` and `getBy*()` heal. */
    readonly page: Page;

    /** The same window; its locators never heal. */
    readonly plainPage: Page;

    /** @param page - the window */
    constructor(page: Page) {
        this.plainPage = plainPage(page);
        this.page = healingPage(page, this.constructor.name);
    }

    /**
     * A locator property of this page by its name, for steps that name an element in the feature.
     *
     * @throws Error listing the page's locator properties if there is none with that name
     */
    locatorNamed(name: string): Locator {
        const value = (this as unknown as Record<string, unknown>)[name];
        if (isLocator(value)) return value;
        const names = Object.keys(this).filter((key) => isLocator((this as unknown as Record<string, unknown>)[key]));
        throw new Error(
            `${this.constructor.name} has no locator "${name}": add \`readonly ${name} = this.page.locator(...)\`, ` +
                `or use one of: ${names.join(', ') || 'none'}`,
        );
    }

    /** The browser tab's title. */
    async getTitle(): Promise<string> {
        return this.page.title();
    }

    /** The window, for anything this page object does not offer. */
    window(): Page {
        return this.plainPage;
    }

    /**
     * Waits until the page is shown and ready. Page objects add their own checks and end with this.
     *
     * @throws Error if the page does not load within GUI_OPEN_TIMEOUT_MS
     */
    async verifyDisplayed(): Promise<this> {
        await this.shared().waitUntilReady();
        return this;
    }

    /** The shared elements of this window. */
    shared(): SharedElements {
        return new SharedElements(this.plainPage);
    }

    /**
     * The window's data grid: its only grid, the one picked for it, or the one with `column`.
     *
     * @param column - a header only that grid has
     */
    grid(column?: string): GridLibrary {
        return column === undefined
            ? new GridLibrary(this.plainPage)
            : new GridLibrary(this.plainPage, undefined, column);
    }

    /**
     * The grid in an element of this page. Never healed.
     *
     * @param container - the element, like `this.ordersGrid`
     * @param name - the grid's name in messages
     */
    gridIn(container: Locator, name?: string): GridLibrary {
        const element = plainLocator(container);
        return new GridLibrary(this.plainPage, undefined, { container: element, name: name ?? String(element) });
    }

    /**
     * Picks an option from this window's dropdown.
     *
     * @param option - the option's text
     * @throws Error if the option can't be clicked on the second try
     */
    async selectDropdownOption(option: string): Promise<void> {
        await this.shared().selectDropdownOption(option);
    }

    /** Clicks the input of a filter dropdown, found by its label. */
    async clickFilterDropdown(label: string): Promise<void> {
        await this.shared().filterDropdownInput(label).click();
    }

    /** The text a filter dropdown's input shows. */
    async filterDropdownValue(label: string): Promise<string> {
        return this.shared().filterDropdownInput(label).inputValue();
    }
}

/** Whether a value is a Playwright locator (a Page has no `waitFor`). */
function isLocator(value: unknown): value is Locator {
    const v = value as Partial<Locator> | undefined;
    return typeof v?.waitFor === 'function' && typeof v.filter === 'function';
}
