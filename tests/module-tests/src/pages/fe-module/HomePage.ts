import { expect, Locator, Page } from '@playwright/test';
import { GridLibrary } from '../../ui/GridLibrary';
import { PageElements } from '../../ui/PageElements';
import { SharedElements } from '../shared/SharedElements';
import locators from '../locators/home.json';

/**
 * Page object of the real application's home page, the same as agentic-qa-java's HomePage: the scenario's first
 * window after sign in, and the window the other windows are opened from (its dropdown). Selectors live in
 * locators/home.json.
 *
 * @example
 * await pages.home().verifyDisplayed();
 * await pages.home().selectRole('Admin');
 */
export class HomePage {
    /** The browser page title (the tab) of the home page. */
    static readonly TITLE = 'Open Platform';

    private readonly el: PageElements;

    /**
     * @param page - the window that shows the home page
     */
    constructor(readonly page: Page) {
        this.el = new PageElements(page, locators, 'locators/home.json');
    }

    /**
     * The page's elements.
     *
     * @returns its elements, by their name in locators/home.json
     */
    elements(): PageElements {
        return this.el;
    }

    /**
     * The elements every window has.
     *
     * @returns help, dropdown, buttons by their text (SharedElements)
     */
    shared(): SharedElements {
        return new SharedElements(this.page);
    }

    /**
     * Checks that the home page is shown and ready: its title and its dropdown button.
     *
     * @returns this page
     * @throws Error if the title is not the home page's, or the dropdown button is not shown
     */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page).toHaveTitle(HomePage.TITLE);
        await expect(this.shared().dropdownButton(), "the home page's dropdown button").toBeVisible();
        await this.shared().waitUntilReady();
        return this;
    }

    /**
     * Selects a role (its Select button) and checks that the role's button is then shown.
     *
     * @param role - the role's name, like `Admin`
     * @returns this page
     * @throws Error if the role's button is not shown after the click
     */
    async selectRole(role: string): Promise<this> {
        await this.clickAndWait(this.el.get('roleLogin', { ROLE: role }));
        await expect(this.shared().textButton(role), `the "${role}" role button`).toBeVisible();
        return this;
    }

    /**
     * Clicks the Select button of a row.
     *
     * @param name - what the row's Name column shows
     * @returns this page
     */
    async selectByName(name: string): Promise<this> {
        await this.clickAndWait(this.el.get('selectButtonByName', { MYNAME: name }));
        return this;
    }

    /**
     * The home page's data grid (AG Grid).
     *
     * @param column - a column of the grid wanted, when the page has several; omitted: its only grid, or the one
     *                 picked for the window
     * @returns the grid, with the grid functions
     */
    grid(column?: string): GridLibrary {
        return column === undefined ? new GridLibrary(this.page) : new GridLibrary(this.page, undefined, column);
    }

    /**
     * The title cell of a row of the notifications table.
     *
     * @param row - the row's index, 0 for the first row
     * @returns its locator
     */
    notificationTitle(row = 0): Locator {
        return this.el.get('notiTableRowTitle', { MYROW: String(row) });
    }

    /**
     * Clicks an element and waits until the page has loaded.
     *
     * @param element - what to click
     */
    private async clickAndWait(element: Locator): Promise<void> {
        await element.click();
        await this.page.waitForLoadState();
    }
}
