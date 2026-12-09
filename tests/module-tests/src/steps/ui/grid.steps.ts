import { DataTable } from 'playwright-bdd';
import { scenarioName } from '../../core/keys';
import { ScenarioState } from '../../core/ScenarioState';
import { GridLibrary, RowMatch, useGrid, useGridIn } from '../../ui/GridLibrary';
import { DateOrder, SortKind, sortKind } from '../../ui/SortOrder';
import { WindowNavigator } from '../../pages/shared/WindowNavigator';
import { expect, Then, When } from '../../fixtures/test';

/*
 * Steps for the current page's data grid: GridLibrary finds and reads it, GridActions acts on it. Columns are named
 * by header text; numbers compare by value (70 is 70.00). A page whose table is not an AG Grid overrides grid(); its
 * uniqueColumns get the scenario's suffix.
 *
 *   Then the grid is loaded
 *   Then the grid column "Header1" contains "Header1Value"
 *   Then the grid columns are shown
 *     | Header1 |
 *     | Header2 |
 *   When I resize the grid column "Header1" by 20 pixels
 *   When I resize the grid column "Header1" by 200 pixels, up to 250 pixels wide
 *   Then the grid column "Header1" cannot be wider than 250 pixels
 *   When I click the filter button of grid column "Header1"
 *
 * Filtering: each column filtered by the value under it, through the checkbox named it, and checked:
 *
 *   Then verify grid header filter feature
 *     | Header1      | Header2      |
 *     | Header1Value | Header2Value |
 *
 * Sorting, by clicking headers. The columns are a table row; their kinds are worked out from the values, or given
 * in a second row (number, date, time, text, natural for codes like Item 10, auto; "date MDY" for month-first dates).
 * A date or a time is found whatever is around it (27/05/2011 x1:06, K5:22):
 *
 *   Then verify the grid headers sorting functionality      (each column sorted asc, checked, then desc, checked)
 *     | Header1 | Header2 | Header3 |
 *   Then verify the grid headers sorting functionality
 *     | Header1 | Header2 | Header3 | Header4 |
 *     | number  | date    | text    | natural |
 *
 * Rows are found by a | header | value | table after "matching"; every matching row is used, a click uses the first:
 *
 *   Then in the grid rows matching, "Header2" is "Header2Value"
 *     | Header1 | Header1Value |
 *   When I check the grid rows matching
 *   When I click the "link" in column "Header3" of the grid rows matching
 *
 * Element types: checkbox, radio, button, link, input, dropdown, image, or a CSS selector.
 *
 * On a window with several grids, pick one first:
 *
 *   When I use the grid with column "Header1"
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

/*
 * Checks the sorting of each column of the table both ways: sorts it asc and checks its values, then desc and checks
 * them again; checks all, then fails once, naming every failure.
 *
 * With kinds (| Header1 | Header2 | over | date | number |) a value that is not a date or a number fails the step,
 * naming it; without them each kind is worked out from the values, and one odd value (n/a, soon) makes it compare
 * as text.
 */
Then('verify the grid headers sorting functionality', async ({ windows, data }, table: DataTable) => {
    const { columns, dateOrder } = headersWithKinds(table);
    const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
    await grid.actions().verifySorting(columns, { dateOrder });
});

/*
 * Checks each column's header filter in turn: opens its filter, clicks the checkbox named the value, checks the
 * column then shows only that value. A filter with "(Select All)" has it unticked first and ticked again after; then
 * the filter is closed, so each column starts from the whole grid. Checks all, then fails once, naming every failure. Needs "headerFilterButton" in the grid's
 * locator file.
 */
Then('verify grid header filter feature', async ({ windows, data }, table: DataTable) => {
    const current = await currentGrid(windows, data);
    const grid = await current.grid.waitUntilLoaded();
    await grid.actions().verifyFilters(headersWithValues(current, table));
});

When('I click the filter button of grid column {string}', async ({ windows, data }, header: string) => {
    const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
    await (await grid.actions().filterButton(header)).click();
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
 * Returns each header of a sorting table with its kind (number, date, time, text, natural), or undefined to work the kind
 * out from the values; and the date order, if a kind says "date MDY".
 *
 * @example
 * For the table
 *   | Header1 | Header2 | Header3 |
 *   | date    | number  |         |
 * headersWithKinds(table) returns
 *   { columns: { Header1: 'date', Header2: 'number', Header3: undefined }, dateOrder: undefined }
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

/**
 * Returns each header of a filter table with the value to filter it by, as the grid shows it.
 *
 * @throws Error if a header has no value under it
 *
 * @example
 * For the table
 *   | Header1      | Header2      |
 *   | Header1Value | Header2Value |
 * headersWithValues(current, table) returns
 *   { Header1: 'Header1Value', Header2: 'Header2Value' }
 */
function headersWithValues(current: CurrentGrid, table: DataTable): Record<string, string> {
    const [headers, values = []] = table.raw();
    const missing = headers.filter((_, i) => !(values[i] ?? '').trim());
    if (missing.length) {
        throw new Error(
            `Give a value to filter by under each header, in a second row; none under: ${missing.join(', ')}`,
        );
    }
    return Object.fromEntries(headers.map((header, i) => [header, current.shown(header, values[i].trim())]));
}

/** A | header | value | table as a grid row match, values as the grid shows them. */
function rowMatch(current: CurrentGrid, table: DataTable): RowMatch {
    return Object.fromEntries(table.raw().map(([header, value]) => [header, current.shown(header, value)]));
}
