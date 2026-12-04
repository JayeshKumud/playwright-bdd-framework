import { Page } from '@playwright/test';
import { GridLibrary } from '../ui/GridLibrary';
import { PageElements } from '../ui/PageElements';
import { SharedElements } from './shared/SharedElements';

/**
 * A page object, the same as agentic-qa-java's PageComponents: what every page has is written once here, so it is
 * there on any page object, including the current one (`windows.current().grid()`). Java's interface with default
 * methods; TypeScript interfaces hold no code, so here it is an abstract class that page objects extend.
 *
 * A page object passes its window to `super(page)`, builds its PageElements from its locator file's name and
 * returns them from {@link elements}. It overrides {@link verifyDisplayed} with its own check, and {@link grid} if
 * its table is not an AG Grid. {@link PageComponentFactory} creates page objects.
 *
 * @example
 * export class OrdersPage extends PageComponent {
 *     static readonly LOCATORS = 'orders';                        // src/pages/locators/orders.json
 *     private readonly el: PageElements;
 *
 *     constructor(page: Page) {
 *         super(page);
 *         this.el = new PageElements(page, OrdersPage.LOCATORS);
 *     }
 *
 *     elements(): PageElements {
 *         return this.el;
 *     }
 * }
 */
export abstract class PageComponent {
    /**
     * Columns whose values the features write without the scenario's unique suffix, because the scenario made them
     * unique when it created the data ("Ada Lovelace" is shown as "Ada Lovelace 3f9c2a1b"): the grid steps add the
     * suffix in these columns. None by default.
     */
    readonly uniqueColumns: readonly string[] = [];

    /**
     * @param page - the window this page object works on
     */
    constructor(readonly page: Page) {}

    /**
     * The page object's elements, bound to its own window, so the shared actions below search that window.
     *
     * @returns the PageElements built in the constructor
     */
    abstract elements(): PageElements;

    /**
     * @returns the title of the browser page (the text in the tab)
     */
    async getTitle(): Promise<string> {
        return this.page.title();
    }

    /**
     * The browser window (Playwright page) this page object works on, for anything it does not offer.
     *
     * @returns this page object's window
     *
     * @example
     * const window = pages.price().window();
     */
    window(): Page {
        return this.page;
    }

    /**
     * Waits until this page is shown and ready, and fails clearly if it is not. Each page object says what that
     * means for it (its title, an element only it has) and ends with this one, which waits until the page has
     * finished loading ({@link SharedElements.waitUntilReady}). WindowNavigator calls it on the window a switch
     * starts from and on the window it opens.
     *
     * @returns this page
     * @throws Error if the page does not finish loading within GUI_OPEN_TIMEOUT_MS
     */
    async verifyDisplayed(): Promise<this> {
        await this.shared().waitUntilReady();
        return this;
    }

    /**
     * The shared elements (locators/common.json) in this page object's window.
     *
     * @returns the shared elements of this page's window
     *
     * @example
     * await pages.home().shared().textButton('Log Out').click();
     */
    shared(): SharedElements {
        return new SharedElements(this.page);
    }

    /**
     * The data grid in this page object's window ({@link GridLibrary}, AG Grid): the window's only grid, or, if the
     * scenario chose one for this window (the steps "I use the grid with column ..." and "I use the grid in ..."),
     * that grid. With a column: the grid that has that column, for windows with several grids.
     *
     * @param column - the header text of a column only the grid wanted has, exactly as shown
     * @returns the grid
     *
     * @example
     * await pages.price().grid().waitUntilLoaded();
     * await pages.price().grid('Booking').waitUntilLoaded();
     */
    grid(column?: string): GridLibrary {
        return column === undefined ? new GridLibrary(this.page) : new GridLibrary(this.page, undefined, column);
    }

    /**
     * The grid in an element of this page, for windows with several grids that no column tells apart. The element is
     * a locator of this page object's locator file: the element around the grid (`"#bookings"`) or the grid element
     * itself (`"#bookings .ag-root-wrapper"`).
     *
     * @param containerName - the locator's name in this page's locator file, for example `bookingsGrid`
     * @returns the grid in that element
     * @throws Error if the page's locator file has no locator with that name
     *
     * @example
     * await pages.price().gridIn('bookingsGrid').waitUntilLoaded();
     */
    gridIn(containerName: string): GridLibrary {
        return new GridLibrary(this.page, undefined, {
            container: this.elements().get(containerName),
            name: containerName,
        });
    }

    /**
     * Opens this window's dropdown and picks one of its options ({@link SharedElements.selectDropdownOption}).
     *
     * @param option - the option's text, exactly as shown, for example `Window.PRICE_BOOKING`
     * @throws Error if the option can't be clicked on the second try either
     */
    async selectDropdownOption(option: string): Promise<void> {
        await this.shared().selectDropdownOption(option);
    }

    /**
     * Clicks the input of a filter dropdown, found by the label above it, which opens its options
     * (filterDropdownInput in locators/common.json).
     *
     * @param label - the dropdown's label exactly as shown, for example `TEST1`
     */
    async clickFilterDropdown(label: string): Promise<void> {
        await this.shared().filterDropdownInput(label).click();
    }

    /**
     * The text the filter dropdown's input shows, for example "chose one or more options" before anything is chosen.
     *
     * @param label - the dropdown's label exactly as shown
     * @returns the input's value
     */
    async filterDropdownValue(label: string): Promise<string> {
        return this.shared().filterDropdownInput(label).inputValue();
    }
}
