import { expect, Locator, Page } from '@playwright/test';
import type { GridLibrary, RowMatch } from './GridLibrary';
import { describeMatch, sameValue } from './GridLibrary';
import { Logger } from '../core/log';
import {
    asDate,
    asTime,
    DateOrder,
    detectKind,
    DIRECTION_NAMES,
    firstOutOfOrder,
    OutOfOrder,
    quoted,
    readAs,
    SORT_DIRECTIONS,
    SortDirection,
    SortKind,
} from './SortOrder';

/** How a column's sorting is checked. */
export interface SortOptions {
    /** How its values compare; worked out from the values by default (see SortOrder.ts). */
    kind?: SortKind;
    /** In `03/04/2026`, whether the day (DMY, the default) or the month (MDY) comes first. */
    dateOrder?: DateOrder;
}

/** How many header clicks a sort may take: AG Grid goes none, ascending, descending, none. */
const SORT_CLICKS = 3;

const log = Logger.of(__filename);

/** Allowed width difference after a resize, in px. */
export const WIDTH_TOLERANCE = 1;

/** The width limits of a column, in px, as the grid sets them (AG Grid's column minWidth and maxWidth). */
export interface ColumnLimits {
    /** It cannot be narrower than this. */
    minWidth?: number;
    /** It cannot be wider than this. */
    maxWidth?: number;
}

/** How long to wait for each column, in ms. */
const COLUMN_TIMEOUT = 5_000;

/** How far past a limit {@link GridActions.verifyMaxWidth} and verifyMinWidth drag, in px. */
const PAST_LIMIT = 50;

/** "minWidth 50 px and maxWidth 250 px", for messages. */
function describeLimits({ minWidth, maxWidth }: ColumnLimits): string {
    return [
        minWidth === undefined ? '' : `minWidth ${minWidth} px`,
        maxWidth === undefined ? '' : `maxWidth ${maxWidth} px`,
    ]
        .filter(Boolean)
        .join(' and ');
}

/**
 * What a test does to a grid, and checks on it: columns (shown, width, resize, filter button) and rows (check,
 * click, values). Finding the grid and reading it is {@link GridLibrary}'s; this works on the grid it is given, with
 * that grid's locator file.
 *
 * @example
 * const grid = await pages.price().grid().waitUntilLoaded();
 * await grid.actions().verifyColumnsVisible(['Header1', 'Header2']);
 * await grid.actions().resizeColumn('Header1', 20);
 * await grid.actions().setChecked({ Header1: 'Header1Value' }, true);
 * await grid.actions().clickElement({ Header1: 'Header1Value' }, 'link', 'Header2');
 */
export class GridActions {
    /** @param grid - the grid to act on */
    constructor(private readonly grid: GridLibrary) {}

    // Columns

    /**
     * Checks that every column is shown (scrolling each into view); fails once, naming all missing ones.
     *
     * @param headers - the header texts
     * @throws Error naming the missing columns
     */
    async verifyColumnsVisible(headers: readonly string[]): Promise<this> {
        const missing: string[] = [];
        for (const header of headers) {
            const cell = this.grid.headerCell(header);
            try {
                await cell.scrollIntoViewIfNeeded({ timeout: COLUMN_TIMEOUT });
                await expect(cell).toBeVisible({ timeout: COLUMN_TIMEOUT });
            } catch {
                missing.push(header);
            }
        }
        if (missing.length > 0) {
            throw new Error(
                `${missing.length} of the ${headers.length} columns are not shown in ${this.grid.name()}: ` +
                    `${JSON.stringify(missing)} (expected ${JSON.stringify(headers)})`,
            );
        }
        return this;
    }

    /**
     * A column's width in px, from its header.
     *
     * @throws Error if the column is not shown
     */
    async columnWidth(header: string): Promise<number> {
        const cell = this.grid.headerCell(header);
        await expect(cell, `the column "${header}" of ${this.grid.name()} is shown`).toBeAttached();
        await cell.scrollIntoViewIfNeeded();
        const box = await cell.boundingBox();
        if (!box) throw new Error(`The column "${header}" of ${this.grid.name()} is not shown`);
        return box.width;
    }

    /**
     * Drags a column's resize handle by `by` px and checks the new width: `before + by`, kept within the column's
     * limits if given (a drag past `maxWidth` must stop at `maxWidth`).
     *
     * @param header - the column
     * @param by - px to add; negative narrows it
     * @param limits - the column's minWidth and maxWidth, if it has them
     * @returns the width before and after
     * @throws Error if there is no handle, or the width is not the expected one
     *
     * @example
     * await actions.resizeColumn('Header1', 40);                     // 100 -> 140
     * await actions.resizeColumn('Header1', 200, { maxWidth: 250 });    // 100 -> 250, not 300
     */
    async resizeColumn(
        header: string,
        by: number,
        limits: ColumnLimits = {},
    ): Promise<{ before: number; after: number }> {
        const resize = this.part('headerResize', 'its columns cannot be resized');
        const before = await this.columnWidth(header);
        const { minWidth = 0, maxWidth = Infinity } = limits;
        if (minWidth > maxWidth) throw new Error(`minWidth ${minWidth} is more than maxWidth ${maxWidth}`);
        const expected = Math.min(maxWidth, Math.max(minWidth, before + by));
        const limited = expected !== before + by ? `, kept within ${describeLimits(limits)}` : '';
        const cell = this.grid.headerCell(header);
        const handle = cell.locator(resize);
        await cell.hover(); // some themes show the handle only on hover
        // boundingBox() waits for a missing handle until the test times out: look first
        const box = (await handle.count()) > 0 ? await handle.first().boundingBox() : null;
        if (!box) {
            throw new Error(`The column "${header}" of ${this.grid.name()} has no resize handle: is it resizable?`);
        }

        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        const page = this.grid.root().page();
        const screen = page.viewportSize() ?? (await page.evaluate(() => ({ width: innerWidth, height: innerHeight })));
        if (x + by < 0 || x + by > screen.width) {
            // the browser sends no mouse moves outside its window, so the drag would stop at its edge
            throw new Error(
                `Cannot resize the column "${header}" of ${this.grid.name()} by ${by} px: its handle is at x ` +
                    `${Math.round(x)}, so the drag would leave the ${screen.width} px wide window`,
            );
        }
        // a drag that starts on selected text drags the text instead, and the grid gets no more mouse moves
        await page.evaluate(() => window.getSelection()?.removeAllRanges());
        const mouse = page.mouse;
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
                `The column "${header}" of ${this.grid.name()} should be ${expected} px wide (${before} px resized by ` +
                    `${by}${limited}), but is ${await this.columnWidth(header)} px: ` +
                    (limits.minWidth === undefined && limits.maxWidth === undefined
                        ? 'a minWidth, maxWidth or flex of the column can stop a resize'
                        : `is the limit right? (${describeLimits(limits)})`),
            );
        }
        return { before, after: await this.columnWidth(header) };
    }

    /**
     * Checks that a column cannot be made wider than `maxWidth`: drags it 50 px past it, and checks it stops at
     * `maxWidth`. A column already wider fails.
     *
     * @returns the width before and after
     * @throws Error if it is already wider, or the drag leaves it at another width
     *
     * @example
     * await actions.verifyMaxWidth('Header1', 250);
     */
    async verifyMaxWidth(header: string, maxWidth: number): Promise<{ before: number; after: number }> {
        const before = await this.columnWidth(header);
        if (before > maxWidth + WIDTH_TOLERANCE) {
            throw new Error(
                `The column "${header}" of ${this.grid.name()} is ${before} px wide, already more than its maxWidth ` +
                    `of ${maxWidth} px`,
            );
        }
        return this.resizeColumn(header, Math.ceil(maxWidth - before) + PAST_LIMIT, { maxWidth });
    }

    /**
     * Checks that a column cannot be made narrower than `minWidth`: drags it 50 px past it, and checks it stops at
     * `minWidth`. A column already narrower fails.
     *
     * @returns the width before and after
     * @throws Error if it is already narrower, or the drag leaves it at another width
     */
    async verifyMinWidth(header: string, minWidth: number): Promise<{ before: number; after: number }> {
        const before = await this.columnWidth(header);
        if (before < minWidth - WIDTH_TOLERANCE) {
            throw new Error(
                `The column "${header}" of ${this.grid.name()} is ${before} px wide, already less than its minWidth ` +
                    `of ${minWidth} px`,
            );
        }
        return this.resizeColumn(header, -(Math.ceil(before - minWidth) + PAST_LIMIT), { minWidth });
    }

    /**
     * A column's header filter button, with its header scrolled into view and hovered (some themes show it only
     * then).
     *
     * @throws Error if the grid locator file has no "headerFilterButton", or the column is not shown
     */
    async filterButton(header: string): Promise<Locator> {
        const button = this.part('headerFilterButton', 'its columns have no filter button');
        const cell = this.grid.headerCell(header);
        await expect(cell, `the column "${header}" of ${this.grid.name()} is shown`).toBeAttached();
        await cell.scrollIntoViewIfNeeded();
        await cell.hover();
        return cell.locator(button);
    }

    // Filtering

    /**
     * Filters a column by one of its values and checks the grid then shows only that value in it: opens the column's
     * filter, unticks "(Select All)" if the filter has it, types the value in the filter's search box if it has one (a
     * long list shows only some of its values), ticks the checkbox named the value, and checks every value shown in
     * the column. Then puts the filter back (empties the search box, ticks "(Select All)" again, or unticks the value)
     * and closes it, so the next column starts from the whole grid.
     *
     * The checkboxes are found on the window's plain page (never healed: a value missing from the filter must fail,
     * not find another checkbox), inside the locator file's "filterPopup" if it has one.
     *
     * @throws Error if the filter has no checkbox named the value (naming what it shows), or the column then shows
     * another value or none
     *
     * @example
     * For the column Header1 and the value Header1Value
     *   await actions.verifyFilter('Header1', 'Header1Value') passes when the grid then shows only Header1Value in Header1
     */
    async verifyFilter(header: string, value: string): Promise<this> {
        const what = `the column "${header}" of ${this.grid.name()}`;
        const popup = await this.openFilter(header, what);
        // a value is a checkbox, or a tree item (a tree list filter) or an option, named the value
        const item = filterItem(popup, value);
        const selectAll = (await filterItem(popup, SELECT_ALL).count()) ? filterItem(popup, SELECT_ALL) : null;
        const search = await this.filterSearch(popup);
        try {
            if (selectAll) {
                // every value ticked at first: tick them all (from part ticked), then untick them all
                if (!(await isTicked(selectAll))) await toggle(selectAll);
                await toggle(selectAll);
            }
            // a long list shows only the values that fit: the search box shows the wanted one
            if (search) await search.fill(value);
            await this.waitForItem(popup, item, `the filter of ${what}`, value, search !== null);
            if (!(await isTicked(item))) await toggle(item);
            await expect
                .poll(() => isTicked(item), {
                    message: `the value "${value}" in the filter of ${what} is ticked`,
                    timeout: COLUMN_TIMEOUT,
                })
                .toBe(true);
            await this.verifyOnly(header, value);
        } finally {
            // back to the whole grid; a failure here must not hide the check's own
            await this.undoFilter(header, item, selectAll, search).catch((error: Error) =>
                log.warn('Could not clear the filter of {}: {}', what, error.message.split('\n')[0]),
            );
        }
        return this;
    }

    /**
     * Checks each column's filter in turn, as verifyFilter: filters by the value, checks the column, clears the filter.
     * Checks all the columns, then fails once, naming every failure.
     *
     * @param columns - each header with the value to filter it by
     * @throws Error naming each column that failed
     *
     * @example
     * For the columns Header1 and Header2
     *   await actions.verifyFilters({ Header1: 'Header1Value', Header2: 'Header2Value' })
     */
    async verifyFilters(columns: Readonly<Record<string, string>>): Promise<this> {
        const entries = Object.entries(columns);
        if (entries.length === 0) throw new Error('verifyFilters needs at least one column and value');
        const failures: string[] = [];
        for (const [header, value] of entries) {
            try {
                await this.verifyFilter(header, value);
            } catch (error) {
                failures.push(`- ${header} = ${quoted(value)}: ${(error as Error).message.split('\n')[0]}`);
            }
        }
        if (failures.length) {
            throw new Error(
                `Filtering failed in ${failures.length} of ${entries.length} columns of ${this.grid.name()}:\n` +
                    failures.join('\n'),
            );
        }
        return this;
    }

    /** Waits until the column shows the value in every row, and at least one row; fails naming what it shows. */
    private async verifyOnly(header: string, value: string): Promise<void> {
        const what = `the column "${header}" of ${this.grid.name()}`;
        let last = '';
        try {
            await expect
                .poll(
                    async () => {
                        const values = (await this.grid.columnValues(header)).filter((v) => v.trim());
                        const others = values.filter((v) => !sameValue(v, value));
                        if (values.length === 0) last = `${what} shows no rows after filtering by ${quoted(value)}`;
                        else if (others.length) {
                            const listed = [...new Set(others)].slice(0, 5).map(quoted).join(', ');
                            last =
                                `${what} shows other values after filtering by ${quoted(value)}: ${listed} ` +
                                `(${others.length} of ${values.length} rows)`;
                        } else last = '';
                        return last === '';
                    },
                    { timeout: COLUMN_TIMEOUT },
                )
                .toBe(true);
        } catch (error) {
            if (!last) throw error;
            throw new Error(last);
        }
    }

    /**
     * Waits for the value in an open filter; fails naming what the filter shows instead.
     *
     * @throws Error naming the filter's values, when the value does not show in time
     */
    private async waitForItem(
        popup: Locator | Page,
        item: Locator,
        filter: string,
        value: string,
        searched: boolean,
    ): Promise<void> {
        try {
            await expect(item).toBeVisible({ timeout: COLUMN_TIMEOUT });
        } catch {
            // each value's name: its aria-label, its label, its text, or the text of the item around it
            const names = await filterItems(popup).evaluateAll((items) =>
                items.map(
                    (item) =>
                        item.getAttribute('aria-label') ??
                        (item as HTMLInputElement).labels?.[0]?.innerText ??
                        ((item as HTMLElement).innerText ||
                            (
                                item.closest(
                                    'label, li, [role=option], [role=treeitem], .ag-set-filter-item',
                                ) as HTMLElement | null
                            )?.innerText) ??
                        '',
                ),
            );
            const shown = [...new Set(names.map((name) => name.trim()).filter(Boolean))];
            throw new Error(
                `${filter} has no value "${value}"${searched ? ' after searching for it' : ''}` +
                    (shown.length ? `; it shows: ${shown.slice(0, 15).map(quoted).join(', ')}` : ''),
            );
        }
    }

    /**
     * Puts a column's filter back and closes it, opening it again if it closed: empties its search box, then ticks
     * "(Select All)", or (without it) unticks the value's checkbox.
     */
    private async undoFilter(
        header: string,
        checkbox: Locator,
        selectAll: Locator | null,
        search: Locator | null,
    ): Promise<void> {
        const opened = selectAll ?? search ?? checkbox;
        if (!(await opened.isVisible())) await (await this.filterButton(header)).click();
        if (search && (await search.inputValue())) await search.fill('');
        if (selectAll) {
            if (!(await isTicked(selectAll))) await toggle(selectAll);
        } else if ((await checkbox.isVisible()) && (await isTicked(checkbox))) await toggle(checkbox);
        const page = this.grid.root().page();
        await page.keyboard.press('Escape');
        // closed, so the next column's filter is the only one open
        const selector = this.grid.partSelector('filterPopup');
        if (selector) {
            await expect(page.locator(selector).filter({ visible: true }))
                .toHaveCount(0, { timeout: 2_000 })
                .catch(() => log.warn('The filter of the column "{}" is still open after Escape', header));
        }
    }

    /**
     * Opens a column's filter and returns where its checkboxes are: the open "filterPopup" (the newest, if several
     * are on screen), else, when that shows no checkbox, the whole window.
     *
     * @throws Error if no checkbox shows on screen, naming how many "filterPopup" elements are on screen
     */
    private async openFilter(header: string, what: string): Promise<Locator | Page> {
        await (await this.filterButton(header)).click();
        const page = this.grid.root().page();
        const anyCheckbox = (where: Locator | Page) => filterItems(where).first();
        const popup = this.filterPopup();
        const shown = await expect(anyCheckbox(popup))
            .toBeVisible({ timeout: COLUMN_TIMEOUT })
            .then(() => true)
            .catch(() => false);
        if (shown) return popup;
        const selector = this.grid.partSelector('filterPopup');
        const onScreen = selector ? await page.locator(selector).filter({ visible: true }).count() : 0;
        // the checkboxes may sit outside the "filterPopup" element: look on the whole window
        const onPage = await expect(anyCheckbox(page))
            .toBeVisible({ timeout: 2_000 })
            .then(() => true)
            .catch(() => false);
        if (selector && onPage) {
            log.warn(
                'The filter of {} shows no checkbox inside "{}" ({} on screen): looking on the whole window',
                what,
                selector,
                onScreen,
            );
            return page;
        }
        throw new Error(
            `the filter of ${what} opens, showing its values: none on screen (no checkbox, tree item or option)` +
                (selector ? `; "${selector}" (filterPopup) matches ${onScreen} element(s) on screen` : ''),
        );
    }

    /** Returns an open filter's search box, from the locator file's "filterSearch", or null if it has none shown. */
    private async filterSearch(popup: Locator | Page): Promise<Locator | null> {
        const selector = this.grid.partSelector('filterSearch');
        if (!selector) return null;
        const search = popup.locator(selector).first();
        return (await search.isVisible()) ? search : null;
    }

    /**
     * Returns where a filter's checkboxes are: the locator file's "filterPopup" on screen (the newest, if an earlier
     * one is still open) if it has one, else the whole window. On the window's plain page, as the grid is: never
     * healed.
     */
    private filterPopup(): Locator | Page {
        const page = this.grid.root().page();
        const popup = this.grid.partSelector('filterPopup');
        return popup ? page.locator(popup).filter({ visible: true }).last() : page;
    }

    // Sorting

    /**
     * Sorts a column by clicking its header until it is sorted that way. With `aria-sort` on the header (AG Grid),
     * that is what says how it is sorted; else its values.
     *
     * @throws Error if three clicks do not sort it that way
     *
     * @example
     * await actions.sortColumn('Header1', 'desc');
     */
    async sortColumn(header: string, direction: SortDirection, options: SortOptions = {}): Promise<this> {
        const cell = this.grid.headerCell(header);
        await expect(cell, `the column "${header}" of ${this.grid.name()} is shown`).toBeVisible();
        const label = this.grid.partSelector('headerLabel');
        const target = label ? cell.locator(label).first() : cell;
        const seen: string[] = [];
        for (let click = 0; click < SORT_CLICKS; click++) {
            if (await this.isSorted(header, direction, options)) return this;
            await target.click();
            seen.push((await cell.getAttribute('aria-sort')) ?? 'no aria-sort');
            // the grid sorts after the click: wait a moment for its state
            await expect
                .poll(() => this.isSorted(header, direction, options), { timeout: 2_000 })
                .toBe(true)
                .catch(() => undefined);
        }
        if (await this.isSorted(header, direction, options)) return this;
        throw new Error(
            `Could not sort the column "${header}" of ${this.grid.name()} ${DIRECTION_NAMES[direction]}: after ` +
                `${SORT_CLICKS} clicks on its ` +
                `header it was ${JSON.stringify(seen)}. Is the column sortable?`,
        );
    }

    /**
     * Checks that a column shows its values sorted that way, top to bottom. Equal values may be in any order; empty
     * cells are skipped (grids put them first or last).
     *
     * @throws Error naming the first two values out of order, or if fewer than two values are shown
     *
     * @example
     * await actions.verifySorted('Header1', 'asc');                        // kind worked out from the values
     * await actions.verifySorted('Header2', 'desc', { kind: 'date', dateOrder: 'MDY' });
     */
    async verifySorted(header: string, direction: SortDirection, options: SortOptions = {}): Promise<this> {
        const what = `the column "${header}" of ${this.grid.name()}`;
        let last = '';
        let lastValues: string[] = [];
        let lastKind: SortKind | undefined;
        let lastWrong: OutOfOrder | null = null;
        try {
            await expect
                .poll(
                    async () => {
                        const values = (await this.grid.columnValues(header)).filter((v) => v.trim());
                        if (values.length < 2) {
                            last = `${what} shows ${values.length} value(s): at least two are needed to check sorting`;
                            return false;
                        }
                        const kind = options.kind ?? detectKind(values, options.dateOrder);
                        [lastValues, lastKind] = [values, kind];
                        const wrong = firstOutOfOrder(values, direction, kind, options.dateOrder);
                        lastWrong = wrong;
                        // the two values out of order, whole, and what a date or a time was read as
                        const shown = (value: string) => {
                            const read = readAs(kind, value, options.dateOrder);
                            return quoted(value) + (read ? ` (read as ${read})` : '');
                        };
                        last = wrong
                            ? `${what} is not sorted ${DIRECTION_NAMES[direction]} (as ${kind}s): value ` +
                              `${wrong.position} ${shown(wrong.first)} comes before ${shown(wrong.second)}` +
                              (options.kind ? '' : notRead(values, kind, options.dateOrder))
                            : '';
                        return !wrong;
                    },
                    { timeout: 5_000 },
                )
                .toBe(true);
        } catch (error) {
            if (!last) throw error;
            if (!lastKind) throw new Error(last);
            // the whole column as sorted, the two out of order marked: in the error and in the run log
            const list = shownList(lastValues, lastKind, options.dateOrder, lastWrong);
            log.error('{} {}, compared as {}s. {}', what, DIRECTION_NAMES[direction], lastKind, list);
            throw new Error(`${last}\n${list}`);
        }
        return this;
    }

    /**
     * Checks the sorting of each column both ways: sorts it asc and checks its values, then desc and checks them
     * again. Checks all the columns, then fails once, naming every failure. For one direction, use sortColumn and
     * verifySorted.
     *
     * @param columns - the headers, or each header with its kind (`undefined` or `'auto'`: worked out)
     * @param options - the date order
     * @throws Error naming each column and direction that failed
     *
     * @example
     * For four columns, each kind worked out from its values
     *   await actions.verifySorting(['Header1', 'Header2', 'Header3', 'Header4']);
     * and with their kinds given
     *   await actions.verifySorting({ Header1: 'number', Header2: 'date', Header3: 'text', Header4: 'natural' });
     */
    async verifySorting(
        columns: readonly string[] | Readonly<Record<string, SortKind | undefined>>,
        options: Omit<SortOptions, 'kind'> = {},
    ): Promise<this> {
        const entries: [string, SortKind | undefined][] = isHeaderList(columns)
            ? columns.map((header): [string, SortKind | undefined] => [header, undefined])
            : Object.entries(columns);
        const failures: string[] = [];
        for (const [header, kind] of entries) {
            for (const direction of SORT_DIRECTIONS) {
                try {
                    await this.sortColumn(header, direction, { ...options, kind });
                    await this.verifySorted(header, direction, { ...options, kind });
                } catch (error) {
                    // a sorting check's whole message, with its list of values indented; else the first line
                    const message = (error as Error).message;
                    const shown = message.includes(SHOWN_LIST) ? message : message.split('\n')[0];
                    failures.push(`- ${header} ${DIRECTION_NAMES[direction]}: ${shown.replace(/\n/g, '\n  ')}`);
                }
            }
        }
        if (failures.length) {
            throw new Error(
                `Sorting failed in ${failures.length} of ${entries.length * SORT_DIRECTIONS.length} checks of ` +
                    `${this.grid.name()}:\n${failures.join('\n')}`,
            );
        }
        return this;
    }

    /** Whether the column is sorted that way now: its aria-sort if it has one, else its values. */
    private async isSorted(header: string, direction: SortDirection, options: SortOptions): Promise<boolean> {
        const state = await this.grid.headerCell(header).getAttribute('aria-sort');
        if (state !== null) return state === DIRECTION_NAMES[direction];
        const values = (await this.grid.columnValues(header)).filter((v) => v.trim());
        if (values.length < 2) return false;
        const kind = options.kind ?? detectKind(values, options.dateOrder);
        return firstOutOfOrder(values, direction, kind, options.dateOrder) === null;
    }

    // Rows

    /**
     * Checks that every row matching shows `expected` in a column (as {@link sameValue}: "70" is "70.00").
     *
     * @throws Error if no row matches, or one shows another value
     */
    async verifyValues(match: RowMatch, targetHeader: string, expected: string): Promise<this> {
        const values = await this.grid.values(match, targetHeader);
        const where = `"${targetHeader}" in the rows of ${this.grid.name()} matching ${describeMatch(match)}`;
        expect(values.length, `a ${where}`).toBeGreaterThan(0);
        for (const actual of values) {
            expect(sameValue(actual, expected), `${where} shows "${actual}", expected "${expected}"`).toBe(true);
        }
        return this;
    }

    /**
     * Checks or unchecks the checkbox of every row matching, and verifies it.
     *
     * @param header - the column of the checkbox; the row's checkbox by default
     * @throws Error if no matching row has a checkbox
     */
    async setChecked(match: RowMatch, checked: boolean, header?: string): Promise<this> {
        const found =
            header === undefined
                ? await this.grid.elements(match, 'checkbox')
                : await this.grid.elements(match, 'checkbox', header);
        const checkboxes = await found.all();
        const what = `${header ? `"${header}" ` : ''}checkbox in the rows of ${this.grid.name()} matching ${describeMatch(match)}`;
        expect(checkboxes.length, `a ${what}`).toBeGreaterThan(0);
        for (const checkbox of checkboxes) {
            await checkbox.setChecked(checked);
            await expect(checkbox, `${what} is ${checked ? 'checked' : 'unchecked'}`).toBeChecked({ checked });
        }
        return this;
    }

    /**
     * Checks that the checkbox of every row matching is checked, or not.
     *
     * @throws Error if no matching row has a checkbox, or one is in the other state
     */
    async verifyChecked(match: RowMatch, checked: boolean): Promise<this> {
        const checkboxes = await (await this.grid.elements(match, 'checkbox')).all();
        const what = `checkbox in the rows of ${this.grid.name()} matching ${describeMatch(match)}`;
        expect(checkboxes.length, `a ${what}`).toBeGreaterThan(0);
        for (const checkbox of checkboxes) {
            await expect(checkbox, `${what} is ${checked ? '' : 'not '}checked`).toBeChecked({ checked });
        }
        return this;
    }

    /**
     * Clicks a column's cell in the first row matching.
     *
     * @throws Error if no row matches
     */
    async clickCell(match: RowMatch, targetHeader: string): Promise<this> {
        await (await this.grid.cells(match, targetHeader)).first().click();
        return this;
    }

    /**
     * Clicks an element in the first row matching: a checkbox, radio, button, link, input, dropdown, image, or a CSS
     * selector.
     *
     * @param targetHeader - only in this column; the whole row by default
     * @throws Error if no matching row has such an element
     */
    async clickElement(match: RowMatch, elementType: string, targetHeader?: string): Promise<this> {
        const found =
            targetHeader === undefined
                ? await this.grid.elements(match, elementType)
                : await this.grid.elements(match, elementType, targetHeader);
        const where = targetHeader === undefined ? '' : ` in column "${targetHeader}"`;
        await expect(
            found.first(),
            `a ${elementType}${where} of the rows of ${this.grid.name()} matching ${describeMatch(match)}`,
        ).toBeVisible();
        await found.first().click();
        return this;
    }

    /** A selector from the grid's locator file, or an error saying what the grid cannot do without it. */
    private part(name: string, without: string): string {
        const selector = this.grid.partSelector(name);
        if (selector === undefined) {
            throw new Error(`The grid locator file of ${this.grid.name()} has no "${name}": ${without}`);
        }
        return selector;
    }
}

/** Whether verifySorting got a list of headers, not headers with kinds. */
/** A filter's checkbox that ticks or unticks every value: AG Grid's "(Select All)". */
const SELECT_ALL = /select all/i;

/** The roles a filter's values have: a checkbox each, or rows of a tree list or a list. */
const VALUE_ROLES = ['checkbox', 'treeitem', 'option'] as const;

/**
 * Returns a filter's values on screen: checkboxes, tree items and options, those named `name` if given (a text
 * matches the whole name).
 *
 * @example
 * For a tree list filter showing 2023 and 2024
 *   filterItems(popup, '2024') returns the tree item 2024
 */
function filterItems(where: Locator | Page, name?: string | RegExp): Locator {
    const options = name === undefined ? {} : typeof name === 'string' ? { name, exact: true } : { name };
    const [first, ...rest] = VALUE_ROLES.map((role) => where.getByRole(role, options));
    return rest.reduce((all, role) => all.or(role), first).filter({ visible: true });
}

/** Returns the first of a filter's values named `name` on screen. */
function filterItem(where: Locator | Page, name: string | RegExp): Locator {
    return filterItems(where, name).first();
}

/** Ticks or unticks a filter value: clicks the checkbox inside it if it has one shown, else the value itself. */
async function toggle(item: Locator): Promise<void> {
    const inner = item.locator("input[type='checkbox'], [role='checkbox']").first();
    if ((await inner.count()) && (await inner.isVisible())) await inner.click();
    else await item.click();
}

/**
 * Returns whether a filter value is ticked: its checkbox (or the one inside it) checked, or its aria-checked or
 * aria-selected true. False when part ticked (some values only).
 */
async function isTicked(item: Locator): Promise<boolean> {
    return item.evaluate((element) => {
        const box = element.matches("input[type='checkbox'], [role='checkbox']")
            ? element
            : (element.querySelector("input[type='checkbox'], [role='checkbox']") ?? element);
        if (box instanceof HTMLInputElement && box.type === 'checkbox') return box.checked && !box.indeterminate;
        const state = box.getAttribute('aria-checked') ?? element.getAttribute('aria-selected');
        return state === 'true';
    });
}

/** The line that starts a column's list of values in a sorting failure. */
const SHOWN_LIST = 'Every value shown, top to bottom:';

/**
 * Returns a column's values as a numbered list for a sorting failure, top to bottom: each value whole, what a date or
 * a time was read as, and the two out of order marked.
 *
 * @example
 * For the values 10:01, 14:29 and 09:15, compared as times, the second and third out of order
 *   shownList returns
 *     Every value shown, top to bottom:
 *       1. "10:01" (read as 10:01)
 *       2. "14:29" (read as 14:29)   <- out of order
 *       3. "09:15" (read as 09:15)   <- out of order
 */
function shownList(
    values: readonly string[],
    kind: SortKind,
    order: DateOrder | undefined,
    wrong: OutOfOrder | null,
): string {
    const lines = values.map((v, i) => {
        const read = readAs(kind, v, order);
        const marked = wrong && (i + 1 === wrong.position || i === wrong.position) ? '   <- out of order' : '';
        return `  ${i + 1}. ${quoted(v)}${read ? ` (read as ${read})` : ''}${marked}`;
    });
    return [SHOWN_LIST, ...lines].join('\n');
}

/**
 * Returns why a column was not compared as dates or times, when most of its values read as one but some did not:
 * the values that did not, so they can be fixed or the kind given. Else an empty string.
 *
 * @example
 * For the values 27/05/2011 x1:06, 28/05/2011 x9:15 and pending, compared as text
 *   notRead returns '. Not compared as dates: 1 of 3 values is not one: "pending"'
 */
function notRead(values: readonly string[], kind: SortKind, order?: DateOrder): string {
    if (kind === 'number' || kind === 'date' || kind === 'time') return '';
    for (const [name, read] of [
        ['date', (v: string) => asDate(v, order) !== null],
        ['time', (v: string) => asTime(v) !== null],
    ] as const) {
        const not = values.filter((v) => !read(v));
        if (not.length && not.length * 2 <= values.length) {
            const listed = not.slice(0, 5).map((v) => quoted(v));
            const more = not.length > 5 ? ` and ${not.length - 5} more` : '';
            return (
                `. Not compared as ${name}s: ${not.length} of ${values.length} values ` +
                `${not.length === 1 ? 'is' : 'are'} not one: ${listed.join(', ')}${more}`
            );
        }
    }
    return '';
}

function isHeaderList(
    columns: readonly string[] | Readonly<Record<string, SortKind | undefined>>,
): columns is readonly string[] {
    return Array.isArray(columns);
}
