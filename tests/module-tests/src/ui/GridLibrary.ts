import { expect, Locator, Page } from '@playwright/test';
import { plainLocator } from '../healing/HealingLocator';
import { GridActions } from './GridActions';
import { LocatorFile, PageElements } from './PageElements';

/** AG Grid's locator file, the default. */
export const AG_GRID_LOCATORS = 'grid.ag-grid';

/** Element types {@link GridLibrary.elements} knows; anything else is a CSS selector. */
export const ELEMENT_TYPES = ['checkbox', 'radio', 'button', 'link', 'input', 'dropdown', 'image'] as const;

/** The values a row must show, by header: `{ Name: 'COE', Role: 'Admin' }`. */
export type RowMatch = Record<string, string>;

/**
 * The element a grid is in, for windows whose grids show the same columns.
 *
 * @example
 * { container: this.page.locator('#ordersGrid'), name: 'ordersGrid' }
 */
export interface GridContainer {
    /** The element around the grid, or the grid element itself. */
    container: Locator;
    /** Its name in messages. */
    name: string;
}

/** How a grid is picked: a column only it has, or its container; undefined for the only grid. */
export type GridPick = string | GridContainer | undefined;

/**
 * A data grid. Columns are named by header text; rows are found by a {@link RowMatch}. Cells are read as shown, or
 * as their field's value; values compare by {@link sameValue} ("70" matches "70.00"). Lookups stay inside one grid,
 * and look once: look again after the grid refreshes. Selectors come from a grid locator file (AG Grid's by default).
 * What a test does to it (resize, filter, check, click) is in {@link GridActions}: `grid.actions()`.
 *
 * @example
 * const grid = await pages.price().grid().waitUntilLoaded();
 * await grid.rows({ Name: 'COE', Role: 'Admin' });     // rows matching both columns
 * await grid.cells({ Name: 'COE' }, 'Status');         // their Status cells
 * await grid.values({ Role: 'Admin' }, 'Name');        // the Name of every Admin row
 * await grid.elements({ Name: 'COE' }, 'checkbox');    // checkboxes in those rows
 * await grid.cellIn(rows, 'Price');                    // the Price cell of rows you have
 */
export class GridLibrary {
    private readonly el: PageElements;
    /** Column keys by header, read once. */
    private readonly columnKeys = new Map<string, string>();
    /** The grid element; every lookup is inside it. */
    private readonly gridRoot: Locator;
    /** The grid's name in messages. */
    private readonly label: string;
    /** The message when the pick finds several grids. */
    private readonly severalGrids: (grids: number) => string;

    /**
     * @param page - the window
     * @param locators - the grid locator file (AG Grid's by default)
     * @param pick - a column only this grid has, or its container; by default the window's pick
     */
    constructor(page: Page, locators: string | LocatorFile = AG_GRID_LOCATORS, pick: GridPick = chosenGrid(page)) {
        // never healed: rows and cells may rightly be missing
        this.el = new PageElements(page, locators, { heal: false, name: 'grid' });
        const all = this.el.get('root');
        if (pick === undefined) {
            this.gridRoot = all;
            this.label = 'the grid';
            this.severalGrids = (grids) =>
                `${grids} grids on ${page.url()}: pick one by a column only it has, with the step ` +
                `'I use the grid with column "Booking"' or price.grid('Booking'), or by its container, with the step ` +
                `'I use the grid in "bookingsGrid"' or price.gridIn(price.bookingsGrid)`;
        } else if (typeof pick === 'string') {
            this.gridRoot = all.filter({ has: this.el.get('headerCell', { HEADER: pick }) });
            this.label = `the grid with the column "${pick}"`;
            this.severalGrids = (grids) =>
                `${grids} grids have a "${pick}" column on ${page.url()}: pick the grid by a column only it has, or by its ` +
                `container, with 'I use the grid in "bookingsGrid"' or price.gridIn(price.bookingsGrid)`;
        } else {
            // the grid inside the container, or the container itself
            this.gridRoot = pick.container.locator(this.el.selector('root')).or(pick.container.and(all));
            this.label = `the grid in "${pick.name}"`;
            this.severalGrids = (grids) =>
                `${grids} grids in "${pick.name}" on ${page.url()}: make its locator match the element around one grid only`;
        }
    }

    /**
     * The grid element, for anything this class has no method for.
     *
     * @example
     * await (await price.grid().waitUntilLoaded()).root().locator("button:has-text('Export')").click();
     */
    root(): Locator {
        return this.gridRoot;
    }

    /**
     * Waits until the grid shows its header and a row (or "no rows"), with no loading overlay.
     *
     * @throws Error if several grids match, or it does not load in time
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

    /** The grid's name in messages: "the grid", "the grid with the column \"Name\"". */
    name(): string {
        return this.label;
    }

    /** What a test does to this grid: resize, filter, check, click ({@link GridActions}). */
    actions(): GridActions {
        return new GridActions(this);
    }

    /** A column's header cell. */
    headerCell(header: string): Locator {
        return this.inGrid('headerCell', { HEADER: header }).first();
    }

    /**
     * A selector of the grid locator file, for parts not every grid has (`headerResize`, `headerFilterButton`).
     *
     * @returns undefined if the file has no such part
     */
    partSelector(name: string): string | undefined {
        return this.el.has(name) ? this.el.selector(name) : undefined;
    }

    /**
     * A locator file element, inside this grid.
     *
     * @param name - its name in the grid locator file
     * @param params - placeholder values, like `{ HEADER: 'Name' }`
     */
    private inGrid(name: string, params: Record<string, string> = {}): Locator {
        return this.gridRoot.locator(this.el.selector(name, params));
    }

    /**
     * The cells of a column that show a value. Looks once; use {@link contains} to wait.
     *
     * @param header - the column
     * @param value - the value
     */
    cells(header: string, value: string): Promise<Locator>;
    /**
     * The `targetHeader` cells of the matching rows, top to bottom.
     *
     * @param match - header to value
     * @param targetHeader - the column returned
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
     * The `targetHeader` cell of each row you have. Call `.all()` on the result, not on the rows.
     *
     * @param row - the row or rows
     * @param targetHeader - the column
     */
    async cellIn(row: Locator, targetHeader: string): Promise<Locator> {
        return row.locator(await this.cellSelector(targetHeader));
    }

    /** Every cell in any column that shows a value. Looks once. */
    async cellWithValue(value: string): Promise<Locator> {
        return this.matchingCells(this.inGrid('row').locator(this.el.selector('cell')), value);
    }

    /**
     * Whether a column shows a value, waiting up to the expect timeout.
     *
     * @param header - the column
     * @param value - the value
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
     * The rows that show every value of `match`; waits for one.
     *
     * @param match - header to value
     * @throws Error if no row matches in time
     */
    async rows(match: RowMatch): Promise<Locator> {
        return this.matchRows(match);
    }

    /**
     * What `targetHeader` shows in each matching row, trimmed.
     *
     * @param match - header to value
     * @param targetHeader - the column read
     * @throws Error if no row matches
     */
    async values(match: RowMatch, targetHeader: string): Promise<string[]> {
        return (await this.scan(await this.cells(match, targetHeader))).map((c) => c.value.trim());
    }

    /**
     * Elements of a type anywhere in the matching rows.
     *
     * @param match - header to value
     * @param elementType - one of {@link ELEMENT_TYPES}, or a CSS selector
     * @throws Error if no row matches
     */
    elements(match: RowMatch, elementType: string): Promise<Locator>;
    /**
     * Elements of a type in one column of the matching rows.
     *
     * @param match - header to value
     * @param elementType - one of {@link ELEMENT_TYPES}, or a CSS selector
     * @param targetHeader - the column
     * @throws Error if no row matches
     */
    elements(match: RowMatch, elementType: string, targetHeader: string): Promise<Locator>;
    async elements(match: RowMatch, elementType: string, targetHeader?: string): Promise<Locator> {
        const scope = targetHeader === undefined ? await this.rows(match) : await this.cells(match, targetHeader);
        return scope.locator(this.elementSelector(elementType));
    }

    /**
     * What a column shows in the rendered rows, trimmed, top to bottom: by row-index where rows have one (AG Grid
     * keeps its row elements in place when it sorts, and only moves them on screen).
     */
    async columnValues(header: string): Promise<string[]> {
        const cells = this.inGrid('row').locator(await this.cellSelector(header));
        const scanned = await this.scan(cells);
        const index = (c: ScannedCell) => (c.rowKey.startsWith('index:') ? Number(c.rowKey.slice(6)) : NaN);
        const ordered = scanned.every((c) => !Number.isNaN(index(c)))
            ? [...scanned].sort((a, b) => index(a) - index(b))
            : scanned;
        return ordered.map((c) => c.value.trim());
    }

    /**
     * The rows showing every value of `match`, waiting for one. AG Grid row parts sharing a row-index match together.
     *
     * @throws Error if the match is empty, or no row matches in time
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
                { message: `a grid row where ${describeMatch(match)} is shown` },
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

    /** The cells that show a value now. */
    private async matchingCells(cells: Locator, value: string): Promise<Locator> {
        const found = (await this.scan(cells, value)).flatMap((c, i) => (c.matches ? [cells.nth(i)] : []));
        return found.length === 0 ? this.gridRoot.locator(':not(*)') : found.reduce((all, next) => all.or(next));
    }

    /** What each cell shows, and whether it shows `value`. */
    private scan(cells: Locator, value?: string): Promise<ScannedCell[]> {
        return cells.evaluateAll(scanCells, {
            rootSelector: this.el.selector('root'),
            rowSelector: this.el.selector('row'),
            want: value ?? null,
        });
    }

    /** The selector of a column's cells. */
    private async cellSelector(header: string): Promise<string> {
        return this.el.selector('cell') + (await this.columnKey(header));
    }

    /**
     * A column's key: `[col-id='...']`, else `:nth-child(n)`.
     *
     * @throws Error if there is no such column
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

    /** The selector of an element type, or the text as CSS. */
    private elementSelector(elementType: string): string {
        const name = elementType.trim().toLowerCase();
        return (ELEMENT_TYPES as readonly string[]).includes(name) ? this.el.selector(name) : elementType.trim();
    }
}

/** A window's grid pick: a column, or a container selector. */
type GridChoice = { column: string } | { container: Locator; name: string };

/** Each window's grid pick; ends with the window. */
const gridChoices = new WeakMap<Page, GridChoice>();

/**
 * Picks the window's grid by a column only it has.
 *
 * @param window - the window
 * @param column - the column; undefined for the only grid again
 */
export function useGrid(window: Page, column: string | undefined): void {
    if (column === undefined) gridChoices.delete(window);
    else gridChoices.set(window, { column });
}

/**
 * Picks the window's grid by the element it is in.
 *
 * @param window - the window
 * @param name - the container's name, for messages
 * @param container - the container
 */
export function useGridIn(window: Page, name: string, container: Locator): void {
    gridChoices.set(window, { container: plainLocator(container), name });
}

/** The column picked for a window, if any. */
export function chosenGridColumn(window: Page): string | undefined {
    const choice = gridChoices.get(window);
    return choice && 'column' in choice ? choice.column : undefined;
}

/** The container picked for a window, if any. */
export function chosenGridContainer(window: Page): string | undefined {
    const choice = gridChoices.get(window);
    return choice && 'name' in choice ? choice.name : undefined;
}

/** How a window's grid is picked; undefined for its only grid. */
export function chosenGrid(window: Page): GridPick {
    const choice = gridChoices.get(window);
    if (choice === undefined) return undefined;
    if ('column' in choice) return choice.column;
    return { container: choice.container, name: choice.name };
}

/** `"Name" is "COE" and "Role" is "Admin"`, for messages. */
export function describeMatch(match: RowMatch): string {
    return Object.entries(match)
        .map(([header, value]) => `"${header}" is "${value}"`)
        .join(' and ');
}

/**
 * Whether a cell's value is the expected one: same text (whitespace collapsed), or same number ("70" = "70.00").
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
    /** What the cell shows: its fields' values, or its text. */
    value: string;
    /** Whether it shows the wanted value. */
    matches: boolean;
    /** Its row: "index:<row-index>" or "position:<n>". */
    rowKey: string;
}

/**
 * Browser code: what each cell shows and whether it shows `want` (as {@link sameValue}). Self-contained, since
 * Playwright sends its source to the page.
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
        // positions count within the cell's own grid
        const rowsOf = (c: Element) => Array.from((c.closest(rootSelector) ?? document).querySelectorAll(rowSelector));
        // innerText: textContent also has hidden text
        const text = (cell as HTMLElement).innerText ?? cell.textContent ?? '';
        return {
            value: fields.length ? fields.map(shown).join(' ') : text,
            matches: want !== null && (same(text) || fields.some((f) => same(shown(f)))),
            rowKey: rowIndex != null ? `index:${rowIndex}` : `position:${row ? rowsOf(cell).indexOf(row) : -1}`,
        };
    });
}
