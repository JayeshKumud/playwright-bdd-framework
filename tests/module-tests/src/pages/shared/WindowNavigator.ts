import { expect, Page } from '@playwright/test';
import { env } from '../../config/env';
import { Logger } from '../../core/log';
import { useGrid } from '../../ui/GridLibrary';
import { SharedElements } from './SharedElements';
import { allWindows, AppWindow, Window } from '../Window';

const log = Logger.of(__filename);

/**
 * Which window a scenario is on. It has no browser of its own, so hooks can ask for it without starting one:
 * `current` stays undefined in API-only scenarios.
 */
export class UiState {
    current?: Page;
}

/**
 * Moves a scenario between the app's windows (popups). Steps and the screenshot hooks act on `current`: the first
 * window, or the window the last switch went to.
 *
 * @example
 * const price = new PricePage(await windows.switchToWindow(Window.PRICE_BOOKING));   // via the dropdown
 * const unique = new UniquePage(await windows.switchToWindow(Window.UNIQUE_WINDOW)); // from Price, same window
 * await windows.switchToWindow(Window.HOME);                                         // the first window
 * await windows.open(() => someLink.click(), 'Report');    // a window opened by any other action
 * await windows.switchTo('Customer Window');               // an open window, by its title
 */
export class WindowNavigator {
    /** The windows opened in this scenario, by their title. */
    private readonly windows = new Map<string, Page>();

    /**
     * @param first - the scenario's first window (Playwright's page fixture)
     * @param ui - the scenario's window state, updated on every switch
     */
    constructor(
        readonly first: Page,
        private readonly ui: UiState,
    ) {
        ui.current = first;
    }

    /**
     * The window the scenario is on.
     *
     * @returns the window of the last switch, or the first window
     */
    get current(): Page {
        return this.ui.current ?? this.first;
    }

    /**
     * Runs the action that opens a window, finds that window, waits for it to load, checks its title when one is
     * given and makes it the current window. The same as agentic-qa-java's WindowNavigator.openWindow: it does not
     * rely on the current window being the new window's opener, because apps open windows in three ways:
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
     * await windows.open(
     *     () => new SharedElements(price.page).selectDropdownOption('Unique Window'),
     *     UniquePage.TITLE,
     *     () => price.verifyDisplayed(),
     * );
     */
    async open(openAction: () => Promise<unknown>, title?: string, ready?: () => Promise<unknown>): Promise<Page> {
        if (ready) await ready();
        const source = this.current;
        const before = new Set(source.context().pages());
        const sourceTitle = await titleOf(source);

        await openAction();
        const window = await this.findOpened(source, sourceTitle, before, title);

        await window.waitForLoadState();
        if (window === source) useGrid(window, undefined); // replaced in place: a grid picked for the old page is gone
        if (title !== undefined) {
            await expect(window, `the new window is "${title}"`).toHaveTitle(title);
            for (const [name, page] of this.windows) {
                if (page === window && name !== title) this.windows.delete(name); // replaced in place: old page gone
            }
            this.windows.set(title, window);
        }
        await new SharedElements(window).waitUntilReady();
        return this.makeCurrent(window);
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
     * Switches to one of the app's windows, opening it if needed, so the next steps act on it (the same as
     * agentic-qa-java's WindowNavigator.switchToWindow):
     *
     * - Window.HOME: the scenario's first window;
     * - a window opened earlier in this scenario and still showing: brought to the front, nothing is clicked;
     * - otherwise it is opened from the current window: once the current window is ready (its own check and its
     *   dropdown button), the dropdown button is clicked, then the option `window.text`; the window is found
     *   however the app opens it ({@link open}), its title must be `window.text`, then its own check runs.
     *
     * @param window - the window to switch to, one of {@link Window}
     * @returns the window, for its page object
     * @throws Error if the window can't be opened, or its own check fails
     *
     * @example
     * const price = new PricePage(await windows.switchToWindow(Window.PRICE_BOOKING));
     */
    async switchToWindow(window: AppWindow): Promise<Page> {
        if (window === Window.HOME) return this.backToFirst();
        const known = this.windows.get(window.text);
        if (known && !known.isClosed()) return this.makeCurrent(known);

        const from = this.current;
        const shared = new SharedElements(from);
        const page = await this.open(
            () => shared.selectDropdownOption(window.text),
            window.text,
            async () => {
                const fromTitle = await titleOf(from);
                await allWindows.find((w) => w.text === fromTitle)?.verify?.(from);
                await expect(shared.dropdownButton(), `the dropdown button of "${fromTitle}"`).toBeVisible();
            },
        );
        await window.verify?.(page);
        return page;
    }

    /**
     * Switches to an open window.
     *
     * @param title - the window's page title
     * @returns the window, now the current one
     * @throws Error if no open window has that title
     */
    async switchTo(title: string): Promise<Page> {
        return this.makeCurrent(await this.window(title));
    }

    /**
     * An open window, without switching to it: for a page object that always works on one window.
     *
     * @param title - the window's page title
     * @returns the window
     * @throws Error if no open window has that title
     *
     * @example
     * const price = new PricePage(await windows.window(PricePage.TITLE));
     */
    async window(title: string): Promise<Page> {
        const known = this.windows.get(title);
        return known && !known.isClosed() ? known : findByTitle(this.current.context().pages(), title);
    }

    /**
     * Switches back to the first window.
     *
     * @returns the first window, now the current one
     */
    async backToFirst(): Promise<Page> {
        return this.makeCurrent(this.first);
    }

    /**
     * Brings a window to the front and makes it the current one.
     *
     * @param page - the window
     * @returns the same window
     */
    private async makeCurrent(page: Page): Promise<Page> {
        await page.bringToFront();
        this.ui.current = page;
        log.info('Now on the window "{}"', await page.title().catch(() => page.url()));
        return page;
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
