# Page objects, windows and grids

Steps never use selectors. They call **page objects** (`CustomersPage`, `PricePage`, ...), which look up
their elements by name in a [locator file](locators.md). Steps get them from the `pages` fixture ([`Pages`](../src/pages/Pages.ts)), the
same as agentic-qa-java's `Pages`: every step of a scenario gets the same instance and a new scenario gets a new one.

```ts
When('I search the customers page for that customer', async ({ pages, data }) => {
  await pages.customers().open();
  await pages.customers().search(data.get(Keys.CUSTOMER).name);
});
```

## Where the files are

`src/pages/` holds the application's page objects, one folder per module, and the three lists you edit when you
add something. The framework parts that know nothing of the application are in `src/ui/`.

| Where | What | Files |
|---|---|---|
| `src/ui/` | the framework's building blocks, for any page | `PageElements` (locator file + self-healing), `GridLibrary` (data grids) |
| `src/pages/` | what every page object is, and the lists: a new page or window is added here | `PageComponent` (what every page has), `PageComponentFactory` (creates them), `Pages` (every page object: the `pages` fixture), `Window` (every window and its page object) |
| `src/pages/shared/` | what the application's windows share | `SharedElements` (dropdown, help), `CommonActions` (help, shortcuts, log out), `WindowNavigator` (switching between windows), `GenericPage` (a window with no page object of its own) |
| `src/pages/fe-module/` | FE_MODULE (kt-1): the login page and the windows opened from it | `LoginPage`, `HomePage`, `PricePage`, `UniquePage` |
| `src/pages/klm/`, `src/pages/gsn/` | the KLM and GSN GUIs (FE_KLM, FE_GSN) | `KlmPage`, `GsnPage` |
| `src/pages/module01/`, `src/pages/module02/` | dev-z's front-end modules (FE_MODULE01, FE_MODULE02) | `Module01Page`, `Module02Page`, and the module's next pages |
| `src/pages/sample/` | the sample app | `CustomersPage` |
| `src/pages/locators/` | every locator file, in one folder: their names are the self-healing baseline's keys, so they stay unique | `login.json`, `customers.json`, ... (a module's: `module01.<page>.json`) |

## Compared with the Java framework

| Java | Here |
|---|---|
| `Pages` injected by PicoContainer, `pages.customers()` | `Pages` as the `pages` fixture, `pages.customers()` |
| `PageComponents` interface with default methods (`getTitle`, `window`, `shared`, `grid` ...) | [`PageComponent`](../src/pages/PageComponent.ts), an abstract class: TypeScript interfaces hold no code |
| `PageComponentsFactory.get(HomePage.class)`, static, from any code | [`PageComponentFactory`](../src/pages/PageComponentFactory.ts), owned by the scenario's `Pages`: `pages.get(HomePage)` |
| `PageComponentsFactory.checked` | the same: a page object whose `elements()` is missing fails when it is created |
| `TestSession.pageComponent(type, supplier)`: one instance per scenario, cached in a map | the same: one instance per page class, kept by the factory |
| `pageComponents.clear()` in `TestSession.close` | nothing: `pages` ends with the scenario |
| `(Page page, Healer healer)` constructor | `(page: Page)`: `PageElements` finds the scenario's healer from the page |
| `windows.current()`: the page object of the last switch | the same: `windows.current().grid()` |
| page created lazily, so API-only scenarios open no browser | same: the fixture is only created when a step asks for it |

## A page object

A page object **extends [`PageComponent`](../src/pages/PageComponent.ts)**, the same as agentic-qa-java's
`PageComponents`: it names its locator file in `LOCATORS`, builds its `PageElements` from it and returns them from
`elements()`. Everything every page has comes from `PageComponent`, so it is there on any page, including the
current one (`windows.current()`):

| From `PageComponent` | Does |
|---|---|
| `getTitle()` | the browser page's title |
| `window()` | the Playwright `Page` the page object works on |
| `elements()` | its `PageElements` (each page object returns its own) |
| `verifyDisplayed()` | waits until the page has finished loading; each page object overrides it with its own check first |
| `shared()` | the shared elements of its window (`locators/common.json`) |
| `grid(column?)`, `gridIn(name)` | its data grid (AG Grid; override `grid()` for another kind of table) |
| `selectDropdownOption(option)`, `clickFilterDropdown(label)`, `filterDropdownValue(label)` | the window's dropdown and filter dropdowns |
| `uniqueColumns` | columns that show the names a scenario made unique (none by default) |

```ts
export class CustomersPage extends PageComponent {
  static readonly LOCATORS = 'customers';           // src/pages/locators/customers.json
  static readonly PATH = '/';
  static readonly TITLE = 'Customer Management';

  private readonly el: PageElements;

  constructor(page: Page) {
    super(page);
    this.el = new PageElements(page, CustomersPage.LOCATORS);
  }

  elements(): PageElements {
    return this.el;
  }

  async open(): Promise<this> {
    await this.page.goto(CustomersPage.PATH);       // relative to BASE_URL
    return this.verifyDisplayed();
  }

  async search(name: string): Promise<this> {
    await this.el.get('searchInput').fill(name);
    await Promise.all([this.page.waitForURL(/[?&]q=/), this.el.get('searchButton').click()]);
    return this;
  }

  noResultsMessage(): Locator {
    return this.el.get('noResults');
  }
}
```

Conventions:

- **Actions return `this`**, so they can be chained, and wait for their own result (the search waits for the
  new URL). Steps should not need `waitForTimeout`.
- **Checks belong in steps**, with `expect`. Page objects return `Locator`s for them (`noResultsMessage()`);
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

**The loading indicators** are `loadingIndicators` in [`locators/common.json`](../src/pages/locators/common.json): one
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
pages.customers();          // CustomersPage
pages.price();              // PricePage: the Price window's, once it has been opened
pages.unique();             // UniquePage: the Unique window's, once it has been opened
pages.get(OrdersPage);      // any page object
```

[`Pages`](../src/pages/Pages.ts) gets every page object from its
[`PageComponentFactory`](../src/pages/PageComponentFactory.ts), the same as agentic-qa-java: the first time a page
is asked for it is created on the scenario's first window, and the same instance is returned after that. When
`windows.switchToWindow` opens a window, it creates that window's page object on the new window and keeps it, so
`pages.price()` is then the Price window's. Asking for `windows` or `pages` creates `page`, which opens the
browser context and the page, so API-only scenarios that never ask for them open no browser.

## Windows (popups): `windows`

[`WindowNavigator`](../src/pages/shared/WindowNavigator.ts) keeps track of the page the scenario is on, the same as
agentic-qa-java's: `windows.current()` is the page object of the last switch, or the home page before any switch.
The `AfterStep` screenshot and the failure screenshot use its window, not always the first one.

```ts
const price = await windows.switchToWindow<PricePage>(Window.PRICE_BOOKING);   // via the dropdown
await windows.switchToWindow(Window.CUSTOMER_WINDOW);   // from the Price window's dropdown
await windows.switchToWindow(Window.PRICE_BOOKING);     // back: already open, nothing is clicked
await windows.switchToWindow(Window.HOME);              // the first window
await windows.open(() => someLink.click(), 'Report');   // a window opened by any other action
windows.current();                                      // the page the scenario is on
await windows.current().grid().waitUntilLoaded();       // its grid
```

| Method | Does |
|---|---|
| `switchToWindow(window)` | one of the app's windows ([`Window`](../src/pages/Window.ts)): `HOME` is the home page on the first window; one opened earlier and still showing is brought to the front; otherwise it is opened from the current page's dropdown (below). Returns the window's page object |
| `open(action, title?, ready?)` | runs `ready` (if given), then the action; finds the window that opened (see below), waits for it to load, checks its title, makes it current (with a `GenericPage` unless it is one of the app's windows) |
| `switchTo(title)` | makes an open window current, by title; fails with `No open window has the title "..."` |
| `window(title)` | an open window by title, without making it current (for page objects of one window) |
| `makeCurrent(page)` | makes a page object the current page: for a page a step opened by its URL (the customers steps do this) |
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
window`, `... is an already open window (reused)`, `... replaced "Price Booking" in the same window`). When none
shows up, it fails with the open windows' titles:

```text
Opened "Unique Window" from "Price Booking", but within 30000 ms no new window opened and no open window has the title "Unique Window". Open windows: ["Home","Unique Window"]
```

### The app's windows and the dropdown

[`Window`](../src/pages/Window.ts) is an enum of the app's windows, the same as agentic-qa-java's `Window` enum:
each is the text of its dropdown option, which is also its title.

| Window | Text | Opened from |
|---|---|---|
| `HOME` | Home | (the first window) |
| `PRICE_BOOKING` | Price Booking | the home page's dropdown |
| `CUSTOMER_WINDOW` | Customer Window | the Price window's dropdown |
| `UNIQUE_WINDOW` | Unique Window | the Price window's dropdown; replaces the Price window |

`switchToWindow` opens a window the same way as agentic-qa-java: it checks the current page
(`verifyDisplayed()`), then [`SharedElements.selectDropdownOption`](../src/pages/shared/SharedElements.ts) clicks
the dropdown button and the option (`dropdownButton` and `dropdownOption` in `locators/common.json`; if the list
closes before the option is clicked, it tries once more). `open` then finds the window, checks its title and waits
until it has finished loading ([Waiting until a page is ready](#waiting-until-a-page-is-ready)). Last, it creates
the window's page object (the second column of `WINDOW_PAGES` in [`Window.ts`](../src/pages/Window.ts), Java's
`Window("Price Booking", PricePage.class)`) on the new window, keeps it and checks it (`verifyDisplayed()`).
Adding a window: one line in `Window` with its exact option text, and its page class in `WINDOW_PAGES`
(`GenericPage` if it has none yet). The Customer window uses `GenericPage`: here `CustomersPage` is the sample
app's page.

The steps are in [`windows.steps.ts`](../src/steps/ui/windows.steps.ts), the same as agentic-qa-java's
`WindowSteps`:

```gherkin
When I open the Price Booking window
And I open the filter on the Price window
And I apply the search on the Price window
  | bookings | Booking A | Booking C |
  | days     | Monday    | Friday    |
And I open the Customer window
And I go back to the "Price Booking" window
Then the Price window is displayed
When I open the Unique window
And I switch to the "Home" window
```

`I switch to the "..." window` and `I go back to the "..." window` take the window's text; an unknown text fails
with the list of known windows. `I apply the search` selects the bookings (TEST1) and days (TEST2) with
`PricePage.applySearchs`, closing each list with Escape; empty cells are skipped.

These need the real application, not the sample app. Their features are in `features/windows/` and tagged
`@windows`: skipped unless `REAL_APP=true` (see [running-tests.md](running-tests.md#real-application-scenarios)).
Every `@windows` scenario starts on the home page, signed in with `APP_USERNAME` / `APP_PASSWORD` if the app
shows its login page.

The pages of the real application, the same as agentic-qa-java's:

| Page | Get it | Does |
|---|---|---|
| [`HomePage`](../src/pages/fe-module/HomePage.ts) | `pages.home()` | `verifyDisplayed`, `selectRole`, `selectByName`, `grid()` |
| [`LoginPage`](../src/pages/fe-module/LoginPage.ts) | `pages.login()` | `verifyDisplayed`, `signIn` (returns the home page) |
| [`KlmPage`](../src/pages/klm/KlmPage.ts), [`GsnPage`](../src/pages/gsn/GsnPage.ts) | `pages.klm()`, `pages.gsn()` | `open` (`getUrl('FE_KLM')` / `getUrl('FE_GSN')`), `login`, `verifyLoggedIn` |
| [`CommonActions`](../src/pages/shared/CommonActions.ts) | `CommonActions.openHelp(window)` | help, keyboard shortcuts, log out; the current window stays the same |

[`UniquePage`](../src/pages/fe-module/UniquePage.ts) is the Unique window, as in agentic-qa-java; its locators go in
`locators/unique.json` (empty for now).

A page object for a popup comes from `pages` once the popup is open (`pages.price()`): `switchToWindow` created
it on the popup and kept it.

[`PricePage`](../src/pages/fe-module/PricePage.ts) is the Price window (AG Grid), as in agentic-qa-java. Its steps,
[`price.steps.ts`](../src/steps/ui/price.steps.ts), always work on that window's grid, whichever window the
scenario is on: they get it with `pages.price()`, so the Price window must be open.

```gherkin
Then the Price grid is loaded
When I check the Price grid rows matching
  | Booking | Booking A |
  | Status  | Open      |
When I uncheck the Price grid rows matching
Then the Price grid rows matching are checked
Then the Price grid rows matching are not checked
Then in the Price grid rows matching, "Status" is "Open"
When I click the "link" in column "Customer" of the Price grid rows matching
```

## Grids: `GridLibrary`

**Which grid the steps use.** The grid steps work on the grid of the page the scenario is on,
`windows.current().grid()`, the same as agentic-qa-java's `GridSteps`. `PageComponent.grid()` is AG Grid's; a page
whose table is something else overrides it with its own grid locator file, and lists the columns that show unique
names. A new page with its own kind of table needs no change to the steps:

```ts
export class CustomersPage extends PageComponent {
  static readonly TABLE_LOCATORS = 'grid.customers-table';     // a plain HTML table
  readonly uniqueColumns: readonly string[] = ['Name'];

  grid(): GridLibrary {
    return new GridLibrary(this.page, CustomersPage.TABLE_LOCATORS);
  }
}
```

The customers page is opened by its URL, not switched to, so its steps make it the current page
(`await windows.makeCurrent(await pages.customers().open())`); agentic-qa-java has no grid steps on it.

`uniqueColumns` are columns whose values the features write without the scenario's unique suffix, because the
scenario made the names unique when it created them.

[`GridLibrary`](../src/ui/GridLibrary.ts) has the same functions for every data grid, and the same as
agentic-qa-java's `GridLibrary`. Columns are named by their **header text**, so tests never deal with column ids.
A row is found by a `RowMatch` (`{ header: value, ... }`): the row must show every value. For AG Grid the values
may sit in different parts of the row (pinned and scrolling).

```ts
const grid = await pages.customers().grid().waitUntilLoaded();
const admin = { Name: 'COE', Role: 'Admin' };

await grid.cells('Name', 'Ada Lovelace');                   // the Name cells showing "Ada Lovelace"
await grid.cellWithValue('Ada Lovelace');                   // every cell, in any column, showing it
await grid.contains('Name', 'Ada Lovelace');                // true / false, waits up to the action timeout
await grid.columnValues('Name');                            // ['Ada Lovelace', 'Alan Turing']
await grid.rows(admin);                                     // every row matching both columns
await grid.cells(admin, 'Status');                          // the Status cells of those rows
await grid.values(admin, 'Status');                         // their texts: ['active']
await grid.elements(admin, 'checkbox');                     // the checkboxes anywhere in those rows
await grid.elements(admin, 'button', 'Actions');            // the buttons in their Actions column
await grid.elements(admin, "[data-testid='edit']");         // any CSS selector
```

Every function works on **all** matching rows and returns a locator for all of them (or a list of texts). For one
of them, add `.first()`, `.nth(i)` or `.last()`; to act on each, loop over `.all()`.

| Function | Returns |
|---|---|
| `waitUntilLoaded()` | waits for the grid, its header, the loading overlay to go, and a row or the "no rows" message |
| `cells(header, value)` | the cells of column `header` whose whole text is `value` |
| `cellWithValue(value)` | every cell, in any column, whose whole text is `value` |
| `contains(header, value)` | whether the column shows the value |
| `columnValues(header)` | the texts of the column, top to bottom, trimmed |
| `rows(match)` | every row showing all the values, top to bottom; for AG Grid, all parts of them (pinned and scrolling parts share a `row-index`) |
| `cells(match, targetHeader)` | the `targetHeader` cells of those rows |
| `values(match, targetHeader)` | their trimmed texts, as `string[]` |
| `elements(match, type)` | the elements of a type anywhere in those rows: `checkbox`, `radio`, `button`, `link`, `input`, `dropdown`, `image`, or a CSS selector |
| `elements(match, type, targetHeader)` | the same, in column `targetHeader` |

In a feature ([`grid.steps.ts`](../src/steps/ui/grid.steps.ts), the same steps as agentic-qa-java), a row step ends
in "matching" and the rows follow as a `| header | value |` table (names are made unique per scenario). Check,
uncheck and the checks work on every matching row and fail if the rows have no checkbox; a click clicks the first:

```gherkin
Then the grid is loaded
Then the grid column "Name" contains "COE"
Then the grid column "Name" does not contain "Nobody"
Then the grid column "Name" shows
  | COE |
  | HR  |
Then in the grid rows matching, "Status" is "Active"
  | Name | COE   |
  | Role | Admin |
When I check the grid rows matching
When I uncheck the grid rows matching
When I check "Select" in the grid rows matching
Then the grid rows matching are checked
Then the grid rows matching are not checked
When I click "Email" in the grid rows matching
When I click the "button" in the grid rows matching
When I click the "link" in column "Customer" of the grid rows matching
```

How a column is found: the header cell is located by its text, then the library reads its `col-id` (AG Grid).
If there is none, it uses the header's position and matches cells with `:nth-child(n)` (a plain HTML table).
The result is cached for the grid object.

### One locator file per kind of grid

| File | For |
|---|---|
| [`locators/grid.ag-grid.json`](../src/pages/locators/grid.ag-grid.json) | AG Grid's standard markup (the default) |
| [`locators/grid.customers-table.json`](../src/pages/locators/grid.customers-table.json) | the customers page's plain `<table>` |

A page object passes its grid's file by name in its `grid()`: `new GridLibrary(this.page, 'grid.customers-table')`. A new kind of grid needs a
new file with the same keys (`root`, `header`, `headerCell` with `HEADER`, `rowsOrNoRows`, `row`, `cell`, and
the element types); `loadingOverlay` and `columnIndexAttribute` are optional.

Every selector except `root` is searched **inside the grid's root**, so write them relative to it: `thead`, not
`#customers-table thead` (Playwright does not count the root itself when it searches inside it, so a selector that
repeats the root's id finds nothing).

### Several grids on one page

Some windows of the real application show two AG Grids at once. `GridLibrary` works on one grid at a time: every
lookup is inside its `root`, so the two grids' rows (both have a `row-index` 0) are never mixed. On such a window,
pick the grid by a column only it has. The same as agentic-qa-java (its `docs/multiple-grids.md`).

```gherkin
When I open the Price Booking window
And I use the grid with column "Booking"
Then the Price grid is loaded
When I check the Price grid rows matching
  | Booking | Booking A |
And I use the grid with column "Customer"
When I use the only grid
```

| Step | Does |
|---|---|
| `When I use the grid with column "Booking"` | picks the current window's grid that has that column (AG Grid) and waits until it has loaded |
| `When I use the grid in "bookingsGrid"` | picks the grid in an element of the window, a locator of its locator file: for grids that show the same columns (`price.gridIn('bookingsGrid')` in code) |
| `When I use the only grid` | goes back to the window's single grid |

After the step, every grid on that window is the picked one: `price.grid()`, the Price grid steps and the
`PricePage` methods they call (`elementsInCell`, `verifySelectionShown`, ...). The choice belongs to the window
(other windows keep theirs), is dropped when the window's page is replaced in place (Price Booking becoming Unique
Window), and ends with the scenario.

In code:

```ts
const bookings = await price.grid('Booking').waitUntilLoaded();   // the grid with a Booking column, always
await bookings.values({ Booking: 'Booking A' }, 'Status');        // inside that grid only
await bookings.root().locator("button:has-text('Export')").click(); // the grid element itself
useGrid(page, 'Booking');                                         // what the step does; undefined = only grid
new GridLibrary(page, undefined, 'Booking');                      // without a page object
```

| Message | Means | Fix |
|---|---|---|
| `2 grids on <url>: pick one by a column only it has, ...` | a grid step ran on a window with two grids and none was picked | add `I use the grid with column "..."` before it |
| `2 grids have a "Status" column on <url>: ...` | both grids have the picked column | pick a column only one of them has |
| `the grid with the column "Bookings" is shown` (expect timeout) | no grid has that column | check the header text exactly as shown |

Grids with exactly the same columns cannot be told apart by a column; that would need picking by a container
locator, which is not built.

Everything about several grids, in more detail: [multiple-grids.md](multiple-grids.md).

## Adding a page

1. `src/pages/locators/orders.json` with the elements (see [locators.md](locators.md)).
2. `src/pages/<module>/OrdersPage.ts` (for example `src/pages/fe-module/`):
   ```ts
   export class OrdersPage extends PageComponent {
     static readonly LOCATORS = 'orders';                // src/pages/locators/orders.json
     static readonly PATH = '/orders';
     static readonly TITLE = 'Orders';
     private readonly el: PageElements;

     constructor(page: Page) {
       super(page);
       this.el = new PageElements(page, OrdersPage.LOCATORS);
     }

     elements(): PageElements {
       return this.el;
     }

     async open(): Promise<this> {
       await this.page.goto(OrdersPage.PATH);
       return this.verifyDisplayed();
     }

     async verifyDisplayed(): Promise<this> {
       await expect(this.page).toHaveTitle(OrdersPage.TITLE);                  // 1. the right page
       await expect(this.el.get('heading'), 'the orders heading').toBeVisible(); // 2. its own screen
       await this.shared().waitUntilReady();                                 // 3. finished loading
       return this;
     }
   }
   ```
3. A method in [`Pages`](../src/pages/Pages.ts):
   ```ts
   orders(): OrdersPage {
     return this.get(OrdersPage);
   }
   ```
4. A popup window: its option text in `Window` and `OrdersPage` in `WINDOW_PAGES` ([`Window.ts`](../src/pages/Window.ts)).
5. Steps in `src/steps/ui/orders.steps.ts` that ask for `pages` and call `pages.orders()`.

A page on **another application** opens with its full URL (`page.goto('https://other.example.com/...')`)
instead of a path relative to `BASE_URL`.
