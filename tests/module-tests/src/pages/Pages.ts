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
import { PageComponent } from './PageComponent';
import { PageComponentFactory, PageType } from './PageComponentFactory';

/**
 * The page objects of one scenario, the same as agentic-qa-java's `Pages`. Steps ask for the `pages` fixture.
 *
 * Playwright creates one `Pages` per scenario (a fixture), so parallel scenarios never share page objects. Every
 * method is {@link get}: the scenario's one instance of that page ({@link PageComponentFactory}), created on first
 * use on the first window. A page is only created when a step asks for it, so API-only scenarios never open a
 * browser.
 *
 * Moving between windows is WindowNavigator's job (`windows.switchToWindow(Window.PRICE_BOOKING)`): it creates the
 * page object of the window it opens on that window, so `price()` and `unique()` are then the page objects of the
 * Price and Unique windows, the same as in agentic-qa-java.
 *
 * Adding a page: give it a method here that calls {@link get}, for example
 * `orders(): OrdersPage { return this.get(OrdersPage); }`.
 *
 * @example
 * When('I search the customers page for that customer', async ({ pages, data }) => {
 *     await pages.customers().open();
 *     await pages.customers().search(data.get(Keys.CUSTOMER).name);
 * });
 * await pages.price().openFilter();
 */
export class Pages {
    /** Creates the page objects and keeps one of each type for the scenario. */
    readonly factory: PageComponentFactory;

    /**
     * @param first - the scenario's first window (Playwright's page fixture)
     */
    constructor(first: Page) {
        this.factory = new PageComponentFactory(first);
    }

    /**
     * @returns the scenario's first window
     */
    get first(): Page {
        return this.factory.first;
    }

    /**
     * The real application's home page.
     *
     * @returns its page object (created on the scenario's first window)
     */
    home(): HomePage {
        return this.get(HomePage);
    }

    /**
     * The real application's login page (before sign in, after log out).
     *
     * @returns its page object (created on the scenario's first window)
     */
    login(): LoginPage {
        return this.get(LoginPage);
    }

    /**
     * FE_MODULE01's page (dev-z).
     *
     * @returns its page object (created on the scenario's first window)
     */
    module01(): Module01Page {
        return this.get(Module01Page);
    }

    /**
     * FE_MODULE02's page (dev-z).
     *
     * @returns its page object (created on the scenario's first window)
     */
    module02(): Module02Page {
        return this.get(Module02Page);
    }

    /**
     * A front-end module's page object, by the module's key, for steps that name the module.
     *
     * @param moduleName - the module's key: FE_MODULE01 or FE_MODULE02
     * @returns its page object (created on the scenario's first window)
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
     * @returns its page object (created on the scenario's first window)
     */
    customers(): CustomersPage {
        return this.get(CustomersPage);
    }

    /**
     * The Price window. Open it first with `windows.switchToWindow(Window.PRICE_BOOKING)`.
     *
     * @returns the Price window's page object (on the first window until the Price window has been opened)
     */
    price(): PricePage {
        return this.get(PricePage);
    }

    /**
     * The Unique window. Open it first with `windows.switchToWindow(Window.UNIQUE_WINDOW)`; it then shows in the
     * window that showed Price Booking, so use this, not `price()`, from then on.
     *
     * @returns the Unique window's page object (on the first window until the Unique window has been opened)
     */
    unique(): UniquePage {
        return this.get(UniquePage);
    }

    /**
     * The KLM GUI.
     *
     * @returns its page object (created on the scenario's first window)
     */
    klm(): KlmPage {
        return this.get(KlmPage);
    }

    /**
     * The GSN GUI.
     *
     * @returns its page object (created on the scenario's first window)
     */
    gsn(): GsnPage {
        return this.get(GsnPage);
    }

    /**
     * Any page object of this scenario, for pages that have no named method yet.
     *
     * @param type - the page class, for example CustomersPage
     * @returns the scenario's instance of that page, created on first use
     * @throws Error if the page object can't be used (its elements() is missing)
     */
    get<T extends PageComponent>(type: PageType<T>): T {
        return this.factory.get(type);
    }
}
