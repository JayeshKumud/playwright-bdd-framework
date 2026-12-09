import { DataTable, defineParameterType } from 'playwright-bdd';
import { scenarioName } from '../../core/keys';
import { ScenarioState } from '../../core/ScenarioState';
import { GridLibrary, RowMatch, useGrid, useGridIn } from '../../ui/GridLibrary';
import { DateOrder, SortDirection, SortKind, sortKind } from '../../ui/SortOrder';
import { WindowNavigator } from '../../pages/shared/WindowNavigator';
import { expect, Then, When } from '../../fixtures/test';

/*
 * Steps for the current page's data grid: GridLibrary finds and reads it, GridActions acts on it. Columns are named
 * by header text; numbers compare by value (70 is 70.00). A page whose table is not an AG Grid overrides grid(); its
 * uniqueColumns get the scenario's suffix.
 *
 *   Then the grid is loaded
 *   Then the grid column "Name" contains "Ada Lovelace"
 *   Then the grid columns are shown
 *     | Name  |
 *     | Email |
 *   When I resize the grid column "Name" by 20 pixels
 *   When I resize the grid column "Name" by 200 pixels, up to 250 pixels wide
 *   Then the grid column "Name" cannot be wider than 250 pixels
 *   When I click the filter button of grid column "Name"
 *
 * Sorting, by clicking headers. The columns are a table row; their kinds are worked out from the values, or given
 * in a second row (number, date, text, natural for codes like A1:21, auto; "date MDY" for month-first dates):
 *
 *   Then verify the grid columns sort in descending order                  (each sorted, then checked)
 *     | Price | Status | Booking |
 *   Then verify the grid columns sort in ascending and descending order    (each both ways)
 *     | Price  | Created | Status | Booking |
 *     | number | date    | text   | natural |
 *   When I sort the grid columns in descending order                       (only sorts)
 *     | Created |
 *   Then the grid columns are sorted in descending order                   (only checks, without clicking)
 *     | Created |
 *
 * Rows are found by a | header | value | table after "matching"; every matching row is used, a click uses the first:
 *
 *   Then in the grid rows matching, "Status" is "inactive"
 *     | Name | Alan Turing |
 *   When I check the grid rows matching
 *   When I click the "link" in column "Email" of the grid rows matching
 *
 * Element types: checkbox, radio, button, link, input, dropdown, image, or a CSS selector.
 *
 * On a window with several grids, pick one first:
 *
 *   When I use the grid with column "Status"
 *   When I use the grid in "ordersGrid"
 *   When I use the only grid
 */

// Picks the current window's grid by a column only it has, and waits for it to load.
When('I use the grid with column {string}', async ({ windows }, column: string) => {
    useGrid(windows.current().window(), column);
    await windows.current().grid().waitUntilLoaded();
});

// Picks the current window's grid by its container, a locator property of the page, and waits for it to load.
When('I use the grid in {string}', async ({ windows }, containerName: string) => {
    const current = windows.current();
    const container = current.locatorNamed(containerName);
    // fails before the choice is kept
    await current.gridIn(container, containerName).waitUntilLoaded();
    useGridIn(current.window(), containerName, container);
});

When('I use the only grid', async ({ windows }) => {
    useGrid(windows.current().window(), undefined);
});

Then('the grid is loaded', async ({ windows, data }) => {
    await (await currentGrid(windows, data)).grid.waitUntilLoaded();
});

Then('the grid column {string} contains {string}', async ({ windows, data }, header: string, value: string) => {
    const { grid, shown } = await currentGrid(windows, data);
    expect(await grid.contains(header, shown(header, value)), `grid column "${header}" shows "${value}"`).toBe(true);
});

Then('the grid column {string} does not contain {string}', async ({ windows, data }, header: string, value: string) => {
    const { grid, shown } = await currentGrid(windows, data);
    await grid.waitUntilLoaded();
    await expect(
        await grid.cells(header, shown(header, value)),
        `grid column "${header}" should not show "${value}"`,
    ).toHaveCount(0);
});

Then('the grid column {string} shows', async ({ windows, data }, header: string, table: DataTable) => {
    const { grid, shown } = await currentGrid(windows, data);
    await grid.waitUntilLoaded();
    for (const [value] of table.raw()) {
        expect(await grid.contains(header, shown(header, value)), `grid column "${header}" shows "${value}"`).toBe(
            true,
        );
    }
});

// Every header must be shown; fails once, naming all missing ones.
Then('the grid columns are shown', async ({ windows, data }, table: DataTable) => {
    const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
    await grid.actions().verifyColumnsVisible(table.raw().map(([header]) => header));
});

// Resizes a column by that many pixels (negative narrows) and checks the new width. AG Grid only.
When('I resize the grid column {string} by {int} pixels', async ({ windows, data }, header: string, by: number) => {
    const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
    await grid.actions().resizeColumn(header, by);
});

// The same for a column with a maxWidth: the width must be before + by, but never more than the maximum.
When(
    'I resize the grid column {string} by {int} pixels, up to {int} pixels wide',
    async ({ windows, data }, header: string, by: number, maxWidth: number) => {
        const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
        await grid.actions().resizeColumn(header, by, { maxWidth });
    },
);

// Drags the column past its maximum and checks it stops there. AG Grid only.
Then(
    'the grid column {string} cannot be wider than {int} pixels',
    async ({ windows, data }, header: string, maxWidth: number) => {
        const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
        await grid.actions().verifyMaxWidth(header, maxWidth);
    },
);

// Drags the column past its minimum and checks it stops there. AG Grid only.
Then(
    'the grid column {string} cannot be narrower than {int} pixels',
    async ({ windows, data }, header: string, minWidth: number) => {
        const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
        await grid.actions().verifyMinWidth(header, minWidth);
    },
);

// {sortDirection}: "ascending" or "descending".
defineParameterType({
    name: 'sortDirection',
    regexp: /ascending|descending/,
    transformer: (direction: string): SortDirection => direction as SortDirection,
});

// {sortOrder}: "ascending", "descending", or "ascending and descending" (each column checked both ways).
defineParameterType({
    name: 'sortOrder',
    regexp: /ascending and descending|ascending|descending/,
    transformer: (order: string): SortDirection[] =>
        order === 'ascending and descending' ? ['ascending', 'descending'] : [order as SortDirection],
});

/*
 * Sorts each column of the table and checks its values are in that order (both ways for "ascending and
 * descending"); checks all, then fails once, naming every failure.
 *
 * With kinds (| Created | ID | over | date | number |) a value that is not a date or a number fails the step, naming
 * it; without them each kind is worked out from the values, and one odd value (n/a, soon) makes it compare as text.
 */
Then(
    'verify the grid columns sort in {sortOrder} order',
    async ({ windows, data }, directions: SortDirection[], table: DataTable) => {
        const { columns, dateOrder } = headersWithKinds(table);
        const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
        await grid.actions().verifySorting(columns, { dateOrder, directions });
    },
);

/*
 * Only sorts, without checking: clicks each column's header of the table until it is sorted that way, one column
 * after the other. A grid sorts by one column at a time, so the last one stays sorted.
 */
When(
    'I sort the grid columns in {sortDirection} order',
    async ({ windows, data }, direction: SortDirection, table: DataTable) => {
        const { columns, dateOrder } = headersWithKinds(table);
        const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
        for (const [header, kind] of Object.entries(columns)) {
            await grid.actions().sortColumn(header, direction, { kind, dateOrder });
        }
    },
);

/*
 * Only checks, without clicking (a grid sorted already): each column of the table shows its values in that order,
 * top to bottom. Checks all, then fails once, naming every failure.
 */
Then(
    'the grid columns are sorted in {sortDirection} order',
    async ({ windows, data }, direction: SortDirection, table: DataTable) => {
        const { columns, dateOrder } = headersWithKinds(table);
        const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
        await grid.actions().verifySorting(columns, { dateOrder, directions: [direction], clickHeaders: false });
    },
);

// A column's header filter button: grids whose locator file has "headerFilterButton", on columns with a filter.
Then('the filter button of grid column {string} is shown', async ({ windows, data }, header: string) => {
    const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
    const button = await grid.actions().filterButton(header);
    await expect(button, `the filter button of grid column "${header}" is shown`).toBeVisible();
});

When('I click the filter button of grid column {string}', async ({ windows, data }, header: string) => {
    const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
    await grid.actions().clickFilterButton(header);
});

Then(
    'in the grid rows matching, {string} is {string}',
    async ({ windows, data }, targetHeader: string, expected: string, table: DataTable) => {
        const current = await currentGrid(windows, data);
        const grid = await current.grid.waitUntilLoaded();
        await grid
            .actions()
            .verifyValues(rowMatch(current, table), targetHeader, current.shown(targetHeader, expected));
    },
);

When('I check the grid rows matching', async ({ windows, data }, table: DataTable) => {
    await setChecked(await currentGrid(windows, data), table, true);
});

When('I uncheck the grid rows matching', async ({ windows, data }, table: DataTable) => {
    await setChecked(await currentGrid(windows, data), table, false);
});

When(
    'I check {string} in the grid rows matching',
    async ({ windows, data }, checkboxHeader: string, table: DataTable) => {
        await setChecked(await currentGrid(windows, data), table, true, checkboxHeader);
    },
);

Then('the grid rows matching are checked', async ({ windows, data }, table: DataTable) => {
    await verifyChecked(await currentGrid(windows, data), table, true);
});

Then('the grid rows matching are not checked', async ({ windows, data }, table: DataTable) => {
    await verifyChecked(await currentGrid(windows, data), table, false);
});

When(
    'I click {string} in the grid rows matching',
    async ({ windows, data }, targetHeader: string, table: DataTable) => {
        const current = await currentGrid(windows, data);
        const grid = await current.grid.waitUntilLoaded();
        await grid.actions().clickCell(rowMatch(current, table), targetHeader);
    },
);

When(
    'I click the {string} in the grid rows matching',
    async ({ windows, data }, elementType: string, table: DataTable) => {
        const current = await currentGrid(windows, data);
        const grid = await current.grid.waitUntilLoaded();
        await grid.actions().clickElement(rowMatch(current, table), elementType);
    },
);

When(
    'I click the {string} in column {string} of the grid rows matching',
    async ({ windows, data }, elementType: string, targetHeader: string, table: DataTable) => {
        const current = await currentGrid(windows, data);
        const grid = await current.grid.waitUntilLoaded();
        await grid.actions().clickElement(rowMatch(current, table), elementType, targetHeader);
    },
);

/** The grid the steps work on, and how a value from the feature is shown in it. */
type CurrentGrid = { grid: GridLibrary; shown: (header: string, value: string) => string };

/** The current page's grid, and how a feature value is shown in it (with the unique suffix in `uniqueColumns`). */
async function currentGrid(windows: WindowNavigator, data: ScenarioState): Promise<CurrentGrid> {
    const current = windows.current();
    const unique = new Set(current.uniqueColumns);
    return {
        grid: current.grid(),
        shown: (header, value) => (unique.has(header) ? scenarioName(data, value) : value),
    };
}

/** Checks or unchecks the matching rows' checkboxes (in a column, if given), and verifies them. */
async function setChecked(current: CurrentGrid, table: DataTable, checked: boolean, header?: string): Promise<void> {
    const grid = await current.grid.waitUntilLoaded();
    await grid.actions().setChecked(rowMatch(current, table), checked, header);
}

/** Verifies the matching rows' checkboxes are checked, or not. */
async function verifyChecked(current: CurrentGrid, table: DataTable, checked: boolean): Promise<void> {
    const grid = await current.grid.waitUntilLoaded();
    await grid.actions().verifyChecked(rowMatch(current, table), checked);
}

/**
 * Returns each header of a sorting table with its kind (number, date, text, natural), or undefined to work the kind
 * out from the values; and the date order, if a kind says "date MDY".
 *
 * @example
 * For the table
 *   | Created | ID     | Name |
 *   | date    | number |      |
 * headersWithKinds(table) returns
 *   { columns: { Created: 'date', ID: 'number', Name: undefined }, dateOrder: undefined }
 */
function headersWithKinds(table: DataTable): {
    columns: Record<string, SortKind | undefined>;
    dateOrder?: DateOrder;
} {
    const [headers, kinds = []] = table.raw();
    const columns: Record<string, SortKind | undefined> = {};
    let dateOrder: DateOrder | undefined;
    headers.forEach((header, i) => {
        const [kind, order] = (kinds[i] ?? '').trim().split(/\s+/);
        columns[header] = sortKind(kind);
        if (order) dateOrder = order.toUpperCase() === 'MDY' ? 'MDY' : 'DMY';
    });
    return { columns, dateOrder };
}

/** A | header | value | table as a grid row match, values as the grid shows them. */
function rowMatch(current: CurrentGrid, table: DataTable): RowMatch {
    return Object.fromEntries(table.raw().map(([header, value]) => [header, current.shown(header, value)]));
}
