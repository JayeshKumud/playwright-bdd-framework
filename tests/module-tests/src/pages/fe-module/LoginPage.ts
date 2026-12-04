import { expect, Locator, Page } from '@playwright/test';
import { env } from '../../config/env';
import { BASE_MODULE, getUrl } from '../../config/urls';
import { HomePage } from './HomePage';
import { PageElements } from '../../ui/PageElements';
import { PageComponent } from '../PageComponent';

/**
 * Page object of the real application's login page (Keycloak), the same as agentic-qa-java's LoginPage: shown when
 * kt-1's front-end module (FE_MODULE) is opened, before sign in and after log out (CommonActions.logout). Selectors
 * live in locators/login.json.
 *
 * @example
 * await pages.login().open('FE_MODULE');
 * const home = await pages.login().signIn(env.appUsername, env.appPassword);
 */
export class LoginPage extends PageComponent {
    /** The locator file: src/pages/locators/login.json. */
    static readonly LOCATORS = 'login';

    /** The browser page title (the tab) of the login page. */
    static readonly TITLE = 'Sign in to Open Platform';

    private readonly el: PageElements;

    /**
     * @param page - the window that shows the login page
     */
    constructor(page: Page) {
        super(page);
        this.el = new PageElements(page, LoginPage.LOCATORS);
    }

    /**
     * The page's elements.
     *
     * @returns its elements, by their name in locators/login.json
     */
    elements(): PageElements {
        return this.el;
    }

    /**
     * Opens a front-end module at its URL ({@link getUrl}) and checks that its login page is shown.
     *
     * @param moduleName - the module's key: `FE_MODULE`, kt-1's, which opens on the login page; BASE_MODULE when
     *                     omitted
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
     * @throws Error if the title is not the login page's, or the sign in button is not shown
     */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page).toHaveTitle(LoginPage.TITLE);
        await expect(this.el.get('signInButton'), 'the sign in button of the login page').toBeVisible();
        await this.shared().waitUntilReady();
        return this;
    }

    /**
     * Signs in and checks that the home page is then shown. Waits for the login page first, so no field is filled
     * during a redirect.
     *
     * @param username - the user, like APP_USERNAME
     * @param password - the user's password, like APP_PASSWORD
     * @returns the home page, on the same window
     * @throws Error if the login page or, after the sign in, the home page is not shown
     */
    async signIn(username: string, password: string): Promise<HomePage> {
        await this.verifyDisplayed();
        await this.el.get('usernameInput').fill(username);
        await this.el.get('passwordInput').fill(password);
        await this.el.get('signInButton').click();
        await this.page.waitForLoadState();
        return new HomePage(this.page).verifyDisplayed();
    }

    /**
     * The "Invalid username or password" message.
     *
     * @returns its locator
     */
    invalidLoginError(): Locator {
        return this.el.get('invalidLoginError');
    }
}
