import { Page } from '@playwright/test';
import { CustomersPage } from './sample/CustomersPage';
import { GsnPage } from './gsn/GsnPage';
import { HomePage } from './fe-module/HomePage';
import { KlmPage } from './klm/KlmPage';
import { LoginPage } from './fe-module/LoginPage';
import { Module01Page } from './module01/Module01Page';
import { Module02Page } from './module02/Module02Page';
import { PricePage } from './fe-module/PricePage';
import { UniquePage } from './fe-module/UniquePage';
import { WindowNavigator } from './shared/WindowNavigator';

/** A page object class: anything built from the window it works on. */
export type PageType<T> = new (page: Page) => T;

/**
 * The page objects of one scenario, the same as agentic-qa-java's `Pages`. Steps ask for the `pages` fixture.
 *
 * Playwright creates one `Pages` per scenario (a fixture), so parallel scenarios never share page objects. A page
 * object is created on first use and the same instance is returned after that, as long as it is asked for on the
 * same window. A page is only created when a step asks for it, so API-only scenarios never open a browser.
 *
 * Moving between windows is {@link WindowNavigator}'s job (`windows.switchToWindow(Window.PRICE_BOOKING)`); after
 * that the method here for that window (`price()`, `unique()`) returns the page object of that window. Those
 * methods are async because they look the window up by its title; they do not switch to it.
 *
 * Adding a page: give it a method here that calls {@link get}, for example
 * `orders(): OrdersPage { return this.get(OrdersPage, this.windows.first); }`.
 *
 * @example
 * When('I search the customers page for that customer', async ({ pages, data }) => {
 *     await pages.customers().open();
 *     await pages.customers().search(data.get(Keys.CUSTOMER).name);
 * });
 * await (await pages.price()).openFilter();
 */
export class Pages {
    /** Per window, the page objects created on it; a closed window and its page objects are garbage collected. */
    private readonly created = new WeakMap<Page, Map<PageType<unknown>, unknown>>();

    /**
     * @param windows - the scenario's windows
     */
    constructor(private readonly windows: WindowNavigator) {}

    /**
     * The real application's home page.
     *
     * @returns its page object, on the scenario's first window
     */
    home(): HomePage {
        return this.get(HomePage, this.windows.first);
    }

    /**
     * The real application's login page (before sign in, after log out).
     *
     * @returns its page object, on the scenario's first window
     */
    login(): LoginPage {
        return this.get(LoginPage, this.windows.first);
    }

    /**
     * FE_MODULE01's page (dev-z).
     *
     * @returns its page object, on the scenario's first window
     */
    module01(): Module01Page {
        return this.get(Module01Page, this.windows.first);
    }

    /**
     * FE_MODULE02's page (dev-z).
     *
     * @returns its page object, on the scenario's first window
     */
    module02(): Module02Page {
        return this.get(Module02Page, this.windows.first);
    }

    /**
     * A front-end module's page object, by the module's key, for steps that name the module.
     *
     * @param moduleName - the module's key: FE_MODULE01 or FE_MODULE02
     * @returns its page object, on the scenario's first window
     * @throws Error if the module has no page object
     */
    module(moduleName: string): Module01Page | Module02Page {
        const pages: Record<string, () => Module01Page | Module02Page> = {
            [Module01Page.MODULE]: () => this.module01(),
            [Module02Page.MODULE]: () => this.module02(),
        };
        const page = pages[moduleName.toUpperCase()];
        if (!page)
            throw new Error(
                `${moduleName} has no page object: the modules with one are ${Object.keys(pages).join(', ')}`,
            );
        return page();
    }

    /**
     * The sample app's customers page.
     *
     * @returns its page object, on the scenario's first window
     */
    customers(): CustomersPage {
        return this.get(CustomersPage, this.windows.first);
    }

    /**
     * The Price window. Open it first with `windows.switchToWindow(Window.PRICE_BOOKING)`.
     *
     * @returns the Price window's page object, without switching to it
     * @throws Error if no open window shows Price Booking (for example after the Unique window replaced it)
     */
    async price(): Promise<PricePage> {
        return this.get(PricePage, await this.windows.window(PricePage.TITLE));
    }

    /**
     * The Unique window. Open it first with `windows.switchToWindow(Window.UNIQUE_WINDOW)`; it then shows in the
     * window that showed Price Booking, so use this, not `price()`, from then on.
     *
     * @returns the Unique window's page object, without switching to it
     * @throws Error if no open window shows the Unique window
     */
    async unique(): Promise<UniquePage> {
        return this.get(UniquePage, await this.windows.window(UniquePage.TITLE));
    }

    /**
     * The KLM GUI.
     *
     * @returns its page object, on the scenario's first window
     */
    klm(): KlmPage {
        return this.get(KlmPage, this.windows.first);
    }

    /**
     * The GSN GUI.
     *
     * @returns its page object, on the scenario's first window
     */
    gsn(): GsnPage {
        return this.get(GsnPage, this.windows.first);
    }

    /**
     * Any page object of this scenario, for pages that have no named method yet.
     *
     * @param type - the page class, for example CustomersPage
     * @param window - the window it works on; omitted: the window the scenario is on
     * @returns the scenario's instance of that page on that window, created on first use
     */
    get<T>(type: PageType<T>, window: Page = this.windows.current): T {
        let onWindow = this.created.get(window);
        if (!onWindow) this.created.set(window, (onWindow = new Map()));
        let pageObject = onWindow.get(type) as T | undefined;
        if (!pageObject) onWindow.set(type, (pageObject = new type(window)));
        return pageObject;
    }
}
