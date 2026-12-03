import { CustomersPage } from '../sample/CustomersPage';
import { LocatorFile } from '../core/PageElements';
import tableLocators from '../locators/grid.customers-table.json';

/**
 * The grid of a page that is not an AG Grid. The grid steps (steps/ui/grid.steps.ts) work on the grid of the window
 * the scenario is on: a page listed in {@link gridsByTitle} uses its locator file, any other page the AG Grid
 * locators (locators/grid.ag-grid.json).
 *
 * `uniqueColumns`: columns whose values the features write without the scenario's unique suffix, because the
 * scenario made them unique when it created the data ("Ada Lovelace" is shown as "Ada Lovelace 3f9c2a1b").
 */
export interface PageGrid {
    /** The grid locator file (see locators/grid.customers-table.json for the keys). */
    locators: LocatorFile;
    /** Columns that show names made unique for the scenario (scenarioName). */
    uniqueColumns?: readonly string[];
}

/**
 * The pages that are not an AG Grid, by their browser title. A new page with its own kind of table is one line
 * here, with no change to the steps.
 *
 * @example
 * [OrdersPage.TITLE]: { locators: ordersTableLocators },
 */
export const gridsByTitle: Readonly<Record<string, PageGrid>> = {
    [CustomersPage.TITLE]: { locators: tableLocators, uniqueColumns: ['Name'] },
};
