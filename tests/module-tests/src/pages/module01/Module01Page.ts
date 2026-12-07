import { expect } from '@playwright/test';
import { env } from '../../config/env';
import { getUrl } from '../../config/urls';
import { PageComponent } from '../PageComponent';

/**
 * FE_MODULE01's page: opens on its own, without sign in. Its other pages go in this folder.
 *
 * @example
 * await pages.module01().open();
 */
export class Module01Page extends PageComponent {
    /** The module's key, for getUrl. */
    static readonly MODULE = 'FE_MODULE01';

    /** The tab title. TODO: the real title. */
    static readonly TITLE = 'FE_MODULE01';

    /**
     * Opens the module and checks its page is shown.
     *
     * @throws Error if the URL can't be composed, or the page is not shown
     */
    async open(): Promise<this> {
        await this.page.goto(getUrl(Module01Page.MODULE), {
            waitUntil: 'domcontentloaded',
            timeout: env.guiOpenTimeoutMs,
        });
        return this.verifyDisplayed();
    }

    /**
     * Checks the title and that the page has loaded.
     *
     * @throws Error if the title is wrong, or the page does not load
     */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page, "FE_MODULE01's page").toHaveTitle(Module01Page.TITLE);
        // TODO: also check an element only this page has, e.g. await expect(this.page.getByRole('heading')).toBeVisible()
        await this.shared().waitUntilReady();
        return this;
    }
}
