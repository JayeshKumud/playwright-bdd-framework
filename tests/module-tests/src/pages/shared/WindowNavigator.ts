import { expect, Page } from '@playwright/test';
import { env } from '../../config/env';
import { Logger } from '../../core/log';
import { useGrid } from '../../ui/GridLibrary';
import type { Pages } from '../Pages';
import { PageComponent } from '../PageComponent';
import { pageOf, Window } from '../Window';
import { GenericPage } from './GenericPage';
import { SharedElements } from './SharedElements';

const log = Logger.of(__filename);

/**
 * Which window a scenario is on. It has no browser of its own, so hooks can ask for it without starting one:
 * `current` stays undefined in API-only scenarios.
 */
export class UiState {
    current?: Page;
}

/**
 * Moves a scenario between the app's windows (popups), the same as agentic-qa-java's WindowNavigator. Its
 * {@link current} is the page object of the window the scenario is on: the page of the last switch, or the home page
 * before any switch. Steps act on it (`windows.current().grid()`), and the screenshot hooks on its window.
 *
 * @example
 * const price = await windows.switchToWindow<PricePage>(Window.PRICE_BOOKING);  // via the dropdown
 * await windows.switchToWindow(Window.UNIQUE_WINDOW);                           // from Price, same window
 * await windows.switchToWindow(Window.HOME);                                    // the first window
 * await windows.current().grid().waitUntilLoaded();                             // the current page's grid
 * await windows.open(() => someLink.click(), 'Report');   // a window opened by any other action
 */
export class WindowNavigator {
    /** The page objects of the app's windows opened in this scenario (Java's `opened`). */
    private readonly opened = new Map<Window, PageComponent>();
    /** The windows opened in this scenario, by their title, for {@link switchTo} and {@link window}. */
    private readonly windows = new Map<string, Page>();
    /** The page object the scenario is on; none yet: the home page. */
    private currentPage?: PageComponent;

    /**
     * The same as agentic-qa-java's WindowNavigator(session, pages): the first window stands in for the session's
     * page (`session.page()`), which this framework has no TestSession for.
     *
     * @param first - the scenario's first window (Playwright's page fixture)
     * @param pages - the scenario's page objects, which create the page object of every window opened
     * @param ui - the scenario's window state, updated on every switch, for the screenshot hooks
     */
    constructor(
        readonly first: Page,
        private readonly pages: Pages,
        private readonly ui: UiState,
    ) {
        ui.current = first;
    }

    /**
     * The page the scenario is on, the same as Java's `windows.current()`.
     *
     * @returns the page object of the last switch, or the home page before any switch
     *
     * @example
     * await windows.current().grid().waitUntilLoaded();
     * const window = windows.current().window();
     */
    current(): PageComponent {
        return this.currentPage ?? this.pages.home();
    }

    /**
     * Switches to one of the app's windows, opening it if needed, so the next steps act on it (the same as
     * agentic-qa-java's WindowNavigator.switchToWindow):
     *
     * - Window.HOME: the scenario's first window, with the home page;
     * - a window opened earlier in this scenario and still showing: brought to the front, nothing is clicked;
     * - otherwise it is opened from the current page: that page is checked ({@link PageComponent.verifyDisplayed}),
     *   its dropdown button is clicked, then the option `window`; the window is found however the app opens it
     *   ({@link open}), its title must be `window`, then the window's page object ({@link pageOf}) is created on it,
     *   kept as that type's instance (`pages.price()` is now this one) and checked.
     *
     * @param window - the window to switch to, one of {@link Window}
     * @returns the window's page object, now the current page
     * @throws Error if a page's check fails, the window can't be opened, or its title is not `window`
     *
     * @example
     * const price = await windows.switchToWindow<PricePage>(Window.PRICE_BOOKING);
     */
    async switchToWindow<T extends PageComponent = PageComponent>(window: Window): Promise<T> {
        if (window === Window.HOME) return (await this.makeCurrent(this.pages.home())) as PageComponent as T;
        let target = this.opened.get(window);
        if (!target || target.window().isClosed()) {
            const from = this.current();
            const shown = await this.openWindow(
                () => from.selectDropdownOption(window),
                window,
                () => from.verifyDisplayed(),
            );
            const type = pageOf(window);
            target = this.pages.factory.keep(type, this.pages.factory.create(type, shown));
            await target.verifyDisplayed(); // the window's own check, for example PricePage: its Search Data button
            this.opened.set(window, target);
        }
        return (await this.makeCurrent(target)) as T;
    }

    /**
     * Runs the action that opens a window, finds that window, waits for it to load, checks its title when one is
     * given and makes it the current page: its page object if it is one of the app's windows, else a
     * {@link GenericPage}. The same as agentic-qa-java's WindowNavigator.openWindow: it does not rely on the current
     * window being the new window's opener, because apps open windows in three ways:
     *
     * 1. the current window opens it, or another window does (for example the home window opens every window): a
     *    new page appears in the browser context, whichever window opened it;
     * 2. the app reuses a window that is already open (`window.open(url, name)`), or loads the new page into the
     *    current window itself (Price Booking becomes Unique Window in the same browser window): no new page
     *    appears, so the window is found by `title` (needed for this case). A window that now shows another page
     *    is forgotten under its old title;
     * 3. the action runs before the current window is ready, or the app opens the window only after a slow call:
     *    pass `ready` (for example `() => price.verifyDisplayed()`), and the wait lasts up to NAVIGATION_TIMEOUT_MS.
     *
     * Whichever way it opened, the window is then waited for until it has finished loading
     * ({@link SharedElements.waitUntilReady}).
     *
     * @param openAction - what opens the window, for example a click
     * @param title - the window's expected page title; it is also its name for switchTo
     * @param ready - checks the current window is ready before the action runs
     * @returns the window that opened
     * @throws Error if no window shows up in time (the message lists the open windows), or its title is not `title`
     *
     * @example
     * await windows.open(() => pages.home().elements().get('reportLink').click(), 'Report');
     */
    async open(openAction: () => Promise<unknown>, title?: string, ready?: () => Promise<unknown>): Promise<Page> {
        const window = await this.openWindow(openAction, title, ready);
        await this.makeCurrent(await this.pageObjectOf(window));
        return window;
    }

    /**
     * Switches to an open window, however it was opened. A window of the app opened without the navigator (for
     * example `page.goto(url)`) gets its own page object: after `switchTo('Price Booking')` the current page is a
     * PricePage, `switchToWindow(Window.PRICE_BOOKING)` returns it without a click, and its dropdown opens other
     * windows ({@link pageObjectOf}).
     *
     * @param title - the window's page title
     * @returns the window; its page object is now the current page
     *
     * @example
     * await page.goto(priceUrl);
     * await windows.switchTo('Price Booking');                      // windows.current() is a PricePage
     * await windows.switchToWindow(Window.CUSTOMER_WINDOW);          // from the Price window's dropdown
     * @throws Error if no open window has that title
     */
    async switchTo(title: string): Promise<Page> {
        const window = await this.window(title);
        await this.makeCurrent(await this.pageObjectOf(window));
        return window;
    }

    /**
     * An open window, without switching to it.
     *
     * @param title - the window's page title
     * @returns the window
     * @throws Error if no open window has that title
     */
    async window(title: string): Promise<Page> {
        const known = this.windows.get(title);
        return known && !known.isClosed() ? known : findByTitle(this.first.context().pages(), title);
    }

    /**
     * Brings a page's window to the front and makes the page the current one. Switches do this; a step calls it for
     * a page it opened by its URL in the first window, so the steps that act on the current page (the grid steps)
     * act on that page, for example the sample app's customers page.
     *
     * @param page - the page object
     * @returns the same page object
     *
     * @example
     * await windows.makeCurrent(await pages.customers().open());
     */
    async makeCurrent<T extends PageComponent>(page: T): Promise<T> {
        const window = page.window();
        await window.bringToFront();
        this.currentPage = page;
        this.ui.current = window;
        log.info('Now on the window "{}"', await window.title().catch(() => window.url()));
        return page;
    }

    /**
     * The opening part of {@link open}, without making the window current.
     *
     * @param openAction - what opens the window
     * @param title - the window's expected page title
     * @param ready - checks the current window is ready before the action runs
     * @returns the window that opened
     * @throws Error if no window shows up in time, or its title is not `title`
     */
    private async openWindow(
        openAction: () => Promise<unknown>,
        title?: string,
        ready?: () => Promise<unknown>,
    ): Promise<Page> {
        if (ready) await ready();
        const source = this.current().window();
        const before = new Set(source.context().pages());
        const sourceTitle = await titleOf(source);

        await openAction();
        const window = await this.findOpened(source, sourceTitle, before, title);

        await window.waitForLoadState();
        if (window === source) useGrid(window, undefined); // replaced in place: a grid picked for the old page is gone
        // a page object on this window shows an old page now (Price -> Unique in the same window): switching back
        // to it opens it again
        for (const [name, page] of this.opened) if (page.window() === window) this.opened.delete(name);
        if (title !== undefined) {
            await expect(window, `the new window is "${title}"`).toHaveTitle(title);
            for (const [name, page] of this.windows) {
                if (page === window && name !== title) this.windows.delete(name); // replaced in place: old page gone
            }
            this.windows.set(title, window);
        }
        await new SharedElements(window).waitUntilReady();
        return window;
    }

    /**
     * The window the action opened: the first page that was not in the browser context before it, else (with a
     * title) an open window other than `source` with that title, else `source` itself once its title is `title`.
     * Checks every 250 ms, up to NAVIGATION_TIMEOUT_MS.
     *
     * @param source - the window the action ran on
     * @param sourceTitle - its title before the action, for messages
     * @param before - the pages of the browser context before the action
     * @param title - the expected title of the window
     * @returns the window the action opened
     * @throws Error if none shows up within NAVIGATION_TIMEOUT_MS
     */
    private async findOpened(source: Page, sourceTitle: string, before: Set<Page>, title?: string): Promise<Page> {
        const context = source.context();
        const end = Date.now() + env.navigationTimeoutMs;
        for (;;) {
            const added = context.pages().find((page) => !before.has(page));
            if (added) {
                console.log(`[WINDOW] "${title ?? added.url()}" opened a new window from "${sourceTitle}"`);
                return added;
            }
            if (title !== undefined) {
                for (const page of context.pages()) {
                    if (page !== source && !page.isClosed() && (await titleOf(page)) === title) {
                        console.log(`[WINDOW] "${title}" is an already open window (reused), not a new one`);
                        return page;
                    }
                }
                if (!source.isClosed() && (await titleOf(source)) === title) {
                    console.log(`[WINDOW] "${title}" replaced "${sourceTitle}" in the same window`);
                    return source;
                }
            }
            if (Date.now() >= end) {
                const open = await Promise.all(context.pages().map(titleOf));
                throw new Error(
                    `Opened "${title ?? 'a window'}" from "${sourceTitle}", but within ${env.navigationTimeoutMs} ms no new ` +
                        `window opened${title !== undefined ? ` and no open window has the title "${title}"` : ''}. ` +
                        `Open windows: ${JSON.stringify(open)}`,
                );
            }
            await new Promise((resolve) => setTimeout(resolve, 250));
        }
    }

    /**
     * The page object of a window, for {@link open} and {@link switchTo}, in this order:
     *
     * 1. a window this scenario opened or found before: its page object;
     * 2. a window whose title is one of the app's windows (other than Home), for example "Price Booking": that
     *    window's page object ({@link pageOf}), kept as that type's instance and remembered, so that
     *    {@link switchToWindow} switches to it without opening it again and its dropdown can open other windows. This
     *    is how a window opened without the navigator (`page.goto(url)`, a click) gets its own page object;
     * 3. the first window: the home page;
     * 4. any other window: a GenericPage.
     *
     * Step 2 is not in agentic-qa-java, whose WindowNavigator knows only the windows it opened.
     *
     * @param window - an open window
     * @returns its page object
     */
    private async pageObjectOf(window: Page): Promise<PageComponent> {
        for (const page of this.opened.values()) if (page.window() === window) return page;
        const app = windowWithTitle(await titleOf(window));
        if (app !== undefined) {
            const type = pageOf(app);
            const known = this.pages.factory.known(type);
            const page =
                known && known.window() === window
                    ? known // pages.price() is already on this window: the same object
                    : this.pages.factory.keep(type, this.pages.factory.create(type, window));
            this.opened.set(app, page);
            log.info('Found the window "{}", opened without the navigator', app);
            return page;
        }
        if (window === this.first) return this.pages.home();
        return this.pages.factory.create(GenericPage, window);
    }
}

/**
 * @param page - a window
 * @returns its title, or "" while it is loading or closing
 */
async function titleOf(page: Page): Promise<string> {
    return page.isClosed() ? '' : page.title().catch(() => '');
}

/**
 * @param title - a window's page title
 * @returns the app's window with that title, or undefined; never Home (the first window is always the home page's)
 */
function windowWithTitle(title: string): Window | undefined {
    return Object.values(Window).find((window) => window !== Window.HOME && window === title);
}

/**
 * @param pages - the windows to search
 * @param title - the page title wanted
 * @returns the first window with that title
 * @throws Error if none has it
 */
async function findByTitle(pages: Page[], title: string): Promise<Page> {
    for (const page of pages) {
        if ((await titleOf(page)) === title) return page;
    }
    throw new Error(`No open window has the title "${title}"`);
}
