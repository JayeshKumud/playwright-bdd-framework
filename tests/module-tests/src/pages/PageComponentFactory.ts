import { Page } from '@playwright/test';
import { PageComponent } from './PageComponent';

/** A page object class, built from its window. */
export type PageType<T extends PageComponent> = new (page: Page) => T;

/**
 * Creates the scenario's page objects, one instance per type, on first use. WindowNavigator keeps the page objects of
 * the windows it opens ({@link keep}).
 *
 * @example
 * factory.get(HomePage);
 */
export class PageComponentFactory {
    /** The scenario's page objects, one per type. */
    private readonly created = new Map<PageType<PageComponent>, PageComponent>();

    /** @param first - the scenario's first window */
    constructor(readonly first: Page) {}

    /**
     * The page object of a type, created on first use on the first window.
     *
     * @throws Error if it can't be used
     */
    get<T extends PageComponent>(type: PageType<T>): T {
        const known = this.created.get(type) as T | undefined;
        return known ?? this.keep(type, this.create(type, this.first));
    }

    /** The page object of a type, if created. */
    known<T extends PageComponent>(type: PageType<T>): T | undefined {
        return this.created.get(type) as T | undefined;
    }

    /**
     * A new page object on a window, not kept.
     *
     * @throws Error if it can't be used
     */
    create<T extends PageComponent>(type: PageType<T>, window: Page): T {
        return checked(new type(window));
    }

    /** Makes a page object the instance of its type. */
    keep<T extends PageComponent>(type: PageType<T>, page: T): T {
        this.created.set(type, page);
        return page;
    }
}

/** Fails early when a new page object has no window. */
function checked<T extends PageComponent>(page: T): T {
    const name = page.constructor.name;
    if (!page.window()) throw new Error(`${name} has no window: pass the constructor's Page to super(page)`);
    return page;
}
