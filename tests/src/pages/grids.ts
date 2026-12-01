import { CustomersPage } from './CustomersPage';
import { LocatorFile } from './PageElements';
import tableLocators from './locators/grid.customers-table.json';

/**
 * The grid of each page that is not an AG Grid, by the page's browser title. The grid steps (steps/ui/grid.steps.ts)
 * work on the grid of the window the scenario is on: a page listed here uses its locator file, any other page the
 * AG Grid locators (locators/grid.ag-grid.json). A new page with its own kind of table is one line here, with no
 * change to the steps:
 *
 *   [OrdersPage.TITLE]: { locators: ordersTableLocators },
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

export const gridsByTitle: Readonly<Record<string, PageGrid>> = {
    [CustomersPage.TITLE]: { locators: tableLocators, uniqueColumns: ['Name'] },
};
