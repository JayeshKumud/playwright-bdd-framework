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
 * The scenario's page objects (the `pages` fixture), one instance each, created on first use. To add a page:
 * `orders(): OrdersPage { return this.get(OrdersPage); }`.
 *
 * @example
 * await pages.price().openFilter();
 */
export class Pages {
    /** Creates the page objects and keeps one of each type for the scenario. */
    readonly factory: PageComponentFactory;

    /** @param first - the scenario's first window */
    constructor(first: Page) {
        this.factory = new PageComponentFactory(first);
    }

    /** The application's home page. */
    home(): HomePage {
        return this.get(HomePage);
    }

    /** The login page. */
    login(): LoginPage {
        return this.get(LoginPage);
    }

    /** FE_MODULE01's page. */
    module01(): Module01Page {
        return this.get(Module01Page);
    }

    /** FE_MODULE02's page. */
    module02(): Module02Page {
        return this.get(Module02Page);
    }

    /**
     * A front-end module's page object, by key.
     *
     * @param moduleName - FE_MODULE01 or FE_MODULE02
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

    /** The sample app's page. */
    customers(): CustomersPage {
        return this.get(CustomersPage);
    }

    /** The Price window; open it with `windows.switchToWindow(Window.PRICE_BOOKING)`. */
    price(): PricePage {
        return this.get(PricePage);
    }

    /** The Unique window; open it with `windows.switchToWindow(Window.UNIQUE_WINDOW)`. */
    unique(): UniquePage {
        return this.get(UniquePage);
    }

    /** The KLM GUI. */
    klm(): KlmPage {
        return this.get(KlmPage);
    }

    /** The GSN GUI. */
    gsn(): GsnPage {
        return this.get(GsnPage);
    }

    /**
     * Any page object of this scenario.
     *
     * @throws Error if it can't be used
     */
    get<T extends PageComponent>(type: PageType<T>): T {
        return this.factory.get(type);
    }
}
