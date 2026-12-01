# playwright-bdd-framework

BDD test framework in TypeScript: Cucumber features run by **Playwright Test** through
[playwright-bdd](https://vitalets.github.io/playwright-bdd). It covers:

- **GUI**: page objects with JSON locator files, a grid library and window (popup) switching.
- **Self-healing locators**: a selector that stops matching is replaced by the element that best matches its last
  known fingerprint, and the heal is reported with what to fix ([docs/healing.md](docs/healing.md)), like the Java
  framework.
- **API**: typed API clients. They use the same browser context as the GUI steps, so cookies and session are
  shared.
- **Reports**: Allure, the Playwright HTML report, and Cucumber HTML/JSON. Every report gets a screenshot after
  each GUI step; failed scenarios also get a full-page screenshot, the trace and the video.

**New to the framework?** Start with [docs/getting-started.md](docs/getting-started.md): where to start, and how to
write a feature, steps, a page object, test data and an API client, step by step.

**Documentation** is in [docs/](docs/README.md): architecture, fixtures, hooks, shared data, and a page mapping
every part of the Java framework to its equivalent here ([docs/java-equivalents.md](docs/java-equivalents.md)).

**Everything lives in this `tests/module-tests/` folder** (package.json, config, code), so the folder can be dropped into an
application repository without touching anything outside it.

## Quick start

```bash
cd tests/module-tests
npm install                     # or `npm run install:app` inside an application repository (its .npmrc, e.g. JFrog)
npm run browsers:install        # Chromium for Playwright, once per machine
npm test                        # all scenarios
npm run allure:serve            # open the Allure report of the last run
```

The examples test the sample app (`sample-target-app`, FastAPI) on `http://127.0.0.1:8000`:
`uv run uvicorn app.main:app --port 8000`.

| Command | What it runs |
|---|---|
| `npm test` | everything (cleans the last results, generates the tests, runs them) |
| `npm run test:ui` / `test:api` / `test:e2e` / `test:smoke` | one tag |
| `npm run test:windows` | the real application's scenarios (needs `REAL_APP=true`, see [running-tests.md](docs/running-tests.md#real-application-scenarios)) |
| `npm test -- --grep @api --grep-invert @smoke` | by tag or scenario name (`--grep` is a regular expression, not a tag expression) |
| `TAGS="@api and not @smoke" npm test` (PowerShell: `$env:TAGS='@api and not @smoke'; npm test`) | a Cucumber tag expression (`and`, `or`, `not`, brackets), like `-Dcucumber.filter.tags` |
| `npm run test:headed` | with a visible browser, one worker |
| `npm run test:healing` | the self-healing scenarios |
| `npm run test:unit` | unit tests of the framework (healing engine), no app needed |
| `SUITES=@CustomerSuite,@PriceSuite npm test` | suites at the same time, for pipelines ([execution-modes.md](docs/execution-modes.md)) |
| `npm run typecheck` | TypeScript check of the whole framework |
| `npm run format` / `format:check` | format the code with Prettier (4 spaces, 120 columns, like the Java framework), or check it; IDEs format on save ([code-formatting.md](docs/code-formatting.md)) |
| `npm run allure:generate` then `allure:open` | static Allure report in `reports/allure` |
| `npm run report:html` | Playwright's HTML report (traces open in it) |
| `reports/extent/index.html`, `reports/run-summary.html` | the Extent-style report and the run summary ([reporting.md](docs/reporting.md)) |
| `reports/healing/healing-report.html` | the self-healing report: which locators healed and what to change ([healing.md](docs/healing.md)) |
| `npm run steps:list` | every step definition, to find an existing step |

Settings come from `env/dev.env`, or from another file with `TEST_ENV=ci`
(PowerShell: `$env:TEST_ENV='ci'; npm test`). A real environment variable wins, then `env/local.env`
(your own overrides, not committed), then the env file.

## Layout

```
tests/module-tests/
├── features/                     Gherkin, by area: ui/ api/ e2e/ windows/ (real application)
├── src/
│   ├── fixtures/test.ts          test.extend: every fixture, Given/When/Then, step screenshot hook
│   ├── steps/                    step definitions, by area
│   ├── pages/                    page objects, GridLibrary, WindowNavigator, PageElements
│   │   └── locators/*.json       selectors, one file per page or grid
│   ├── api/                      API clients (CustomersApi) and the scenario's API log
│   ├── healing/                  self-healing locators: Healer, fingerprints, scoring (docs/healing.md)
│   ├── reporting/                Extent-style report, run summary, healing report (Playwright reporters)
│   ├── core/                     ScenarioState + typed keys, Cleanup, unique names, ${variables}
│   └── config/env.ts             typed settings from env/*.env
├── testdata/requests/*.json      JSON request templates (docs/request-templates.md)
├── healing/fingerprints.json     the self-healing baseline (commit it; updated by local runs)
├── env/                          dev.env, ci.env (local.env for your own, git-ignored)
└── playwright.config.ts          runner, reporters, browser settings
```

Generated, never edited and never committed: `.features-gen/` (tests made from the features),
`reports/` (all reports, Allure results, traces and videos).

## How a scenario runs

`bddgen` turns each scenario into a Playwright test, and Playwright runs those tests in parallel workers.
Steps ask for **fixtures** by name, and each scenario gets fresh instances of them:

```ts
When('I search the customers page for that customer', async ({ pages, data }) => {
  await pages.customers().open();
  await pages.customers().search(data.get(Keys.CUSTOMER).name);
});
```

| Fixture | What it is |
|---|---|
| `page`, `context` | Playwright's. One browser context per scenario. |
| `windows` | the windows of the scenario: `open(action, title)`, `switchTo(title)`, `current` |
| `healer` | self-healing of the scenario's locators; steps can read its heals (`healer.events()`) |
| `pages` | the page objects of the scenario: `pages.customers()`, `await pages.price()` (agentic-qa-java's `Pages`) |
| `customersApi`, ... | API clients on `context.request`: same cookies and session as the GUI |
| `data` | data shared between the steps of a scenario, under typed keys (`core/keys.ts`) |
| `cleanup` | clean-up actions run after the scenario, newest first |

A fixture is only created if a step asks for it, so API-only scenarios don't open a page.

**Data and clean-up.** Names in features are made unique per scenario ("Ada Lovelace" becomes
"Ada Lovelace 3f9c2a1b"), so parallel runs never clash. Customers created through `customersApi.create` (or
passed to `customersApi.track`) are deleted after the scenario, even when it fails. They are deleted while the
browser context is still open.

### Adding a page

1. `src/pages/locators/orders.json`: `{ "submit": "#submit", "row": "tr:has(td:text-is('ID'))" }`.
2. `src/pages/OrdersPage.ts`: `this.el = new PageElements(page, locators)`, then `this.el.get('submit')` and
   `this.el.get('row', { ID: '42' })`.
3. Add a method to `src/pages/Pages.ts`: `orders(): OrdersPage { return this.get(OrdersPage, this.windows.first); }`,
   then use `pages.orders()` in the steps.

### Grids

`page.grid()` returns a `GridLibrary`, with the same functions as agentic-qa-java's. Columns are named by their
header text; rows are found by `{ header: value, ... }` and must show every value:

```ts
const grid = await pages.customers().grid().waitUntilLoaded();
await grid.cells('Name', 'Ada Lovelace');                           // the Name cells showing "Ada Lovelace"
await grid.cells({ Name: 'Ada Lovelace' }, 'Status');               // the Status cells of those rows
await grid.values({ Role: 'Admin' }, 'Name');                       // the Name of every row matching all the values
await grid.elements({ Booking: 'Booking A' }, 'checkbox');          // checkbox|radio|button|link|input|dropdown|image or CSS
await grid.elements({ Booking: 'Booking A' }, 'button', 'Actions'); // in their Actions column
await grid.columnValues('Name');
```

Every function returns all matching rows; add `.first()` or `.nth(i)` for one of them.

`locators/grid.ag-grid.json` is for AG Grid. `grid.customers-table.json` shows how to describe a plain HTML table.

## Moving into the application repository

Copy this `module-tests/` folder into the application repository's `tests/` folder, beside the existing tests, so it
ends up at `tests/module-tests/`. It has its own `package.json`, so the application's `package.json` and its existing
Playwright tests are not touched. Then run `cd tests/module-tests && npm install`. In CI, run from
`tests/module-tests/`: `npm ci && npx playwright install --with-deps chromium && TEST_ENV=ci npm test`, then publish
`tests/module-tests/reports`.
