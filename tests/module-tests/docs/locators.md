# Locators

A page object finds its elements in one of two ways:

| | Where the locators are | Used by |
|---|---|---|
| [In the page object](#locators-in-page-objects), with Playwright's own methods | `this.page.getByRole(...)` in the class | `HomePage`, `SharedElements`, and new page objects |
| [In a JSON locator file](#locators-in-json-files), looked up by name | `src/pages/locators/<page>.json` | the grids (always), and page objects not moved yet |

Both heal themselves ([healing.md](healing.md)), and steps never see either: they call the page object's methods.

## Locators in page objects

Write locators exactly as in plain Playwright, on `this.page`, which every page object has from
[`PageComponent`](../src/pages/PageComponent.ts):

```ts
export class SignInPage extends PageComponent {
  readonly username = this.page.getByLabel('Username or email');
  readonly password = this.page.getByLabel('Password');
  readonly signIn   = this.page.getByRole('button', { name: 'Sign in' });
  readonly error    = this.plainPage.getByText('Invalid username or password');   // may be missing: never healed

  row(name: string): Locator {                                                      // a value: a parameter
    return this.page.getByRole('row').filter({ hasText: name });
  }

  async login(user: string, password: string): Promise<void> {
    await this.username.fill(user);
    await this.password.fill(password);
    await this.signIn.click();
  }
}
```

- **Every Playwright method that finds elements** works: `getByRole`, `getByText`, `getByLabel`, `getByPlaceholder`,
  `getByAltText`, `getByTitle`, `getByTestId`, `locator` (CSS, XPath, `text=`), and everything chained on them:
  `filter({ hasText, hasNotText, has, hasNot, visible })`, `first`, `last`, `nth`, `and`, `or`, `getBy*` again.
  Options (`name`, `exact`, `checked`, `level` ...) too. Text is a plain string: `getByText('Welcome back')` matches
  it anywhere, in any case; add `{ exact: true }` for the whole text, case included.
- **Take them with "Pick locator"**: the Playwright VS Code extension's *Pick locator*, or
  `npx playwright codegen --channel msedge <url>` (the installed Edge, nothing downloaded). Paste what it gives after
  `this.page.`.
- **They heal themselves.** When one stops matching, the element that looks most like it did is used, the test goes
  on, and the heal says which line to change and what to write there:
  ```
  [HEAL] HEALED getByRole('button', { name: 'Sign in' }): 'getByRole('button', { name: 'Sign in' })' -> 'getByRole('button', { name: 'Log in', exact: true })'
         (score 0.71, runner-up 0.29) on https://... - update src/pages/fe-module/SignInPage.ts:5
  ```
- **`this.plainPage`** for elements that may legitimately be missing (an error message, result rows, a banner that
  comes and goes): a heal there could find a look-alike and make a check pass that should fail. Counts, `not.`
  checks and "hidden" checks never heal on `this.page` either.
- **Values are parameters**: where a locator file has a placeholder (`textButton` with `TEXT`), the method takes the
  value (`textButton(text)`). Each value is its own element for healing, so `textButton('Admin')` never heals to
  the "Log Out" button.
- **Keep it short: one call, two at most.** `getByRole('button', { name: 'Search Data', exact: true })` rather than
  `locator(...).and(...).filter(...)`. A second call is for scoping: the input inside the dropdown with a label,
  `locator('.dropdownV2-container', { has: this.page.getByText(label, { exact: true }) }).getByTestId('dropdown-v2-input')`.
  Longer chains are shown once, in [`UniquePage`](../src/pages/fe-module/UniquePage.ts), for reference.
- **`.describe()` is optional.** Without it, reports name the element by its locator code and the line to fix,
  which is usually clear enough. Add it only where the code says little (`locator('.x-btn-3')`).
- **Exact text** like a selector's `:text-is('Log Out')`: `getByText('Log Out', { exact: true })`, or, for the
  element around it, `filter({ has: this.page.getByText('Log Out', { exact: true }) })`.
- **Elements inside an iframe** (`this.page.frameLocator(...)`) work, but do not heal: healing scans the main frame.
- **Typos are type errors**: `npm run bdd:typecheck` checks every locator, unlike element names in a locator file.

Other classes that are not page objects (like `SharedElements`) get the same with
`healingPage(page, 'SharedElements')` and `plainPage(page)` from [`healing/HealingPage.ts`](../src/healing/HealingPage.ts).

## Locators in JSON files

Each page (and each kind of grid) can have one JSON file under [src/pages/locators](../src/pages/locators), and the
page object looks elements up by name when it uses them:

```ts
static readonly LOCATORS = 'items';           // src/pages/locators/items.json

constructor(page: Page) {
  super(page);
  this.el = new PageElements(page, ItemsPage.LOCATORS);
}

async search(name: string): Promise<this> {
  await this.el.get('searchInput').fill(name);
  await this.el.get('searchButton').click();
  ...
}
```

When the app changes an id, you fix it in the JSON file and the TypeScript stays as it is.

## File format

```json
{
  "_comment": "Keys starting with _ are ignored.",

  "searchInput": { "selector": "#search-input", "description": "search by name input" },
  "addButton": "#add-item-button",
  "row": "tr:has(td:text-is('NAME'))"
}
```

| Field | Default | Meaning |
|---|---|---|
| `selector` | required | any Playwright selector: CSS, `text=...`, `role=button[name="Save"]`, `xpath=...`, chained with `>>` |
| `description` | the name | readable name, from `el.describe(name)`, for failure messages and heal reports |
| `heal` | `true` | self-healing ([healing.md](healing.md)); `false` for elements that may legitimately be missing (result rows, a "nothing found" message, a closing dropdown) |

A plain string (`"addButton": "#add-item-button"`) is short for `{ "selector": "#add-item-button" }`.

### Placeholders

A selector can hold placeholders in **upper case**. `get` replaces each one with the value given:

```json
"row": "tr:has(td:text-is('NAME'))",
"option": "role=option[name='OPTION']"
```

```ts
await this.el.get('row', { NAME: 'Ada Lovelace' }).click();
await this.el.get('option', { OPTION: 'Price Item' }).click();
```

Single quotes in the value are escaped (`O'Brien` → `O\'Brien`), so values can be put between `'...'` in the
selector. Every occurrence of the placeholder is replaced; pick names that cannot appear in the rest of the
selector (`NAME`, not `a`).

## `PageElements`

[`PageElements`](../src/ui/PageElements.ts) binds one locator file to one `Page`:

| Method | Returns |
|---|---|
| `get(name, params?)` | a Playwright `Locator` for the element, placeholders replaced; self-healing unless `"heal": false` ([healing.md](healing.md)) |
| `selector(name, params?)` | the selector string, for building other selectors (used by `GridLibrary`); never healed |
| `describe(name)` | the description, or the name |

- **Looked up on use.** `el.get('searchInput')` is called every time the element is used. A `Locator` is lazy
  anyway: it finds the element when an action or assertion runs, and waits for it.
- **Typos fail clearly.** An unknown name fails with `"serchInput" is not in the locators/items.json; add it there`.
- **The file is found by its name**: `new PageElements(page, 'items')` reads
  `src/pages/locators/items.json`, once per worker. A wrong name fails when the page object is created, with
  the names of the files there are (`No locator file "item": src/pages/locators/ has common, items, ...`).

## Adding elements

1. Find a selector that matches exactly one element (see [locator-guide.md](locator-guide.md)).
2. Add it to the page's file with a description.
3. Use it in the page object: `this.el.get('name')`.

`npm run bdd:typecheck` does not check element names (they are strings); a wrong name fails when the step runs.
