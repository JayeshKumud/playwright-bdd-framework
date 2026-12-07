import { Locator } from '@playwright/test';
import { DataTable } from 'playwright-bdd';
import { scenarioName } from '../../core/keys';
import { ScenarioState } from '../../core/ScenarioState';
import { AG_GRID_LOCATORS, GridLibrary, RowMatch, sameValue, useGrid, useGridIn } from '../../ui/GridLibrary';
import { PageElements } from '../../ui/PageElements';
import { WindowNavigator } from '../../pages/shared/WindowNavigator';
import { expect, Then, When } from '../../fixtures/test';

// Steps for the current page's data grid (GridLibrary). Columns are named by header text; numbers compare by value
// (70 is 70.00). A page whose table is not an AG Grid overrides grid(); its uniqueColumns get the scenario's suffix.
//
//   Then the grid is loaded
//   Then the grid column "Name" contains "Ada Lovelace"
//   Then the grid columns are shown
//     | Name  |
//     | Email |
//   When I resize the grid column "Name" by 20 pixels
//   When I click the filter button of grid column "Name"
//
// Rows are found by a | header | value | table after "matching"; every matching row is used, a click uses the first:
//
//   Then in the grid rows matching, "Status" is "inactive"
//     | Name | Alan Turing |
//   When I check the grid rows matching
//   When I click the "link" in column "Email" of the grid rows matching
//
// Element types: checkbox, radio, button, link, input, dropdown, image, or a CSS selector.
//
// On a window with several grids, pick one first:
//
//   When I use the grid with column "Status"
//   When I use the grid in "ordersGrid"
//   When I use the only grid

const CHECKBOX = 'checkbox';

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
    await grid.verifyColumnsVisible(table.raw().map(([header]) => header));
});

// Resizes a column by that many pixels (negative narrows) and checks the new width. AG Grid only.
When('I resize the grid column {string} by {int} pixels', async ({ windows, data }, header: string, by: number) => {
    const grid = await (await currentGrid(windows, data)).grid.waitUntilLoaded();
    await grid.resizeColumn(header, by);
});

// A column's header filter button. AG Grid only, on columns with a filter.
Then('the filter button of grid column {string} is shown', async ({ windows, data }, header: string) => {
    const button = await filterButton(await currentGrid(windows, data), header);
    await expect(button, `the filter button of grid column "${header}" is shown`).toBeVisible();
});

When('I click the filter button of grid column {string}', async ({ windows, data }, header: string) => {
    const button = await filterButton(await currentGrid(windows, data), header);
    await expect(button, `the filter button of grid column "${header}" is shown`).toBeVisible();
    await button.click();
});

Then(
    'in the grid rows matching, {string} is {string}',
    async ({ windows, data }, targetHeader: string, expected: string, table: DataTable) => {
        const current = await currentGrid(windows, data);
        const grid = await current.grid.waitUntilLoaded();
        const match = rowMatch(current, table);
        const values = await grid.values(match, targetHeader);
        expect(values.length, `a "${targetHeader}" cell in the grid rows matching ${describe(match)}`).toBeGreaterThan(
            0,
        );
        const want = current.shown(targetHeader, expected);
        for (const actual of values) {
            expect(
                sameValue(actual, want),
                `"${targetHeader}" in the grid rows matching ${describe(match)} shows "${actual}", expected "${want}"`,
            ).toBe(true);
        }
    },
);

When('I check the grid rows matching', async ({ windows, data }, table: DataTable) => {
    await setCheckboxes(await currentGrid(windows, data), table, true);
});

When('I uncheck the grid rows matching', async ({ windows, data }, table: DataTable) => {
    await setCheckboxes(await currentGrid(windows, data), table, false);
});

When(
    'I check {string} in the grid rows matching',
    async ({ windows, data }, checkboxHeader: string, table: DataTable) => {
        await setCheckboxes(await currentGrid(windows, data), table, true, checkboxHeader);
    },
);

Then('the grid rows matching are checked', async ({ windows, data }, table: DataTable) => {
    await expectCheckboxes(await currentGrid(windows, data), table, true);
});

Then('the grid rows matching are not checked', async ({ windows, data }, table: DataTable) => {
    await expectCheckboxes(await currentGrid(windows, data), table, false);
});

When(
    'I click {string} in the grid rows matching',
    async ({ windows, data }, targetHeader: string, table: DataTable) => {
        const current = await currentGrid(windows, data);
        const grid = await current.grid.waitUntilLoaded();
        await (await grid.cells(rowMatch(current, table), targetHeader)).first().click();
    },
);

When(
    'I click the {string} in the grid rows matching',
    async ({ windows, data }, elementType: string, table: DataTable) => {
        const current = await currentGrid(windows, data);
        const match = rowMatch(current, table);
        const found = await (await current.grid.waitUntilLoaded()).elements(match, elementType);
        await expect(found.first(), `a ${elementType} in the grid rows matching ${describe(match)}`).toBeVisible();
        await found.first().click();
    },
);

When(
    'I click the {string} in column {string} of the grid rows matching',
    async ({ windows, data }, elementType: string, targetHeader: string, table: DataTable) => {
        const current = await currentGrid(windows, data);
        const match = rowMatch(current, table);
        const found = await (await current.grid.waitUntilLoaded()).elements(match, elementType, targetHeader);
        await expect(
            found.first(),
            `a ${elementType} in column "${targetHeader}" of the grid rows matching ${describe(match)}`,
        ).toBeVisible();
        await found.first().click();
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

/** Checks or unchecks the matching rows' checkboxes, and verifies them. */
async function setCheckboxes(current: CurrentGrid, table: DataTable, checked: boolean, header?: string): Promise<void> {
    const match = rowMatch(current, table);
    const grid = await current.grid.waitUntilLoaded();
    const found =
        header === undefined ? await grid.elements(match, CHECKBOX) : await grid.elements(match, CHECKBOX, header);
    const checkboxes = await found.all();
    const what = `${header ? `"${header}" ` : ''}checkbox in the grid rows matching ${describe(match)}`;
    expect(checkboxes.length, `a ${what}`).toBeGreaterThan(0);
    for (const checkbox of checkboxes) {
        await checkbox.setChecked(checked);
        await expect(checkbox, `${what} is ${checked ? 'checked' : 'unchecked'}`).toBeChecked({ checked });
    }
}

/** Verifies the matching rows' checkboxes are checked, or not. */
async function expectCheckboxes(current: CurrentGrid, table: DataTable, checked: boolean): Promise<void> {
    const match = rowMatch(current, table);
    const grid = await current.grid.waitUntilLoaded();
    const checkboxes = await (await grid.elements(match, CHECKBOX)).all();
    expect(checkboxes.length, `a checkbox in the grid rows matching ${describe(match)}`).toBeGreaterThan(0);
    for (const checkbox of checkboxes) {
        await expect(
            checkbox,
            `checkbox in the grid rows matching ${describe(match)} is ${checked ? '' : 'not '}checked`,
        ).toBeChecked({ checked });
    }
}

/** A column's header filter button in the current grid, scrolled into view and hovered. */
async function filterButton(current: CurrentGrid, header: string): Promise<Locator> {
    const grid = await current.grid.waitUntilLoaded();
    const agGrid = new PageElements(grid.root().page(), AG_GRID_LOCATORS, { heal: false, name: 'grid' });
    const headerCell = grid
        .root()
        .locator(agGrid.selector('headerCell', { HEADER: header }))
        .first();
    await expect(headerCell, `the column "${header}" of the grid is shown`).toBeAttached();
    await headerCell.scrollIntoViewIfNeeded();
    await headerCell.hover();
    return headerCell.locator(agGrid.selector('headerFilterButton'));
}

/** A | header | value | table as a grid row match, values as the grid shows them. */
function rowMatch(current: CurrentGrid, table: DataTable): RowMatch {
    return Object.fromEntries(table.raw().map(([header, value]) => [header, current.shown(header, value)]));
}

/** `"Name" is "COE" and "Role" is "Admin"`, for messages. */
function describe(match: RowMatch): string {
    return Object.entries(match)
        .map(([header, value]) => `"${header}" is "${value}"`)
        .join(' and ');
}
