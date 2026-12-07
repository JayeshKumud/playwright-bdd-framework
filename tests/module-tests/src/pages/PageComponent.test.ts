import { expect, test } from '@playwright/test';
import { chosenGrid, useGridIn } from '../ui/GridLibrary';
import { PageComponent } from './PageComponent';

class TwoGridsPage extends PageComponent {
    readonly ordersGrid = this.page.locator('#orders');
    readonly itemsGrid = this.page.locator('#items');
    readonly title = 'not a locator';
}

const grid = (id: string, header: string, cell: string) =>
    `<div id="${id}"><div class="ag-root-wrapper"><div class="ag-header">` +
    `<div class="ag-header-cell" col-id="c"><span class="ag-header-cell-text">${header}</span></div></div>` +
    `<div class="ag-center-cols-container"><div class="ag-row" row-index="0"><div class="ag-cell" col-id="c">${cell}</div></div></div>` +
    `</div></div>`;

test.describe('PageComponent', () => {
    test('locatorNamed gives a locator property, or lists them when there is none', async ({ page }) => {
        const twoGrids = new TwoGridsPage(page);
        expect(twoGrids.locatorNamed('ordersGrid')).toBe(twoGrids.ordersGrid);
        expect(() => twoGrids.locatorNamed('title')).toThrow('use one of: ordersGrid, itemsGrid');
        expect(() => twoGrids.locatorNamed('missing')).toThrow('TwoGridsPage has no locator "missing"');
    });

    test('a grid picked by its container stays picked for the window', async ({ page }) => {
        await page.setContent(grid('orders', 'Order', 'O-1') + grid('items', 'Item', 'I-1'));
        const twoGrids = new TwoGridsPage(page);
        // what the step "I use the grid in" does
        await twoGrids.gridIn(twoGrids.locatorNamed('itemsGrid'), 'itemsGrid').waitUntilLoaded();
        useGridIn(page, 'itemsGrid', twoGrids.itemsGrid);
        await expect(twoGrids.grid().root()).toContainText('I-1');
        expect(chosenGrid(page)).toMatchObject({ name: 'itemsGrid' });
    });
});
