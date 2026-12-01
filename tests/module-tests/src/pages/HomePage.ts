import { expect, Locator, Page } from '@playwright/test';
import { GridLibrary } from './GridLibrary';
import { PageElements } from './PageElements';
import { SharedElements } from './SharedElements';
import locators from './locators/home.json';

/**
 * Page object of the real application's home page, the same as agentic-qa-java's HomePage: the scenario's first
 * window after sign in, and the window the other windows are opened from (its dropdown). Selectors live in
 * locators/home.json.
 *
 *   await pages.home().verifyDisplayed();
 *   await pages.home().selectRole('Admin');
 */
export class HomePage {
    /** The browser page title (the tab) of the home page. */
    static readonly TITLE = 'Open Platform';

    private readonly el: PageElements;

    constructor(readonly page: Page) {
        this.el = new PageElements(page, locators, 'locators/home.json');
    }

    /** The page's elements by their name in locators/home.json. */
    elements(): PageElements {
        return this.el;
    }

    /** The elements every window has (help, dropdown, buttons by their text). */
    shared(): SharedElements {
        return new SharedElements(this.page);
    }

    /** Checks that the home page is shown and ready: its title and its dropdown button. */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page).toHaveTitle(HomePage.TITLE);
        await expect(this.shared().dropdownButton(), "the home page's dropdown button").toBeVisible();
        return this;
    }

    /** Selects a role (its Select button) and checks that the role's button is then shown. */
    async selectRole(role: string): Promise<this> {
        await this.clickAndWait(this.el.get('roleLogin', { ROLE: role }));
        await expect(this.shared().textButton(role), `the "${role}" role button`).toBeVisible();
        return this;
    }

    /** Clicks the Select button of the row whose Name column shows the name. */
    async selectByName(name: string): Promise<this> {
        await this.clickAndWait(this.el.get('selectButtonByName', { MYNAME: name }));
        return this;
    }

    /** The home page's data grid (AG Grid): its only grid, the one picked for the window, or the one with the column. */
    grid(column?: string): GridLibrary {
        return column === undefined ? new GridLibrary(this.page) : new GridLibrary(this.page, undefined, column);
    }

    /** The title cell of a row of the notifications table, by its row index (0 is the first row). */
    notificationTitle(row = 0): Locator {
        return this.el.get('notiTableRowTitle', { MYROW: String(row) });
    }

    private async clickAndWait(element: Locator): Promise<void> {
        await element.click();
        await this.page.waitForLoadState();
    }
}
