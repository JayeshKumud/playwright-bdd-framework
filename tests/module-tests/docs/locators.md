# Locators in JSON files

Page objects hold no selectors. Each page (and each kind of grid) has one JSON file under
[src/pages/locators](../src/pages/locators), and the page object looks elements up by name when it uses them:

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
- **The file is found by its name**, the same as agentic-qa-java: `new PageElements(page, 'items')` reads
  `src/pages/locators/items.json`, once per worker. A wrong name fails when the page object is created, with
  the names of the files there are (`No locator file "item": src/pages/locators/ has common, items, ...`).

## Compared with the Java framework

| Java | Here |
|---|---|
| `src/main/resources/locators/<page>.json` | `src/pages/locators/<page>.json` |
| `LocatorRepository` reads and caches the file | `PageElements` reads and caches the file |
| `new PageElements(page, healer, LOCATORS)` with `LOCATORS = "items"` | `new PageElements(page, ItemsPage.LOCATORS)` with `LOCATORS = 'items'`; the scenario's healer is found from the page |
| `el.get(name)` → `Locator` | the same |
| `el.within(parent, name)` | `parent.locator(this.el.selector(name))` |
| `"heal": true / false` | the same (default true); see [healing.md](healing.md) |
| placeholders | upper-case placeholders: `get('row', { NAME: ... })` |

## Adding elements

1. Find a selector that matches exactly one element (see [locator-guide.md](locator-guide.md)).
2. Add it to the page's file with a description.
3. Use it in the page object: `this.el.get('name')`.

`npm run bdd:typecheck` does not check element names (they are strings); a wrong name fails when the step runs.
