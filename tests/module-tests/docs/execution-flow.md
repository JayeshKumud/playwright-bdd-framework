# Execution flow: what runs, in which order, and why

What happens from `npm run bdd:test` to the published reports: which process does what, when fixtures are created, when
hooks and steps run, how a step reaches the page, the API and the test data, what is cleaned up, and when each
report is written. One real scenario is followed all the way through.

For every item, **Why** says what makes it run: nothing here runs "by magic", and knowing the trigger tells you
where to look or what to change.

If you know agentic-qa-java: there is no `TestRunner` class. Playwright is the runner, configured by
[`playwright.config.ts`](../playwright.config.ts); `npm run bdd:test` is `mvn test` ([running-tests.md](running-tests.md)).

## Why things run: the triggers

Every item in this page has one of these as its **Why**:

| Trigger | Means | Where it is set up | To change it |
|---|---|---|---|
| **npm script** | a command in `package.json` runs it | [`package.json`](../../../package.json) `scripts` | edit the script |
| **Playwright** | Playwright Test's own runner does it, out of the box: start workers, run tests in order, retry, tear down fixtures, call reporters, keep traces | Playwright itself; you only configure it | `playwright.config.ts` options |
| **playwright-bdd** | the BDD layer does it: `bddgen` turns features into tests, the generated test calls each step, `Before` / `AfterStep` hooks run around steps | the library; configured by `defineBddConfig` in `playwright.config.ts` | `defineBddConfig({...})`, the hooks |
| **config** | a setting in `playwright.config.ts` (or `src/config/execution.ts`, `env/*.env`) tells Playwright to do it | [`playwright.config.ts`](../playwright.config.ts) | the setting |
| **fixture** | the framework defined it as a fixture; Playwright creates it because a step or hook asks for it (or it is `auto`), and runs its tear-down after the scenario | [`src/fixtures/test.ts`](../src/fixtures/test.ts) | the fixture |
| **hook** | the framework defined a `Before` / `AfterStep` hook; playwright-bdd runs it for the scenarios whose tags match | `src/fixtures/test.ts`, `src/steps/ui/common.steps.ts` | the hook |
| **called by** | ordinary code calls it: a step calls a page object, a page object calls `PageElements`, a client calls `ApiLog` | the calling file | the caller |
| **import** | Node.js runs a module's top-level code the first time some file imports it | the imported file | the module |

## The whole run at a glance

```mermaid
sequenceDiagram
    autonumber
    participant N as npm run bdd:test
    participant G as bddgen
    participant M as Playwright main process
    participant W as Worker process (one per WORKERS)
    participant R as Reporters

    N->>N: scripts/clean.cjs deletes reports/ and .features-gen/  (npm script)
    N->>G: bddgen  (npm script)
    G->>G: load playwright.config.ts → env.ts reads env/*.env  (playwright-bdd, import)
    G->>G: read features/**/*.feature (only TAGS matches), match every line to a step  (playwright-bdd)
    G-->>N: write .features-gen/**/*.spec.js (fails on a missing step)
    N->>M: playwright test  (npm script)
    M->>M: load config: settings, projects (execution.ts), reporters  (Playwright, config)
    M->>R: onBegin (list, html, allure, extent, summary, healing, publish)  (Playwright, config)
    M->>W: start workers, hand out scenarios: parallel + sequential groups first  (Playwright, config)
    loop each scenario
        W->>W: fixtures → Before hooks → steps (+ AfterStep) → After hooks → tear-downs
        W-->>R: onTestEnd: result, steps, attachments  (Playwright)
    end
    M->>W: then the strict @Sequential scenarios, one at a time  (config: teardown project)
    W->>W: worker ends: browser closed  (Playwright: worker fixtures)
    M->>R: onEnd: every report is written  (Playwright)
    R-->>N: [REPORT] lines in the console  (SummaryReporter)
    R->>R: PublishReporter, last: Allure Docker Service, JFrog (pipeline only)
```

## Phase 1: `npm run bdd:test` prepares

`npm run bdd:test` is three commands, chained in the `bdd:test` script of the root [package.json](../../../package.json):

```
npm run bdd:clean   →   bddgen   →   playwright test
```

| # | What | Where | Why it runs | Notes |
|---|---|---|---|---|
| 1 | Deletes `reports/` and `.features-gen/` | `scripts/clean.cjs` | **npm script**: `bdd:test` runs `npm run bdd:clean`, which is `node tests/module-tests/scripts/clean.cjs` | so the reports show only this run |
| 2 | Starts the generator | playwright-bdd's `bddgen` command | **npm script**: the second command of `bdd:test` | |
| 3 | Reads the settings | `src/config/env.ts` | **import**: `bddgen` loads `playwright.config.ts` (that's where `defineBddConfig` is), which imports `env.ts`; its top-level code reads the env files | the real environment first, then `env/local.env`, then `env/<TEST_ENV>.env` (`dev-z` by default) |
| 4 | Reads the features | `features/**/*.feature` | **playwright-bdd**, **config**: `defineBddConfig({ features, tags })` | only scenarios matching `TAGS` (a tag expression), if set |
| 5 | Matches every line to a step | `src/fixtures/test.ts`, `src/steps/**/*.ts` | **playwright-bdd**, **config**: `defineBddConfig({ steps, missingSteps: 'fail-on-gen' })` | a line with no step **stops the run here**, with a snippet to paste; two matching steps also stop it |
| 6 | Writes one Playwright test file per feature | `.features-gen/` | **playwright-bdd** | each scenario becomes a test; each line a call to its step, with the fixtures that step needs |
| 7 | Starts the tests | Playwright's `playwright test` command | **npm script**: the third command of `test` | |

From now on Playwright runs ordinary tests: it doesn't read `.feature` files any more.

## Phase 2: the main process plans the run

`playwright test` starts the **main process**. It never runs a step itself; it plans, starts workers and collects
results.

| # | What | Why it runs |
|---|---|---|
| 1 | **Loads `playwright.config.ts`** again: settings (`env.ts`), timeouts, `use` options (base URL, headless, traces, videos), the reporters | **Playwright**: it always reads `playwright.config.ts` from the folder it starts in; **import** for `env.ts` |
| 2 | **Builds the projects** in [`src/config/execution.ts`](../src/config/execution.ts) ([execution-modes.md](execution-modes.md)): in feature mode `parallel`, one `sequential:<group>` per `@Sequential:<group>` tag in the features, and `sequential` (strict `@Sequential`); in suite mode (`SUITES` set) one project per suite | **called by** `playwright.config.ts` (`executionProjects()`), whose result is the **config** `projects` |
| 3 | **Selects the tests**: the projects' tag filters, plus `--grep` / `--grep-invert` from the command line | **Playwright**, using the **config** projects' `grep` |
| 4 | **Calls every reporter's `onBegin`**; the Extent and summary reporters start collecting | **Playwright**, for each reporter listed in the **config** `reporter: [...]` |
| 5 | **Starts worker processes** (up to `WORKERS`, plus one per sequential group) and hands each one scenario at a time | **Playwright**, with the **config** `workers` and each project's `workers` |

## Phase 3: a worker starts

A **worker** is a separate Node.js process. It loads the config and the step files once, then runs scenarios one
after the other. That's why parallel scenarios share nothing: they run in different processes. **Why**: Playwright
starts workers by itself (**Playwright**); loading the step files is **import**.

**Worker fixtures** are created once per worker, the first time a scenario needs them, and live until the worker
ends:

| Worker fixture | Created when | Closed when | Why it runs |
|---|---|---|---|
| `browser` | the first scenario that needs a page or an API client | the worker ends | **Playwright**'s own fixture; created because `context` needs it |

## Phase 4: one scenario, start to end

Every scenario goes through the same stages. Playwright guarantees this order (**Playwright**: it is how it runs
any test):

| # | Stage | What runs | Defined in | Why it runs |
|---|---|---|---|---|
| 1 | **Automatic fixtures** | `scenarioLog` starts collecting this scenario's log lines | `fixtures/test.ts` | **fixture** marked `{ auto: true }`: Playwright creates it for every test, nobody has to ask |
| 2 | **Fixtures of the `Before` hooks** | e.g. `page` and `pages` for a `@windows` scenario | the hooks' `({ ... })` | **fixture**: the hook asks for them |
| 3 | **`Before` hooks** | `@windows`: skip unless `REAL_APP=true`, then open the home page and sign in; `@klm` / `@gsn`: skip unless their URL is set | `steps/ui/common.steps.ts` | **hook**: `Before({ tags: '@windows' }, ...)`; playwright-bdd runs it when the scenario has the tag |
| 4 | **The scenario's fixtures** | every fixture any of its steps asks for, dependencies first (below) | `fixtures/test.ts` | **fixture**: the generated test asks for them (**playwright-bdd** wrote the list from the steps' `({ ... })`) |
| 5 | **The steps**, in order | each step's code | `steps/**/*.steps.ts` | **playwright-bdd**: the generated test calls `When('...')` for each line, which finds and runs the matching step |
| 5a | after each step: **`AfterStep`** | a screenshot of the current window, attached to the step | `fixtures/test.ts` | **hook**: `AfterStep(...)`; **config**: only when `SCREENSHOT_EVERY_STEP=true` and a page is open |
| 6 | **`After` hooks** | none in the framework now; yours would run here | | **hook** |
| 7 | **Tear-downs**, in reverse order | clean-up, failure evidence, close (below) | `fixtures/test.ts` | **Playwright**: it runs the code after `await use(...)` of every fixture it created |
| 8 | **Result to the reporters** | `onTestEnd` with the status, the steps and every attachment | | **Playwright** |

Two consequences:

- **Fixtures are created per scenario, not per step.** `bddgen` wrote the fixtures of all a scenario's steps into
  its test (look at a file in `.features-gen/`), so they exist before the first step. A scenario whose steps never
  ask for `pages` never opens a browser page; one that asks for `itemsApi` only in its last step still creates the browser context before its first.
- **A failing step stops the scenario** (**Playwright**: the test function throws). The remaining steps are
  reported as skipped. Stages 6 to 8 still run, so the clean-up and the failure screenshot still happen.

### How the fixtures depend on each other

A fixture is created after the fixtures it needs. Torn down in reverse, so a fixture always closes before what it
uses. **Why**: **Playwright** orders fixtures by their dependencies, which are the names each **fixture** asks for
in `fixtures/test.ts` (`windows: async ({ page, pages, ui }, use) => ...`).

```mermaid
flowchart LR
    browser["browser (worker)"] --> context
    context --> page["page"]
    ui --> page
    page --> healer
    page --> pages
    healer --> pages
    page --> windows
    pages --> windows
    ui --> windows
    context --> itemsApi
    apiLog --> itemsApi
    context --> api
    apiLog --> api
    data
    cleanup
```

So `itemsApi` deletes its items **before** the context closes (the deletes still have the scenario's
session), and `windows` takes the failure screenshot **before** the page closes. Details per fixture:
[fixtures.md](fixtures.md).

## Phase 5: inside a step

What a step touches, for one step of each kind. Everything inside a step runs because the step's code calls it
(**called by**), except what is marked otherwise:

```mermaid
flowchart LR
    S["Step function<br/>steps/**/*.steps.ts"] -->|reads / stores| D["data (ScenarioState)<br/>Keys.ITEM, Keys.REQUEST, ..."]
    S -->|GUI| P["pages.items()<br/>page object"]
    P --> E["PageElements<br/>locators/*.json"]
    E --> B["browser page"]
    S -->|API| A["itemsApi / api"]
    A --> L["apiLog + run log"]
    A --> H["HTTP, on the scenario's context"]
    S -->|test data| T["RequestTemplate<br/>testdata/requests/*.json"]
    S -->|checks| X["expect(...)"]
```

| Part | When it is read or created | Why it runs | Notes |
|---|---|---|---|
| **Locator files** (`locators/*.json`) | when the first page object that uses it is created (once per worker) | **by name**: the page object's `LOCATORS` (`'items'`) is read by `PageElements` | a misspelt file name fails when the page object is created, a misspelt locator name at the step that uses it, each with the known names |
| **Page objects** | the first time a step calls `pages.items()`; then the same object for the scenario | **called by** the step, through `Pages.get` (which caches it) | per window: [page-objects.md](page-objects.md) |
| **Request templates** (`testdata/requests/*.json`) | at the step `I load the "..." request template` | **called by** the step (`RequestTemplate.load`) | `{unique}` and `${variables}` filled in then ([request-templates.md](request-templates.md)) |
| **Scenario state** (`data`) | created empty with the scenario, filled by the steps | **fixture** (created), **called by** the steps (`put` / `get`) | `data.put(Keys.X, ...)` in one step, `data.get(Keys.X)` in the next ([keys.md](keys.md)) |
| **Unique names** | the first time a step calls `scenarioName(...)` or uses `{unique}` | **called by** the step | one suffix per scenario ([unique-data.md](unique-data.md)) |
| **API calls** | at the step | **called by** the step; the client **calls** `apiLog.call(...)` | each call's request and response are attached to the step, and a line goes to the run log |
| **Log lines** | whenever code calls `log.info(...)` | **called by** that code; the logger writes to the file and the scenario's log | to `reports/logs/run.log`, the console and this scenario's log |
| **Attachments** | `AfterStep` (a screenshot), the tear-downs (evidence) | **hook** and **fixture** tear-downs call `testInfo.attach(...)` | kept with the result, written by the reporters at the end |

## The example, line by line

`features/e2e/item_journey.feature`, scenario *"An item added on the page is updated and deleted through
the API"*. Its generated test asks for `itemsApi`, `data`, `pages` and `ui`.

**Before the first step**

| Created | Why it runs |
|---|---|
| `scenarioLog` | **fixture**, `auto`: every scenario gets it |
| `browser` (if this worker has none yet), `context` | **Playwright**'s own fixtures: `itemsApi` and `page` need them |
| `apiLog`, `itemsApi` | **fixture**: a step asks for `itemsApi`, which asks for `apiLog` |
| `data` | **fixture**: the steps ask for it |
| `ui`, `page`, `healer`, `pages`, `windows` | **fixture**: a step asks for `pages`, which needs `page` and `healer`; `page` needs `ui`; a step that moves between windows asks for `windows`, which needs `page`, `pages` and `ui`; `ui` is also asked for by the `AfterStep` hook |

No `Before` hook matches its tags (`@e2e @Parallel @ItemSuite @PRGBATR-1014`), so the steps start.

**The steps** (each runs because the generated test calls it: **playwright-bdd**)

| Step | Runs | Touches (**called by** the step) |
|---|---|---|
| `When I add an item named "Katherine Johnson" through the form` | `ui/items.steps.ts` | `pages.items().open()` and `addItem(...)` (page, `locators/items.json`); `itemsApi.findByName(...)`; `data.put(Keys.ITEM, ...)`; the item is tracked for deletion |
| `Then the item can be found by id with status "active"` | `api/items.steps.ts` | `data.get(Keys.ITEM)`, GET `/items/{id}`, `expect` |
| `When I change the item status to "inactive"` | `api/items.steps.ts` | PUT; stores the response and the changed item in `data` |
| `Then the API responds with status 200` | `api/items.steps.ts` | `data.get(Keys.RESPONSE)`, `expect` |
| `When I search the items page for that item` | `ui/items.steps.ts` | the page again, with the stored name |
| `Then the results show only that item with status "inactive"` | `ui/items.steps.ts` | the grid (`GridLibrary`, `grid.items-table.json`), `expect` |
| `When I delete the item` | `api/items.steps.ts` | DELETE |
| `Then the API responds with status 204` | `api/items.steps.ts` | `expect` |
| `When I search the items page for that item` / `Then the page says no items were found` | `ui/items.steps.ts` | the page, `expect` |

Before every step, `BeforeStep` attaches the step's data table or doc string, if it has one (**hook**). During the
step, `apiLog` attaches each API call's request and response. After every step, `AfterStep` attaches a screenshot of
the current window, from the first GUI step on (**hook**).

**After the last step (or the failing one), torn down in reverse** (**Playwright** runs each **fixture**'s code
after `await use(...)`)

| # | Tear-down | Does | Why it does that |
|---|---|---|---|
| 1 | `pages` | nothing | |
| 2 | `windows` | **if failed**: a full-page screenshot of the current window, attached as `failure screenshot` | **fixture** code: `if (failed(testInfo)) ...` |
| 3 | `page`, `ui`, `data` | nothing of their own (the page closes with the context) | |
| 4 | `itemsApi` | deletes every item it tracked, newest first (a 404 counts as already gone); failures attached as `clean-up failures` | **fixture** code: `api.deleteTracked()` |
| 5 | `apiLog` | nothing: each call was attached in its step | |
| 6 | `context` | closed; **if failed**, the trace and video are kept | **Playwright**'s own fixture; **config** `trace: 'retain-on-failure'`, `video: 'retain-on-failure'` |
| 7 | `scenarioLog` | logs `PASSED` / `FAILED` (with the error), attaches the scenario's log as `log` | **fixture** code; last, because it was created first |

Then the result goes to the reporters (**Playwright**). If the scenario **passed**, the worker takes the next
scenario and `browser` stays open for it. If it **failed**, Playwright shuts that worker down (closing the
browser) and starts a new one for the next scenarios, so nothing a failed scenario left behind reaches
another one (**Playwright**, out of the box).

## Phase 6: the order of scenarios

In feature mode ([execution-modes.md](execution-modes.md)):

```
time ──────────────────────────────────────────────────────────────────►
parallel             ███ ███ ███ ███ ███ ███ ███     (WORKERS at a time)
sequential:Session   ████ ████                       (one at a time, beside the rest)
sequential                                       ██ ██ ██   (alone, after everything above,
                                                             even when some of it failed)
```

**Why**: the **config** projects from `execution.ts`: `parallel` has `fullyParallel: true`, each group project and
`sequential` have `workers: 1`, and `sequential` is the `teardown` of the others. **Playwright** runs a teardown
project after the projects that name it, whatever their result.

In suite mode, every suite is a lane of its own, all at the same time (**config**: one project per suite).

**Retries** (`RETRIES` > 0): a failed scenario runs again in a **new worker**, with new fixtures and new data, as
if for the first time. The reports show both attempts; a scenario that passes on a retry is *flaky*. **Why**:
**config** `retries: env.retries`; **Playwright** does the retry.

## Phase 7: the reports are written

Every reporter runs because it is listed in the **config** `reporter: [...]` of `playwright.config.ts`;
**Playwright** calls its `onBegin`, `onTestEnd` and `onEnd`.

| When | Reporter | Writes | From |
|---|---|---|---|
| during the run, per scenario | `list` | one console line per scenario | Playwright |
| during the run | `allure-playwright` | `reports/allure-results/` (a JSON file per scenario, plus attachments) | the `allure-playwright` package |
| at `onTestEnd` | `ExtentReporter`, `SummaryReporter` | screenshots to `reports/extent/screenshots/` and `reports/run-summary-screenshots/` (each once) | the framework (`src/reporting/`) |
| at the end (`onEnd`) | `html` | `reports/html/` | Playwright |
| at the end | `ExtentReporter` | `reports/extent/index.html`, screenshots embedded | the framework |
| at the end | `SummaryReporter` | `run-summary.html` / `.json`, `test-execution-summary.json`, `failed-scenarios.txt`, the `[REPORT]` lines | the framework |
| at the end, last | `PublishReporter` | in a pipeline: the Extent report, zipped, to JFrog, the Allure results to Allure Docker Service; their URLs into `test-execution-summary.json` | the framework (`src/reporting/publish/`) |

Not reporters, but written during the run too:

| What | Why it runs |
|---|---|
| `reports/logs/run.log` | **called by** every `log.info(...)` / `log.error(...)` (`src/core/log.ts`) |
| `reports/test-results/<test>/`: trace, video of a failed scenario | **Playwright**, with the **config** `outputDir`, `trace` and `video` |

Details of each report: [reporting.md](reporting.md).

## Phase 8: publishing

In a pipeline (`CI` set, or `PUBLISH_REPORTS=true`), `PublishReporter` publishes the Allure report to Allure Docker
Service and the Extent report, zipped, to JFrog Artifactory at the end of the run
([reporting.md](reporting.md#publishing-allure-docker-service-and-jfrog-artifactory)). On your machine nothing is
uploaded: the reports stay in `tests/module-tests/reports/`.

| Where | How | Why it runs |
|---|---|---|
| on your machine | `npm run bdd:report:html` | **npm script**: `playwright show-report reports/html` |
| | `npm run bdd:allure:serve` (or `bdd:allure:generate` then `bdd:allure:open`) | **npm script**: the Allure command line, reading `reports/allure-results/` |
| | open `reports/extent/index.html` or `reports/run-summary.html` in a browser | by hand: they are plain HTML files |
| in a pipeline | `PublishReporter`: Allure Docker Service and JFrog, by itself; their URLs are printed and in `test-execution-summary.json`. Keep `tests/module-tests/reports/` as the job's artifact too (traces and videos of failures). Use `test-execution-summary.json` or `failed-scenarios.txt` for a job summary | the pipeline's own steps (the repository's only workflow so far checks formatting; [running-tests.md](running-tests.md#ci) lists the commands a test workflow needs) |

## When something goes wrong: where the flow stops

| Fails in | What happens | Why | Where to look |
|---|---|---|---|
| `bddgen` (a missing or ambiguous step) | nothing runs | **config** `missingSteps: 'fail-on-gen'`; `npm run bdd:test` stops at its first failing command | the console: a snippet for the missing step |
| loading the config (a bad setting) | nothing runs | **import**: `env.ts` throws while it is loaded | the console: the setting and the file to fix |
| a `Before` hook | the scenario's steps are skipped; tear-downs still run | **Playwright**: a failing `beforeEach` stops the test | the report: the hook's error |
| a step | the remaining steps are skipped; tear-downs still run, with the failure screenshot, API calls and log attached | **Playwright**: the test function throws; the **fixture** tear-downs still run | the report (steps, screenshots, log), then the trace |
| a tear-down (a clean-up delete) | the scenario keeps its own result; the failure is attached as `clean-up failures` and logged | **fixture** code catches it | the report, `run.log` |
| a worker crash | Playwright starts a new worker for the remaining scenarios | **Playwright** | the console |

## Related

| Page | For |
|---|---|
| [workflow.md](workflow.md) | the same flow in block diagrams (plain text, no Mermaid needed) |
| [architecture.md](architecture.md) | the layers and components |
| [fixtures.md](fixtures.md) | every fixture, set-up and tear-down |
| [hooks.md](hooks.md) | `Before`, `After`, `AfterStep`, and hook or fixture |
| [execution-modes.md](execution-modes.md) | `@Parallel`, `@Sequential`, groups, suites |
| [reporting.md](reporting.md) | each report and log |
| [getting-started.md](getting-started.md) | writing tests, step by step |
