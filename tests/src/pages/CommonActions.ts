import { Page } from '@playwright/test';
import { HomePage } from './HomePage';
import { LoginPage } from './LoginPage';
import { SharedElements } from './SharedElements';

/**
 * Actions every window of the real application has, the same as agentic-qa-java's CommonActions. They act on the
 * window given and do not change the scenario's current window (WindowNavigator).
 */
export const CommonActions = {
    /**
     * Clicks the help button and waits for the help window it opens.
     *
     * @return the help window
     */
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
     * Logs out from the home page and checks that the login page is shown.
     *
     * @return the login page, on the same window
     */
    async logout(home: HomePage): Promise<LoginPage> {
        await home.shared().textButton('Log Out').click();
        return new LoginPage(home.page).verifyDisplayed();
    },
};
