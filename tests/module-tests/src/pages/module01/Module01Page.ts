import { expect, Page } from '@playwright/test';
import { env } from '../../config/env';
import { getUrl } from '../../config/urls';
import { SharedElements } from '../shared/SharedElements';

/**
 * Page object of FE_MODULE01, a front-end module of dev-z: an individual component, so it opens on its own page,
 * without a sign in. Checked by its page title for now. The module's other pages go in this folder too
 * (src/pages/module01/), with their locator files in src/pages/locators/ as module01.<page>.json.
 *
 * @example
 * await pages.module01().open();
 */
export class Module01Page {
    /** The module's key: its URL is getUrl('FE_MODULE01'). */
    static readonly MODULE = 'FE_MODULE01';

    /** The browser page title (the tab) of FE_MODULE01's page. TODO: the real title. */
    static readonly TITLE = 'FE_MODULE01';

    /**
     * @param page - the window the module is opened in
     */
    constructor(readonly page: Page) {}

    /**
     * Opens the module at its URL and checks that its page is shown.
     *
     * @returns this page, displayed
     * @throws Error if the module's URL can't be composed in this environment, or its page is not shown
     */
    async open(): Promise<this> {
        await this.page.goto(getUrl(Module01Page.MODULE), {
            waitUntil: 'domcontentloaded',
            timeout: env.guiOpenTimeoutMs,
        });
        return this.verifyDisplayed();
    }

    /**
     * Checks that FE_MODULE01's page is shown: its title, then that it has finished loading
     * ({@link SharedElements.waitUntilReady}).
     *
     * @returns this page
     * @throws Error if the window's title is not {@link Module01Page.TITLE}, or the page does not finish loading
     */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page, "FE_MODULE01's page").toHaveTitle(Module01Page.TITLE);
        // TODO: also an element only this page has, once its selector is known (module01.home.json)
        await new SharedElements(this.page).waitUntilReady();
        return this;
    }
}
