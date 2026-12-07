# Workflow: architecture and control flow

The framework's parts and how a run flows through them, in block diagrams. The diagrams are plain text, so they show
in any Markdown preview (VS Code, IntelliJ, GitHub) without an extension. [architecture.md](architecture.md) and
[execution-flow.md](execution-flow.md) explain the same in more detail; their diagrams are Mermaid, which VS Code's
built-in preview draws only with a Mermaid extension.

How to read the diagrams:

```text
┌──────┐
│ part │   a part: a folder, a file, a process, a stage
└──────┘
   │
   ▼       then / calls (the label next to it says what is handed over)
──►        goes to, writes to
◄──        needs, reads from
? ── no ──► a decision: the branch it takes when the answer is on the arrow
```

| # | Diagram | Answers |
|---|---|---|
| 1 | [Architecture: the layers](#1-architecture-the-layers) | which parts there are, and who calls whom |
| 2 | [The run, end to end](#2-the-run-end-to-end) | what `npm run bdd:test` does, in order |
| 3 | [Processes and workers](#3-processes-and-workers) | what runs where, and what runs side by side |
| 4 | [One scenario](#4-one-scenario-control-flow) | the control flow of a scenario: hooks, steps, failure, tear-down, retry |
| 5 | [Inside a GUI step](#5-inside-a-gui-step) | from a step to the browser, with self-healing |
| 6 | [Inside an API step](#6-inside-an-api-step) | from a step to the API, and what is attached |
| 7 | [Fixtures](#7-fixtures-what-is-created-from-what) | what is created from what, and the tear-down order |
| 8 | [A window switch](#8-a-window-switch) | how `switchToWindow` finds or opens a window |
| 9 | [Settings](#9-settings-where-a-value-comes-from) | where a setting's value comes from |
| 10 | [Reports and publishing](#10-reports-and-publishing) | what is collected, written and published |

## 1. Architecture: the layers

```text
              ┌──────────────────────────────────────────────────────────────────────────────────────┐
SPECIFICATION │ features/**/*.feature: what is tested, in Gherkin, tagged @api @ui @e2e ...          │
              └──────────────────────────────────────────────────────────────────────────────────────┘
                                                          │ bddgen: each scenario becomes a Playwright test
                                                          ▼
              ┌──────────────────────────────────────────────────────────────────────────────────────┐
RUNNER        │ playwright.config.ts: features, steps, workers, retries, timeouts, reporters         │
              │   reads src/config/ (env.ts ◄── env/*.env, execution.ts, urls.ts)                    │
              │ .features-gen/**/*.spec.js: the generated tests                                      │
              │ Playwright Test: one main process, WORKERS worker processes                          │
              └──────────────────────────────────────────────────────────────────────────────────────┘
                                                          │ a worker runs one scenario at a time
                                                          ▼
              ┌──────────────────────────────────────────────────────────────────────────────────────┐
GLUE          │ src/fixtures/test.ts: fixtures (one set per scenario), Given / When / Then,          │
              │   the BeforeStep / AfterStep hooks                                                   │
              │ src/steps/ api · ui · core: one function per Gherkin line; no selectors, no URLs     │
              └──────────────────────────────────────────────────────────────────────────────────────┘
                            │ GUI                         │ API                        │ data
                            ▼                             ▼                            ▼
              ┌──────────────────────────┐  ┌──────────────────────────┐  ┌──────────────────────────┐
FRAMEWORK     │ src/pages/               │  │ src/api/                 │  │ src/core/                │
              │ page objects, Pages,     │  │ ItemsApi, ApiClient      │  │ ScenarioState + Keys     │
              │ WindowNavigator          │  │ (the "api" fixture),     │  │ (data between steps),    │
              │ src/ui/                  │  │ ApiLog: sends,           │  │ Cleanup, unique,         │
              │ PageElements,            │  │ logs and attaches        │  │ variables, log,          │
              │ GridLibrary              │  │ each call                │  │ RequestTemplate          │
              │ src/healing/             │  └──────────────────────────┘  └──────────────────────────┘
              │ self-healing             │
              └──────────────────────────┘
                            │ Locator                     │ context.request (same
                            │ (healing)                   │ cookies as the GUI)
                            ▼                             ▼
              ┌──────────────────────────────────────────────────────────────────────────────────────┐
OUTSIDE       │ Browser: Edge / Chrome installed (BROWSER_CHANNEL), or Playwright's Chromium         │
              │   ──► the application under test (BASE_URL, or the module URLs)                      │
              └──────────────────────────────────────────────────────────────────────────────────────┘

              ┌──────────────────────────────────────────────────────────────────────────────────────┐
REPORTING     │ src/reporting/: ExtentReporter, SummaryReporter, HealingReporter, PublishReporter    │
              │ + Playwright's list and html reporters, allure-playwright                            │
              │   ──► reports/  ──► (pipeline) Allure Docker Service, JFrog Artifactory              │
              └──────────────────────────────────────────────────────────────────────────────────────┘
```

| Layer | Folder | Does | Never does |
|---|---|---|---|
| Specification | `features/` | what is tested, in Gherkin, with tags for selection and execution mode | code |
| Runner | `playwright.config.ts`, `src/config/`, `.features-gen/` | where features and steps are, workers, retries, timeouts, browser options, reporters; the generated tests | test logic |
| Glue | `src/fixtures/test.ts`, `src/steps/` | creates what a scenario uses (fixtures) and cleans it up; turns each Gherkin line into calls | selectors, URLs, HTTP details |
| Framework: GUI | `src/pages/`, `src/ui/`, `src/healing/` | page objects per window, locator files by name, windows, grids, self-healing locators | Gherkin |
| Framework: API | `src/api/` | API clients on the scenario's `context.request`; `ApiLog` sends, logs and attaches each call | page actions |
| Framework: data | `src/core/` | data shared between steps (`ScenarioState` + `Keys`), clean-up, unique names, `${variables}`, the logger, request templates | |
| Reporting | `src/reporting/` | the Extent-style report, the run summary, the healing report, publishing | |

Who may call whom: a step calls page objects, API clients and `data`; a page object uses its own locators and
`GridLibrary`; nothing below the steps knows about Gherkin, and steps never hold a selector or a URL.

## 2. The run, end to end

```text
┌──────────────────────────────────────────────────────────┐
│ npm run bdd:test   (root package.json)                   │
└──────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────┐
│ 1. scripts/clean.cjs                                     │
│    deletes reports/ and .features-gen/                   │
└──────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────┐
│ 2. bddgen                                                │
│    loads playwright.config.ts → env.ts reads env/*.env   │
│    reads features/ (only TAGS matches), matches every    │
│    line to a step, writes .features-gen/**/*.spec.js     │ ── a line with no step ──► STOP
└──────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────┐
│ 3. playwright test: the MAIN process                     │
│    loads the config, builds the projects (execution.ts), │
│    selects the tests (projects, --grep), calls every     │
│    reporter's onBegin, starts the workers                │
└──────────────────────────────────────────────────────────┘
                              │ hands out one scenario at a time
                              ▼
┌──────────────────────────────────────────────────────────┐
│ 4. WORKER processes, side by side                        │
│    each runs its scenarios one after the other           │
│    (section 4), and sends each result to the reporters   │
│    (onTestEnd: steps, attachments, status)               │
└──────────────────────────────────────────────────────────┘
                              │ all scenarios done
                              ▼
┌──────────────────────────────────────────────────────────┐
│ 5. every reporter's onEnd, in the config's order         │
│    html · Extent · run summary · healing report          │
└──────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────┐
│ 6. PublishReporter (last)                                │
│    in a pipeline? (CI set, or PUBLISH_REPORTS=true)      │ ── no ──► done (reports stay in reports/)
└──────────────────────────────────────────────────────────┘
                              │ yes
                              ▼
┌──────────────────────────────────────────────────────────┐
│ 7. Extent report zipped ──► JFrog Artifactory            │
│    Allure results ──► Allure Docker Service              │
│    URLs ──► console + test-execution-summary.json        │
└──────────────────────────────────────────────────────────┘
```

| # | Block | Defined in | Details |
|---|---|---|---|
| 1 | clean | `scripts/clean.cjs` | [running-tests.md](running-tests.md#clean-results-before-each-run) |
| 2 | bddgen | `defineBddConfig` in `playwright.config.ts` | stops at a Gherkin line with no step, with a snippet to paste |
| 3 | main process | `playwright.config.ts`, `src/config/execution.ts` | [execution-modes.md](execution-modes.md) |
| 4 | workers | Playwright | sections 3 and 4 below |
| 5 | reporters | `reporter: [...]` in `playwright.config.ts` | [reporting.md](reporting.md) |
| 6, 7 | publishing | `src/reporting/PublishReporter.ts`, `src/reporting/publish/` | [reporting.md](reporting.md#publishing-allure-docker-service-and-jfrog-artifactory) |

## 3. Processes and workers

```text
                ┌────────────────────────────────────────────────────────┐
                │ MAIN PROCESS (never runs a step)                       │
                │ plans · starts workers · collects results · reporters  │
                └────────────────────────────────────────────────────────┘
                    │                       │                       │
                    ▼                       ▼                       ▼
         ┌────────────────────┐  ┌────────────────────┐  ┌────────────────────┐
         │ WORKER 1           │  │ WORKER 2           │  │ WORKER n (WORKERS) │
         │ browser (once)     │  │ browser (once)     │  │ browser (once)     │
         │ scenario A         │  │ scenario B         │  │ scenario C         │
         │ scenario D         │  │ scenario E         │  │ ...                │
         │ ...                │  │ ...                │  │                    │
         └────────────────────┘  └────────────────────┘  └────────────────────┘

         each scenario: its own browser context, page, pages, data, API clients (fixtures)
```

- A **worker** is a separate Node.js process: parallel scenarios share nothing, not even memory.
- The **browser** starts once per worker; every scenario gets a new **browser context** (its own cookies, storage
  and pages).
- **Which scenarios run side by side** comes from the projects in `src/config/execution.ts`:

```text
time ──────────────────────────────────────────────────────────────────►
parallel             ███ ███ ███ ███ ███ ███ ███     (WORKERS at a time)
sequential:<group>   ████ ████                       (one at a time, beside the rest)
sequential                                       ██ ██ ██   (alone, after everything above)
```

  With `SUITES` set, each suite is a lane of its own instead ([execution-modes.md](execution-modes.md)).

## 4. One scenario: control flow

```text
┌──────────────────────────────────────────────────────────────┐
│ scenario starts in a worker                                  │
└──────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────┐
│ a. automatic fixture: scenarioLog starts collecting its log  │
└──────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────┐
│ b. Before hooks whose tags match (steps/ui/common.steps.ts)  │
│    @windows: skip unless REAL_APP=true, open home, sign in   │ ── skipped ──► (g)
│    @klm / @gsn: skip unless their URL is set                 │
└──────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────┐
│ c. the fixtures its steps ask for, dependencies first        │
│    (section 7): context, page, pages, data, itemsApi ...     │
└──────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────┐
│ d. EACH STEP, in order                              ◄──┐     │
│    ┌────────────────────────────────────────────────┐  │     │
│    │ BeforeStep: attach its data table / doc string │  │     │
│    │ the step function: GUI (5) / API (6) / data    │  │     │
│    │ AfterStep: screenshot of the current window    │  │     │
│    └────────────────────────────────────────────────┘  │     │
│    step passed, and more steps? ── yes ────────────────┘     │
└──────────────────────────────────────────────────────────────┘
                                │ no more steps, or a step FAILED (the rest are skipped)
                                ▼
┌──────────────────────────────────────────────────────────────┐
│ e. After hooks (none in the framework)                       │
└──────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────┐
│ f. tear-downs, newest fixture first (pass or fail)           │
│    windows: failure screenshot (if failed)                   │
│    itemsApi / api / cleanup: delete what was created         │
│    context: closed; trace + video kept (if failed)           │
│    scenarioLog: PASSED / FAILED line, the "log" attachment   │
└──────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────┐
│ g. result ──► every reporter's onTestEnd                     │
└──────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────┐
│ failed and RETRIES left?                                     │ ── yes ──► again, in a NEW worker
└──────────────────────────────────────────────────────────────┘
                                │ no
                                ▼
┌──────────────────────────────────────────────────────────────┐
│ next scenario (a failed one: in a new worker, new browser)   │
└──────────────────────────────────────────────────────────────┘
```

- **Fixtures are created per scenario, before the first step**, for every step of the scenario (`bddgen` wrote
  the list into the generated test), and only those: an API-only scenario never opens a page.
- **A failing step stops the scenario**; the steps after it are reported as skipped. The tear-downs (f) still run,
  so the failure evidence is attached and the data is deleted.
- **A failed scenario's worker is replaced**, so nothing it left behind reaches the next scenario.
- Details of each stage: [execution-flow.md](execution-flow.md#phase-4-one-scenario-start-to-end), the hooks:
  [hooks.md](hooks.md).

## 5. Inside a GUI step

```text
┌────────────────────────────────────────────────────────────┐
│ step: When I search the items page for that item           │
│   async ({ pages, data }) => ...                           │
└────────────────────────────────────────────────────────────┘
                               │ pages.items()
                               ▼
┌────────────────────────────────────────────────────────────┐
│ Pages ──► PageComponentFactory                             │
│   first call: new ItemsPage(page), kept for the scenario   │
│   later calls: the same object                             │
└────────────────────────────────────────────────────────────┘
                               │ .search(name)
                               ▼
┌────────────────────────────────────────────────────────────┐
│ page object (extends PageComponent)                        │
│   this.searchInput.fill(name)                              │
└────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌────────────────────────────────────────────────────────────┐
│ this.page.locator('#search-input') (HealingPage)           │ ── healing off ──► the plain Locator
│   written in the page object; an unknown name fails the    │    (this.plainPage, or HEALING_ENABLED=false)
│   typecheck                                                │
└────────────────────────────────────────────────────────────┘
                               │ a healing Locator; on use, Healer.resolve:
                               ▼
┌────────────────────────────────────────────────────────────┐
│ the selector matches within HEALING_PROBE_TIMEOUT_MS?      │ ── yes ──► capture its fingerprint, use it
└────────────────────────────────────────────────────────────┘
                               │ no
                               ▼
┌────────────────────────────────────────────────────────────┐
│ score the page's elements against the baseline             │
│   (fingerprints.<env>.json): best ≥ HEALING_MIN_SCORE      │ ── no ──► original selector: the step fails
│   and ahead of the next by HEALING_MIN_MARGIN?             │
└────────────────────────────────────────────────────────────┘
                               │ yes
                               ▼
┌────────────────────────────────────────────────────────────┐
│ HEALED: the new selector is used (and reused in this       │
│   scenario); [HEAL] logged; reported with what to fix      │
└────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌────────────────────────────────────────────────────────────┐
│ Playwright Locator ──► the browser window ──► the app      │
└────────────────────────────────────────────────────────────┘
```

| Block | File | Details |
|---|---|---|
| `Pages`, `PageComponentFactory` | `src/pages/Pages.ts`, `src/pages/PageComponentFactory.ts` | one page object per type and scenario; [page-objects.md](page-objects.md) |
| page object | `src/pages/<module>/<Name>Page.ts`, extends `PageComponent` | locator properties, `verifyDisplayed()`, `grid()`, `window()` |
| `PageElements` | `src/ui/PageElements.ts`, `src/pages/locators/grid.*.json` | the grids' locator files, found by name; [locators.md](locators.md) |
| healing | `src/healing/` | [healing.md](healing.md) |
| grids | `src/ui/GridLibrary.ts` | `windows.current().grid()`; [multiple-grids.md](multiple-grids.md) |

## 6. Inside an API step

```text
┌────────────────────────────────────────────────────────────┐
│ step: Given an item named "Ada" exists                     │
│   async ({ itemsApi, data }) => ...                        │
└────────────────────────────────────────────────────────────┘
                               │ itemsApi.create(input)
                               ▼
┌────────────────────────────────────────────────────────────┐
│ API client (src/api/)                                      │
│   createResponse ──► this.log.call('POST', '/items', ...)  │
└────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌────────────────────────────────────────────────────────────┐
│ ApiLog.call: sends it with context.request                 │ ── no response ──► attach "Request" and
│   (the scenario's cookies and session)                     │                    "Response: none" (the error); throws
└────────────────────────────────────────────────────────────┘
                               │ a response
                               ▼
┌────────────────────────────────────────────────────────────┐
│ records it:                                                │
│   run log: POST .../items -> 201                           │
│   attached to THIS step: "Request: POST /items" and        │
│     "Response: 201 POST /items" (secrets ***, body cut)    │
└────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌────────────────────────────────────────────────────────────┐
│ the client checks the status (expect)                      │ ── wrong ──► the step fails (URL + body)
└────────────────────────────────────────────────────────────┘
                               │ right
                               ▼
┌────────────────────────────────────────────────────────────┐
│ tracks the new id (deleted after the scenario)             │
│ returns the typed body ──► data.put(Keys.ITEM, item)       │
│   (later steps read it with data.get)                      │
└────────────────────────────────────────────────────────────┘
```

- The API client and the GUI use **the same browser context**: one login covers both.
- **Everything created is deleted** after the scenario, pass or fail: tracked ids by the client's fixture, anything
  else by `cleanup.add(...)`; a failed delete is attached as `clean-up failures`, never hides the result.
- Any REST API without a class of its own: the `api` fixture and the generic steps ([api.md](api.md),
  [request-templates.md](request-templates.md)).

## 7. Fixtures: what is created from what

```text
                  ┌────────────────────────────────────────────┐
                  │ browser  (worker: once per worker process) │
                  └────────────────────────────────────────────┘
                                         │
                                         ▼
                  ┌────────────────────────────────────────────┐
                  │ context  (Playwright: one per scenario)    │
                  └────────────────────────────────────────────┘
                        │                │              │
                        ▼                ▼              ▼
                ┌──────────────┐ ┌────────────┐ ┌────────────┐
                │ page         │ │ itemsApi   │ │ api        │
                │ ◄── ui       │ │ ◄── apiLog │ │ ◄── apiLog │
                └──────────────┘ └────────────┘ └────────────┘
                  │       │
                  ▼       ▼
          ┌────────┐  ┌────────────────────────┐
          │ healer │  │ pages ◄── page, healer │
          └────────┘  └────────────────────────┘
                                  │
                                  ▼
                   ┌──────────────────────────────┐
                   │ windows ◄── page, pages, ui  │
                   └──────────────────────────────┘

on their own:  data (ScenarioState) · cleanup (Cleanup) · scenarioLog (automatic)
```

- An arrow points from what is created **first** to what is created from it; `◄──` lists what else it needs.
- **Tear-down runs the other way round**, newest first: `windows` takes the failure screenshot before `page`
  closes, and `itemsApi` deletes its items before `context` closes, while the session still works.
- Every fixture: [fixtures.md](fixtures.md).

## 8. A window switch

```text
┌────────────────────────────────────────────────────────────┐
│ windows.switchToWindow(Window.PRICE_ITEM)                  │
└────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌────────────────────────────────────────────────────────────┐
│ Window.HOME?                                               │ ── yes ──► the first window, home page
└────────────────────────────────────────────────────────────┘
                               │ no
                               ▼
┌────────────────────────────────────────────────────────────┐
│ opened earlier in this scenario and still open?            │ ── yes ──► bring it to the front
└────────────────────────────────────────────────────────────┘
                               │ no
                               ▼
┌────────────────────────────────────────────────────────────┐
│ from = windows.current()  (the current page object)        │
│   from.verifyDisplayed(): the current page is ready        │
│   from.selectDropdownOption(window): click its option      │
└────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌────────────────────────────────────────────────────────────┐
│ find the window it opened, up to NAVIGATION_TIMEOUT_MS:    │
│   a new page in the context, or an open window with        │ ── none ──► fails, listing the open windows
│   that title, or the same window now showing it            │
└────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌────────────────────────────────────────────────────────────┐
│ wait for it to load; its title must be the window's        │
│ create its page object (WINDOW_PAGES / pageOf), keep it    │
│   as that type's instance (pages.price() is now this one)  │
│ page object.verifyDisplayed()                              │
└────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌────────────────────────────────────────────────────────────┐
│ makeCurrent: bring to front, windows.current() = it,       │
│   ui.current = its window (screenshots follow it)          │
└────────────────────────────────────────────────────────────┘
```

The window's page objects and options: `src/pages/Window.ts` (`WINDOW_PAGES`, `pageOf`, `windowOf`); the steps:
`src/steps/ui/windows.steps.ts`. With `MAXIMIZE=true` in a headed run, every window is maximized as it opens
([running-tests.md](running-tests.md)). Details: [page-objects.md](page-objects.md).

## 9. Settings: where a value comes from

```text
┌────────────────────────────────────────────────────────────────┐
│ a real environment variable   NAMESPACE=x npm run bdd:test     │
└────────────────────────────────────────────────────────────────┘
                                 │ else
                                 ▼
┌────────────────────────────────────────────────────────────────┐
│ env/local.env                 your own, git-ignored            │
└────────────────────────────────────────────────────────────────┘
                                 │ else
                                 ▼
┌────────────────────────────────────────────────────────────────┐
│ env/<TEST_ENV>.env            dev-z (default) or kt-1          │
└────────────────────────────────────────────────────────────────┘
                                 │ else
                                 ▼
┌────────────────────────────────────────────────────────────────┐
│ env/common.env                what every environment shares    │
└────────────────────────────────────────────────────────────────┘
                                 │ else
                                 ▼
┌────────────────────────────────────────────────────────────────┐
│ the default in src/config/env.ts                               │
└────────────────────────────────────────────────────────────────┘
                                 │
                                 ▼
┌────────────────────────────────────────────────────────────────┐
│ env.*  ──► playwright.config.ts, fixtures, steps, reporters    │
│ urls.ts: getUrl(module), baseUrl  ·  execution.ts: projects    │
└────────────────────────────────────────────────────────────────┘
```

The first source that has the key wins. Every setting: [running-tests.md](running-tests.md#configuration).

## 10. Reports and publishing

```text
┌────────────────────────────┐                ┌────────────────────────────────┐
│ DURING THE RUN             │                │ REPORTERS (config order)       │
│                            │                │                                │
│ BeforeStep: data table     │                │ list ──► console               │
│ ApiLog: request + response │   attached to  │ html ──► reports/html/         │
│ AfterStep: screenshot      │   the step or  │ allure-playwright ──►          │
│ log: scenario lines        │   the test ──► │   reports/allure-results/      │
│ tear-downs: failure        │                │ ExtentReporter ──►             │
│   screenshot, clean-up     │                │   reports/extent/index.html    │
│ Playwright: trace, video   │                │ SummaryReporter ──►            │
└────────────────────────────┘                │   run-summary.*, test-         │
                                              │   execution-summary.json,      │
                                              │   [REPORT] line                │
                                              │ HealingReporter ──►            │
                                              │   reports/healing/             │
                                              └────────────────────────────────┘
                                                 │ onEnd, last
                                                 ▼
                                ┌────────────────────────────────┐
                                │ PublishReporter: pipeline?     │ ── no ──► done
                                └────────────────────────────────┘
                                                 │ yes
                                                 ▼
                                ┌────────────────────────────────┐
                                │ zip reports/extent ──► JFrog   │
                                │ allure-results ──► Allure      │
                                │   Docker Service ──► report    │
                                │ URLs ──► console + test-       │
                                │   execution-summary.json       │
                                └────────────────────────────────┘
```

- What is attached to each step and scenario: [reporting.md](reporting.md#per-scenario-what-gets-attached).
- Publishing (when, where, which settings): [reporting.md](reporting.md#publishing-allure-docker-service-and-jfrog-artifactory);
  what the log says about it: [logging.md](logging.md#publishing-the-reports-what-the-log-says-and-local-runs).

## Related

| Page | For |
|---|---|
| [architecture.md](architecture.md) | design principles, layers, key classes, extension points, known limits |
| [execution-flow.md](execution-flow.md) | every stage with **why** it runs, one scenario followed line by line, where a failure stops the flow |
| [fixtures.md](fixtures.md), [hooks.md](hooks.md) | each fixture and hook |
| [page-objects.md](page-objects.md), [api.md](api.md) | the GUI and API sides |
| [reporting.md](reporting.md), [logging.md](logging.md) | the reports, the log |
