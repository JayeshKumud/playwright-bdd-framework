import { expect, Locator, Page } from '@playwright/test';
import { env } from '../../config/env';
import { healingPage, plainPage } from '../../healing/HealingPage';

/** Anything that shows a window is still loading. Add the app's own loader here. */
const LOADING_INDICATORS =
    "[aria-busy='true'], mat-spinner, mat-progress-spinner, mat-progress-bar, .spinner, .loading, .loader, " +
    '.k-loading-mask, .ngx-spinner-overlay, .blockUI';

/**
 * Elements and actions every window has. Locators heal themselves (docs/healing.md).
 *
 * @example
 * await windows.current().shared().selectDropdownOption('Unique Window');
 */
export class SharedElements {
    /** The window; its locators heal. */
    readonly page: Page;
    /** The window; its locators never heal. */
    readonly plainPage: Page;

    /**
     * @param page - the window to search
     */
    constructor(page: Page) {
        this.plainPage = plainPage(page);
        this.page = healingPage(page, 'SharedElements');
    }

    /** The help button. */
    helpButton(): Locator {
        return this.page.getByRole('button', { name: 'Help', exact: true });
    }

    /** The keyboard shortcuts button. */
    keyboardShortcutsButton(): Locator {
        return this.page.getByRole('button', { name: 'Keyboard shortcuts', exact: true });
    }

    /**
     * A button by the text it shows.
     *
     * @param text - like `Log Out`, or a role's name
     */
    textButton(text: string): Locator {
        return this.page.getByRole('button', { name: text, exact: true });
    }

    /**
     * The input of a filter dropdown.
     *
     * @param label - the dropdown's label, exactly as shown
     */
    filterDropdownInput(label: string): Locator {
        return this.page
            .locator('.dropdownV2-container', { has: this.page.getByText(label, { exact: true }) })
            .getByTestId('dropdown-v2-input');
    }

    /** The visible loading indicators; never healed. */
    loadingIndicators(): Locator {
        return this.plainPage.locator(LOADING_INDICATORS).filter({ visible: true });
    }

    /**
     * Waits until the window has loaded, shows something, and no loading indicator is visible. Call it at the end of
     * a page's verifyDisplayed.
     *
     * @param timeout - per wait, in ms (GUI_OPEN_TIMEOUT_MS)
     * @throws Error if the window stays blank or keeps loading
     */
    async waitUntilReady(timeout = env.guiOpenTimeoutMs): Promise<void> {
        await this.plainPage.waitForLoadState('load', { timeout });
        await expect(
            this.plainPage.locator('body *').filter({ visible: true }).first(),
            `the window "${this.plainPage.url()}" shows something`,
        ).toBeVisible({ timeout });
        await expect(this.loadingIndicators(), `the window "${this.plainPage.url()}" has finished loading`).toHaveCount(
            0,
            { timeout },
        );
    }

    /** The window's dropdown button (its test id starts with "dropdown-menu"). */
    dropdownButton(): Locator {
        return this.page.locator("button[data-testid^='dropdown-menu']");
    }

    /**
     * An option of the open dropdown.
     *
     * @param option - its text, exactly as shown
     */
    dropdownOption(option: string): Locator {
        return this.page.getByRole('list', { name: 'Dropdown Menu' }).getByText(option, { exact: true });
    }

    /**
     * Opens the dropdown and clicks an option; tries once more if the list closed first.
     *
     * @param option - its text, exactly as shown
     */
    async selectDropdownOption(option: string): Promise<void> {
        try {
            await this.dropdownButton().click();
            await this.dropdownOption(option).click({ timeout: 5_000 });
        } catch {
            await this.dropdownButton().click();
            await this.dropdownOption(option).click();
        }
    }
}
