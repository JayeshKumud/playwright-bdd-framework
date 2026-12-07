import { expect, Page } from '@playwright/test';
import { HomePage } from '../fe-module/HomePage';
import { SharedElements } from './SharedElements';

/**
 * Actions every window of the application has. They do not change the current window.
 *
 * @example
 * const help = await CommonActions.openHelp(windows.current().window());
 * await CommonActions.logout(pages.home());
 */
export const CommonActions = {
    /** Clicks the help button and returns the help window it opens. */
    async openHelp(window: Page): Promise<Page> {
        const [help] = await Promise.all([
            window.waitForEvent('popup'),
            new SharedElements(window).helpButton().click(),
        ]);
        await help.waitForLoadState();
        return help;
    },

    /** Clicks the keyboard shortcuts button. */
    async openKeyboardShortcuts(window: Page): Promise<void> {
        await new SharedElements(window).keyboardShortcutsButton().click();
    },

    /**
     * Logs out: clicks Log Out and waits until the home page is gone.
     *
     * @throws Error if the home page is still shown
     */
    async logout(home: HomePage): Promise<void> {
        await home.shared().textButton('Log Out').click();
        await expect(home.page, 'the home page is gone after log out').not.toHaveTitle(HomePage.TITLE);
    },
};
