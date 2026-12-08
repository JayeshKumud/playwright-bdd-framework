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

/** Which window a scenario is on; undefined in API-only scenarios. */
export class UiState {
    current?: Page;
}

/**
 * Moves a scenario between the app's windows. {@link current} is the page object of the window it is on; every grid
 * step and `windows.current()` use that window. Which function to use: docs/windows.md.
 *
 * - {@link current}: which window am I on
 * - {@link switchToWindow}: go to an app window by name, opening it if needed
 * - {@link open}: open a window with your own action and go to it
 * - {@link switchTo}: go to a window that is already open, by title
 * - {@link window}: find an open window by title, without going to it
 *
 * @example
 * const price = await windows.switchToWindow<PricePage>(Window.PRICE_BOOKING);
 * await windows.open(() => someLink.click(), 'Report');
 */
export class WindowNavigator {
    /** Page objects of the app's windows opened so far. */
    private readonly opened = new Map<Window, PageComponent>();
    /** Windows opened so far, by title. */
    private readonly windows = new Map<string, Page>();
    /** The current page object; none means the home page. */
    private currentPage?: PageComponent;

    /**
     * @param first - the scenario's first window
     * @param pages - the scenario's page objects
     * @param ui - the window state, for the screenshot hooks
     */
    constructor(
        readonly first: Page,
        private readonly pages: Pages,
        private readonly ui: UiState,
    ) {
        ui.current = first;
    }

    /**
     * WHICH WINDOW AM I ON: the current window's page object (the last one opened or switched to, else Home). Never
     * opens or switches.
     */
    current(): PageComponent {
        return this.currentPage ?? this.pages.home();
    }

    /**
     * GO TO AN APP WINDOW BY NAME, OPENING IT IF NEEDED: switches to a window of Window.ts; one not open yet is opened
     * from the current window's dropdown and checked (title, verifyDisplayed). What the steps use.
     *
     * @returns the window's page object, now current
     * @throws Error if a check fails, or the window can't be opened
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
            await target.verifyDisplayed(); // the window's own check
            this.opened.set(window, target);
        }
        return (await this.makeCurrent(target)) as T;
    }

    /**
     * OPEN A WINDOW WITH YOUR OWN ACTION AND GO TO IT: runs the action (a click, a goto), waits for the window it
     * opened (a new tab, a reused one, or the same tab with a new page), checks its title and makes it current.
     *
     * @param openAction - what opens the window
     * @param title - its expected title, and its name for switchTo; needed when no new page appears
     * @param ready - checks the current window is ready first
     * @throws Error if no window shows up in time, or its title is wrong
     *
     * @example
     * await windows.open(() => pages.home().page.getByRole('link', { name: 'Report' }).click(), 'Report');
     */
    async open(openAction: () => Promise<unknown>, title?: string, ready?: () => Promise<unknown>): Promise<Page> {
        const window = await this.openWindow(openAction, title, ready);
        await this.makeCurrent(await this.pageObjectOf(window));
        return window;
    }

    /**
     * GO TO A WINDOW THAT IS ALREADY OPEN, BY TITLE: finds it with {@link window} and makes it current, with its page
     * object (an app window's own, else a GenericPage). Never opens one.
     *
     * @throws Error if no open window has that title
     */
    async switchTo(title: string): Promise<Page> {
        const window = await this.window(title);
        await this.makeCurrent(await this.pageObjectOf(window));
        return window;
    }

    /**
     * FIND AN OPEN WINDOW BY TITLE, WITHOUT GOING TO IT: the browser page (not a page object), from the windows the
     * navigator opened, else from every open tab. The current window does not change.
     *
     * @throws Error if no open window has that title
     */
    async window(title: string): Promise<Page> {
        const known = this.windows.get(title);
        return known && !known.isClosed() ? known : findByTitle(this.first.context().pages(), title);
    }

    /** MAKE THIS PAGE OBJECT'S WINDOW CURRENT: brings it to the front; no lookup, no checks. */
    async makeCurrent<T extends PageComponent>(page: T): Promise<T> {
        const window = page.window();
        await window.bringToFront();
        this.currentPage = page;
        this.ui.current = window;
        log.info('Now on the window "{}"', await window.title().catch(() => window.url()));
        return page;
    }

    /**
     * OPEN A WINDOW AND WAIT FOR IT, WITHOUT GOING TO IT: {@link open} without making the window current.
     *
     * @throws Error if no window shows up in time, or its title is wrong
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
        // a page object here shows an old page now: switching back opens it again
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
     * WHICH WINDOW DID THE ACTION OPEN: a new tab, else another open window with `title` (reused), else `source` once it
     * shows `title` (replaced in the same tab). Polls every 250 ms.
     *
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
     * WHICH PAGE OBJECT BELONGS TO THIS WINDOW: the known one, else its app window's (by title, kept), else the home
     * page for the first window, else a GenericPage.
     */
    private async pageObjectOf(window: Page): Promise<PageComponent> {
        for (const page of this.opened.values()) if (page.window() === window) return page;
        const app = windowWithTitle(await titleOf(window));
        if (app !== undefined) {
            const type = pageOf(app);
            const known = this.pages.factory.known(type);
            const page =
                known && known.window() === window
                    ? known // already kept for this window
                    : this.pages.factory.keep(type, this.pages.factory.create(type, window));
            this.opened.set(app, page);
            log.info('Found the window "{}", opened without the navigator', app);
            return page;
        }
        if (window === this.first) return this.pages.home();
        return this.pages.factory.create(GenericPage, window);
    }
}

/** A WINDOW'S TITLE, SAFELY: "" while it loads or closes, instead of an error. */
async function titleOf(page: Page): Promise<string> {
    return page.isClosed() ? '' : page.title().catch(() => '');
}

/** IS THIS TITLE AN APP WINDOW: the Window of Window.ts with this title, else undefined; never Home. */
function windowWithTitle(title: string): Window | undefined {
    return Object.values(Window).find((window) => window !== Window.HOME && window === title);
}

/**
 * FIND A TAB BY TITLE: the first open tab with this title.
 *
 * @throws Error if none has it
 */
async function findByTitle(pages: Page[], title: string): Promise<Page> {
    for (const page of pages) {
        if ((await titleOf(page)) === title) return page;
    }
    throw new Error(`No open window has the title "${title}"`);
}
