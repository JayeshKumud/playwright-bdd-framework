import { expect, Page, test } from '@playwright/test';
import { GridLibrary } from './GridLibrary';

/**
 * A small grid in AG Grid's markup: a Select checkbox, Name and Email columns with filter buttons, and a resize
 * handle on the right edge of Name that resizes it as the mouse drags it, within its data-min and data-max, as AG
 * Grid's do with a column's minWidth and maxWidth.
 */
const AG_GRID = `
  <style>.ag-header-cell, .ag-cell { display: inline-block; width: 100px; } .ag-header-cell { position: relative; } .ag-header-cell-resize { position: absolute; right: 0; top: 0; width: 6px; height: 100%; }</style>
  <div class="ag-root-wrapper">
    <div class="ag-header">
      <div class="ag-header-cell" col-id="select"><span class="ag-header-cell-text">Select</span></div>
      <div class="ag-header-cell" col-id="name" data-min="60" data-max="250"><span class="ag-header-cell-text">Name</span>
        <button class="ag-header-cell-filter-button" onclick="this.dataset.clicked='yes'">F</button><span class="ag-header-cell-resize"></span></div>
      <div class="ag-header-cell" col-id="email"><span class="ag-header-cell-text">Email</span>
        <button class="ag-header-cell-filter-button">F</button></div>
    </div>
    <div class="ag-center-cols-container">
      <div class="ag-row" row-index="0"><div class="ag-cell" col-id="select"><input type="checkbox"></div>
        <div class="ag-cell" col-id="name">Ada Lovelace</div><div class="ag-cell" col-id="email"><a href="#ada" onclick="this.dataset.clicked='yes'">ada@example.com</a></div></div>
      <div class="ag-row" row-index="1"><div class="ag-cell" col-id="select"><input type="checkbox"></div>
        <div class="ag-cell" col-id="name">Alan Turing</div><div class="ag-cell" col-id="email"><a href="#alan">alan@example.com</a></div></div>
    </div>
  </div>
  <script>
    for (const handle of document.querySelectorAll('.ag-header-cell-resize')) {
      handle.addEventListener('mousedown', (down) => {
        down.preventDefault(); // as AG Grid: a resize selects no text
        const cell = handle.closest('.ag-header-cell');
        const start = cell.getBoundingClientRect().width;
        const min = Number(cell.dataset.min || 0), max = Number(cell.dataset.max || Infinity);
        const move = (e) => { cell.style.width = Math.min(max, Math.max(min, start + e.clientX - down.clientX)) + 'px'; };
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', () => document.removeEventListener('mousemove', move), { once: true });
      });
    }
  </script>`;

/** The same grid as a plain table, whose locator file has no resize handle and no filter button. */
const TABLE = `
  <table id="customers-table"><thead><tr><th>Name</th><th>Email</th></tr></thead>
    <tbody><tr><td>Ada Lovelace</td><td>ada@example.com</td></tr></tbody></table>`;

async function agGrid(page: Page): Promise<GridLibrary> {
    await page.setContent(AG_GRID);
    return new GridLibrary(page).waitUntilLoaded();
}

const ada = { Name: 'Ada Lovelace' };

test.describe('GridActions', () => {
    test('columns: shown, or every missing one named once', async ({ page }) => {
        const actions = (await agGrid(page)).actions();
        await actions.verifyColumnsVisible(['Name', 'Email']);
        await expect(actions.verifyColumnsVisible(['Name', 'Phone'])).rejects.toThrow(
            '1 of the 2 columns are not shown in the grid: ["Phone"]',
        );
    });

    test('resizes a column by dragging its handle, and checks the new width', async ({ page }) => {
        const actions = (await agGrid(page)).actions();
        expect(await actions.columnWidth('Name')).toBe(100);
        expect(await actions.resizeColumn('Name', 40)).toEqual({ before: 100, after: 140 });
        await expect(actions.resizeColumn('Email', 40)).rejects.toThrow(
            'The column "Email" of the grid has no resize handle: is it resizable?',
        );
    });

    test('a column with a maxWidth or minWidth stops there', async ({ page }) => {
        const actions = (await agGrid(page)).actions();
        expect(await actions.resizeColumn('Name', 200, { maxWidth: 250 })).toEqual({ before: 100, after: 250 });
        expect(await actions.verifyMaxWidth('Name', 250)).toEqual({ before: 250, after: 250 });
        expect(await actions.verifyMinWidth('Name', 60)).toEqual({ before: 250, after: 60 });
        // a wrong limit: the column stops at 60, not 80
        await page.setContent(AG_GRID);
        await expect(actions.verifyMinWidth('Name', 80)).rejects.toThrow(
            'should be 80 px wide (100 px resized by -70, kept within minWidth 80 px), but is 60 px: is the limit right?',
        );
        // without the limit, a drag past it fails: the grid stopped it
        await page.setContent(AG_GRID);
        await expect(actions.resizeColumn('Name', 200)).rejects.toThrow(
            'should be 300 px wide (100 px resized by 200), but is 250 px: a minWidth, maxWidth or flex',
        );
    });

    test("clicks a column's filter button", async ({ page }) => {
        const actions = (await agGrid(page)).actions();
        await actions.clickFilterButton('Name');
        await expect(page.locator("[col-id='name'] .ag-header-cell-filter-button")).toHaveAttribute(
            'data-clicked',
            'yes',
        );
        await expect(await actions.filterButton('Email')).toBeVisible();
    });

    test('a grid whose locator file has no filter button or resize handle says so', async ({ page }) => {
        await page.setContent(TABLE);
        const actions = (await new GridLibrary(page, 'grid.customers-table').waitUntilLoaded()).actions();
        await actions.verifyColumnsVisible(['Name', 'Email']);
        await expect(actions.filterButton('Name')).rejects.toThrow(
            'The grid locator file of the grid has no "headerFilterButton": its columns have no filter button',
        );
        await expect(actions.resizeColumn('Name', 10)).rejects.toThrow(
            'has no "headerResize": its columns cannot be resized',
        );
    });

    test('rows: values, checkboxes and clicks in the rows matching', async ({ page }) => {
        const actions = (await agGrid(page)).actions();
        await actions.verifyValues(ada, 'Email', 'ada@example.com');
        await expect(actions.verifyValues(ada, 'Email', 'alan@example.com')).rejects.toThrow(
            '"Email" in the rows of the grid matching "Name" is "Ada Lovelace" shows "ada@example.com"',
        );

        await actions.setChecked(ada, true);
        await actions.verifyChecked(ada, true);
        await actions.verifyChecked({ Name: 'Alan Turing' }, false);
        await actions.setChecked(ada, false, 'Select');
        await actions.verifyChecked(ada, false);

        await actions.clickElement(ada, 'link', 'Email');
        await expect(page.locator("a[href='#ada']")).toHaveAttribute('data-clicked', 'yes');
        await actions.clickCell({ Name: 'Alan Turing' }, 'Name');
    });
});
