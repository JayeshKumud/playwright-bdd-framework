# playwright-bdd-framework

BDD test framework in TypeScript: Cucumber features run by **Playwright Test** through
[playwright-bdd](https://vitalets.github.io/playwright-bdd). It covers:

- **GUI**: page objects with JSON locator files, a grid library and window (popup) switching.
- **Self-healing locators**: a selector that stops matching is replaced by the element that best matches its last
  known fingerprint, and the heal is reported with what to fix ([docs/healing.md](docs/healing.md)).
- **API**: typed API clients. They use the same browser context as the GUI steps, so cookies and session are
  shared.
- **Reports**: Allure, an Extent-style report, the run summary and the Playwright HTML report, published to
  Allure Docker Service and (zipped) JFrog Artifactory at the end of a pipeline run. Every step shows its data table, its API
  requests and responses, and a screenshot after each GUI step; failed scenarios also get a full-page screenshot, the trace and the video.

**Setting it up in an existing application repository?** Follow
[docs/setup-in-existing-repo.md](docs/setup-in-existing-repo.md): step by step, with a check after each step.

**New to the framework?** Start with [docs/getting-started.md](docs/getting-started.md): where to start, and how to
write a feature, steps, a page object, test data and an API client, step by step.

**Documentation** is in [docs/](docs/README.md): architecture, fixtures, hooks, shared data, locators and healing.

**The code lives in this `tests/module-tests/` folder** (config, features, steps, pages, env files). **Its libraries
and commands are in the repository's root `package.json`**, the same one the application's developers use: the
framework's devDependencies are added to it, and its scripts all start with `bdd:` so they do not clash with the
application's own `test`, `format`, ... scripts.

- `npm install` and `npm run bdd:...` run in the repository root, where `package.json` (and `.npmrc`, for example
  JFrog) is. `npm run` also works from any folder below it.
- `npx bddgen` and `npx playwright ...` (without `-c`) run in `tests/module-tests/`, where `playwright.config.ts` is.

## Quick start

```bash
npm install                         # in the repository root, once (uses the root .npmrc, for example JFrog)
npm run bdd:test                    # all scenarios
npm run bdd:allure:serve            # open the Allure report of the last run
```

The examples test the sample app (`sample-target-app`, FastAPI) on `http://127.0.0.1:8000`:
`uv run uvicorn app.main:app --port 8000`.

| Command | What it runs |
|---|---|
| `npm run bdd:test` | everything (cleans the last results, generates the tests, runs them) |
| `npm run bdd:test:ui` / `bdd:test:api` / `bdd:test:e2e` / `bdd:test:smoke` | one tag |
| `npm run bdd:test:windows` | the real application's scenarios (needs `REAL_APP=true`, see [running-tests.md](docs/running-tests.md#real-application-scenarios)) |
| `npm run bdd:test -- --grep @api --grep-invert @smoke` | by tag or scenario name (`--grep` is a regular expression, not a tag expression) |
| `TAGS="@api and not @smoke" npm run bdd:test` (PowerShell: `$env:TAGS='@api and not @smoke'; npm run bdd:test`) | a Cucumber tag expression (`and`, `or`, `not`, brackets), like `-Dcucumber.filter.tags` |
| `npm run bdd:test:headed` | with a visible browser, one worker |
| `npm run bdd:codegen -- <url>` | opens the page in the installed Edge with the Playwright Inspector: **Pick locator** gives the locator to paste after `this.page.` |
| `npm run bdd:open` | Playwright UI mode (`playwright test --ui`): pick, run and watch scenarios; run it again after changing a `.feature` file |
| `npm run bdd:test:healing` | the self-healing scenarios |
| `npm run bdd:healing:accept` | takes a pipeline's new fingerprints into `healing/fingerprints.<env>.json` ([healing.md](docs/healing.md#accepting-a-pipelines-fingerprints)) |
| `npm run bdd:test:unit` | unit tests of the framework (healing engine), no app needed |
| `SUITES=@ItemSuite,@PriceSuite npm run bdd:test` | suites at the same time, for pipelines ([execution-modes.md](docs/execution-modes.md)) |
| `npm run bdd:typecheck` | TypeScript check of the whole framework |
| `npm run bdd:format` / `bdd:format:check` | format the code with Prettier (4 spaces, 120 columns), or check it; IDEs format on save ([code-formatting.md](docs/code-formatting.md)) |
| `npm run bdd:allure:generate` then `bdd:allure:open` | static Allure report in `reports/allure` |
| `npm run bdd:report:html` | Playwright's HTML report (traces open in it) |
| `reports/extent/index.html`, `reports/run-summary.html` | the Extent-style report and the run summary ([reporting.md](docs/reporting.md)) |
| `reports/healing/healing-report.html` | the self-healing report: which locators healed and what to change ([healing.md](docs/healing.md)) |
| `npm run bdd:steps:list` | every step definition, to find an existing step |

Settings come from `env/dev-z.env`, or from another file with `TEST_ENV=kt-1`
(PowerShell: `$env:TEST_ENV='kt-1'; npm run bdd:test`), and from `env/common.env` for what every environment shares.
A real environment variable wins, then `env/local.env` (your own overrides, not committed), then the environment's
file, then `env/common.env`. Module URLs come from `getUrl(moduleName)`: `https://<NAMESPACE><BASE_DOMAIN>` in dev-z
([running-tests.md](docs/running-tests.md#module-urls)).

## Layout

```
tests/module-tests/
├── features/                     Gherkin, by area: ui/ api/ e2e/ windows/ (real application)
├── src/
│   ├── fixtures/test.ts          test.extend: every fixture, Given/When/Then, step screenshot hook
│   ├── steps/                    step definitions, by area
│   ├── pages/                    page objects, one folder per module; Pages, Window, grids (the lists)
│   │   ├── shared/               SharedElements, CommonActions, WindowNavigator
│   │   └── locators/grid.*.json  grid selectors, one file per kind of grid
│   ├── ui/                       GridLibrary (finds and reads grids), GridActions (acts on them), PageElements
│   ├── api/                      API clients (ItemsApi) and the scenario's API log
│   ├── healing/                  self-healing locators: Healer, fingerprints, scoring (docs/healing.md)
│   ├── reporting/                Extent-style report, run summary, healing report (Playwright reporters)
│   ├── core/                     ScenarioState + typed keys, Cleanup, unique names, ${variables}
│   └── config/env.ts             typed settings from env/*.env
├── testdata/requests/*.json      JSON request templates (docs/request-templates.md)
├── healing/fingerprints.*.json   the self-healing baselines, one per environment (commit them; updated by local runs)
├── env/                          dev-z.env, kt-1.env, common.env (local.env for your own, git-ignored)
└── playwright.config.ts          runner, reporters, browser settings
```

Generated, never edited and never committed: `.features-gen/` (tests made from the features),
`reports/` (all reports, Allure results, traces and videos).

## How a scenario runs

`bddgen` turns each scenario into a Playwright test, and Playwright runs those tests in parallel workers.
Steps ask for **fixtures** by name, and each scenario gets fresh instances of them:

```ts
When('I search the items page for that item', async ({ pages, data }) => {
  await pages.items().open();
  await pages.items().search(data.get(Keys.ITEM).name);
});
```

| Fixture | What it is |
|---|---|
| `page`, `context` | Playwright's. One browser context per scenario. |
| `windows` | the windows of the scenario: `switchToWindow(Window.X)`, `open(action, title)`, `switchTo(title)`, `current()` (the page object of the window it is on) |
| `healer` | self-healing of the scenario's locators; steps can read its heals (`healer.events()`) |
| `pages` | the page objects of the scenario: `pages.items()`, `pages.price()` |
| `itemsApi`, ... | API clients on `context.request`: same cookies and session as the GUI |
| `data` | data shared between the steps of a scenario, under typed keys (`core/keys.ts`) |
| `cleanup` | clean-up actions run after the scenario, newest first |

A fixture is only created if a step asks for it, so API-only scenarios don't open a page.

**Data and clean-up.** Names in features are made unique per scenario ("Ada Lovelace" becomes
"Ada Lovelace 3f9c2a1b"), so parallel runs never clash. Items created through `itemsApi.create` (or
passed to `itemsApi.track`) are deleted after the scenario, even when it fails. They are deleted while the
browser context is still open.

### Adding a page

1. `src/pages/<module>/OrdersPage.ts` (for example `src/pages/fe-module/`): `extends PageComponent`, one property
   per element, `readonly submit = this.page.getByRole('button', { name: 'Submit' });`, and a method for one that
   takes a value, `row(id: string) { return this.page.getByRole('row').filter({ hasText: id }); }`.
2. Add a method to `src/pages/Pages.ts`: `orders(): OrdersPage { return this.get(OrdersPage); }`,
   then use `pages.orders()` in the steps.

### Grids

`page.grid()` returns a `GridLibrary`. Columns are named by their
header text; rows are found by `{ header: value, ... }` and must show every value:

```ts
const grid = await pages.items().grid().waitUntilLoaded();
await grid.cells('Name', 'Ada Lovelace');                           // the Name cells showing "Ada Lovelace"
await grid.cells({ Name: 'Ada Lovelace' }, 'Status');               // the Status cells of those rows
await grid.values({ Role: 'Admin' }, 'Name');                       // the Name of every row matching all the values
await grid.elements({ Item: 'Item A' }, 'checkbox');          // checkbox|radio|button|link|input|dropdown|image or CSS
await grid.elements({ Item: 'Item A' }, 'button', 'Actions'); // in their Actions column
await grid.columnValues('Name');
```

Every function returns all matching rows; add `.first()` or `.nth(i)` for one of them. What a test does to a grid
(resize, filter, check, click) is in `grid.actions()`, a `GridActions`:

```ts
await grid.actions().resizeColumn('Name', 20);
await grid.actions().setChecked({ Item: 'Item A' }, true);
```

`locators/grid.ag-grid.json` is for AG Grid. `grid.items-table.json` shows how to describe a plain HTML table.

## Moving into the application repository

1. Copy this `module-tests/` folder into the application repository's `tests/` folder, beside the existing tests,
   so it ends up at `tests/module-tests/`. There is no `package.json` in it: the framework uses the application's.
2. In the application's root `package.json`, add the `devDependencies` of this repository's
   [package.json](../../package.json) that it does not have yet (`playwright-bdd`, `allure-playwright`,
   `allure-commandline`, `dotenv`, ...), and all its `bdd:*` scripts. The scripts start with `bdd:`, so they do not
   replace the application's own.
3. Run `npm install` in the application's root. It uses the root `.npmrc`, so the libraries come from the same
   registry (for example JFrog) as the application's.

Things to check when merging:

- **Versions.** If the application already has `@playwright/test`, `typescript` or `prettier`, keep its version and
  do not add a second one. `playwright-bdd` needs a recent `@playwright/test`: if `npm install` reports a peer
  dependency conflict, choose the `playwright-bdd` version that matches the application's Playwright.
- **`"type"`.** The framework is CommonJS. If the application's `package.json` has `"type": "module"`, add a
  `tests/module-tests/package.json` with only `{ "type": "commonjs" }` in it, or the code fails to load (then run
  `npm run bdd:...` from the root, as npm would stop at that file).

In CI, in the repository root: `npm ci && TEST_ENV=kt-1 npm run bdd:test`, then publish `tests/module-tests/reports`.
The scenarios run in the Edge installed on the agent (`BROWSER_CHANNEL=msedge`), so no browser is downloaded: use an
agent with Edge (Windows agents have it). kt-1 records a video of failed scenarios (`VIDEO=retain-on-failure`), which
needs Playwright's ffmpeg: run `npx playwright install ffmpeg` once on the agent, or set `VIDEO=off` in the job.
