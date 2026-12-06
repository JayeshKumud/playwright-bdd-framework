import { Page } from '@playwright/test';
import { PageComponent } from './PageComponent';

/** A page object class: built from the window it works on (`new PricePage(page)`). */
export type PageType<T extends PageComponent> = new (page: Page) => T;

/**
 * Creates the scenario's page objects and hands out the same instance on every call, the same as agentic-qa-java's
 * PageComponentsFactory. A page is created on first use, on the scenario's first window, so API-only scenarios that
 * never ask for a page never start a browser. WindowNavigator creates the page object of a window it opens on that
 * window, and keeps it as that type's instance ({@link keep}), so `pages.price()` is then the Price window's.
 *
 * Unlike Java's, it is not static: Playwright has no TestSession.current(), so each scenario's {@link Pages} fixture
 * owns one, and the page objects are dropped with it when the scenario ends. Parallel scenarios never share them.
 *
 * @example
 * const factory = new PageComponentFactory(page);
 * factory.get(HomePage);                     // the scenario's HomePage, created on first use
 * factory.keep(PricePage, factory.create(PricePage, priceWindow));
 */
export class PageComponentFactory {
    /** The scenario's page objects, one per type. */
    private readonly created = new Map<PageType<PageComponent>, PageComponent>();

    /**
     * @param first - the scenario's first window (Playwright's page fixture): where page objects are created
     */
    constructor(readonly first: Page) {}

    /**
     * The page object of a type, created on first use in this scenario, on the first window.
     *
     * @param type - the page class, for example HomePage
     * @returns the scenario's instance of that page
     * @throws Error if the page object can't be used (see {@link create})
     */
    get<T extends PageComponent>(type: PageType<T>): T {
        const known = this.created.get(type) as T | undefined;
        return known ?? this.keep(type, this.create(type, this.first));
    }

    /**
     * The scenario's page object of a type if there is one, without creating it.
     *
     * @param type - the page class, for example PricePage
     * @returns the scenario's instance of that page, or undefined if none was created yet
     */
    known<T extends PageComponent>(type: PageType<T>): T | undefined {
        return this.created.get(type) as T | undefined;
    }

    /**
     * A new page object of a type on a window, not kept: for a window WindowNavigator has just opened.
     *
     * @param type - the page class
     * @param window - the window it works on
     * @returns the new page object
     * @throws Error if its elements() returns nothing, or PageElements on no window (built wrongly in its constructor)
     */
    create<T extends PageComponent>(type: PageType<T>, window: Page): T {
        return checked(new type(window));
    }

    /**
     * Makes a page object the scenario's instance of its type, so {@link get} returns it from now on.
     *
     * @param type - the page class
     * @param page - the page object
     * @returns the same page object
     */
    keep<T extends PageComponent>(type: PageType<T>, page: T): T {
        this.created.set(type, page);
        return page;
    }
}

/**
 * Fails clearly when a new page object cannot be used, instead of an error far away later, the same as Java's
 * PageComponentsFactory.checked: its elements() must return the PageElements built in its constructor, on a window.
 *
 * @param page - the page object just created
 * @returns the page object
 * @throws Error if elements() or its window is missing
 */
function checked<T extends PageComponent>(page: T): T {
    const name = page.constructor.name;
    const elements = page.elements();
    if (!elements) {
        throw new Error(
            `${name}.elements() returned nothing: build a PageElements in the constructor ` +
                `(this.el = new PageElements(page, ${name}.LOCATORS)) and return it from elements()`,
        );
    }
    if (!elements.page) {
        throw new Error(`${name}.elements() has no window: pass the constructor's Page to new PageElements(page, ...)`);
    }
    return page;
}
