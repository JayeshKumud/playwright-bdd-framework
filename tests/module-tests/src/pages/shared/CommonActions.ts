import { Page } from '@playwright/test';
import { HomePage } from '../fe-module/HomePage';
import { LoginPage } from '../fe-module/LoginPage';
import { SharedElements } from './SharedElements';

/**
 * Actions every window of the real application has, the same as agentic-qa-java's CommonActions. They act on the
 * window given and do not change the scenario's current window (WindowNavigator).
 *
 * @example
 * const help = await CommonActions.openHelp(windows.current().window());
 * await CommonActions.logout(pages.home());
 */
export const CommonActions = {
    /**
     * Clicks the help button and waits for the help window it opens.
     *
     * @param window - the window whose help button is clicked
     * @returns the help window
     */
    async openHelp(window: Page): Promise<Page> {
        const [help] = await Promise.all([
            window.waitForEvent('popup'),
            new SharedElements(window).helpButton().click(),
        ]);
        await help.waitForLoadState();
        return help;
    },

    /**
     * Clicks the keyboard shortcuts button.
     *
     * @param window - the window whose button is clicked
     */
    async openKeyboardShortcuts(window: Page): Promise<void> {
        await new SharedElements(window).keyboardShortcutsButton().click();
    },

    /**
     * Logs out from the home page and checks that the login page is shown.
     *
     * @param home - the home page to log out from
     * @returns the login page, on the same window
     * @throws Error if the login page is not shown after the log out
     */
    async logout(home: HomePage): Promise<LoginPage> {
        await home.shared().textButton('Log Out').click();
        return new LoginPage(home.page).verifyDisplayed();
    },
};
