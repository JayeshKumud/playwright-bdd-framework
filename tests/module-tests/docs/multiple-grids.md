# Several grids: on several windows, and on one page

A grid is always looked up **inside one window** (one Playwright `Page`): a grid on another open window is never
mixed in. Which grid a step or a call uses is decided in one of three ways.

| Way | Use it when | In steps | In code |
|---|---|---|---|
| [1. Switch window, use the current grid](#1-switch-window-use-the-current-grid) | the scenario moves between windows, each with a grid | `When I switch to the "Price Item" window`, then any grid step | `windows.switchToWindow(Window.PRICE_ITEM)`, then `windows.current().grid()` |
| [2. A window's grid, without switching](#2-a-windows-grid-without-switching) | you know which window's grid you need | (no step: code only) | `pages.price().grid()`, `pages.home().grid()` |
| [3. One of several grids on one window](#3-one-of-several-grids-on-one-window) | one window shows two grids or more | `When I use the grid with column "Item"` / `When I use the grid in "itemsGrid"` | `price.grid('Item')`, `price.gridIn(price.itemsGrid)` |

They combine: way 1 or 2 says **which window**, way 3 says **which grid in it**.

## 1. Switch window, use the current grid

The scenario has a **current window**: the one it last opened or switched to
([`WindowNavigator`](../src/pages/shared/WindowNavigator.ts)). Every general grid step of
[`grid.steps.ts`](../src/steps/ui/grid.steps.ts) works on the grid of that window, `windows.current().grid()`,
so to work on another window's grid, switch to it first:

```gherkin
When I open the Price Item window               # Price Item is now current
Then the grid columns are shown                 # the Price grid
  | Item  |
  | Price |
When I switch to the "Home" window              # Home is now current
Then the grid column "Name" contains "COE"      # the Home grid
When I go back to the "Price Item" window       # Price Item again
When I resize the grid column "Price" by 20 pixels
```

### Several windows open, each with a grid

With three windows open, the grid steps still use one grid: the current window's. Switch back before the steps
for another window's grid:

```gherkin
When I open the Price Item window               # Price Item is now current
And I open the Item window                      # Item Window is now current
Then the grid column "Item" contains "Item A"   # the Item Window grid

When I switch to the "Price Item" window        # Price Item is current again
Then the grid columns are shown                 # the Price grid, not the Item Window grid
  | Item  |
  | Price |
When I check the grid rows matching             # in the Price grid
  | Item | Item A |
Then the grid rows matching are checked
  | Item | Item A |
```

Why the steps cannot use another window's grid by mistake:

- **Each window is its own browser page**, and a grid is looked up only in the current one. The Item Window grid is
  not even visible to `windows.current().grid()` while Price Item is current.
- **Every step that opens a window makes it current**: `I open the Price Item window`, `I open the Item window`,
  `I switch to the "..." window`. Opening a window that is already open switches to it instead of opening it again.
- `I switch to the "..." window` and `I go back to the "..." window` are the same step: use the one that reads
  better. The name is the window's name in `Window.ts`; a wrong one fails with the list of known names.
- A grid picked on a window with [way 3](#3-one-of-several-grids-on-one-window) is still picked when you come back
  to it.

**Rule of thumb:** the last "open" or "switch" line above a grid step says which window's grid it uses. Before
grid steps for another window, write `When I switch to the "<window>" window`.

The windows are named in [`Window.ts`](../src/pages/Window.ts): `Home`, `Price Item`, `Item Window`,
`Unique Window`. In code:

```ts
await windows.switchToWindow(Window.PRICE_ITEM);
const grid = await windows.current().grid().waitUntilLoaded();              // the Price grid

const price = await windows.switchToWindow<PricePage>(Window.PRICE_ITEM);   // or keep the page object
await price.verifyGridHeadersShown();
await (await price.grid().waitUntilLoaded()).actions().setChecked({ Item: 'Item A' }, true);
```

In your own steps or page objects, `pages.price().grid()` always means the Price window's grid, whichever window is
current ([way 2](#2-a-windows-grid-without-switching)). A switch also makes the feature steps that follow use it.

`windows.current()` is the current window's page object (a `PricePage` on the Price window), so
`windows.current().grid()` also follows a grid picked on that window with way 3.

**A window opened by its URL or by a click of your own** works the same once the navigator knows it. Open it with
`windows.open`: it becomes current with its own page object (a `PricePage`), and dropdown navigation, tile clicks
and `switchToWindow` then work from it:

```ts
await windows.open(() => page.goto(priceUrl), 'Price Item');   // windows.current() is a PricePage
await windows.switchToWindow(Window.ITEM_WINDOW);               // from the Price window's dropdown
await windows.switchToWindow(Window.PRICE_ITEM);                // the same Price window, no click
```

Which URLs need this, and which call to use when:
[Windows opened by URL or by your own click](page-objects.md#windows-opened-by-url-or-by-your-own-click).

## 2. A window's grid, without switching

The `pages` fixture ([`Pages.ts`](../src/pages/Pages.ts)) gives the page object of any open window, and every page
object has `grid()`. Use it in a step or a page object when you know which window you mean:

```ts
When('the Price grid shows all its headers', async ({ pages }) => {
    await pages.price().verifyGridHeadersShown();                                   // the Price window's grid
});

await (await pages.price().grid().waitUntilLoaded()).actions().verifyColumnsVisible(PricePage.GRID_HEADERS);
await (await pages.home().grid().waitUntilLoaded()).columnValues('Name');      // the Home window's grid
```

This does **not** change the current window: the general grid steps that follow still work on the window that was
current. Mixing the two ways is fine; just know that `pages.price()` always means the Price window and
`windows.current()` means whichever window the scenario is on.

| | `windows.current().grid()` | `pages.price().grid()` |
|---|---|---|
| Which window | the current one (last opened or switched to) | always the Price window |
| Changes the current window | no | no |
| Used by | the general grid steps | the Price steps, `PricePage` methods, your own steps |

## 3. One of several grids on one window

The rest of this page. In short: on a window with two grids, pick one by a column only it has
(`I use the grid with column "Item"`, `price.grid('Item')`) or by the element it is in
(`I use the grid in "itemsGrid"`, `price.gridIn(price.itemsGrid)`). The choice belongs to that window: other
windows keep theirs, so after switching back (way 1) the window's grid is still the one picked there.

---

Some windows of the real application show two AG Grids at once, both visible and side by side or one above the
other. The grid steps and [`GridLibrary`](../src/ui/GridLibrary.ts) work on **one grid at a time**, and on such
a window you say which one: by a column that only that grid has, or, when the grids show the same columns, by the
element the grid is in.

```gherkin
When I open the Price Item window
And I use the grid with column "Item"        # the grid that has an Item column
Then the Price grid is loaded
When I check the Price grid rows matching
  | Item | Item A |
And I use the grid with column "Owner"      # now the other grid
Then in the Price grid rows matching, "Status" is "Open"
  | Owner | Ada |
```

## Why a grid has to be picked

Every lookup of `GridLibrary` (the header, column keys, rows, cells, values and the waits) searches inside one
grid element, its **root** (`root` in the grid's locator file; AG Grid's `.ag-root-wrapper` in
[`locators/grid.ag-grid.json`](../src/pages/locators/grid.ag-grid.json)). AG Grid puts the header, the rows and the
loading overlay inside that element, so one locator file works for every AG Grid.

With two grids, `.ag-root-wrapper` finds two elements, and rows are found by their `row-index`: both grids have a
row 0, so a page-wide lookup would mix the rows of the two grids without any error. A lookup can only reach the
picked grid.

| Window has | `price.grid()` is |
|---|---|
| one grid | that grid; nothing to pick, and nothing changes for these windows |
| several grids, one picked | the picked grid |
| several grids, none picked | an error at `waitUntilLoaded()` that says to pick one |

## In feature files

| Step | Does |
|---|---|
| `When I use the grid with column "Item"` | picks the current window's AG Grid that has a column with that header, and waits until it has loaded |
| `When I use the grid in "itemsGrid"` | picks the grid in an element of the window: `itemsGrid` is a locator property of the current window's page object ([below](#grids-with-the-same-columns-pick-by-container)); waits until it has loaded |
| `When I use the only grid` | goes back to the window's single grid (clears a column or a container choice) |

All are in [`grid.steps.ts`](../src/steps/ui/grid.steps.ts). After `I use the grid with column` or `I use the grid in`, every
`GridLibrary` created for **that window** is the picked grid:

- the Price grid steps ([`price.steps.ts`](../src/steps/ui/price.steps.ts)): `the Price grid is loaded`, `I check
  the Price grid rows matching`, `the Price grid rows matching have ... in column ...`, ...
- the `PricePage` methods those steps call (`elementsInCell`, `verifySelectionShown`, `checkboxesWithPriceDiv`,
  ...), because they use `this.grid()`.

No step text changes: the steps you already have keep working, on the grid you picked.

The general grid steps (`the grid is loaded`, `the grid column ... contains ...`, `I check the grid rows matching`,
`the grid columns are shown`, ...) work on the grid of the current window (`windows.current().grid()`, see
[way 1](#1-switch-window-use-the-current-grid)), so they follow the choice made on that window. `I use the grid
with column` checks the grid with the AG Grid locator file, so use it on AG Grid windows such as Price Item.

### How long a choice lasts

The choice belongs to **the window** (the Playwright `Page`) it was made on:

- It stays until you pick another grid (by column or by container: the newer choice replaces the other), or
  `I use the only grid`, on that window.
- Other windows keep their own choice, so after `I go back to the "Price Item" window` the Price window's grid
  is the one picked there earlier.
- When a window's page is replaced in place (opening Unique Window from Price Item loads it into the same
  browser window), the choice is dropped: it was for the old page's grid.
- It ends with the scenario: each scenario has its own windows, and the choice is kept in a `WeakMap` keyed by
  the window. Parallel workers are separate processes and never share one.

### Choosing the column

Pick a column that **only that grid** has, and write its header exactly as shown (case and spaces count):

| Grids | Item grid's columns | Owner grid's columns | Pick with |
|---|---|---|---|
| Item and Owner | Item, Status, Price | Owner, Status | `"Item"` or `"Price"` for the first, `"Owner"` for the second; **not** `"Status"` |

`I use the grid with column` waits for the grid at once, so a wrong choice fails at that step, not later:

| Message | Means | Fix |
|---|---|---|
| `2 grids have a "Status" column on <url>: pick the grid by a column only it has, or by its container ...` | both grids have that column | pick a column only one of them has, or [pick by container](#grids-with-the-same-columns-pick-by-container) |
| `the grid with the column "Items" is shown` (expect timeout) | no grid has that column (yet) | check the header text; open the tab or panel that shows the grid first |
| `2 grids on <url>: pick one by a column only it has, with the step 'I use the grid with column "Item"' or price.grid('Item')` | a grid step ran on a window with two grids, and none was picked | add `I use the grid with column "..."` or `I use the grid in "..."` before it |

## In code

```ts
const price = pages.price();
const grid = price.grid();                                // the only grid, or the one picked for the window
const items = price.grid('Item');                   // the grid with an Item column, whatever was picked
const inPanel = price.gridIn(price.page.locator('#items'));   // the grid in the #items element
new GridLibrary(page, undefined, 'Item');              // the same, without a page object (AG Grid locators)
new GridLibrary(page, undefined, { container: page.locator('#items'), name: '#items' }); // a container
new GridLibrary(page, 'grid.items-table', 'Name');   // another locator file, picked by a column
```

Every function of a `GridLibrary` stays inside its grid:

```ts
const items = await price.grid('Item').waitUntilLoaded();
await items.contains('Item', 'Item A');                     // waits for the value
const rows = await items.rows({ Item: 'Item A' });          // rows of this grid only
await items.values({ Item: 'Item A' }, 'Status');
for (const box of await (await items.elements({ Item: 'Item A' }, 'checkbox')).all()) await box.check();
await (await items.cellIn(rows, 'Price')).locator('span.something').count();
```

`grid('Item')` always gives the grid with that column, `gridIn(price.itemsGrid)` the grid in that element;
`grid()` follows the choice of the window. A step of
your own that uses `price.grid()` therefore follows `I use the grid with column` without any extra code:

```ts
When('I tick the {string} rows', async ({ pages }, item: string) => {
  const price = pages.price();
  const grid = await price.grid().waitUntilLoaded();                 // the picked grid
  for (const box of await (await grid.elements({ Item: item }, 'checkbox')).all()) await box.check();
});
```

### The grid element: `root()`

For anything `GridLibrary` has no function for, `root()` is the grid element itself, as a `Locator`. Searches from
it stay inside that grid:

```ts
const itemsGrid = (await price.grid('Item').waitUntilLoaded()).root();
await itemsGrid.locator("button:has-text('Export')").click();     // that grid's Export button only
```

Call `waitUntilLoaded()` first when the grid may still be loading: `root()` does not wait. On a window with two
grids and nothing picked, `price.grid().root()` finds both, so pick one first.

### Picking a grid from code

The step stores the choice for the window; code can do the same:

```ts
import { chosenGridColumn, chosenGridContainer, useGrid, useGridIn } from '../../ui/GridLibrary';

const window = windows.current().window();
useGrid(window, 'Item');               // like I use the grid with column "Item"
useGridIn(window, 'itemsGrid', price.itemsGrid); // like I use the grid in "itemsGrid" (name, locator)
useGrid(window, undefined);               // like I use the only grid (clears both kinds)
chosenGridColumn(window);                 // the column picked for a window, or undefined
chosenGridContainer(window);              // the container name picked for a window, or undefined
```

Prefer `price.grid('Item')` or `price.gridIn(...)` in code: it says which grid it uses where it is used.

## Grids with the same columns: pick by container

When both grids show exactly the same columns, no column tells them apart. Pick the grid by the element it is in
instead. In code, pass that element's locator to `gridIn`. The step "I use the grid in ..." takes the name of a
locator property, so for a feature add the element to the current page object:

```ts
// PricePage
readonly itemsGrid = this.page.locator('#items'); // the panel around the Items grid
```

Then pick it:

```gherkin
When I use the grid in "itemsGrid"
Then the Price grid is loaded
```

```ts
const items = await price.gridIn(price.itemsGrid, 'items grid').waitUntilLoaded();
```

The locator can point at the element **around** the grid (a panel, a tab, a `div` with an id: `#items`) or at
the **grid element itself** (`#items .ag-root-wrapper`); either way the grid is the one in it.

The step looks the name up on the current page object, `windows.current().locatorNamed(name)`: it must be a
locator property (`readonly itemsGrid = this.page.locator(...)`), not a method.

| Message | Means | Fix |
|---|---|---|
| `PricePage has no locator "itemGrid": add ... or use one of: ...` | the page object has no locator property with that name | check the spelling against the list, or add the property |
| `the grid in "itemsGrid" is shown` (expect timeout) | the element has no grid in it (yet), or the locator finds nothing | check the selector; open the tab or panel that shows the grid first |
| `2 grids in "itemsGrid" on <url>: make its locator match the element around one grid only` | the element holds both grids, or the locator finds several elements | make the selector narrower |

`I use the grid in` checks the grid before keeping the choice, so a wrong name or container fails at that step and
leaves the earlier choice as it was.

## Locator files: selectors relative to the root

Every selector of a grid locator file except `root` is searched **inside the root**, so write them relative to it.
Playwright does not count the root itself when it searches inside it, so a selector that repeats the root's id
finds nothing:

| Key | Right | Wrong |
|---|---|---|
| `root` | `#items-table` | |
| `header` | `thead` | `#items-table thead` |
| `row` | `tbody tr.item-row` | `#items-table tbody tr.item-row` |

[`grid.ag-grid.json`](../src/pages/locators/grid.ag-grid.json) and
`grid.items-table.json` are written this way.

## Limits

- **Grids with the same columns and no element of their own.** Picking by container needs an element that holds
  one grid only. If the app renders both grids in the same parent without ids or classes that tell them apart, a
  positional selector (`#panel > div:nth-child(2)`) works but breaks when the layout changes.
- **Nested grids.** AG Grid's master/detail rows put a grid inside a row of another. The outer grid's lookups would
  also find the inner grid's rows. The windows this was built for have side-by-side grids, not nested ones.
- **Hidden grids.** A grid in a closed tab or panel still counts: it has its columns and its root. If one of the
  two is hidden, pick the visible one by its column as usual.

## Checked how

There is no unit-test suite in this project (every test is a Cucumber feature). The behaviour was checked with a
temporary Playwright spec on a page with two visible AG-Grid-like grids that both have a row 0 (`page.setContent`,
no application needed):

- `grid()` fails clearly when the page has two grids;
- each grid is found by its own column and returns only its own values;
- rows, cells, checkboxes and `root()` never reach the other grid;
- a column both grids have fails clearly;
- a page object's `grid()` follows the grid picked for its window, and "only grid" again fails clearly;
- the plain items table still works with its relative selectors.

Picking by container and matching by shown text were checked the same way (6 passed, spec removed):

- two grids with the **same** columns, each found by its container, whether the locator is the element around it
  or the grid element itself;
- a column cannot pick them, and the message points to picking by container;
- a container with both grids and a container without a grid fail clearly;
- a container picked for the window is what `new GridLibrary(page)` uses; a column choice replaces it and the other
  way round; "only grid" clears it;
- cells match by the text they show (`innerText`: a hidden span is left out, `text-transform` applied), and inputs,
  textareas and dropdowns by their value; a checkbox next to a label is ignored.
