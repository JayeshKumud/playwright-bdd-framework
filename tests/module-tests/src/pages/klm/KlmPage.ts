import { Page } from '@playwright/test';
import { env } from '../../config/env';
import { getUrl } from '../../config/urls';
import { PageElements } from '../../ui/PageElements';
import { PageComponent } from '../PageComponent';

/**
 * Page object of the KLM GUI, the same as agentic-qa-java's KlmPage: a separate application at getUrl('FE_KLM')
 * with a Keycloak login form. Selectors live in locators/klm.json.
 *
 * @example
 * await (await pages.klm().open()).login(env.appUsername, env.appPassword);
 */
export class KlmPage extends PageComponent {
    /** The locator file: src/pages/locators/klm.json. */
    static readonly LOCATORS = 'klm';

    private readonly el: PageElements;

    /**
     * @param page - the window the KLM GUI is opened in
     */
    constructor(page: Page) {
        super(page);
        this.el = new PageElements(page, KlmPage.LOCATORS);
    }

    /**
     * The page's elements.
     *
     * @returns its elements, by their name in locators/klm.json
     */
    elements(): PageElements {
        return this.el;
    }

    /**
     * Opens the KLM GUI and waits until its login form is shown (up to GUI_OPEN_TIMEOUT_MS).
     *
     * @returns this page
     * @throws Error if its URL can't be composed (FE_KLM, src/config/urls.ts), or the login form is not shown
     */
    async open(): Promise<this> {
        await this.page.goto(getUrl('FE_KLM'), { waitUntil: 'domcontentloaded', timeout: env.guiOpenTimeoutMs });
        await this.el.get('loginInput').waitFor({ state: 'visible', timeout: env.guiOpenTimeoutMs });
        await this.shared().waitUntilReady();
        return this;
    }

    /**
     * Logs in with the login form and waits until the next page has loaded.
     *
     * @param userName - the user, like APP_USERNAME
     * @param password - the user's password, like APP_PASSWORD
     * @returns this page
     */
    async login(userName: string, password: string): Promise<this> {
        await this.el.get('loginInput').fill(userName);
        await this.el.get('passwordInput').fill(password);
        await this.el.get('loginButton').click();
        await this.page.waitForLoadState('domcontentloaded', { timeout: env.guiOpenTimeoutMs });
        return this;
    }

    /**
     * Checks that the login form is gone, so the login worked.
     *
     * @returns this page
     * @throws Error if the login form is still shown after GUI_OPEN_TIMEOUT_MS
     */
    async verifyLoggedIn(): Promise<this> {
        await this.el.get('loginInput').waitFor({ state: 'hidden', timeout: env.guiOpenTimeoutMs });
        await this.shared().waitUntilReady();
        return this;
    }
}
