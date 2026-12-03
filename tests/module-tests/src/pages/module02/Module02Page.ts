import { expect, Page } from '@playwright/test';
import { env } from '../../config/env';
import { getUrl } from '../../config/urls';
import { SharedElements } from '../shared/SharedElements';

/**
 * Page object of FE_MODULE02, a front-end module of dev-z: an individual component, so it opens on its own page,
 * without a sign in. Checked by its page title for now. The module's other pages go in this folder too
 * (src/pages/module02/), with their locator files in src/pages/locators/ as module02.<page>.json.
 *
 * @example
 * await pages.module02().open();
 */
export class Module02Page {
    /** The module's key: its URL is getUrl('FE_MODULE02'). */
    static readonly MODULE = 'FE_MODULE02';

    /** The browser page title (the tab) of FE_MODULE02's page. TODO: the real title. */
    static readonly TITLE = 'FE_MODULE02';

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
        await this.page.goto(getUrl(Module02Page.MODULE), {
            waitUntil: 'domcontentloaded',
            timeout: env.guiOpenTimeoutMs,
        });
        return this.verifyDisplayed();
    }

    /**
     * Checks that FE_MODULE02's page is shown: its title, then that it has finished loading
     * ({@link SharedElements.waitUntilReady}).
     *
     * @returns this page
     * @throws Error if the window's title is not {@link Module02Page.TITLE}, or the page does not finish loading
     */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page, "FE_MODULE02's page").toHaveTitle(Module02Page.TITLE);
        // TODO: also an element only this page has, once its selector is known (module02.home.json)
        await new SharedElements(this.page).waitUntilReady();
        return this;
    }
}
