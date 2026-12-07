import { expect, Locator, Page } from '@playwright/test';
import { GridLibrary } from '../../ui/GridLibrary';
import { PageElements } from '../../ui/PageElements';
import { PageComponent } from '../PageComponent';

/**
 * The sample app's list page. Selectors are in its locator file.
 */
export class CustomersPage extends PageComponent {
    /** Its locator file. */
    static readonly LOCATORS = 'customers';

    /** The path after the base URL. */
    static readonly PATH = '/';
    /** The tab title. */
    static readonly TITLE = 'Customer Management';

    /** The grid locator file of its plain HTML table. */
    static readonly TABLE_LOCATORS = 'grid.customers-table';

    /** The Name column shows names with the scenario's unique suffix. */
    readonly uniqueColumns: readonly string[] = ['Name'];

    private readonly el: PageElements;

    /** @param page - the window */
    constructor(page: Page) {
        super(page);
        this.el = new PageElements(page, CustomersPage.LOCATORS);
    }

    /**
     * Opens the page and checks it is shown.
     *
     * @throws Error if it is not shown
     */
    async open(): Promise<this> {
        await this.page.goto(CustomersPage.PATH);
        return this.verifyDisplayed();
    }

    /**
     * Checks the title and the search box.
     *
     * @throws Error if either is wrong
     */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page).toHaveTitle(CustomersPage.TITLE);
        await expect(this.el.get('searchInput'), 'the search box is shown').toBeVisible();
        await this.shared().waitUntilReady();
        return this;
    }

    /** The results table. */
    grid(): GridLibrary {
        return new GridLibrary(this.page, CustomersPage.TABLE_LOCATORS);
    }

    /** Searches by name and waits for the results. */
    async search(name: string): Promise<this> {
        await this.el.get('searchInput').fill(name);
        await Promise.all([this.page.waitForURL(/[?&]q=/), this.el.get('searchButton').click()]);
        return this;
    }

    /** Adds an entry through the form; the page reloads. */
    async addCustomer(name: string, email: string): Promise<this> {
        await this.el.get('newName').fill(name);
        await this.el.get('newEmail').fill(email);
        await Promise.all([this.page.waitForLoadState('load'), this.el.get('addButton').click()]);
        return this;
    }

    /** Goes to the next results page. */
    async nextPage(): Promise<this> {
        return this.goToPage('nextPage');
    }

    /** Goes to the previous results page. */
    async previousPage(): Promise<this> {
        return this.goToPage('previousPage');
    }

    /** The result rows, without the empty-message row. */
    rows(): Locator {
        return this.el.get('rows');
    }

    /** Clicks a paging link and waits for the page indicator to change. */
    private async goToPage(link: 'nextPage' | 'previousPage'): Promise<this> {
        const before = await this.pageIndicator().textContent();
        await this.el.get(link).click();
        await expect(this.pageIndicator(), `the page after "${before}"`).not.toHaveText(before ?? '');
        return this;
    }

    /** The empty-results message. */
    noResultsMessage(): Locator {
        return this.el.get('noResults');
    }

    /** The "Page x of y" text. */
    pageIndicator(): Locator {
        return this.el.get('pageIndicator');
    }
}
