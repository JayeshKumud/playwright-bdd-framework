import { env } from '../../config/env';
import { getUrl } from '../../config/urls';
import { PageComponent } from '../PageComponent';

/**
 * The KLM GUI, with a Keycloak login form (Keycloak's default ids: check them against the real page).
 *
 * @example
 * await (await pages.klm().open()).login(env.appUsername, env.appPassword);
 */
export class KlmPage extends PageComponent {
    readonly loginInput = this.page.locator('#username');
    readonly passwordInput = this.page.locator('#password');
    readonly loginButton = this.page.locator('#kc-login');

    /**
     * Opens the KLM GUI and waits for its login form.
     *
     * @throws Error if the URL can't be composed, or the form is not shown
     */
    async open(): Promise<this> {
        await this.page.goto(getUrl('FE_KLM'), { waitUntil: 'domcontentloaded', timeout: env.guiOpenTimeoutMs });
        await this.loginInput.waitFor({ state: 'visible', timeout: env.guiOpenTimeoutMs });
        await this.shared().waitUntilReady();
        return this;
    }

    /** Logs in and waits for the next page to load. */
    async login(userName: string, password: string): Promise<this> {
        await this.loginInput.fill(userName);
        await this.passwordInput.fill(password);
        await this.loginButton.click();
        await this.page.waitForLoadState('domcontentloaded', { timeout: env.guiOpenTimeoutMs });
        return this;
    }

    /**
     * Checks that the login form is gone.
     *
     * @throws Error if it is still shown after GUI_OPEN_TIMEOUT_MS
     */
    async verifyLoggedIn(): Promise<this> {
        await this.loginInput.waitFor({ state: 'hidden', timeout: env.guiOpenTimeoutMs });
        await this.shared().waitUntilReady();
        return this;
    }
}
