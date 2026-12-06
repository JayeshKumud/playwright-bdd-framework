import { expect, Locator, Page } from '@playwright/test';
import { LocatorFile, PageElements } from './PageElements';

/** The grid locator file of AG Grid, the default (src/pages/locators/grid.ag-grid.json). */
export const AG_GRID_LOCATORS = 'grid.ag-grid';

/** The element types {@link GridLibrary.elements} knows; anything else is used as a CSS selector. */
export const ELEMENT_TYPES = ['checkbox', 'radio', 'button', 'link', 'input', 'dropdown', 'image'] as const;

/** How far a resized column's width may be from the expected one, in px: widths can have fractions. */
export const WIDTH_TOLERANCE = 1;

/** How long {@link GridLibrary.verifyColumnsVisible} waits for each column, in ms, after the grid has loaded. */
const COLUMN_TIMEOUT = 5_000;

/**
 * The values a row must show, as { header: value }: `{ Name: 'COE', Role: 'Admin' }` is the row whose Name is
 * "COE" and whose Role is "Admin".
 */
export type RowMatch = Record<string, string>;

/**
 * The element a grid is in, for windows whose grids no column tells apart (they show the same columns): the element
 * around the grid (a panel, a tab, a div with an id) or the grid element itself.
 *
 * @example
 * { container: this.el.get('bookingsGrid'), name: 'bookingsGrid' }
 */
export interface GridContainer {
    /** The element around the grid, or the grid element itself. */
    container: Locator;
    /** How messages call it, usually its locator name. */
    name: string;
}

/** How a grid is picked: a column only it has, or the element it is in; undefined = the window's only grid. */
export type GridPick = string | GridContainer | undefined;

/**
 * A data grid, with the same functions for every page (the same as agentic-qa-java's GridLibrary). Columns are
 * named by their header text, so tests never deal with column ids. Rows are found by a {@link RowMatch}, and every
 * function returns all the rows that show all its values.
 *
 * A cell shows its text as shown on screen (innerText: hidden text such as AG Grid's accessibility labels left out),
 * or, if it holds a text input, textarea or dropdown, that field's value (a dropdown: its selected option's text);
 * checkboxes, radios and hidden inputs are left out. Values are compared by
 * {@link sameValue}: whitespace collapsed and trimmed, and numbers by value, so "70" matches "70.00".
 *
 * A lookup by value looks once and points at the cells or rows it found there (by row-index, or by position in a
 * plain table): look again after the grid refreshes, sorts or filters, instead of reusing an old locator.
 *
 * Lookups are async because a column is resolved from its header first: by the header's col-id when it has one
 * (AG Grid), else by its position under the header (a plain HTML table). The selectors come from a locator file:
 * locators/grid.ag-grid.json by default, or one per grid such as locators/grid.customers-table.json.
 * Rows that share a row-index (AG Grid's pinned and scrolling parts) are returned together.
 *
 * Every lookup searches inside one grid (its `root` in the locator file), never the whole page, so a page with two
 * grids cannot mix their rows (both have a row-index 0). `price.grid()` is the window's only grid, or the one
 * picked for the window with {@link useGrid} or {@link useGridIn} (the steps "I use the grid with column ..." and
 * "I use the grid in ..."); `price.grid('Booking')` is the grid with a Booking column, `price.gridIn('bookingsGrid')`
 * the grid in that element of locators/price.json. The same as agentic-qa-java (docs/multiple-grids.md).
 *
 * @example
 * const grid = await pages.customers().grid().waitUntilLoaded();
 * await grid.cells('Name', 'Ada Lovelace');                           // the Name cells showing "Ada Lovelace"
 * await grid.rows({ Name: 'COE', Role: 'Admin' });                    // every row matching both columns
 * await grid.cells({ Name: 'COE' }, 'Status');                        // the Status cells of those rows
 * await grid.values({ Role: 'Admin' }, 'Name');                       // the Name of every Admin row
 * await grid.elements({ Booking: 'Booking A' }, 'checkbox');          // the checkboxes in those rows
 * await grid.elements({ Booking: 'Booking A' }, 'link', 'Customer');  // ... in their Customer column
 * await grid.cellIn(rows, 'Price');                                   // the Price cell of rows you have
 * await grid.columnValues('Name');                                    // all names shown
 */
export class GridLibrary {
    private readonly el: PageElements;
    /** Each column's key ([col-id='...'] or :nth-child(n)), by header text, read once per grid object. */
    private readonly columnKeys = new Map<string, string>();
    /** The grid this library works on: every lookup is inside it. */
    private readonly gridRoot: Locator;
    /** 'the grid', 'the grid with the column "Booking"' or 'the grid in "bookingsGrid"', for messages. */
    private readonly label: string;
    /** What {@link waitUntilLoaded} says when the pick finds several grids. */
    private readonly severalGrids: (grids: number) => string;

    /**
     * @param page - the window the grid is in
     * @param locators - the grid locator file's name, as in src/pages/locators/ (AG Grid's by default)
     * @param pick - for windows with several grids: the header text of a column only this grid has, or the element
     *               it is in ({@link GridContainer}); by default the grid picked for the window with
     *               {@link useGrid} / {@link useGridIn}, else none (the window's only grid)
     */
    constructor(page: Page, locators: string | LocatorFile = AG_GRID_LOCATORS, pick: GridPick = chosenGrid(page)) {
        // never healed: rows, cells and an empty grid are legitimately missing at times (the same as Java's grid.json)
        this.el = new PageElements(page, locators, { heal: false, name: 'grid' });
        const all = this.el.get('root');
        if (pick === undefined) {
            this.gridRoot = all;
            this.label = 'the grid';
            this.severalGrids = (grids) =>
                `${grids} grids on ${page.url()}: pick one by a column only it has, with the step ` +
                `'I use the grid with column "Booking"' or price.grid('Booking'), or by its container, with the step ` +
                `'I use the grid in "bookingsGrid"' or price.gridIn('bookingsGrid')`;
        } else if (typeof pick === 'string') {
            this.gridRoot = all.filter({ has: this.el.get('headerCell', { HEADER: pick }) });
            this.label = `the grid with the column "${pick}"`;
            this.severalGrids = (grids) =>
                `${grids} grids have a "${pick}" column on ${page.url()}: pick the grid by a column only it has, or by its ` +
                `container, with 'I use the grid in "bookingsGrid"' or price.gridIn('bookingsGrid')`;
        } else {
            // the grid inside the container, or the container itself when its locator is the grid element
            this.gridRoot = pick.container.locator(this.el.selector('root')).or(pick.container.and(all));
            this.label = `the grid in "${pick.name}"`;
            this.severalGrids = (grids) =>
                `${grids} grids in "${pick.name}" on ${page.url()}: make its locator match the element around one grid only`;
        }
    }

    /**
     * The grid element itself (`root` in the locator file, AG Grid's `.ag-root-wrapper`), for anything this class
     * has no method for. Searches from it stay inside this grid. Call {@link waitUntilLoaded} first if the grid may
     * still be loading; it also fails clearly if the choice finds several grids.
     *
     * @returns the grid element
     *
     * @example
     * const bookings = (await price.grid('Booking').waitUntilLoaded()).root();
     * await bookings.locator("button:has-text('Export')").click();   // that grid's Export button only
     */
    root(): Locator {
        return this.gridRoot;
    }

    /**
     * Waits until the grid has loaded: grid and header shown, loading overlay gone (if the grid has one), and a row
     * or the "no rows" message shown.
     *
     * @returns this grid
     * @throws Error when the window has several grids and none was picked, when several grids have the picked
     *         column, or when the grid does not load in time
     */
    async waitUntilLoaded(): Promise<this> {
        await expect(this.gridRoot.first(), `${this.name()} is shown`).toBeVisible();
        const grids = await this.gridRoot.count();
        if (grids > 1) throw new Error(this.severalGrids(grids));
        await expect(this.inGrid('header'), `the header of ${this.name()} is shown`).toBeVisible();
        if (this.el.has('loadingOverlay')) {
            await expect(this.inGrid('loadingOverlay'), `${this.name()} has finished loading`).toBeHidden();
        }
        await expect(
            this.inGrid('rowsOrNoRows').first(),
            `a row or the "no rows" message of ${this.name()} is shown`,
        ).toBeVisible();
        return this;
    }

    /**
     * @returns 'the grid', 'the grid with the column "Booking"' or 'the grid in "bookingsGrid"', for messages
     */
    private name(): string {
        return this.label;
    }

    /**
     * An element of the locator file, searched inside this grid.
     *
     * @param name - the element's name in the grid locator file
     * @param params - placeholder values, for example `{ HEADER: 'Name' }`
     * @returns its locator, inside this grid
     */
    private inGrid(name: string, params: Record<string, string> = {}): Locator {
        return this.gridRoot.locator(this.el.selector(name, params));
    }

    /**
     * Searches a column for a value: the cells of column `header` that show `value` (see {@link sameValue}). Looks
     * once, without waiting; use {@link contains} to wait for a value.
     *
     * @param header - the column's header text
     * @param value - the value the cells must show
     * @returns the cells, a locator matching nothing if there are none
     */
    cells(header: string, value: string): Promise<Locator>;
    /**
     * The cells of column `targetHeader` in every row that shows all the values of `match`, top to bottom.
     *
     * @param match - column header text to the value that column must show
     * @param targetHeader - the column whose cells are returned
     * @returns the cells, one per matching row
     * @throws Error if no row matches
     */
    cells(match: RowMatch, targetHeader: string): Promise<Locator>;
    async cells(a: string | RowMatch, b: string): Promise<Locator> {
        if (typeof a === 'string') {
            return this.matchingCells(this.inGrid('row').locator(await this.cellSelector(a)), b);
        }
        return this.cellIn(await this.rows(a), b);
    }

    /**
     * The cell of column `targetHeader` in a row you already have, for example from {@link rows}. Given several rows,
     * it gives that column's cell of each, one per row: call `.all()` on the result, not on the rows (an AG Grid row
     * has a pinned and a scrolling part, and only one of them holds the column).
     *
     * @param row - the row, or rows
     * @param targetHeader - the column's header text
     * @returns the cell of each row
     *
     * @example
     * await grid.cellIn(rows, 'Price');
     */
    async cellIn(row: Locator, targetHeader: string): Promise<Locator> {
        return row.locator(await this.cellSelector(targetHeader));
    }

    /**
     * Searches the whole grid for a value: every cell, in any column, that shows `value`. Looks once.
     *
     * @param value - the value the cells must show
     * @returns the cells, a locator matching nothing if there are none
     */
    async cellWithValue(value: string): Promise<Locator> {
        return this.matchingCells(this.inGrid('row').locator(this.el.selector('cell')), value);
    }

    /**
     * Tells whether a column shows a value, waiting up to the expect timeout for it.
     *
     * @param header - the column's header text
     * @param value - the value wanted
     * @returns true once a cell of the column shows it; false after the timeout
     */
    async contains(header: string, value: string): Promise<boolean> {
        const cells = this.inGrid('row').locator(await this.cellSelector(header));
        try {
            await expect.poll(async () => (await this.scan(cells, value)).some((c) => c.matches)).toBe(true);
            return true;
        } catch {
            return false;
        }
    }

    /**
     * Every row that shows all the values of `match`, top to bottom: all their parts if the grid splits rows (AG
     * Grid row-index). Waits until at least one row matches.
     *
     * @param match - column header text to the value that column must show
     * @returns the rows
     * @throws Error if no row matches within the expect timeout
     */
    async rows(match: RowMatch): Promise<Locator> {
        return this.matchRows(match);
    }

    /**
     * What column `targetHeader` shows in every row that shows all the values of `match`, top to bottom, trimmed:
     * the cell's text, or the value of the text input, textarea or dropdown it holds.
     *
     * @param match - column header text to the value that column must show
     * @param targetHeader - the column whose values are returned
     * @returns the values, one per matching row
     * @throws Error if no row matches
     */
    async values(match: RowMatch, targetHeader: string): Promise<string[]> {
        return (await this.scan(await this.cells(match, targetHeader))).map((c) => c.value.trim());
    }

    /**
     * Every element of a type in every row that shows all the values of `match`: anywhere in the rows, or in column
     * `targetHeader`. `elementType` is one of {@link ELEMENT_TYPES} (case ignored) or a CSS selector: a tag
     * ("span"), a class (".ag-icon") or an attribute ("[data-testid='edit']"). Use `.all()` to act on each,
     * `.first()` for one.
     *
     * @param match - column header text to the value that column must show
     * @param elementType - one of {@link ELEMENT_TYPES}, or a CSS selector
     * @returns the elements, anywhere in the matching rows
     * @throws Error if no row matches
     *
     * @example
     * await grid.elements({ Booking: 'Booking A' }, 'checkbox');
     */
    elements(match: RowMatch, elementType: string): Promise<Locator>;
    /**
     * The same as above, in one column of the matching rows only.
     *
     * @param match - column header text to the value that column must show
     * @param elementType - one of {@link ELEMENT_TYPES}, or a CSS selector
     * @param targetHeader - the column the elements are in
     * @returns the elements, in that column of the matching rows
     * @throws Error if no row matches
     *
     * @example
     * await grid.elements({ Booking: 'Booking A' }, 'link', 'Customer');
     */
    elements(match: RowMatch, elementType: string, targetHeader: string): Promise<Locator>;
    async elements(match: RowMatch, elementType: string, targetHeader?: string): Promise<Locator> {
        const scope = targetHeader === undefined ? await this.rows(match) : await this.cells(match, targetHeader);
        return scope.locator(this.elementSelector(elementType));
    }

    /**
     * What a column shows, top to bottom (the rows the grid has rendered), trimmed: each cell's text, or the value
     * of the text input, textarea or dropdown it holds.
     *
     * @param header - the column's header text
     * @returns the values
     */
    async columnValues(header: string): Promise<string[]> {
        const cells = this.inGrid('row').locator(await this.cellSelector(header));
        return (await this.scan(cells)).map((c) => c.value.trim());
    }

    /**
     * Checks that every column is shown in the header. Each header is scrolled into view first: AG Grid draws only
     * the columns in or near its visible area. All are checked, then it fails once, naming every missing one.
     *
     * @param headers - the columns' header texts
     * @returns this grid
     * @throws Error naming the columns that are not shown
     *
     * @example
     * await (await price.grid().waitUntilLoaded()).verifyColumnsVisible(['Booking', 'Price', 'Status']);
     */
    async verifyColumnsVisible(headers: readonly string[]): Promise<this> {
        const missing: string[] = [];
        for (const header of headers) {
            const cell = this.inGrid('headerCell', { HEADER: header }).first();
            try {
                await cell.scrollIntoViewIfNeeded({ timeout: COLUMN_TIMEOUT });
                await expect(cell).toBeVisible({ timeout: COLUMN_TIMEOUT });
            } catch {
                missing.push(header);
            }
        }
        if (missing.length > 0) {
            throw new Error(
                `${missing.length} of the ${headers.length} columns are not shown in ${this.name()}: ` +
                    `${JSON.stringify(missing)} (expected ${JSON.stringify(headers)})`,
            );
        }
        return this;
    }

    /**
     * A column's width in pixels, measured on its header cell (scrolled into view first).
     *
     * @param header - the column's header text
     * @returns the width, in px (may have a fraction)
     * @throws Error if the column is not shown
     */
    async columnWidth(header: string): Promise<number> {
        const cell = this.inGrid('headerCell', { HEADER: header }).first();
        await expect(cell, `the column "${header}" of ${this.name()} is shown`).toBeAttached();
        await cell.scrollIntoViewIfNeeded();
        const box = await cell.boundingBox();
        if (!box) throw new Error(`The column "${header}" of ${this.name()} is not shown`);
        return box.width;
    }

    /**
     * Drags the column's resize handle (`headerResize` in the locator file, AG Grid's .ag-header-cell-resize) by `by`
     * pixels, then checks that the width is the starting width plus `by`, to within {@link WIDTH_TOLERANCE} px: a
     * column 10 px wide resized by 2 must end 12 px wide. A negative `by` narrows the column.
     *
     * @param header - the column's header text
     * @param by - the pixels to add (negative: to take away)
     * @returns the width before and after, in px
     * @throws Error if the grid has no resize handle, or the width did not change by `by` (a minWidth, maxWidth or
     *         flex of the column can stop it)
     *
     * @example
     * const { before, after } = await grid.resizeColumn('Price', 2);   // 10 -> 12
     */
    async resizeColumn(header: string, by: number): Promise<{ before: number; after: number }> {
        if (!this.el.has('headerResize')) {
            throw new Error(
                `The grid locator file of ${this.name()} has no "headerResize": its columns cannot be resized`,
            );
        }
        const before = await this.columnWidth(header);
        const expected = before + by;
        const cell = this.inGrid('headerCell', { HEADER: header }).first();
        const handle = cell.locator(this.el.selector('headerResize'));
        await cell.hover(); // some themes show the handle only on hover
        const box = await handle.boundingBox();
        if (!box) throw new Error(`The column "${header}" of ${this.name()} has no resize handle: is it resizable?`);

        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        const mouse = this.gridRoot.page().mouse;
        await mouse.move(x, y);
        await mouse.down();
        await mouse.move(x + by, y, { steps: 10 }); // AG Grid resizes on mousemove, so move in steps
        await mouse.up();

        try {
            await expect
                .poll(async () => Math.abs((await this.columnWidth(header)) - expected) <= WIDTH_TOLERANCE)
                .toBe(true);
        } catch {
            throw new Error(
                `The column "${header}" of ${this.name()} should be ${expected} px wide (${before} px resized by ` +
                    `${by}), but is ${await this.columnWidth(header)} px: a minWidth, maxWidth or flex of the column ` +
                    'can stop a resize',
            );
        }
        return { before, after: await this.columnWidth(header) };
    }

    /**
     * Finds the rows showing every value of `match`, waiting until there is one. AG Grid rows match when their parts
     * sharing a row-index do (a pinned and a scrolling part); rows without a row-index (a plain table) must show all
     * the values themselves.
     *
     * @param match - column header text to the value that column must show
     * @returns the rows
     * @throws Error if the match is empty, or no row matches within the expect timeout
     */
    private async matchRows(match: RowMatch): Promise<Locator> {
        const entries = Object.entries(match);
        if (entries.length === 0) throw new Error('A grid row match needs at least one column and value');
        const rows = this.inGrid('row');
        const columns: [Locator, string][] = [];
        for (const [header, value] of entries) columns.push([rows.locator(await this.cellSelector(header)), value]);
        let keys: string[] = [];
        await expect
            .poll(
                async () => {
                    const perColumn = await Promise.all(
                        columns.map(async ([cells, value]) =>
                            (await this.scan(cells, value)).filter((c) => c.matches).map((c) => c.rowKey),
                        ),
                    );
                    keys = [...new Set(perColumn[0])].filter((key) => perColumn.every((list) => list.includes(key)));
                    return keys.length > 0;
                },
                { message: `a grid row where ${describe(match)} is shown` },
            )
            .toBe(true);
        return keys
            .map((key) =>
                key.startsWith('index:')
                    ? this.gridRoot.locator(`${this.el.selector('row')}[row-index='${key.slice('index:'.length)}']`)
                    : rows.nth(Number(key.slice('position:'.length))),
            )
            .reduce((all, next) => all.or(next));
    }

    /**
     * @param cells - the cells to search
     * @param value - the value wanted
     * @returns the cells that show it, as they are now; a locator matching nothing if there are none
     */
    private async matchingCells(cells: Locator, value: string): Promise<Locator> {
        const found = (await this.scan(cells, value)).flatMap((c, i) => (c.matches ? [cells.nth(i)] : []));
        return found.length === 0 ? this.gridRoot.locator(':not(*)') : found.reduce((all, next) => all.or(next));
    }

    /**
     * @param cells - the cells to read
     * @param value - the value wanted, if any
     * @returns what each cell shows and whether it shows `value` (see {@link scanCells})
     */
    private scan(cells: Locator, value?: string): Promise<ScannedCell[]> {
        return cells.evaluateAll(scanCells, {
            rootSelector: this.el.selector('root'),
            rowSelector: this.el.selector('row'),
            want: value ?? null,
        });
    }

    /**
     * @param header - the column's header text
     * @returns the selector of the column's cells, by col-id or by the header's position
     */
    private async cellSelector(header: string): Promise<string> {
        return this.el.selector('cell') + (await this.columnKey(header));
    }

    /**
     * Reads a column's key from its header once per grid object: [col-id='...'] when the header has a col-id, else
     * :nth-child(n) by its position among the header cells.
     *
     * @param header - the column's header text
     * @returns the column's key
     * @throws Error if the grid has no such column
     */
    private async columnKey(header: string): Promise<string> {
        const known = this.columnKeys.get(header);
        if (known !== undefined) return known;
        const headerCell = this.inGrid('headerCell', { HEADER: header }).first();
        await expect(headerCell, `the column "${header}" of ${this.name()} is shown`).toBeVisible();
        const colId = await headerCell.getAttribute('col-id');
        const key = colId
            ? `[col-id='${colId}']`
            : `:nth-child(${await headerCell.evaluate((h) => Array.from(h.parentElement!.children).indexOf(h) + 1)})`;
        this.columnKeys.set(header, key);
        return key;
    }

    /**
     * @param elementType - one of {@link ELEMENT_TYPES} (case ignored), or a CSS selector
     * @returns the type's selector from the locator file, or the text itself as a CSS selector
     */
    private elementSelector(elementType: string): string {
        const name = elementType.trim().toLowerCase();
        return (ELEMENT_TYPES as readonly string[]).includes(name) ? this.el.selector(name) : elementType.trim();
    }
}

/** A grid picked for a window: a column, or a container kept as its selector (a Locator is rebuilt from it). */
type GridChoice = { column: string } | { containerSelector: string; name: string };

/**
 * Per window: how its grid is picked, for windows with several grids. A WeakMap keyed by the window, so a choice
 * ends with the window (each scenario has its own windows) and parallel workers never share one.
 */
const gridChoices = new WeakMap<Page, GridChoice>();

/**
 * Makes every GridLibrary created for this window (so `price.grid()` and the grid steps) the grid with this column,
 * the step "I use the grid with column ...". The choice belongs to the window; other windows keep theirs. It
 * replaces a container picked with {@link useGridIn}.
 *
 * @param window - the window
 * @param column - the header text of a column only that grid has; undefined: the window's only grid again (clears a
 *                 container too)
 *
 * @example
 * useGrid(windows.current().window(), 'Booking');
 */
export function useGrid(window: Page, column: string | undefined): void {
    if (column === undefined) gridChoices.delete(window);
    else gridChoices.set(window, { column });
}

/**
 * Makes every GridLibrary created for this window the grid in an element, the step "I use the grid in ...", for
 * windows whose grids no column tells apart. It replaces a column picked with {@link useGrid}.
 *
 * @param window - the window
 * @param name - the container's locator name, for messages, for example "bookingsGrid"
 * @param containerSelector - the container's selector, from the page's locator file
 */
export function useGridIn(window: Page, name: string, containerSelector: string): void {
    gridChoices.set(window, { containerSelector, name });
}

/**
 * The column picked for a window with {@link useGrid}.
 *
 * @param window - the window
 * @returns the column, or undefined (its only grid, or a container was picked)
 */
export function chosenGridColumn(window: Page): string | undefined {
    const choice = gridChoices.get(window);
    return choice && 'column' in choice ? choice.column : undefined;
}

/**
 * The container picked for a window with {@link useGridIn}.
 *
 * @param window - the window
 * @returns the container's name, or undefined
 */
export function chosenGridContainer(window: Page): string | undefined {
    const choice = gridChoices.get(window);
    return choice && 'name' in choice ? choice.name : undefined;
}

/**
 * How the grid of a window is picked.
 *
 * @param window - the window
 * @returns the column or container chosen for it, or undefined for its only grid
 */
export function chosenGrid(window: Page): GridPick {
    const choice = gridChoices.get(window);
    if (choice === undefined) return undefined;
    if ('column' in choice) return choice.column;
    return { container: window.locator(choice.containerSelector), name: choice.name };
}

/**
 * @param match - column header text to the value that column must show
 * @returns `"Name" is "COE" and "Role" is "Admin"`, for messages
 */
function describe(match: RowMatch): string {
    return Object.entries(match)
        .map(([header, value]) => `"${header}" is "${value}"`)
        .join(' and ');
}

/**
 * Tells whether a value a cell shows is the expected one: the same text once whitespace is collapsed and trimmed,
 * or, when both are numbers, the same number, so "70" matches "70.00" and "1,234.5" matches "1234.50". A number has
 * an optional sign, digits (thousands may be grouped with commas) and optional decimals; "$70" or "70 USD" is text.
 * The grid's lookups match the same way (scanCells has its own copy, as it runs in the browser).
 *
 * @param actual - what the cell shows
 * @param expected - the value wanted
 * @returns true when they are the same text or the same number
 *
 * @example
 * sameValue('70.00', '70');   // true
 */
export function sameValue(actual: string, expected: string): boolean {
    const norm = (s: string) => (s ?? '').replace(/\s+/g, ' ').trim();
    const number = (s: string) =>
        /^[+-]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(s) && /\d/.test(s) ? Number(s.replace(/,/g, '')) : null;
    const a = norm(actual);
    const e = norm(expected);
    if (a === e) return true;
    const aNumber = number(a);
    return aNumber !== null && aNumber === number(e);
}

/** A cell as {@link scanCells} sees it. */
interface ScannedCell {
    /** What the cell shows, untrimmed: its fields' values joined by a space, or its text if it holds none. */
    value: string;
    /** Whether it shows the wanted value (false when none was given). */
    matches: boolean;
    /** Its row: "index:<row-index>" for an AG Grid row, else "position:<n>" among the rows of its grid. */
    rowKey: string;
}

/**
 * Runs in the browser, over a grid's cells: what each one shows and whether it shows `want`, compared as
 * {@link sameValue} does. A cell shows the values of the text inputs, textareas and dropdowns it holds (a dropdown:
 * its selected option's text; checkboxes, radios and hidden inputs are left out), or its text if it holds none: the
 * text as shown, as Playwright's innerText() gives it (hidden elements left out, CSS text-transform applied), and
 * matches when its text or one of its fields is `want`. It must not use anything outside itself: Playwright sends
 * its source to the page.
 *
 * @param cells - the cells, in the browser
 * @param options - `rootSelector` and `rowSelector` of the grid, and `want`: the value wanted, or null
 * @returns each cell as {@link ScannedCell}
 */
function scanCells(
    cells: Element[],
    { rootSelector, rowSelector, want }: { rootSelector: string; rowSelector: string; want: string | null },
): ScannedCell[] {
    const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
    const number = (s: string) =>
        /^[+-]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(s) && /\d/.test(s) ? Number(s.replace(/,/g, '')) : null;
    const target = norm(want);
    const targetNumber = number(target);
    const same = (s: string | null) => {
        const text = norm(s);
        return text === target || (targetNumber !== null && number(text) === targetNumber);
    };
    const shown = (f: Element) =>
        f instanceof HTMLSelectElement
            ? Array.from(f.selectedOptions)
                  .map((o) => o.textContent ?? '')
                  .join(' ')
            : (f as HTMLInputElement | HTMLTextAreaElement).value;
    return cells.map((cell) => {
        const fields = Array.from(
            cell.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), textarea, select'),
        );
        const row = cell.closest(rowSelector);
        const rowIndex = row?.getAttribute('row-index');
        // positions count within the cell's own grid, as GridLibrary's row lookups do (rows of the grid's root)
        const rowsOf = (c: Element) => Array.from((c.closest(rootSelector) ?? document).querySelectorAll(rowSelector));
        // the text as shown (innerText): textContent also has hidden text, such as AG Grid's accessibility labels
        const text = (cell as HTMLElement).innerText ?? cell.textContent ?? '';
        return {
            value: fields.length ? fields.map(shown).join(' ') : text,
            matches: want !== null && (same(text) || fields.some((f) => same(shown(f)))),
            rowKey: rowIndex != null ? `index:${rowIndex}` : `position:${row ? rowsOf(cell).indexOf(row) : -1}`,
        };
    });
}
