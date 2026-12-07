import { Page } from '@playwright/test';
import { HomePage } from '../fe-module/HomePage';
import { LoginPage } from '../fe-module/LoginPage';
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
     * Logs out and returns the login page.
     *
     * @throws Error if the login page is not shown
     */
    async logout(home: HomePage): Promise<LoginPage> {
        await home.shared().textButton('Log Out').click();
        return new LoginPage(home.page).verifyDisplayed();
    },
};
