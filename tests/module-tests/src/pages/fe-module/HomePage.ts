import { expect, Locator } from '@playwright/test';
import { PageComponent } from '../PageComponent';

/**
 * The application's home page: the first window after sign in, where other windows are opened from.
 *
 * @example
 * await pages.home().selectRole('Admin');
 */
export class HomePage extends PageComponent {
    /** The home page's tab title. */
    static readonly TITLE = 'Open Platform';

    /** The add tool button. */
    readonly addToolButton = this.page.locator('.add-tool-button-wrapper');

    /** The save layout button. */
    readonly saveLayoutButton = this.page.getByText('Save Layout');

    /** The load layout button. */
    readonly loadLayoutButton = this.page.getByText('Load Layout');

    /** Shown after a layout is saved; never healed. */
    readonly layoutSavedBanner = this.plainPage.getByText('Layout saved');

    /** The change role title. */
    readonly roleTitle = this.page.getByTestId('change-role');

    /** The log out button. */
    readonly logOutButton = this.page.getByText('Log out');

    /** The open modal dialog; never healed. */
    readonly modalBox = this.plainPage.getByTestId('modal-box');

    /** The table body rows; never healed. */
    readonly tableRows = this.plainPage.locator('tbody tr');

    /** The first notification row; never healed. */
    readonly firstNotification = this.plainPage.locator("[row-index='0']");

    /**
     * Checks the title and the dropdown button.
     *
     * @throws Error if either is wrong
     */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page).toHaveTitle(HomePage.TITLE);
        await expect(this.shared().dropdownButton(), "the home page's dropdown button").toBeVisible();
        await this.shared().waitUntilReady();
        return this;
    }

    /** A role's Select button. */
    roleLogin(role: string): Locator {
        return this.page.locator(`button.button-large.role_login_${role}`);
    }

    /** The Select button of the row with this Name. */
    selectButtonByName(name: string): Locator {
        return this.page.locator(`button.button-small.role_login_${name}`);
    }

    /**
     * Selects a role and checks its button is shown.
     *
     * @throws Error if it is not shown
     */
    async selectRole(role: string): Promise<this> {
        await this.clickAndWait(this.roleLogin(role));
        await expect(this.shared().textButton(role), `the "${role}" role button`).toBeVisible();
        return this;
    }

    /** Clicks the Select button of a row. */
    async selectByName(name: string): Promise<this> {
        await this.clickAndWait(this.selectButtonByName(name));
        return this;
    }

    /**
     * A notifications table cell; never healed.
     *
     * @param column - col-id: `severity`, `time`, `title` or `description`
     * @param row - 0-based index
     */
    notificationCell(column: 'severity' | 'time' | 'title' | 'description', row = 0): Locator {
        return this.plainPage.locator(`[row-index='${row}'] div[col-id='${column}']`);
    }

    /** A notification row's title cell. */
    notificationTitle(row = 0): Locator {
        return this.notificationCell('title', row);
    }

    /** Clicks an element and waits for the page to load. */
    private async clickAndWait(element: Locator): Promise<void> {
        await element.click();
        await this.page.waitForLoadState();
    }
}
