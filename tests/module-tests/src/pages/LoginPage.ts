import { expect, Locator, Page } from '@playwright/test';
import { env } from '../config/env';
import { BASE_MODULE, getUrl } from '../config/urls';
import { HomePage } from './HomePage';
import { PageElements } from './PageElements';
import locators from './locators/login.json';

/**
 * Page object of the real application's login page (Keycloak), the same as agentic-qa-java's LoginPage: shown when a
 * front-end module is opened, before sign in and after log out (CommonActions.logout). Selectors live in
 * locators/login.json.
 *
 * @example
 * await pages.login().open('feModule2');
 * const home = await pages.login().signIn(env.appUsername, env.appPassword);
 */
export class LoginPage {
    /** The browser page title (the tab) of the login page. */
    static readonly TITLE = 'Sign in to Open Platform';

    private readonly el: PageElements;

    constructor(readonly page: Page) {
        this.el = new PageElements(page, locators, 'locators/login.json');
    }

    /** The page's elements by their name in locators/login.json. */
    elements(): PageElements {
        return this.el;
    }

    /**
     * Opens a front-end module at its URL ({@link getUrl}) and checks that its login page is shown.
     *
     * @param moduleName - the module, as in its `FE_<MODULE>` / `BE_<MODULE>` key: `feModule` (the default) or `feModule2`
     * @returns this page, displayed
     * @throws Error if the module's URL can't be composed, or the login page is not shown
     */
    async open(moduleName: string = BASE_MODULE): Promise<this> {
        await this.page.goto(getUrl(moduleName), { waitUntil: 'domcontentloaded', timeout: env.guiOpenTimeoutMs });
        return this.verifyDisplayed();
    }

    /**
     * Checks that the login page is shown: its title and its sign in button.
     *
     * @returns this page
     */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page).toHaveTitle(LoginPage.TITLE);
        await expect(this.el.get('signInButton'), 'the sign in button of the login page').toBeVisible();
        return this;
    }

    /**
     * Signs in and checks that the home page is then shown. Waits for the login page first, so no field is filled
     * during a redirect.
     *
     * @return the home page, on the same window
     */
    async signIn(username: string, password: string): Promise<HomePage> {
        await this.verifyDisplayed();
        await this.el.get('usernameInput').fill(username);
        await this.el.get('passwordInput').fill(password);
        await this.el.get('signInButton').click();
        await this.page.waitForLoadState();
        return new HomePage(this.page).verifyDisplayed();
    }

    /** The "Invalid username or password" message. */
    invalidLoginError(): Locator {
        return this.el.get('invalidLoginError');
    }
}
