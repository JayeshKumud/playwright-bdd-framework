import { expect, Locator } from '@playwright/test';
import { GridLibrary } from '../../ui/GridLibrary';
import { PageComponent } from '../PageComponent';

/**
 * The sample app's list page. Elements are found by id: the self-healing scenarios rename ids to show a heal.
 */
export class CustomersPage extends PageComponent {
    /** The path after the base URL. */
    static readonly PATH = '/';
    /** The tab title. */
    static readonly TITLE = 'Customer Management';

    /** The grid locator file of its plain HTML table. */
    static readonly TABLE_LOCATORS = 'grid.customers-table';

    /** The Name column shows names with the scenario's unique suffix. */
    readonly uniqueColumns: readonly string[] = ['Name'];

    readonly searchInput = this.page.locator('#search-input');
    readonly searchButton = this.page.locator('#search-button');
    readonly newName = this.page.locator('#new-customer-name');
    readonly newEmail = this.page.locator('#new-customer-email');
    readonly addButton = this.page.locator('#add-customer-button');
    readonly nextPageLink = this.page.locator('#next-page-link');
    readonly previousPageLink = this.page.locator('#prev-page-link');
    /** The "Page x of y" text. */
    readonly pageIndicator = this.page.locator('#page-indicator');
    /** The empty-results message; may rightly be missing, so never healed. */
    readonly noResultsMessage = this.plainPage.locator('#no-results');
    /** The result rows, without the empty-message row; may be none, so never healed. */
    readonly rows = this.plainPage.locator('#customers-table tbody tr.customer-row');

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
        await expect(this.searchInput, 'the search box is shown').toBeVisible();
        await this.shared().waitUntilReady();
        return this;
    }

    /** The results table. */
    grid(): GridLibrary {
        return new GridLibrary(this.page, CustomersPage.TABLE_LOCATORS);
    }

    /** Searches by name and waits for the results. */
    async search(name: string): Promise<this> {
        await this.searchInput.fill(name);
        await Promise.all([this.page.waitForURL(/[?&]q=/), this.searchButton.click()]);
        return this;
    }

    /** Adds an entry through the form; the page reloads. */
    async addCustomer(name: string, email: string): Promise<this> {
        await this.newName.fill(name);
        await this.newEmail.fill(email);
        await Promise.all([this.page.waitForLoadState('load'), this.addButton.click()]);
        return this;
    }

    /** Goes to the next results page. */
    async nextPage(): Promise<this> {
        return this.goToPage(this.nextPageLink);
    }

    /** Goes to the previous results page. */
    async previousPage(): Promise<this> {
        return this.goToPage(this.previousPageLink);
    }

    /** Clicks a paging link and waits for the page indicator to change. */
    private async goToPage(link: Locator): Promise<this> {
        const before = await this.pageIndicator.textContent();
        await link.click();
        await expect(this.pageIndicator, `the page after "${before}"`).not.toHaveText(before ?? '');
        return this;
    }
}
