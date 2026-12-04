import { expect, Locator, Page } from '@playwright/test';
import { GridLibrary } from '../../ui/GridLibrary';
import { PageElements } from '../../ui/PageElements';
import { PageComponent } from '../PageComponent';

/**
 * Page object of the sample app's customers page. Steps talk to this class and never use selectors: they live in
 * locators/customers.json and are looked up by name.
 *
 * @example
 * await pages.customers().open();
 * await pages.customers().search('Ada Lovelace');
 */
export class CustomersPage extends PageComponent {
    /** The locator file: src/pages/locators/customers.json. */
    static readonly LOCATORS = 'customers';

    /** The page's path, after the base URL. */
    static readonly PATH = '/';
    /** The browser page title (the tab) of the customers page. */
    static readonly TITLE = 'Customer Management';

    /** The locator file of its table, a plain HTML table, not an AG Grid: src/pages/locators/grid.customers-table.json. */
    static readonly TABLE_LOCATORS = 'grid.customers-table';

    /** The Name column shows the names the scenario made unique ("Ada Lovelace 3f9c2a1b"). */
    readonly uniqueColumns: readonly string[] = ['Name'];

    private readonly el: PageElements;

    /**
     * @param page - the window that shows the customers page
     */
    constructor(page: Page) {
        super(page);
        this.el = new PageElements(page, CustomersPage.LOCATORS);
    }

    /**
     * The page's elements.
     *
     * @returns the PageElements of locators/customers.json
     */
    elements(): PageElements {
        return this.el;
    }

    /**
     * Opens the page and checks that it is shown.
     *
     * @returns this page, displayed
     * @throws Error if the page is not shown
     */
    async open(): Promise<this> {
        await this.page.goto(CustomersPage.PATH);
        return this.verifyDisplayed();
    }

    /**
     * Checks that the page is shown: its title and its search box.
     *
     * @returns this page
     * @throws Error if the title is not the customers page's, or the search box is not shown
     */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page).toHaveTitle(CustomersPage.TITLE);
        await expect(this.el.get('searchInput'), 'the search box is shown').toBeVisible();
        await this.shared().waitUntilReady();
        return this;
    }

    /**
     * The customers table.
     *
     * @returns the table, with the grid functions (cell, row, columnValues, element ...)
     */
    grid(): GridLibrary {
        return new GridLibrary(this.page, CustomersPage.TABLE_LOCATORS);
    }

    /**
     * Searches by name and waits for the results.
     *
     * @param name - the name to search for
     * @returns this page
     */
    async search(name: string): Promise<this> {
        await this.el.get('searchInput').fill(name);
        await Promise.all([this.page.waitForURL(/[?&]q=/), this.el.get('searchButton').click()]);
        return this;
    }

    /**
     * Adds a customer through the form; the page reloads with the list.
     *
     * @param name - the customer's name
     * @param email - the customer's email
     * @returns this page
     */
    async addCustomer(name: string, email: string): Promise<this> {
        await this.el.get('newName').fill(name);
        await this.el.get('newEmail').fill(email);
        await Promise.all([this.page.waitForLoadState('load'), this.el.get('addButton').click()]);
        return this;
    }

    /**
     * Goes to the next page of results (five per page) and waits until it is shown.
     *
     * @returns this page
     */
    async nextPage(): Promise<this> {
        return this.goToPage('nextPage');
    }

    /**
     * Goes to the previous page of results and waits until it is shown.
     *
     * @returns this page
     */
    async previousPage(): Promise<this> {
        return this.goToPage('previousPage');
    }

    /**
     * The customer rows of the results table.
     *
     * @returns their locator, without the "No customers found." row
     */
    rows(): Locator {
        return this.el.get('rows');
    }

    /**
     * Clicks a paging link and waits until the page indicator changes.
     *
     * @param link - the link's name in locators/customers.json
     * @returns this page
     */
    private async goToPage(link: 'nextPage' | 'previousPage'): Promise<this> {
        const before = await this.pageIndicator().textContent();
        await this.el.get(link).click();
        await expect(this.pageIndicator(), `the page after "${before}"`).not.toHaveText(before ?? '');
        return this;
    }

    /**
     * The "No customers found." message.
     *
     * @returns its locator
     */
    noResultsMessage(): Locator {
        return this.el.get('noResults');
    }

    /**
     * The "Page x of y" text.
     *
     * @returns its locator
     */
    pageIndicator(): Locator {
        return this.el.get('pageIndicator');
    }
}
