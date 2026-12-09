# Page objects, windows and grids

Steps never use selectors. They call **page objects** (`ItemsPage`, `PricePage`, ...), which find their elements
with Playwright's own methods on a self-healing page (`this.page.getByRole(...)`, [locators.md](locators.md)), or
look them up by name in a [locator file](locators.md). Steps get them from the `pages` fixture
([`Pages`](../src/pages/Pages.ts)): every step of a scenario gets the same instance and a new scenario gets a new one.

```ts
When('I search the items page for that item', async ({ pages, data }) => {
  await pages.items().open();
  await pages.items().search(data.get(Keys.ITEM).name);
});
```

## Where the files are

`src/pages/` holds the application's page objects, one folder per module, and the three lists you edit when you
add something. The framework parts that know nothing of the application are in `src/ui/`.

| Where | What | Files |
|---|---|---|
| `src/ui/` | the framework's building blocks, for any page | `GridLibrary` (finds and reads data grids), `GridActions` (acts on them) and `PageElements`, which reads its locator files |
| `src/pages/` | what every page object is, and the lists: a new page or window is added here | `PageComponent` (what every page has), `PageComponentFactory` (creates them), `Pages` (every page object: the `pages` fixture), `Window` (every window and its page object) |
| `src/pages/shared/` | what the application's windows share | `SharedElements` (dropdown, help), `CommonActions` (help, shortcuts, log out), `WindowNavigator` (switching between windows), `GenericPage` (a window with no page object of its own) |
| `src/pages/fe-module/` | FE_MODULE (kt-1): the home page and the windows opened from it | `HomePage`, `PricePage`, `UniquePage` |
| `src/pages/klm/`, `src/pages/gsn/` | the KLM and GSN GUIs (FE_KLM, FE_GSN) | `KlmPage`, `GsnPage` |
| `src/pages/module01/`, `src/pages/module02/` | dev-z's front-end modules (FE_MODULE01, FE_MODULE02) | `Module01Page`, `Module02Page`, and the module's next pages |
| `src/pages/sample/` | the sample app | `CustomersPage` |
| `src/pages/locators/` | the grid locator files (page objects keep their locators in the class) | `grid.ag-grid.json`, `grid.customers-table.json` |

## A page object

A page object **extends [`PageComponent`](../src/pages/PageComponent.ts)** and finds its elements with
Playwright's own methods on `this.page`: every `getBy*()` and
`locator()` on it, and everything chained on them, heals itself ([locators.md](locators.md#locators-in-page-objects),
[healing.md](healing.md)). Elements that may legitimately be missing go on `this.plainPage`, which never heals.
[`HomePage`](../src/pages/fe-module/HomePage.ts), [`PricePage`](../src/pages/fe-module/PricePage.ts),
[`UniquePage`](../src/pages/fe-module/UniquePage.ts) and [`SharedElements`](../src/pages/shared/SharedElements.ts)
are written this way, with one locator call each, two at most. `UniquePage` starts with an example property for
almost every locator method and chain, for reference:

```ts
export class HomePage extends PageComponent {
  static readonly TITLE = 'Open Platform';

  readonly roleTitle = this.page.getByTestId('change-role');
  readonly saveLayoutButton = this.page.getByText('Save Layout');
  readonly layoutSavedBanner = this.plainPage.getByText('Layout saved');   // comes and goes: never healed

  roleLogin(role: string): Locator {                                      // a value instead of a placeholder
    return this.page.locator(`button.button-large.role_login_${role}`);
  }
}
```

Everything every page has comes from `PageComponent`, so it is there on any page, including the current one
(`windows.current()`):

| From `PageComponent` | Does |
|---|---|
| `page` | the window, whose locators heal themselves; its other methods (`goto`, `waitForLoadState` ...) are the window's |
| `plainPage` | the same window with plain locators that never heal |
| `getTitle()` | the browser page's title |
| `window()` | the Playwright `Page` the page object works on (the plain one) |
| `locatorNamed(name)` | a locator property by its name, for steps that name an element (`I use the grid in "itemsGrid"`) |
| `verifyDisplayed()` | waits until the page has finished loading; each page object overrides it with its own check first |
| `shared()` | the shared elements of its window ([`SharedElements`](../src/pages/shared/SharedElements.ts)) |
| `grid(column?)`, `gridIn(container)` | its data grid (AG Grid; override `grid()` for another kind of table); `gridIn` takes a locator (`this.itemsGrid`) |
| `selectDropdownOption(option)`, `clickFilterDropdown(label)`, `filterDropdownValue(label)` | the window's dropdown and filter dropdowns |
| `uniqueColumns` | columns that show the names a scenario made unique (none by default) |

A full page object, like the sample app's [`CustomersPage`](../src/pages/sample/CustomersPage.ts):

```ts
export class ItemsPage extends PageComponent {
  static readonly PATH = '/';
  static readonly TITLE = 'Item Management';

  readonly searchInput = this.page.locator('#search-input');
  readonly searchButton = this.page.locator('#search-button');
  readonly noResultsMessage = this.plainPage.locator('#no-results');   // may rightly be missing: never healed

  async open(): Promise<this> {
    await this.page.goto(ItemsPage.PATH);       // relative to BASE_URL
    return this.verifyDisplayed();
  }

  async search(name: string): Promise<this> {
    await this.searchInput.fill(name);
    await Promise.all([this.page.waitForURL(/[?&]q=/), this.searchButton.click()]);
    return this;
  }
}
```

Conventions:

- **Actions return `this`**, so they can be chained, and wait for their own result (the search waits for the
  new URL). Steps should not need `waitForTimeout`.
- **Checks belong in steps**, with `expect`. Page objects give `Locator`s for them (`noResultsMessage`);
  web-first assertions (`toHaveText`, `toBeVisible`) wait up to `EXPECT_TIMEOUT_MS`.
- **`open()` verifies the page** (title, a key element), so a wrong URL fails at once with a clear message.
- **`verifyDisplayed()` ends with `waitUntilReady()`**, so the page has finished loading before the next step or
  its screenshot ([Waiting until a page is ready](#waiting-until-a-page-is-ready)).

## Waiting until a page is ready

The applications are single-page apps: their HTML has the `<title>` and an empty element, and their scripts draw the
screen a moment later, often behind a spinner while they fetch data. `page.goto(url, { waitUntil: 'domcontentloaded' })`
and a title check both pass before that, so a screenshot taken then is blank. Every page therefore checks, in this
order:

| | Check | Rules out |
|---|---|---|
| 1 | `toHaveTitle(TITLE)` | the wrong page, or the old page still showing (when the title changes) |
| 2 | one element only this page has, `toBeVisible()` | the old screen still showing when the title stays the same |
| 3 | [`SharedElements.waitUntilReady()`](../src/pages/shared/SharedElements.ts): the scripts have loaded (`load`), something is drawn, no loading indicator is visible | a screen that is drawn but still loading (a spinner, a progress bar, a form fetching its data) |

Step 3 comes last on purpose: right after a click, before the app has started to load the next screen, no spinner is
visible either, so only step 2 proves the new screen is there. Each wait lasts up to `GUI_OPEN_TIMEOUT_MS`, and passes
at once on a page that is ready.

It works whichever way the next page opens:

| The app | Checked by |
|---|---|
| opens a new window, reuses an open one, or replaces the page in the same window | `WindowNavigator.open()` / `switchToWindow()`, which check the title and call `waitUntilReady()` on the window they found; the window's own elements when a step calls its `verifyDisplayed()` |
| changes the screen without a new page (a route of the app) | the next page object's `verifyDisplayed()`: `return new NextPage(this.page).verifyDisplayed()` |
| is opened by URL | `open()`, which calls `verifyDisplayed()` |

**The loading indicators** are `LOADING_INDICATORS` in [`SharedElements`](../src/pages/shared/SharedElements.ts): one
selector that lists the usual ones (`[aria-busy='true']`, Angular Material's spinner and progress bar, `.spinner`,
`.loading`, `.loader`, Kendo's and ngx-spinner's masks, BlockUI). Only visible ones count. If the application uses a
loader of its own, add its selector to the list (comma-separated). If a page always fails with "has finished loading"
although it is loaded, something on it permanently matches one of the entries (a `.loading` class that means
something else): remove that entry. A grid's "Loading..." overlay is not in the list: `GridLibrary.waitUntilLoaded()`
waits for that.

`waitForLoadState('networkidle')` is not used: Playwright discourages it for tests, it never settles on apps that poll
the server, it adds at least 500 ms to every page, and an app can still draw its screen after the network is quiet.

## The `pages` fixture

```ts
pages.items();          // ItemsPage
pages.price();              // PricePage: the Price window's, once it has been opened
pages.unique();             // UniquePage: the Unique window's, once it has been opened
pages.get(OrdersPage);      // any page object
```

[`Pages`](../src/pages/Pages.ts) gets every page object from its
[`PageComponentFactory`](../src/pages/PageComponentFactory.ts): the first time a page
is asked for it is created on the scenario's first window, and the same instance is returned after that. When
`windows.switchToWindow` opens a window, it creates that window's page object on the new window and keeps it, so
`pages.price()` is then the Price window's. Asking for `windows` or `pages` creates `page`, which opens the
browser context and the page, so API-only scenarios that never ask for them open no browser.

## Windows (popups): `windows`

[`WindowNavigator`](../src/pages/shared/WindowNavigator.ts) keeps track of the page the scenario is on:
`windows.current()` is the page object of the last switch, or the home page before any switch.
The `AfterStep` screenshot and the failure screenshot use its window, not always the first one.
Which function to use (`current`, `switchToWindow`, `open`, `switchTo`, `window`), each in one line and with
examples: [windows.md](windows.md).

```ts
const price = await windows.switchToWindow<PricePage>(Window.PRICE_ITEM);   // via the dropdown
await windows.switchToWindow(Window.ITEM_WINDOW);   // from the Price window's dropdown
await windows.switchToWindow(Window.PRICE_ITEM);     // back: already open, nothing is clicked
await windows.switchToWindow(Window.HOME);              // the first window
await windows.open(() => someLink.click(), 'Report');   // a window opened by any other action
windows.current();                                      // the page the scenario is on
await windows.current().grid().waitUntilLoaded();       // its grid
```

| Method | Does |
|---|---|
| `switchToWindow(window)` | one of the app's windows ([`Window`](../src/pages/Window.ts)): `HOME` is the home page on the first window; one opened earlier and still showing is brought to the front; otherwise it is opened from the current page's dropdown (below). Returns the window's page object |
| `open(action, title?, ready?)` | runs `ready` (if given), then the action; finds the window that opened (see below), waits for it to load, checks its title, makes it current. A window whose title is one of the app's windows gets that window's page object and is remembered, so `switchToWindow` finds it; any other gets a `GenericPage`. Also the way to open a window by its URL ([below](#windows-opened-by-url-or-by-your-own-click)) |
| `switchTo(title)` | makes an open window current, by title, however it was opened; its page object as for `open`. Fails with `No open window has the title "..."` |
| `window(title)` | an open window by title, without making it current (for page objects of one window) |
| `makeCurrent(page)` | makes a page object the current page: for a page a step opened by its URL (the items steps do this) |
| `current()` | the current page object |
| `first` | the scenario's first window |

`open` does not need the current window to be the new window's opener. After the action it checks every 250 ms,
up to `NAVIGATION_TIMEOUT_MS`, for:

1. **a new window** in the browser context, whichever window opened it (the home window may open them all);
2. **an already open window** with the title: the app reused a named window (`window.open(url, name)`);
3. **the current window itself** with the title: the app loaded the new page into the window it was opened
   from. The Unique window does this: it replaces the Price window. The old title is then forgotten, so
   `windows.window(PricePage.TITLE)` fails until Price is opened again.

Cases 2 and 3 need `title`. Pass `ready` when the action may run before the current window is ready, for
example `() => pricePage.verifyDisplayed()`. The log says which case it was (`[WINDOW] ... opened a new
window`, `... is an already open window (reused)`, `... replaced "Price Item" in the same window`). When none
shows up, it fails with the open windows' titles:

```text
Opened "Unique Window" from "Price Item", but within 30000 ms no new window opened and no open window has the title "Unique Window". Open windows: ["Home","Unique Window"]
```

### Windows opened by URL or by your own click

A window can be reached three ways: from the dropdown, by its URL, or by a click (a tile, a title, a link). The
navigator only works with windows it knows, so open every window **through it**. Then `windows.current()` is the
window's own page object, and the next window opens from it, whichever way that one opens:

```ts
// Price by its URL, in the same window or in a new tab
await windows.open(() => page.goto(priceUrl), 'Price Item');
await windows.open(async () => (await page.context().newPage()).goto(priceUrl), 'Price Item');

// from it, any way: the dropdown, or a tile
await windows.switchToWindow(Window.ITEM_WINDOW);                                          // Price's dropdown
await windows.open(() => pages.price().someTile.click(), 'Unique Window');                  // a UniquePage

// back
await windows.switchToWindow(Window.PRICE_ITEM);   // the same Price window, no click
await windows.switchTo('Report');                  // a window with no Window entry, by title
```

`open` finds the window by its title (`Price Item`): in the same window it is "a page replaced in the same window",
in a new tab "a new window" (the cases above). A title that is one of the app's windows ([`Window`](../src/pages/Window.ts))
gets that window's page object, the same object as `pages.price()`, and the navigator remembers the window, so
`switchToWindow` returns it later without a click.

**Which call to use**

| You want to | Use |
|---|---|
| open one of the app's windows from the dropdown | `switchToWindow(Window.X)` |
| open a window by its URL | `windows.open(() => page.goto(url), 'Title')` |
| open a window with a tile, a title or any other click | `windows.open(() => ....click(), 'Title')` |
| go back to a window with a `Window` entry, however it was opened | `switchToWindow(Window.X)` |
| go back to a window without a `Window` entry | `switchTo('Title')` |
| make a page object current that a step opened by its URL in the first window, when its title is not a `Window` (the sample app's items page) | `makeCurrent(await pages.items().open())` |

Always pass the title to `open`: without it a page replaced in the same window is not found, and the window gets a
`GenericPage`.

**Which URLs need `windows.open`**

| What you open by its URL | How |
|---|---|
| the app's start page at the start of a scenario (login, Home) | as now: the first window is the home page |
| one of the app's windows you then switch to, use the dropdown of, or click tiles on | `windows.open(() => page.goto(url), 'Title')` |
| a page with its own page object and no `Window` entry | `makeCurrent(...)`, as above |
| a page you only check, without going on from it | `page.goto` is enough |

Put the line in one place, for example a method on the page object or a step, rather than repeating it in every
step.

**Limits**

- `page.goto(url)` on its own does not tell the navigator. If you used it, call `switchTo('Title')` next: that
  gives the window its page object too. `switchToWindow(Window.X)` straight after a bare `page.goto` does not find
  the window: it tries to open it from the current page's dropdown.
- `Window.HOME` is always the first window. If a URL was opened in the first window, the home page is not shown
  there any more, and `switchToWindow(Window.HOME)` returns a home page object on a window that shows another page.

### The app's windows and the dropdown

[`Window`](../src/pages/Window.ts) is an enum of the app's windows: each is the text of its dropdown option, which
is also its title.

| Window | Text | Opened from |
|---|---|---|
| `HOME` | Home | (the first window) |
| `PRICE_ITEM` | Price Item | the home page's dropdown |
| `ITEM_WINDOW` | Item Window | the Price window's dropdown |
| `UNIQUE_WINDOW` | Unique Window | the Price window's dropdown; replaces the Price window |

`switchToWindow` opens a window: it checks the current page
(`verifyDisplayed()`), then [`SharedElements.selectDropdownOption`](../src/pages/shared/SharedElements.ts) clicks
the dropdown button and the option (`dropdownButton()` and `dropdownOption()`; if the list
closes before the option is clicked, it tries once more). `open` then finds the window, checks its title and waits
until it has finished loading ([Waiting until a page is ready](#waiting-until-a-page-is-ready)). Last, it creates
the window's page object (its class in `WINDOW_PAGES` in [`Window.ts`](../src/pages/Window.ts)) on the new window,
keeps it and checks it (`verifyDisplayed()`).
Adding a window: one line in `Window` with its exact option text, and its page class in `WINDOW_PAGES`
(`GenericPage` if it has none yet). The Item window uses `GenericPage`: here `ItemsPage` is the sample
app's page.

The steps are in [`windows.steps.ts`](../src/steps/ui/windows.steps.ts):

```gherkin
When I open the Price Item window
And I open the filter on the Price window
And I apply the search on the Price window
  | items | Value1 | Value2 |
  | days  | Monday | Friday |
And I open the Item window
And I go back to the "Price Item" window
Then the Price window is displayed
When I open the Unique window
And I switch to the "Home" window
And I open the Item window from the Price window
```

`I switch to the "..." window` and `I go back to the "..." window` take the window's text; an unknown text fails
with the list of known windows. `I apply the search` selects the items (TEST1) and days (TEST2) with
`PricePage.applySearchs`, closing each list with Escape; empty cells are skipped. `I open the Item window from the
Price window` works from any window: it goes to the Price window first (opening it from the current page's dropdown
if it is not open yet, else bringing it to the front), checks it, then opens the Item window from its dropdown.

These need the real application, not the sample app. Their features are in `features/windows/` and tagged
`@windows`: skipped unless `REAL_APP=true` (see [running-tests.md](running-tests.md#real-application-scenarios)).
Every `@windows` scenario starts on the home page.

The pages of the real application:

| Page | Get it | Does |
|---|---|---|
| [`HomePage`](../src/pages/fe-module/HomePage.ts) | `pages.home()` | `verifyDisplayed`, `selectRole`, `selectByName`, `grid()` |
| [`KlmPage`](../src/pages/klm/KlmPage.ts), [`GsnPage`](../src/pages/gsn/GsnPage.ts) | `pages.klm()`, `pages.gsn()` | `open` (`getUrl('FE_KLM')` / `getUrl('FE_GSN')`), `login`, `verifyLoggedIn` |
| [`CommonActions`](../src/pages/shared/CommonActions.ts) | `CommonActions.openHelp(window)` | help, keyboard shortcuts, log out; the current window stays the same |

[`UniquePage`](../src/pages/fe-module/UniquePage.ts) is the Unique window. Its locators are written in the class;
the properties at its top are examples of almost every locator method, to copy from.

A page object for a popup comes from `pages` once the popup is open (`pages.price()`): `switchToWindow` created
it on the popup and kept it.

[`PricePage`](../src/pages/fe-module/PricePage.ts) is the Price window (AG Grid), with its locators in the class. Its steps,
[`price.steps.ts`](../src/steps/ui/price.steps.ts), always work on that window's grid, whichever window the
scenario is on: they get it with `pages.price()`, so the Price window must be open.

```gherkin
Then the Price grid is loaded
When I check the Price grid rows matching
  | Header1 | Header1Value |
  | Header2 | Header2Value |
When I uncheck the Price grid rows matching
Then the Price grid rows matching are checked
Then the Price grid rows matching are not checked
Then in the Price grid rows matching, "Header2" is "Header2Value"
When I click the "link" in column "Header1" of the Price grid rows matching
```

## Grids: `GridLibrary`

**Which grid the steps use.** The grid steps work on the grid of the page the scenario is on,
`windows.current().grid()`. `PageComponent.grid()` is AG Grid's; a page
whose table is something else overrides it with its own grid locator file, and lists the columns that show unique
names. A new page with its own kind of table needs no change to the steps:

```ts
export class ItemsPage extends PageComponent {
  static readonly TABLE_LOCATORS = 'grid.items-table';     // a plain HTML table
  readonly uniqueColumns: readonly string[] = ['Header1'];

  grid(): GridLibrary {
    return new GridLibrary(this.page, ItemsPage.TABLE_LOCATORS);
  }
}
```

The items page is opened by its URL, not switched to, so its steps make it the current page
(`await windows.makeCurrent(await pages.items().open())`).

`uniqueColumns` are columns whose values the features write without the scenario's unique suffix, because the
scenario made the names unique when it created them.

[`GridLibrary`](../src/ui/GridLibrary.ts) has the same functions for every data grid. Columns are named by their
**header text**, so tests never deal with column ids.
A row is found by a `RowMatch` (`{ header: value, ... }`): the row must show every value. For AG Grid the values
may sit in different parts of the row (pinned and scrolling).

```ts
const grid = await pages.items().grid().waitUntilLoaded();
const match = { Header1: 'Header1Value', Header2: 'Header2Value' };

await grid.cells('Header1', 'Header1Value');               // the Header1 cells showing "Header1Value"
await grid.cellWithValue('Header1Value');                   // every cell, in any column, showing it
await grid.contains('Header1', 'Header1Value');            // true / false, waits up to the action timeout
await grid.columnValues('Header1');                         // ['Header1Value', 'Header1Value2']
await grid.rows(match);                                     // every row matching both columns
await grid.cells(match, 'Header3');                         // the Header3 cells of those rows
await grid.values(match, 'Header3');                        // their texts: ['Header3Value']
await grid.elements(match, 'checkbox');                     // the checkboxes anywhere in those rows
await grid.elements(match, 'button', 'Header4');            // the buttons in their Header4 column
await grid.elements(match, "[data-testid='edit']");         // any CSS selector
```

Every function works on **all** matching rows and returns a locator for all of them (or a list of texts). For one
of them, add `.first()`, `.nth(i)` or `.last()`; to act on each, loop over `.all()`.

| Function | Returns |
|---|---|
| `waitUntilLoaded()` | waits for the grid, its header, the loading overlay to go, and a row or the "no rows" message |
| `cells(header, value)` | the cells of column `header` whose whole text is `value` |
| `cellWithValue(value)` | every cell, in any column, whose whole text is `value` |
| `contains(header, value)` | whether the column shows the value |
| `columnValues(header)` | the texts of the column, top to bottom (by `row-index` for AG Grid), trimmed |
| `rows(match)` | every row showing all the values, top to bottom; for AG Grid, all parts of them (pinned and scrolling parts share a `row-index`) |
| `cells(match, targetHeader)` | the `targetHeader` cells of those rows |
| `values(match, targetHeader)` | their trimmed texts, as `string[]` |
| `elements(match, type)` | the elements of a type anywhere in those rows: `checkbox`, `radio`, `button`, `link`, `input`, `dropdown`, `image`, or a CSS selector |
| `elements(match, type, targetHeader)` | the same, in column `targetHeader` |

### Acting on a grid: `GridActions`

`GridLibrary` finds a grid and reads it. What a test **does** to it, and the checks that go with that, are in
[`GridActions`](../src/ui/GridActions.ts): `grid.actions()` gives them for the same grid, with its own locator file.

```ts
const grid = await pages.items().grid().waitUntilLoaded();
await grid.actions().verifyColumnsVisible(['Header1', 'Header2']);       // fails once, naming every missing column
await grid.actions().resizeColumn('Header1', 20);                       // drags the handle, checks the new width
await (await grid.actions().filterButton('Header1')).click();
await grid.actions().verifyValues({ Header1: 'Header1Value' }, 'Header2', 'Header2Value'); // every matching row shows it
await grid.actions().setChecked({ Header1: 'Header1Value' }, true);       // checks, and verifies it
await grid.actions().verifyChecked({ Header1: 'Header1Value' }, true);
await grid.actions().clickCell({ Header1: 'Header1Value' }, 'Header3');
await grid.actions().clickElement({ Header1: 'Header1Value' }, 'link', 'Header3'); // in the first matching row
```

| Function | Does |
|---|---|
| `verifyColumnsVisible(headers)` | scrolls to each column and checks it is shown; fails once, naming all missing ones |
| `columnWidth(header)` | the column's width in px |
| `resizeColumn(header, by)` | drags the column's resize handle by `by` px (negative narrows) and checks the new width; returns `{ before, after }` |
| `resizeColumn(header, by, { minWidth, maxWidth })` | the same for a column with limits: the width must be `before + by`, but never past the limit (100 px + 200 with `maxWidth: 250` must be 250) |
| `verifyMaxWidth(header, maxWidth)` | drags the column 50 px past `maxWidth` and checks it stops there |
| `verifyMinWidth(header, minWidth)` | drags it 50 px below `minWidth` and checks it stops there |
| `sortColumn(header, direction)` | clicks the header until the column is sorted `'asc'` or `'desc'` |
| `verifySorted(header, direction, { kind })` | the values shown are in that order, top to bottom; fails naming the first two out of order |
| `verifySorting(columns)` | each column sorted `asc` and checked, then `desc` and checked; fails once, naming every failure |
| `filterButton(header)` | the column's header filter button, its header scrolled to and hovered; click it with `.click()` |
| `verifyFilter(header, value)` | opens the column's filter, unticks "(Select All)" if it has one, ticks the value named `value` (a checkbox, or a tree item in a tree list), checks the column then shows only `value`, then puts the filter back and closes it |
| `verifyFilters(columns)` | the same for each column (`{ Header1: 'Header1Value', Header2: 'Header2Value' }`); fails once, naming every failure |
| `verifyValues(match, targetHeader, expected)` | every matching row shows `expected` in that column (`70` is `70.00`) |
| `setChecked(match, checked, header?)` | checks or unchecks the checkbox of every matching row (in column `header`, if given) and verifies it |
| `verifyChecked(match, checked)` | every matching row's checkbox is checked, or not |
| `clickCell(match, targetHeader)` | clicks that column's cell in the first matching row |
| `clickElement(match, type, targetHeader?)` | clicks an element of a type (as `elements`) in the first matching row |

Resizing and the filter button need `headerResize` and `headerFilterButton` in the grid's locator file (AG Grid's
has both). A grid without them fails with a message saying so.

**Filtering.** The headers are the first row, the value to filter each by under it:

```gherkin
Then verify grid header filter feature
  | Header1      | Header2      |
  | Header1Value | Header2Value |
```

Each column in turn:

1. its filter button is clicked (`filterButton(header)`, then `.click()`);
2. if the filter has a "(Select All)" checkbox (AG Grid's set filter, every value ticked at first), it is unticked,
   so no value is ticked;
3. if the filter has a search box (`filterSearch`, AG Grid's `.ag-mini-filter input`), the value is typed in it: a
   long list shows only the values that fit;
4. the value whose name is exactly the value is ticked: a checkbox (`getByRole('checkbox', { name: value, exact: true })`),
   or, in a tree list filter, a tree item (`getByRole('treeitem', ...)`), or a list option; the checkbox inside it is
   clicked if it has one, else the item itself, and it must then be ticked (checked, or `aria-checked="true"`);
5. every row the column then shows must be that value (at least one row);
6. the filter is put back: the search box emptied, "(Select All)" ticked again (or, without it, the value unticked),
   and closed (Escape), so the next column starts from the whole grid.

The checkboxes are found on the window's plain page, as the grid is (`PageComponent.plainPage`, never healed: a
value missing from the filter must fail, not heal to another checkbox), inside the grid locator file's
`filterPopup` (`.ag-filter` for AG Grid): the newest on screen, if an earlier one is still open; if it shows no
checkbox, the whole window (with a warning in the run log). A value with no checkbox fails naming the checkboxes the
filter shows (`has no value "Header1Value"; it shows: "(Select All)", ...`), so a name that differs from the
value is easy to spot. All the columns are checked, then the step fails once:

```
Filtering failed in 1 of 2 columns of the grid:
- Header2 = "Header2Value": the column "Header2" of the grid shows other values after filtering by "Header2Value": "Header2Value2" (1 of 3 rows)
```

**Width limits.** A column with a `maxWidth` (or `minWidth`) in the grid's column definitions stops there however
far it is dragged. Give the limit and the check expects that:

```gherkin
When I resize the grid column "Header1" by 20 pixels                              # must be exactly 20 px wider
When I resize the grid column "Header1" by 200 pixels, up to 250 pixels wide      # wider, but at most 250 px
Then the grid column "Header1" cannot be wider than 250 pixels                    # drags past 250, must stop at 250
Then the grid column "Header1" cannot be narrower than 60 pixels                  # drags below 60, must stop at 60
```

```ts
await grid.actions().resizeColumn('Header1', 200, { maxWidth: 250 });
await grid.actions().verifyMaxWidth('Header1', 250);
```

**Sorting.** A click on a header sorts its column; AG Grid goes none → ascending → descending → none, and says
which in the header's `aria-sort`. `sortColumn` clicks until it shows the wanted one (at most three clicks); a grid
without `aria-sort` is judged by its values. The values are then read top to bottom, by `row-index`: AG Grid keeps
its row elements where they are when it sorts and only moves them on screen.

How values compare depends on their **kind**, worked out from them or given:

| Kind | Values | Compared | Why it matters |
|---|---|---|---|
| `number` | `7`, `1,250.50`, `-3`, `$20`, `15%` | by value | as text, `10` would come before `2` |
| `date` | `2026-01-31`, `31/01/2026`, `31.01.2026`, `31 Jan 2026`, `Jan 31, 2026`, `27/05/2011 x1:06` | by date and time; `03/04/2026` is 3 April, or March 4 with `dateOrder: 'MDY'` | as text, `05/01/2026` would come before `31/12/2025` |
| `time` | `5:22`, `K5:22`, `14:05:30`, `2:30 pm`, `27:15` | by time | as text, `K11:40` would come before `K5:22` |
| `text` | `apple`, `Banana`, `éclair` | alphabetically, ignoring case and accents | |
| `natural` | `A1:3`, `C10:75`, `Item 10` | as text, with the numbers inside compared as numbers | as text, `Item 10` would come before `Item 9` |

**A date or a time is found anywhere in a cell,** whatever is around it: letters, brackets, dashes or a second
line. `27/05/2011 x1:06` is read as 27 May 2011, 1:06, `[27/05/2011] - x1:06 (UTC)` the same, and `K5:22` as 5:22.
Month names (`31 Jan 2026`) and `am`/`pm` are still read.

Worked out: all numbers → `number`; else all dates → `date`; else all times → `time`; else letters and digits
mixed → `natural`; else `text`. A letter followed by a valid time (`A1:21`) is a time; codes that are not one
(`A1:3`, `C10:75`) stay `natural`. Empty cells are skipped (grids put them first or last), and equal values may be
in any order.

The columns to check are a table row. Each is sorted `asc` and checked, then sorted `desc` and checked:

```gherkin
Then verify the grid headers sorting functionality
  | Header1 | Header2 | Header3 |

Then verify the grid headers sorting functionality
  | Header1 | Header2 | Header3 | Header4 |
  | number  | date    | text    | natural |
```

All the columns are checked, then the step fails once, naming every column and direction that failed. The second
row is optional (each kind is then worked out); write `auto` to work out one column, and `date MDY` for month-first
dates. The rules are in [`SortOrder.ts`](../src/ui/SortOrder.ts).

In code, `verifySorting` checks both directions; for one, a step of your own calls `sortColumn` and `verifySorted`
with `'asc'` or `'desc'`:

```ts
await grid.actions().verifySorting(['Header1', 'Header2', 'Header3', 'Header4']);
await grid.actions().verifySorting({ Header1: 'number', Header2: 'date', Header3: 'text', Header4: 'natural' });
await grid.actions().sortColumn('Header2', 'desc');
await grid.actions().verifySorted('Header2', 'desc', { kind: 'date', dateOrder: 'MDY' });
```

A failure names the two values out of order, then lists the whole column as the grid sorted it:

```
Sorting failed in 1 of 8 checks of the grid:
- Header2 ascending: the column "Header2" of the grid is not sorted ascending (as times): value 2 "14:29" (read as 14:29) comes before "10:01" (read as 10:01)
  Every value shown, top to bottom:
    1. "09:15" (read as 09:15)
    2. "14:29" (read as 14:29)   <- out of order
    3. "10:01" (read as 10:01)   <- out of order
    4. "16:40" (read as 16:40)
```

- **Every value is shown whole,** in quotes, with a line break written `\n` and any other character outside plain
  ASCII as its code (`​`); for a date or a time, what it was read as.
- **A column worked out as `natural` or `text` though most of its values are dates or times** says which values
  are not one (`Not compared as dates: 1 of 9 values is not one: "pending"`). Fix them in the grid, or write
  `date` or `time` in the second row so the step names them.
- **The run log** (`reports/logs/run.log`, and the scenario's report) has the same list.

Only the rows the grid has rendered are checked: a grid that renders rows as they scroll into view shows the first
screenful. Enough to see that a sort works.

Without a limit, a drag the grid stops fails with "a minWidth, maxWidth or flex of the column can stop a resize";
with a wrong one, with "is the limit right?". The browser sends no mouse moves outside its window, so a drag that
would leave it fails at once, saying so; and any selected text is cleared first, since a drag that starts on
selected text drags the text instead.

A function that finds or reads goes in `GridLibrary`; one that clicks, types, drags or checks a result goes in
`GridActions`, built on `GridLibrary`'s public functions (`headerCell`, `cells`, `elements`, `partSelector` ...).

The grid steps work on the grid of the **current window**: the one the scenario last opened or switched to. With
several windows open, write `When I switch to the "Price Item" window` before steps for the Price grid
([several windows, each with a grid](multiple-grids.md#several-windows-open-each-with-a-grid)).

In a feature ([`grid.steps.ts`](../src/steps/ui/grid.steps.ts), which calls `GridLibrary` and `GridActions`), a row step ends
in "matching" and the rows follow as a `| header | value |` table (names are made unique per scenario). Check,
uncheck and the checks work on every matching row and fail if the rows have no checkbox; a click clicks the first:

```gherkin
Then the grid is loaded
Then the grid column "Header1" contains "Header1Value"
Then the grid column "Header1" does not contain "OtherValue"
Then the grid column "Header1" shows
  | Header1Value  |
  | Header1Value2 |
Then in the grid rows matching, "Header3" is "Header3Value"
  | Header1 | Header1Value |
  | Header2 | Header2Value |
When I check the grid rows matching
When I uncheck the grid rows matching
When I check "Header4" in the grid rows matching
Then the grid rows matching are checked
Then the grid rows matching are not checked
When I click "Header3" in the grid rows matching
When I click the "button" in the grid rows matching
When I click the "link" in column "Header3" of the grid rows matching
```

How a column is found: the header cell is located by its text, then the library reads its `col-id` (AG Grid).
If there is none, it uses the header's position and matches cells with `:nth-child(n)` (a plain HTML table).
The result is cached for the grid object.

### One locator file per kind of grid

| File | For |
|---|---|
| [`locators/grid.ag-grid.json`](../src/pages/locators/grid.ag-grid.json) | AG Grid's standard markup (the default) |
| `locators/grid.items-table.json` | the items page's plain `<table>` |

A page object passes its grid's file by name in its `grid()`: `new GridLibrary(this.page, 'grid.items-table')`. A new kind of grid needs a
new file with the same keys (`root`, `header`, `headerCell` with `HEADER`, `rowsOrNoRows`, `row`, `cell`, and
the element types); `loadingOverlay` is optional.

Every selector except `root` is searched **inside the grid's root**, so write them relative to it: `thead`, not
`#items-table thead` (Playwright does not count the root itself when it searches inside it, so a selector that
repeats the root's id finds nothing).

### Several grids on one page

Some windows of the real application show two AG Grids at once. `GridLibrary` works on one grid at a time: every
lookup is inside its `root`, so the two grids' rows (both have a `row-index` 0) are never mixed. On such a window,
pick the grid by a column only it has ([multiple-grids.md](multiple-grids.md)).

```gherkin
When I open the Price Item window
And I use the grid with column "Header1"
Then the Price grid is loaded
When I check the Price grid rows matching
  | Header1 | Header1Value |
And I use the grid with column "Header2"
When I use the only grid
```

| Step | Does |
|---|---|
| `When I use the grid with column "Header1"` | picks the current window's grid that has that column (AG Grid) and waits until it has loaded |
| `When I use the grid in "itemsGrid"` | picks the grid in an element of the window, a locator property of its page object: for grids that show the same columns (`price.gridIn(price.itemsGrid)` in code) |
| `When I use the only grid` | goes back to the window's single grid |

After the step, every grid on that window is the picked one: `price.grid()`, the Price grid steps and the
`PricePage` methods they call (`elementsInCell`, `verifySelectionShown`, ...). The choice belongs to the window
(other windows keep theirs), is dropped when the window's page is replaced in place (Price Item becoming Unique
Window), and ends with the scenario.

In code:

```ts
const items = await price.grid('Header1').waitUntilLoaded(); // the grid with a Header1 column, always
await items.values({ Header1: 'Header1Value' }, 'Header2'); // inside that grid only
await items.root().locator("button:has-text('Export')").click(); // the grid element itself
useGrid(page, 'Header1');                                      // what the step does; undefined = only grid
new GridLibrary(page, undefined, 'Header1');                   // without a page object
```

| Message | Means | Fix |
|---|---|---|
| `2 grids on <url>: pick one by a column only it has, ...` | a grid step ran on a window with two grids and none was picked | add `I use the grid with column "..."` before it |
| `2 grids have a "Header1" column on <url>: ...` | both grids have the picked column | pick a column only one of them has |
| `the grid with the column "Header1" is shown` (expect timeout) | no grid has that column | check the header text exactly as shown |

Grids with exactly the same columns cannot be told apart by a column; that would need picking by a container
locator, which is not built.

Everything about several grids, in more detail: [multiple-grids.md](multiple-grids.md).

## Adding a page

1. `src/pages/<module>/OrdersPage.ts` (for example `src/pages/fe-module/`), its locators taken with Playwright's
   "Pick locator" ([locators.md](locators.md#locators-in-page-objects)):
   ```ts
   export class OrdersPage extends PageComponent {
     static readonly PATH = '/orders';
     static readonly TITLE = 'Orders';

     readonly heading = this.page.getByRole('heading', { name: 'Orders' });
     readonly noOrders = this.plainPage.getByText('No orders found');      // may be missing: never healed

     row(name: string): Locator {
       return this.page.getByRole('row').filter({ hasText: name });
     }

     async open(): Promise<this> {
       await this.page.goto(OrdersPage.PATH);
       return this.verifyDisplayed();
     }

     async verifyDisplayed(): Promise<this> {
       await expect(this.page).toHaveTitle(OrdersPage.TITLE);           // 1. the right page
       await expect(this.heading, 'the orders heading').toBeVisible();  // 2. its own screen
       await this.shared().waitUntilReady();                            // 3. finished loading
       return this;
     }
   }
   ```
2. A method in [`Pages`](../src/pages/Pages.ts):
   ```ts
   orders(): OrdersPage {
     return this.get(OrdersPage);
   }
   ```
3. A popup window: its option text in `Window` and `OrdersPage` in `WINDOW_PAGES` ([`Window.ts`](../src/pages/Window.ts)).
4. Steps in `src/steps/ui/orders.steps.ts` that ask for `pages` and call `pages.orders()`.

A page on **another application** opens with its full URL (`page.goto('https://other.example.com/...')`)
instead of a path relative to `BASE_URL`.
