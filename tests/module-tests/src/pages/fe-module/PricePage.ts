import { expect, Locator } from '@playwright/test';
import { GridLibrary, RowMatch, sameValue } from '../../ui/GridLibrary';
import { PageComponent } from '../PageComponent';

/**
 * The Price window: a popup opened from the home page's dropdown.
 *
 * For cells of rows you already have, use `grid.cellIn(rows, header).all()`, not `rows.all()`: an AG Grid row has a
 * pinned and a scrolling part, and only one holds the column.
 *
 * @example
 * const price = await windows.switchToWindow<PricePage>(Window.PRICE_BOOKING);
 * const rows = await (await price.grid().waitUntilLoaded()).rows({ Status: 'Open' });
 */
export class PricePage extends PageComponent {
    /** The window's title. */
    static readonly TITLE = 'Price Booking';

    /** Column with ranges such as "10->20". */
    static readonly SPLIT_HEADER = 'Splited';

    /** Column whose cell holds the TEST1 marker. */
    static readonly MARKER_HEADER = 'Price';

    /** Column with a row's unit. */
    static readonly UNIT_HEADER = 'Unit';

    /** Separates the two sides of a range. */
    static readonly RANGE = '->';

    /** Headers the grid must show, in order. Examples: replace with the real ones. */
    static readonly GRID_HEADERS = ['Booking', 'Price', 'Status', 'Splited', 'Unit'] as const;

    /** Selection divs, searched inside a grid cell (never healed). */
    static readonly SELECTION_DIVS: Readonly<Record<string, string>> = {
        TEST1: ":scope > div[class*='model1']",
        TEST2: ":scope > div[class*='model2']",
    };

    /** The TEST1 marker, searched inside a Price cell (never healed). */
    static readonly TEST1_MARKER = "div[class*='TEST1']";

    /** The Search Data button. */
    readonly searchDataButton = this.page.getByRole('button', { name: 'Search Data', exact: true });

    /** The filter button. */
    readonly filterButton = this.page.getByTestId('filter');

    /** The list of the open dropdown; only there while open, so never healed. */
    readonly dropdownList = this.plainPage.locator('ul.dropdownK5');

    /**
     * The input of a TEST dropdown.
     *
     * @param label - the dropdown's label, like `TEST1`
     */
    dropdownInput(label: string): Locator {
        return this.page
            .locator('.dropdownk2-container', { has: this.page.getByText(label, { exact: true }) })
            .getByTestId('dropdownk2-input');
    }

    /**
     * An option of the open dropdown.
     *
     * @param option - its text, exactly as shown
     */
    dropdownOption(option: string): Locator {
        return this.page.locator('ul.dropdownK5').getByText(option, { exact: true });
    }

    /** Checks the title and the Search Data button. */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page).toHaveTitle(PricePage.TITLE);
        await expect(this.searchDataButton, 'the Search Data button of the Price window').toBeVisible();
        await this.shared().waitUntilReady();
        return this;
    }

    /** Checks that the grid shows every header of {@link GRID_HEADERS}; fails once, naming all missing ones. */
    async verifyGridHeadersShown(): Promise<this> {
        const grid = await this.grid().waitUntilLoaded();
        await grid.actions().verifyColumnsVisible(PricePage.GRID_HEADERS);
        return this;
    }

    /** Clicks the filter button. */
    async openFilter(): Promise<this> {
        await this.filterButton.click();
        return this;
    }

    /**
     * Picks options in the TEST1 dropdown and leaves the list open.
     *
     * @param options - their texts, exactly as shown
     */
    async selectBookings(...options: string[]): Promise<this> {
        await this.selectFromDropdown(this.dropdownInput('TEST1'), options);
        return this;
    }

    /**
     * Picks days in the TEST2 dropdown and leaves the list open.
     *
     * @param days - their texts, exactly as shown
     */
    async selectDays(...days: string[]): Promise<this> {
        await this.selectFromDropdown(this.dropdownInput('TEST2'), days);
        return this;
    }

    /**
     * Picks TEST1 options, then days, closing each list.
     *
     * @param options - TEST1 options, exactly as shown
     * @param days - days, exactly as shown
     */
    async applySearchs(options: string[], days: string[]): Promise<this> {
        await this.selectBookings(...options);
        await this.closeDropdown();
        await this.selectDays(...days);
        await this.closeDropdown();
        return this;
    }

    /** Closes the open dropdown with Escape and waits until it is gone. */
    async closeDropdown(): Promise<this> {
        await this.page.keyboard.press('Escape');
        await this.dropdownList.waitFor({ state: 'hidden' });
        return this;
    }

    /** Opens a dropdown and clicks each option, reopening it if a click closed it. */
    private async selectFromDropdown(input: Locator, options: string[]): Promise<void> {
        await input.click();
        for (const option of options) {
            if (!(await this.dropdownList.isVisible())) await input.click();
            await this.dropdownOption(option).click();
        }
    }

    /**
     * Ticks the checkbox in `checkboxHeader` of every row matching `match`.
     *
     * @param match - header to the value that column must show
     * @param checkboxHeader - the checkbox column
     * @throws Error if no matching row has a checkbox there
     */
    async checkGridRow(match: RowMatch, checkboxHeader: string): Promise<this> {
        const grid = await this.grid().waitUntilLoaded();
        const checkboxes = await (await grid.elements(match, 'checkbox', checkboxHeader)).all();
        expect(checkboxes.length, `a "${checkboxHeader}" checkbox in the Price grid rows`).toBeGreaterThan(0);
        for (const checkbox of checkboxes) await checkbox.check();
        return this;
    }

    /**
     * Checks that the `targetHeader` cell of every matching row holds the selection's div. A single Splited value
     * ("10") matches either side of a range; a range ("10->20") matches only itself.
     *
     * @param match - header to the value that column must show
     * @param selection - `TEST1` or `TEST2`
     * @param targetHeader - the column whose cells must hold the div
     * @throws Error if the selection is unknown, no row matches, or a cell has no div
     */
    async verifySelectionShown(match: RowMatch, selection: string, targetHeader: string): Promise<this> {
        const div = PricePage.SELECTION_DIVS[selection.trim().toUpperCase()];
        if (!div) throw new Error(`Selection must be TEST1 or TEST2, not "${selection}"`);
        const grid = await this.grid().waitUntilLoaded();
        const split = match[PricePage.SPLIT_HEADER];
        const cells: Locator[] = [];
        if (split === undefined || split.includes(PricePage.RANGE)) {
            cells.push(...(await (await grid.cells(match, targetHeader)).all()));
        } else {
            // one side ("10"): every range shown with that side, in the rows the other columns match
            const { [PricePage.SPLIT_HEADER]: _, ...others } = match;
            const shown =
                Object.keys(others).length === 0
                    ? await grid.columnValues(PricePage.SPLIT_HEADER)
                    : await grid.values(others, PricePage.SPLIT_HEADER);
            const ranges = [...new Set(shown)].filter((range) => hasSide(range, split));
            if (ranges.length === 0) {
                throw new Error(
                    `No Price grid row whose "${PricePage.SPLIT_HEADER}" range has the side "${split}", among the rows ` +
                        `matching ${JSON.stringify(match)} (shown: ${JSON.stringify(shown)})`,
                );
            }
            for (const range of ranges) {
                const exact = { ...others, [PricePage.SPLIT_HEADER]: range };
                cells.push(...(await (await grid.cells(exact, targetHeader)).all()));
            }
        }
        expect(
            cells.length,
            `a "${targetHeader}" cell in the Price grid rows matching ${JSON.stringify(match)}`,
        ).toBeGreaterThan(0);
        for (const cell of cells) {
            await expect(
                cell.locator(div),
                `the ${selection} div in the "${targetHeader}" cell of the Price grid rows matching ${JSON.stringify(match)}`,
            ).toBeVisible();
        }
        return this;
    }

    /**
     * The `targetHeader` cells of the matching rows whose Price cell holds the TEST1 marker.
     *
     * @param match - header to the value that column must show
     * @param targetHeader - the column whose cells are returned
     * @throws Error if no row matches, or none has the marker
     */
    async test1Cells(match: RowMatch, targetHeader: string): Promise<Locator[]> {
        const grid = await this.grid().waitUntilLoaded();
        const rows = await grid.rows(match);
        const markerCells = await (await grid.cellIn(rows, PricePage.MARKER_HEADER)).all(); // one per row, same order
        const targetCells = await (await grid.cellIn(rows, targetHeader)).all();
        expect(
            markerCells.length,
            `"${PricePage.MARKER_HEADER}" and "${targetHeader}" cells in the Price grid rows matching ` +
                `${JSON.stringify(match)} (one of each per row)`,
        ).toBe(targetCells.length);
        const test1: Locator[] = [];
        for (let i = 0; i < targetCells.length; i++) {
            if ((await markerCells[i].locator(PricePage.TEST1_MARKER).count()) > 0) test1.push(targetCells[i]);
        }
        if (test1.length === 0) {
            throw new Error(
                `None of the ${targetCells.length} Price grid rows matching ${JSON.stringify(match)} has a TEST1 div in ` +
                    `its "${PricePage.MARKER_HEADER}" cell`,
            );
        }
        return test1;
    }

    /**
     * The `header` cells of the matching rows that contain `text` (case-sensitive), as a list.
     *
     * @param match - header to the value that column must show
     * @param header - the column searched
     * @param text - the text a cell must contain
     * @throws Error if no cell has the text
     */
    async cellsContaining(match: RowMatch, header: string, text: string): Promise<Locator[]> {
        const grid = await this.grid().waitUntilLoaded();
        const cells: Locator[] = [];
        for (const cell of await (await grid.cellIn(await grid.rows(match), header)).all()) {
            if ((await cell.innerText()).includes(text)) cells.push(cell);
        }
        if (cells.length === 0) {
            throw new Error(
                `No Price grid row matching ${JSON.stringify(match)} has "${text}" in its "${header}" cell`,
            );
        }
        return cells;
    }

    /**
     * The same cells as {@link cellsContaining}, as one Locator that follows the grid. It may find several: use
     * `first()`, `nth(i)` or `all()` to act on one.
     *
     * @param match - header to the value that column must show
     * @param header - the column searched
     * @param text - the text a cell must contain
     * @throws Error if no cell has the text
     */
    async cellContaining(match: RowMatch, header: string, text: string): Promise<Locator> {
        const grid = await this.grid().waitUntilLoaded();
        const cell = (await grid.cellIn(await grid.rows(match), header)).filter({ hasText: literally(text) });
        if ((await cell.all()).length === 0) {
            throw new Error(
                `No Price grid row matching ${JSON.stringify(match)} has "${text}" in its "${header}" cell`,
            );
        }
        return cell;
    }

    /**
     * The elements a selector finds inside the `header` cells of the matching rows. It may find several.
     *
     * @param match - header to the value that column must show
     * @param header - the column whose cells hold the element
     * @param selector - a CSS or Playwright selector, like `span.something` or `span[title='Locked']`
     * @throws Error if no matching cell has such an element
     */
    async elementsInCell(match: RowMatch, header: string, selector: string): Promise<Locator> {
        const grid = await this.grid().waitUntilLoaded();
        const elements = (await grid.cells(match, header)).locator(selector);
        if ((await elements.all()).length === 0) {
            throw new Error(
                `No Price grid row matching ${JSON.stringify(match)} has "${selector}" in its "${header}" cell`,
            );
        }
        return elements;
    }

    /**
     * The `checkboxHeader` checkboxes of the rows of each unit whose Price cell holds a div with `classPart` in its
     * class. Units without such a row are skipped. The two columns must be in the same part of the row (both pinned
     * or both not).
     *
     * @param units - units, as the Unit column shows them
     * @param classPart - part of the div's class
     * @param checkboxHeader - the checkbox column
     * @throws Error if no checkbox is found
     */
    async checkboxesWithPriceDiv(units: string[], classPart: string, checkboxHeader: string): Promise<Locator[]> {
        const grid = await this.grid().waitUntilLoaded();
        const checkboxes: Locator[] = [];
        for (const unit of units) {
            const rows = await this.priceDivRows(grid, { [PricePage.UNIT_HEADER]: unit }, classPart);
            checkboxes.push(
                ...(await (await grid.cellIn(rows, checkboxHeader)).locator("input[type='checkbox']").all()),
            );
        }
        if (checkboxes.length === 0) {
            throw new Error(
                `No Price grid row of the units ${JSON.stringify(units)} has a "${classPart}" div in its ` +
                    `"${PricePage.MARKER_HEADER}" cell and a checkbox in its "${checkboxHeader}" cell (the two columns must ` +
                    'be in the same part of the row: not one pinned and the other not)',
            );
        }
        return checkboxes;
    }

    /** The matching rows whose Price cell holds a div with `classPart` in its class. */
    private async priceDivRows(grid: GridLibrary, match: RowMatch, classPart: string): Promise<Locator> {
        const priceCell = await grid.cellIn(this.plainPage.locator(':scope'), PricePage.MARKER_HEADER); // in each row
        return (await grid.rows(match)).filter({ has: priceCell.locator(`div[class*='${classPart}']`) });
    }
}

/** A case-sensitive pattern for `text` anywhere, taken literally. */
function literally(text: string): RegExp {
    return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
}

/** Whether a Splited value is `side`, or a range with `side` on either end (numbers by value). */
function hasSide(shown: string, side: string): boolean {
    return shown.split(PricePage.RANGE).some((part) => sameValue(part, side));
}
