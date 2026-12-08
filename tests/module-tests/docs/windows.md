# Windows: which function to use

A scenario often has several browser windows (tabs) open: Home, Price Item, Item Window, a report popup. The
`windows` fixture, a [`WindowNavigator`](../src/pages/shared/WindowNavigator.ts), knows which one the scenario is
**on**: the **current window**. Every grid step and `windows.current()` use that window.

## In one line each

| Function | In one line | Opens a window? | Changes the current window? | Returns |
|---|---|---|---|---|
| `current()` | **Which window am I on** | no | no | the page object |
| `switchToWindow(Window.X)` | **Go to an app window by name, opening it if needed** | if it is not open | yes | the page object |
| `open(action, title)` | **Open a window with your own action and go to it** | your action does | yes | the browser page |
| `switchTo(title)` | **Go to a window that is already open, by title** | never | yes | the browser page |
| `window(title)` | **Find an open window by title, without going to it** | never | no | the browser page |

Helpers inside the navigator, which you don't call yourself:

| Function | In one line |
|---|---|
| `makeCurrent(page)` | **Make this page object's window current** (used by all the "go to" functions above) |
| `windowWithTitle(title)` | **Is this title an app window?** `'Price Item'` → `Window.PRICE_ITEM`; `'Report'` → none |
| `findByTitle(tabs, title)` | **Find a tab by title**, or fail with `No open window has the title "..."` |
| `pageObjectOf(window)` | **Which page object belongs to this window** (a `PricePage`, the home page, or a `GenericPage`) |
| `findOpened(...)` | **Which window did the action open**: a new tab, an open one reused, or the same tab with a new page |
| `titleOf(page)` | **A window's title, safely**: `""` while it loads or closes, instead of an error |

**Page object or browser page?** A page object (`PricePage`) has the page's locators and methods, and `grid()`. A
browser page (Playwright's `Page`) is the raw tab: `page.getByRole(...)`, `expect(page).toHaveTitle(...)`.

## Which one do I need?

```
Is the window one of the app's (in Window.ts)?
├── yes ─────────────────────────────────────────────► switchToWindow(Window.X)     (opens it if needed)
└── no
    ├── I open it myself (a click, a goto) ─────────► open(() => ..., 'Title')
    └── it is already open (the app opened it)
        ├── and I want to work in it ───────────────► switchTo('Title')
        └── I only want to look at it ──────────────► window('Title')
```

In a feature you need none of them: `When I open the Price Item window` and `When I switch to the "Price Item"
window` call `switchToWindow`. They are for your own steps and page objects.

## `current()`: which window am I on

The page object of the window the scenario last opened or switched to. At the start, that is Home. It never opens
or switches anything.

```ts
windows.current();                        // a HomePage at the start
await windows.switchToWindow(Window.PRICE_ITEM);
windows.current();                        // now a PricePage
await windows.current().grid().waitUntilLoaded();   // the Price grid
```

## `switchToWindow(Window.X)`: go to an app window by name, opening it if needed

What the steps use, for the windows listed in [`Window.ts`](../src/pages/Window.ts).

1. **Already open?** It just switches: no click.
2. **Not open?** It opens it from the **current window's** dropdown, waits for it and checks it (its title, then
   its page object's `verifyDisplayed()`).
3. Either way the window becomes current, and you get its page object.

```ts
const price = await windows.switchToWindow<PricePage>(Window.PRICE_ITEM);   // opens Price from Home's dropdown
await windows.switchToWindow(Window.ITEM_WINDOW);                           // opens it from Price's dropdown
await windows.switchToWindow(Window.PRICE_ITEM);                            // already open: only switches back
await windows.switchToWindow(Window.HOME);                                  // back to the first window
```

Opening from the current window matters: a window whose option is only in Price's dropdown must be opened while
Price is current.

## `open(action, title)`: open a window with your own action and go to it

For a window the dropdown does not open: a link, a tile, a URL. You pass what opens it; the navigator waits for
the window that appears, checks its title and makes it current.

```ts
await windows.open(() => pages.home().page.getByRole('link', { name: 'Report' }).click(), 'Report');
await windows.open(() => page.goto(priceUrl), 'Price Item');   // an app window: windows.current() is a PricePage
```

It finds the window in any of three ways, and logs which:

| What happened | Log |
|---|---|
| a new tab opened | `[WINDOW] "Report" opened a new window from "Home"` |
| a tab already open has that title | `[WINDOW] "Report" is an already open window (reused), not a new one` |
| the same tab now shows that title | `[WINDOW] "Report" replaced "Home" in the same window` |

If none happens within `NAVIGATION_TIMEOUT_MS`, it fails and lists the titles of the open windows. More:
[Windows opened by URL or by your own click](page-objects.md#windows-opened-by-url-or-by-your-own-click).

## `switchTo(title)`: go to a window that is already open, by title

For a window that is open but that the navigator did not open: a popup the app opened by itself, a redirect.

1. It finds the window with `window(title)` (below).
2. It gives it the right page object. If the title is an app window, it gets that window's page object (a
   `PricePage` for `Price Item`); the first tab is Home; anything else is a `GenericPage`.
3. It makes it current.

It **never opens** a window: if none has the title, it fails with `No open window has the title "..."`.

```ts
// after a login, the app itself opened Price in a new tab
await windows.switchTo('Price Item');          // windows.current() is now a PricePage
await windows.switchToWindow(Window.PRICE_ITEM);   // it is known now: switches, does not open a second one
```

`switchTo` and `switchToWindow` compared:

| | `switchToWindow(Window.PRICE_ITEM)` | `switchTo('Price Item')` |
|---|---|---|
| Takes | a name from `Window.ts` | any window title |
| Window not open | opens it from the dropdown | fails |
| Checks | title and `verifyDisplayed()` | only that it exists |
| Returns | the page object | the browser page |

## `window(title)`: find an open window by title, without going to it

Returns the browser page of an open window, and **leaves the current window as it is**. It looks first in the
windows the navigator opened, then in every open tab.

```ts
// on Price, check the report popup, and stay on Price
const report = await windows.window('Report');
await expect(report.getByRole('heading', { name: 'Summary' })).toBeVisible();
windows.current();   // still the PricePage: grid steps still use the Price grid
```

Use it to read or check something in another window. To act there for several steps, use `switchTo` instead.

## The helpers, by example

```ts
windowWithTitle('Price Item');   // Window.PRICE_ITEM: an app window, so switchTo gives it a PricePage
windowWithTitle('Home');         // undefined: Home is always the scenario's first tab, never found by title
windowWithTitle('Report');       // undefined: not an app window, so switchTo gives it a GenericPage

await findByTitle(tabs, 'Report');   // the first tab titled "Report", or: No open window has the title "Report"
await titleOf(closingTab);           // "" instead of an error
```

## Things to know

- **A window's name in `Window.ts` is also its title.** `switchToWindow` checks it; `switchTo` and `window` find it.
- **One window, one page object.** Coming back to a window gives the same page object, so a grid picked there
  (`I use the grid with column ...`) is still picked.
- **A window replaced in the same tab** (opening Unique Window from Price Item loads it into the Price tab) is a new
  page: going back to Price opens it again.
- **Each scenario has its own windows.** Nothing is shared between scenarios or workers.

See also: [multiple-grids.md](multiple-grids.md) (grids on several windows) and
[page-objects.md](page-objects.md#windows-popups-windows).
