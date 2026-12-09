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

/** A header cell of {@link FILTER_GRID}, with its filter button. */
const filterHeader = (header: string) =>
    `<div class="ag-header-cell" col-id="${header.toLowerCase()}"><span class="ag-header-cell-text">${header}</span>` +
    `<button class="ag-header-cell-filter-button">F</button></div>`;

/**
 * A filterable grid in AG Grid's markup: a filter button opens a popup (.ag-filter) with a checkbox for each of the
 * column's values; rows filtered out leave the page, as AG Grid's do. Escape closes the popup. Without (Select All),
 * no value is ticked at first and none ticked shows every row. With window.selectAll set first
 * ({@link SELECT_ALL_GRID}), it is AG Grid's set filter: every value ticked at first, a "(Select All)" checkbox that
 * ticks or unticks them all and is part ticked when some are, only ticked values shown, and a search box: its list
 * shows the first value only (a long list shows the values that fit) until a search narrows it. With window.broken
 * set, the Count filter does nothing.
 */
const FILTER_GRID = `
  <div class="ag-root-wrapper">
    <div class="ag-header">${['Name', 'Time', 'Count'].map(filterHeader).join('')}</div>
    <div class="ag-center-cols-container"></div>
  </div>
  <div class="ag-filter" hidden></div>
  <script>
    const rows = [
      { name: 'Ada', time: '21:01', count: '251' },
      { name: 'Alan', time: '09:15', count: '251' },
      { name: 'Grace', time: '21:01', count: '300' },
    ];
    const keys = ['name', 'time', 'count'];
    const valuesOf = (k) => [...new Set(rows.map((r) => r[k]))];
    const chosen = {};
    for (const k of keys) chosen[k] = new Set(window.selectAll ? valuesOf(k) : []);
    const render = () => {
      const shown = rows.filter((r) => keys.every((k) => (window.selectAll ? chosen[k].has(r[k]) : chosen[k].size === 0 || chosen[k].has(r[k]))));
      document.querySelector('.ag-center-cols-container').innerHTML = shown
        .map((r, i) => '<div class="ag-row" row-index="' + i + '">' +
          keys.map((k) => '<div class="ag-cell" col-id="' + k + '">' + r[k] + '</div>').join('') +
          '</div>')
        .join('');
    };
    render();
    const popup = document.querySelector('.ag-filter');
    let searched = '';
    const draw = (k) => {
      const all = valuesOf(k);
      const listed = window.selectAll ? all.filter((v) => v.includes(searched)).slice(0, searched ? undefined : 1) : all;
      const part = chosen[k].size > 0 && chosen[k].size < all.length;
      if (window.tree) {
        const state = (on) => '" aria-checked="' + on + '">';
        popup.querySelector('.list').innerHTML =
          '<div role="tree">' +
          '<div role="treeitem" data-all="yes' + state(part ? 'mixed' : chosen[k].size === all.length) + '(Select All)</div>' +
          listed.map((v) => '<div role="treeitem" data-v="' + v + state(chosen[k].has(v)) + v + '</div>').join('') +
          '</div>';
        return;
      }
      popup.querySelector('.list').innerHTML =
        (window.selectAll ? '<label><input type="checkbox" data-all="yes">(Select All)</label>' : '') +
        listed.map((v) => '<label><input type="checkbox" data-v="' + v + '">' + v + '</label>').join('');
      for (const box of popup.querySelectorAll('input')) {
        if (box.dataset.all) {
          box.checked = chosen[k].size === all.length;
          box.indeterminate = chosen[k].size > 0 && chosen[k].size < all.length;
        } else box.checked = chosen[k].has(box.dataset.v);
      }
    };
    for (const button of document.querySelectorAll('.ag-header-cell-filter-button')) {
      button.addEventListener('click', () => {
        const k = button.closest('.ag-header-cell').getAttribute('col-id');
        searched = '';
        popup.innerHTML = (window.selectAll ? '<div class="ag-mini-filter"><input placeholder="Search..."></div>' : '') +
          '<div class="list"></div>';
        const search = popup.querySelector('.ag-mini-filter input');
        if (search) search.oninput = () => { searched = search.value; draw(k); };
        draw(k);
        const set = (target, on) => {
          if (k === 'count' && window.broken) return;
          if (target.dataset.all) chosen[k] = new Set(on ? valuesOf(k) : []);
          else if (on) chosen[k].add(target.dataset.v);
          else chosen[k].delete(target.dataset.v);
          draw(k);
          render();
        };
        popup.onchange = (e) => {
          if (e.target.matches('input[type=checkbox]')) set(e.target, e.target.checked);
        };
        popup.onclick = (e) => {
          const item = e.target.closest('[role=treeitem]');
          if (item) set(item, item.getAttribute('aria-checked') !== 'true');
        };
        popup.hidden = false;
      });
    }
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') popup.hidden = true; });
  </script>`;

/** {@link FILTER_GRID} as AG Grid's set filter: every value ticked at first, and a "(Select All)" checkbox. */
const SELECT_ALL_GRID = '<script>window.selectAll = true;</script>' + FILTER_GRID;

/**
 * {@link SELECT_ALL_GRID} as a tree list filter: its values, and "(Select All)", are tree items (role treeitem) with
 * aria-checked, and no checkbox.
 */
const TREE_GRID = '<script>window.selectAll = true; window.tree = true;</script>' + FILTER_GRID;

/** A header cell of {@link SORTABLE_GRID}, unsorted. */
const sortableHeader = (header: string) =>
    `<div class="ag-header-cell" col-id="${header.toLowerCase()}" aria-sort="none">` +
    `<span class="ag-header-cell-label"><span class="ag-header-cell-text">${header}</span></span></div>`;

/**
 * A sortable grid in AG Grid's markup: a click on a header label goes none, ascending, descending, none, sets
 * aria-sort, and moves the rows by their row-index only, leaving the row elements where they are, as AG Grid does.
 */
const SORTABLE_GRID = `
  <div class="ag-root-wrapper">
    <div class="ag-header">${['Id', 'Created', 'Name', 'Code'].map(sortableHeader).join('')}</div>
    <div class="ag-center-cols-container"></div>
  </div>
  <script>
    const data = [
      { id: '10', created: '05/01/2026', name: 'grace', code: 'C3:55' },
      { id: '2', created: '31/12/2025', name: 'Ada', code: 'A1:21' },
      { id: '1,250', created: '20/01/2026', name: 'Émile', code: 'A1:3' },
      { id: '7', created: '02/03/2026', name: 'alan', code: 'C10:1' },
    ];
    const container = document.querySelector('.ag-center-cols-container');
    const rows = data.map((d, i) => {
      const row = document.createElement('div');
      row.className = 'ag-row';
      row.setAttribute('row-index', String(i));
      row.innerHTML = Object.entries(d).map(([k, v]) => '<div class="ag-cell" col-id="' + k + '">' + v + '</div>').join('');
      container.appendChild(row);
      return { row, d };
    });
    const numeric = (v) => Number(v.replace(/,/g, ''));
    const date = (v) => { const [dd, mm, yy] = v.split('/'); return yy + mm + dd; };
    const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
    const compare = {
      id: (a, b) => numeric(a) - numeric(b),
      created: (a, b) => date(a).localeCompare(date(b)),
      name: (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }),
      code: (a, b) => natural.compare(a, b),
    };
    const next = { none: 'ascending', ascending: 'descending', descending: 'none' };
    for (const cell of document.querySelectorAll('.ag-header-cell')) {
      cell.querySelector('.ag-header-cell-label').addEventListener('click', () => {
        const key = cell.getAttribute('col-id');
        const state = next[cell.getAttribute('aria-sort')];
        for (const other of document.querySelectorAll('.ag-header-cell')) other.setAttribute('aria-sort', 'none');
        cell.setAttribute('aria-sort', state);
        const order = [...rows];
        if (state !== 'none') order.sort((a, b) => (state === 'ascending' ? 1 : -1) * compare[key](a.d[key], b.d[key]));
        order.forEach((r, position) => r.row.setAttribute('row-index', String(position))); // elements stay in place
      });
    }
  </script>`;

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

    test('sorting: each kind of column, both ways, read in row-index order', async ({ page }) => {
        await page.setContent(SORTABLE_GRID);
        const grid = await new GridLibrary(page).waitUntilLoaded();
        await grid.actions().verifySorting(['Id', 'Created', 'Name', 'Code']);
        await grid.actions().sortColumn('Code', 'asc');
        // the row elements never moved: the order comes from row-index
        expect(await grid.columnValues('Code')).toEqual(['A1:3', 'A1:21', 'C3:55', 'C10:1']);
        await grid.actions().verifySorting({ Id: 'number', Created: 'date', Name: 'text', Code: 'natural' });

        // one direction: sortColumn and verifySorted
        await grid.actions().sortColumn('Code', 'desc');
        await grid.actions().verifySorted('Code', 'desc');
        expect(await grid.columnValues('Code')).toEqual(['C10:1', 'C3:55', 'A1:21', 'A1:3']);
    });

    test('sorting: a wrong kind or an unsorted column fails, naming the values', async ({ page }) => {
        await page.setContent(SORTABLE_GRID);
        const actions = (await new GridLibrary(page).waitUntilLoaded()).actions();
        await actions.sortColumn('Code', 'asc');
        // as plain text, A1:21 comes before A1:3 ("2" before "3")
        // the two values out of order, then the whole column as sorted, the two marked
        await expect(actions.verifySorted('Code', 'asc', { kind: 'text' })).rejects.toThrow(
            'the column "Code" of the grid is not sorted ascending (as texts): value 1 "A1:3" comes before "A1:21"\n' +
                'Every value shown, top to bottom:\n' +
                '  1. "A1:3"   <- out of order\n' +
                '  2. "A1:21"   <- out of order\n' +
                '  3. "C3:55"\n' +
                '  4. "C10:1"',
        );
        await expect(actions.verifySorted('Name', 'asc')).rejects.toThrow('is not sorted ascending');
        // in verifySorting, each failure keeps its list, indented
        await actions.sortColumn('Code', 'desc');
        await expect(actions.verifySorting({ Code: 'text' })).rejects.toThrow(
            /- Code ascending: [^\n]+\n {2}Every value shown, top to bottom:\n {4}1\. "A1:3"   <- out of order\n/,
        );
        await expect(actions.verifySorting({ Id: 'date' })).rejects.toThrow(
            /Sorting failed in 2 of 2 checks of the grid:\n- Id ascending: "[^"]+" is not a date\n- Id descending: /,
        );
    });

    test("clicks a column's filter button", async ({ page }) => {
        const actions = (await agGrid(page)).actions();
        await (await actions.filterButton('Name')).click();
        await expect(page.locator("[col-id='name'] .ag-header-cell-filter-button")).toHaveAttribute(
            'data-clicked',
            'yes',
        );
        await expect(await actions.filterButton('Email')).toBeVisible();
    });

    test('filters each column by a value, checks it, and clears the filter', async ({ page }) => {
        await page.setContent(FILTER_GRID);
        const grid = await new GridLibrary(page).waitUntilLoaded();
        await grid.actions().verifyFilters({ Time: '21:01', Count: '251' });
        // each filter cleared: the whole grid again, the popup closed
        expect(await grid.columnValues('Name')).toEqual(['Ada', 'Alan', 'Grace']);
        await expect(page.locator('.ag-filter')).toBeHidden();

        // a value with no checkbox, and a filter that does not filter: both named, once
        await page.evaluate(() => ((window as unknown as { broken: boolean }).broken = true));
        await expect(grid.actions().verifyFilters({ Time: '23:59', Count: '251' })).rejects.toThrow(
            /^Filtering failed in 2 of 2 columns of the grid:\n- Time = "23:59": the filter of the column "Time" of the grid has no value "23:59"; it shows: "21:01", "09:15"\n- Count = "251": the column "Count" of the grid shows other values after filtering by "251": "300" \(1 of 3 rows\)$/,
        );
        expect(await grid.columnValues('Name')).toEqual(['Ada', 'Alan', 'Grace']);
    });

    test('a filter with (Select All): unticked first, the value ticked, then all ticked again', async ({ page }) => {
        await page.setContent(SELECT_ALL_GRID);
        const grid = await new GridLibrary(page).waitUntilLoaded();
        await grid.actions().verifyFilters({ Time: '21:01', Count: '251' });
        expect(await grid.columnValues('Name')).toEqual(['Ada', 'Alan', 'Grace']);

        // part ticked when the check starts, and a value the list shows only when searched for
        await (await grid.actions().filterButton('Time')).click();
        await expect(page.getByRole('checkbox', { name: '09:15', exact: true })).toBeHidden();
        await page.getByRole('checkbox', { name: '21:01', exact: true }).click();
        await page.keyboard.press('Escape');
        expect(await grid.columnValues('Name')).toEqual(['Alan']);
        await grid.actions().verifyFilter('Time', '09:15');
        // the search box emptied, every value ticked again
        await (await grid.actions().filterButton('Time')).click();
        await expect(page.locator('.ag-mini-filter input')).toHaveValue('');
        await page.keyboard.press('Escape');
        expect(await grid.columnValues('Name')).toEqual(['Ada', 'Alan', 'Grace']);

        // a filter that does not filter: the value's rows and others still shown
        await page.evaluate(() => ((window as unknown as { broken: boolean }).broken = true));
        await expect(grid.actions().verifyFilter('Time', '23:59')).rejects.toThrow(
            'the filter of the column "Time" of the grid has no value "23:59" after searching for it; it shows: "(Select All)"',
        );
        await expect(grid.actions().verifyFilter('Count', '300')).rejects.toThrow(
            'the column "Count" of the grid shows other values after filtering by "300": "251" (2 of 3 rows)',
        );
    });

    test('a filter popup left open, or checkboxes outside "filterPopup": the open filter is still found', async ({
        page,
    }) => {
        await page.setContent(SELECT_ALL_GRID);
        const grid = await new GridLibrary(page).waitUntilLoaded();
        // an earlier popup still on screen, before the real one, with its own checkbox
        await page.evaluate(() =>
            document.body.insertAdjacentHTML(
                'afterbegin',
                '<div class="ag-filter"><label><input type="checkbox">Stale</label></div>',
            ),
        );
        await grid.actions().verifyFilters({ Time: '21:01', Count: '251' });
        expect(await grid.columnValues('Name')).toEqual(['Ada', 'Alan', 'Grace']);

        // the popup without the .ag-filter class: looked for on the whole window
        await page.evaluate(() => {
            document.querySelectorAll('.ag-filter').forEach((e) => e.classList.replace('ag-filter', 'ag-menu'));
        });
        await grid.actions().verifyFilter('Time', '09:15');
        expect(await grid.columnValues('Name')).toEqual(['Ada', 'Alan', 'Grace']);
    });

    test('a tree list filter: its values are tree items, ticked by a click', async ({ page }) => {
        await page.setContent(TREE_GRID);
        const grid = await new GridLibrary(page).waitUntilLoaded();
        await expect(page.getByRole('checkbox')).toHaveCount(0);
        await grid.actions().verifyFilters({ Time: '09:15', Count: '251' });
        expect(await grid.columnValues('Name')).toEqual(['Ada', 'Alan', 'Grace']);
        // put back: (Select All) ticked again
        await (await grid.actions().filterButton('Time')).click();
        await expect(page.getByRole('treeitem', { name: '(Select All)' })).toHaveAttribute('aria-checked', 'true');
        await page.keyboard.press('Escape');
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
