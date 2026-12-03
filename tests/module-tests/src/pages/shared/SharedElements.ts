import { Locator, Page } from '@playwright/test';
import { PageElements } from '../../ui/PageElements';
import locators from '../locators/common.json';

/**
 * Elements and actions that are the same on every window, from locators/common.json: the same as agentic-qa-java's
 * SharedElements and the shared actions of PageComponents.
 *
 * @example
 * await new SharedElements(windows.current).selectDropdownOption('Price Booking');
 */
export class SharedElements {
    private readonly el: PageElements;

    /**
     * @param page - the window to search
     */
    constructor(readonly page: Page) {
        this.el = new PageElements(page, locators, 'locators/common.json');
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
