import { DataTable } from 'playwright-bdd';
import { scenarioName } from '../../core/keys';
import { ScenarioState } from '../../core/ScenarioState';
import { GridLibrary, RowMatch, sameValue, useGrid, useGridIn } from '../../pages/grid/GridLibrary';
import { gridsByTitle } from '../../pages/grid/grids';
import { PageElements } from '../../pages/core/PageElements';
import { allWindows } from '../../pages/windows/Window';
import { WindowNavigator } from '../../pages/windows/WindowNavigator';
import { expect, Then, When } from '../../fixtures/test';

// Steps for the data grid (GridLibrary), the same as agentic-qa-java's GridSteps. They work on the grid of the window
// the scenario is on, so the same steps serve the home page, the Price Booking window, the Customer window and the
// sample app's customers page. Columns are named by their header text; values as shown (numbers by value: 70 is
// 70.00). Which locator file a page's grid uses, and which columns show names made unique per scenario ("Ada
// Lovelace" becomes "Ada Lovelace 3f9c2a1b"), is in pages/grid/grids.ts: a new kind of table needs no change here.
//
//   Then the grid is loaded
//   Then the grid column "Name" contains "Ada Lovelace"
//   Then the grid column "Name" does not contain "Nobody"
//   Then the grid column "Name" shows
//     | Ada Lovelace |
//     | Alan Turing  |
//
// A row is found by one or more columns: the step ends in "matching" and the columns and values follow as a
// two-column table (header | value). Every row that shows all of them is used: check, uncheck and the checks work
// on each of those rows, a click clicks the first:
//
//   Then in the grid rows matching, "Status" is "inactive"
//     | Name  | Alan Turing |
//     | Email | alan@x.org  |
//   When I check the grid rows matching
//   When I uncheck the grid rows matching
//   When I check "Select" in the grid rows matching
//   Then the grid rows matching are checked
//   Then the grid rows matching are not checked
//   When I click "Email" in the grid rows matching
//   When I click the "button" in the grid rows matching
//   When I click the "link" in column "Customer" of the grid rows matching
//
// The element type is checkbox, radio, button, link, input, dropdown or image, or a CSS selector such as
// "[data-testid='edit']".
//
// On a window with several grids, pick one first by a column only it has; every later grid step on that window
// (these and the Price grid steps) then works on it, until another is picked. The same as agentic-qa-java:
//
//   When I use the grid with column "Booking"
//   When I use the only grid
//
// Grids that show the same columns are picked by the element they are in, a locator of the current window's locator
// file (locators/price.json for the Price window, the `locators` of its entry in Window.ts):
//
//   When I use the grid in "bookingsGrid"

const CHECKBOX = 'checkbox';

// Picks the current window's grid with this column (an AG Grid), and waits until it has loaded, so a column no grid
// or several grids have fails here. The choice belongs to the window; other windows keep theirs.
When('I use the grid with column {string}', async ({ windows }, column: string) => {
    useGrid(windows.current, column);
    await new GridLibrary(windows.current).waitUntilLoaded();
});

// Picks the current window's grid that is in an element of its page (a locator of the window's locator file), for
// grids no column tells apart, and waits until it has loaded: an unknown name, an empty container or one with
// several grids fails here, before the choice is kept.
When('I use the grid in {string}', async ({ windows }, containerName: string) => {
    const window = windows.current;
    const title = await window.title();
    const appWindow = allWindows.find((w) => w.text === title && w.locators);
    if (!appWindow?.locators) {
        throw new Error(
            `No locator file is known for the window "${title}": add \`locators\` to its entry in src/pages/windows/Window.ts ` +
                `(windows with one: ${JSON.stringify(allWindows.filter((w) => w.locators).map((w) => w.text))})`,
        );
    }
    const selector = new PageElements(window, appWindow.locators, appWindow.locatorsFile).selector(containerName);
    await new GridLibrary(window, undefined, {
        container: window.locator(selector),
        name: containerName,
    }).waitUntilLoaded();
    useGridIn(window, containerName, selector);
});

When('I use the only grid', async ({ windows }) => {
    useGrid(windows.current, undefined);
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

/**
 * The grid of the window the scenario is on, the same as agentic-qa-java's GridSteps: the grid locator file of its
 * page in pages/grid/grids.ts (by the page title), else AG Grid's. In the columns that page lists as `uniqueColumns`, a
 * value from the feature gets the scenario's unique suffix ("Ada Lovelace" -> "Ada Lovelace 3f9c2a1b"); other
 * values are used as written. A grid picked with "I use the grid with column ..." / "I use the grid in ..." is used
 * on that window.
 */
async function currentGrid(windows: WindowNavigator, data: ScenarioState): Promise<CurrentGrid> {
    const window = windows.current;
    const known = gridsByTitle[await window.title()];
    const unique = new Set(known?.uniqueColumns ?? []);
    return {
        grid: new GridLibrary(window, known?.locators),
        shown: (header, value) => (unique.has(header) ? scenarioName(data, value) : value),
    };
}

/** Checks or unchecks the checkboxes of the matching rows (in a column, or anywhere in the row), and verifies them. */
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

/** Verifies that the checkboxes of the matching rows are checked, or not. */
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
