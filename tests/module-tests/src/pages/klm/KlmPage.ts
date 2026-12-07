import { Page } from '@playwright/test';
import { env } from '../../config/env';
import { getUrl } from '../../config/urls';
import { PageElements } from '../../ui/PageElements';
import { PageComponent } from '../PageComponent';

/**
 * The KLM GUI, with a Keycloak login form. Selectors are in locators/klm.json.
 *
 * @example
 * await (await pages.klm().open()).login(env.appUsername, env.appPassword);
 */
export class KlmPage extends PageComponent {
    /** Its locator file. */
    static readonly LOCATORS = 'klm';

    private readonly el: PageElements;

    /** @param page - the window */
    constructor(page: Page) {
        super(page);
        this.el = new PageElements(page, KlmPage.LOCATORS);
    }

    /**
     * Opens the KLM GUI and waits for its login form.
     *
     * @throws Error if the URL can't be composed, or the form is not shown
     */
    async open(): Promise<this> {
        await this.page.goto(getUrl('FE_KLM'), { waitUntil: 'domcontentloaded', timeout: env.guiOpenTimeoutMs });
        await this.el.get('loginInput').waitFor({ state: 'visible', timeout: env.guiOpenTimeoutMs });
        await this.shared().waitUntilReady();
        return this;
    }

    /** Logs in and waits for the next page to load. */
    async login(userName: string, password: string): Promise<this> {
        await this.el.get('loginInput').fill(userName);
        await this.el.get('passwordInput').fill(password);
        await this.el.get('loginButton').click();
        await this.page.waitForLoadState('domcontentloaded', { timeout: env.guiOpenTimeoutMs });
        return this;
    }

    /**
     * Checks that the login form is gone.
     *
     * @throws Error if it is still shown after GUI_OPEN_TIMEOUT_MS
     */
    async verifyLoggedIn(): Promise<this> {
        await this.el.get('loginInput').waitFor({ state: 'hidden', timeout: env.guiOpenTimeoutMs });
        await this.shared().waitUntilReady();
        return this;
    }
}
