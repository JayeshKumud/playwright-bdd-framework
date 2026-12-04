import { expect, Locator, Page } from '@playwright/test';
import { env } from '../../config/env';
import { PageElements } from '../../ui/PageElements';

/**
 * Elements and actions that are the same on every window, from locators/common.json: the same as agentic-qa-java's
 * SharedElements and the shared actions of PageComponents (here PageComponent).
 *
 * @example
 * await windows.current().shared().selectDropdownOption('Price Booking');
 */
export class SharedElements {
    /** The locator file: src/pages/locators/common.json. */
    static readonly LOCATORS = 'common';

    private readonly el: PageElements;

    /**
     * @param page - the window to search
     */
    constructor(readonly page: Page) {
        this.el = new PageElements(page, SharedElements.LOCATORS);
    }

    /**
     * The help button, on every window.
     *
     * @returns its locator
     */
    helpButton(): Locator {
        return this.el.get('helpButton');
    }

    /**
     * The keyboard shortcuts button, on every window.
     *
     * @returns its locator
     */
    keyboardShortcutsButton(): Locator {
        return this.el.get('keyboardShortcutsButton');
    }

    /**
     * A button by the text it shows.
     *
     * @param text - the button's text, like `Log Out`, or the selected role on the home page
     * @returns its locator
     */
    textButton(text: string): Locator {
        return this.el.get('textButton', { TEXT: text });
    }

    /**
     * The input of a filter dropdown.
     *
     * @param label - the filter's label
     * @returns its locator
     */
    filterDropdownInput(label: string): Locator {
        return this.el.get('filterDropdownInput', { LABEL: label });
    }

    /**
     * The loading indicators the window shows now: spinners, progress bars, masks, anything marked busy
     * (`loadingIndicators` in locators/common.json). Hidden ones are left out.
     *
     * @returns the visible ones; a locator matching nothing once the window has finished loading
     */
    loadingIndicators(): Locator {
        return this.el.get('loadingIndicators').filter({ visible: true });
    }

    /**
     * Waits until the window has finished loading, whichever way it was opened (a new window, a page replaced in the
     * same window, a screen changed inside the app): its scripts and styles have loaded, it shows something (not a
     * blank page), and no loading indicator is visible. Each wait lasts up to GUI_OPEN_TIMEOUT_MS and passes at once
     * on a window that is ready, so it adds no time to a fast page.
     *
     * Call it at the end of a page's verifyDisplayed, after the checks of the page's own title and elements: before a
     * click has started to load the next screen no indicator is visible either, so only the page's own element shows
     * that the new screen is there. WindowNavigator.open calls it on every window it opens.
     *
     * @param timeout - how long each wait may last, in ms; GUI_OPEN_TIMEOUT_MS by default
     * @throws Error if the window stays blank, or an indicator is still visible, after `timeout`
     *
     * @example
     * await expect(this.page).toHaveTitle(PricePage.TITLE);
     * await expect(this.el.get('searchDataButton')).toBeVisible();
     * await this.shared().waitUntilReady();
     */
    async waitUntilReady(timeout = env.guiOpenTimeoutMs): Promise<void> {
        await this.page.waitForLoadState('load', { timeout });
        await expect(
            this.page.locator('body *').filter({ visible: true }).first(),
            `the window "${this.page.url()}" shows something`,
        ).toBeVisible({ timeout });
        await expect(this.loadingIndicators(), `the window "${this.page.url()}" has finished loading`).toHaveCount(0, {
            timeout,
        });
    }

    /**
     * The window's dropdown button. Every window has one, found by its data-testid, whatever its text.
     *
     * @returns its locator
     */
    dropdownButton(): Locator {
        return this.el.get('dropdownButton');
    }

    /**
     * An option of the open dropdown.
     *
     * @param option - the option's text, exactly as shown
     * @returns its locator
     */
    dropdownOption(option: string): Locator {
        return this.el.get('dropdownOption', { OPTION: option });
    }

    /**
     * Opens this window's dropdown and picks one of its options. The click on the option waits up to 5 s for the
     * list; if the list closed again before the option was clicked, the button is clicked once more and the option
     * again.
     *
     * @param option - the option's text, exactly as shown, for example Window.PRICE_BOOKING.text
     * @throws Error if the option can't be clicked on the second try either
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
