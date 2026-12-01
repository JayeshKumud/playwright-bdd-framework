import { Page } from '@playwright/test';
import { env } from '../config/env';
import { PageElements } from './PageElements';
import locators from './locators/gsn.json';

/**
 * Page object of the GSN GUI, the same as agentic-qa-java's GsnPage: a separate application at GSN_URL with a
 * Keycloak login form. Selectors live in locators/gsn.json.
 *
 *   await (await pages.gsn().open()).login(env.appUsername, env.appPassword);
 */
export class GsnPage {
    private readonly el: PageElements;

    constructor(readonly page: Page) {
        this.el = new PageElements(page, locators, 'locators/gsn.json');
    }

    /** The page's elements by their name in locators/gsn.json. */
    elements(): PageElements {
        return this.el;
    }

    /**
     * Opens the GSN GUI and waits until its login form is shown (up to GUI_OPEN_TIMEOUT_MS).
     *
     * @throws Error if GSN_URL is not set
     */
    async open(): Promise<this> {
        if (!env.gsnUrl) throw new Error('GSN_URL is not set: add it to env/<env>.env or env/local.env');
        await this.page.goto(env.gsnUrl, { waitUntil: 'domcontentloaded', timeout: env.guiOpenTimeoutMs });
        await this.el.get('loginInput').waitFor({ state: 'visible', timeout: env.guiOpenTimeoutMs });
        return this;
    }

    /** Logs in with the login form and waits until the next page has loaded. */
    async login(userName: string, password: string): Promise<this> {
        await this.el.get('loginInput').fill(userName);
        await this.el.get('passwordInput').fill(password);
        await this.el.get('loginButton').click();
        await this.page.waitForLoadState('domcontentloaded', { timeout: env.guiOpenTimeoutMs });
        return this;
    }

    /** Checks that the login form is gone, so the login worked. */
    async verifyLoggedIn(): Promise<this> {
        await this.el.get('loginInput').waitFor({ state: 'hidden', timeout: env.guiOpenTimeoutMs });
        return this;
    }
}
