import { expect, Locator } from '@playwright/test';
import type { GridLibrary, RowMatch } from './GridLibrary';
import { describeMatch, sameValue } from './GridLibrary';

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
 * await grid.actions().verifyColumnsVisible(['Name', 'Status']);
 * await grid.actions().resizeColumn('Name', 20);
 * await grid.actions().setChecked({ Name: 'Alan Turing' }, true);
 * await grid.actions().clickElement({ Name: 'Alan Turing' }, 'link', 'Email');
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
     * await actions.resizeColumn('Name', 40);                        // 100 -> 140
     * await actions.resizeColumn('Name', 200, { maxWidth: 250 });    // 100 -> 250, not 300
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
     * await actions.verifyMaxWidth('Name', 250);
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

    /**
     * Clicks a column's header filter button.
     *
     * @throws Error if the column has no filter button shown
     */
    async clickFilterButton(header: string): Promise<this> {
        const button = await this.filterButton(header);
        await expect(button, `the filter button of column "${header}" of ${this.grid.name()} is shown`).toBeVisible();
        await button.click();
        return this;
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
