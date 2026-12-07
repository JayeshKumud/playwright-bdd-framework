# Finding and writing locators

How to find an element in the browser, choose a selector that keeps working, and write it in a locator file.

## 1. How a locator gets used

```
readonly searchInput = this.page.locator('#search-input')   (a lazy Locator: nothing searched yet)
        │
.fill('Ada')                     →  waits until exactly one element matches, is visible and editable,
                                    up to ACTION_TIMEOUT_MS, then types
```

Playwright locators are **strict**: an action fails if the selector matches more than one element. That is a
feature: it shows that a selector is not specific enough. Use `.first()` only when any of the matches will do.

## 2. Finding the element

### Let Playwright suggest one (codegen)

```bash
npm run bdd:codegen -- http://127.0.0.1:8000   # in the repository root: the installed Edge, nothing downloaded
```

Click the element; codegen shows the locator it would use (`getByRole('button', { name: 'Search' })`). Paste it
into the page object on `this.page`.

### Pick it in the inspector

Run a scenario with `PWDEBUG=1` (PowerShell: `$env:PWDEBUG='1'`). The Playwright Inspector opens; its
**Pick locator** button shows a locator for whatever you hover, and you can type a selector to see what it matches.

### DevTools

Right-click → Inspect. In the Console, `document.querySelectorAll('#items-table tr.item-row').length`
tells how many elements a CSS selector matches. It must be 1 for an action (or the count you expect for a list).

## 3. Which selector to choose

In order of preference:

| Kind | Example | Why |
|---|---|---|
| test id | `[data-testid='save']` | made for tests; does not change with layout or text |
| role and name | `role=button[name='Save']` | what the user sees; also checks accessibility |
| a stable id | `#search-input` | short and unique, if the app does not generate it |
| label or placeholder | `[placeholder='Search by name']` | what the user reads |
| text | `text=No items found.` | for messages; breaks when the wording changes |
| CSS structure | `#items-table tbody tr.item-row` | for rows and lists |
| XPath | `xpath=//td[2]` | last resort |

Avoid generated ids (`#ember123`, `#mat-input-7`), long CSS paths (`div > div:nth-child(3) > span`) and
styling classes (`.btn-primary`).

## 4. Selector strings

Page objects use the `getBy...` methods directly. Only the grid locator files (`PageElements`) take selector
strings, where the methods are written as their string forms:

| Method | String |
|---|---|
| `getByRole('button', { name: 'Save' })` | `role=button[name='Save']` |
| `getByRole('button', { name: 'Save', exact: true })` | `role=button[name='Save' s]` |
| `getByText('Saved')` | `text=Saved` |
| `getByText('Saved', { exact: true })` | `text="Saved"` |
| `getByTestId('save')` | `[data-testid='save']` (or `internal:testid=[data-testid="save"s]`) |
| `getByPlaceholder('Search')` | `[placeholder='Search']` |
| `getByLabel('Email')` | `internal:label="Email"i` |

Useful Playwright CSS extensions:

| Selector | Matches |
|---|---|
| `td:text-is('Ada')` | a `td` whose whole text is `Ada` |
| `td:has-text('Ada')` | a `td` containing `Ada` (case-insensitive) |
| `tr:has(td:text-is('Ada'))` | a row with such a cell |
| `button:visible` | only visible buttons |
| `#form >> role=button[name='Save']` | the Save button inside `#form` |

## 5. Writing it in the page object

### Quotes

The code uses single quotes, so a CSS selector with quotes in it goes between double quotes:
`this.page.locator("button[data-testid^='dropdown-menu']")`. In a grid's JSON file, the same: **single quotes
inside the selector**:

```json
"save": "role=button[name='Save']"
```

If you need a double quote, escape it: `"text=\"Saved\""`.

### One locator for many elements (a value)

A method that takes the value:

```ts
rowByName(name: string): Locator {
  return this.page.getByRole('row').filter({ hasText: name });
}
```

### An element inside another one

```ts
readonly rows = this.plainPage.locator('#items-table tbody tr.item-row');

const row = this.rows.filter({ hasText: name });
await expect(row.locator('.col-name')).toHaveText(name);
```

### A cell or button in a grid row

Use [`GridLibrary`](page-objects.md#grids-gridlibrary) instead of writing row selectors yourself:

```ts
await grid.elements({ Name: 'Ada Lovelace' }, 'button', 'Actions');
```

## 6. Common mistakes

| Symptom | Cause | Fix |
|---|---|---|
| `strict mode violation: ... resolved to 3 elements` | selector too broad | add the parent, a role name, or `:text-is` |
| timeout waiting for the locator | wrong selector, element in a popup, or not shown yet | check it in the inspector; for a popup use `windows.open` |
| works locally, fails in CI | generated id, or different viewport | use a stable attribute; check `VIEWPORT_WIDTH` |
| `Property 'x' does not exist on type ...` (typecheck) | name typo, or the element is on another page object | check the page object's properties |
| text match fails on `"Ada "` | extra spaces | `:text-is` trims; `GridLibrary` ignores spaces around values |

## 7. Checking a locator

- In a step, `await expect(locator).toHaveCount(1)` proves it is unique.
- `npm run bdd:test:headed -- --grep "my scenario"` shows the browser.
- `PWDEBUG=1` pauses before each action and highlights the element.
- A failed scenario's trace (`npm run bdd:report:html`, then the trace) shows the DOM at every action, so you
  can try selectors against the page as it was.
