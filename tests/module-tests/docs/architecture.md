# Architecture and workflow

How the framework is built, how its parts fit together, and what happens from `npm run bdd:test` to the reports. The
same in block diagrams that show in any Markdown preview (the diagrams here are Mermaid): [workflow.md](workflow.md).

## Design principles

1. **One scenario, its own objects.** Everything a scenario uses (browser context, pages, data, API client,
   clean-up) is a fixture created for that scenario only. That is what makes parallel runs safe.
2. **Feature files describe behaviour, TypeScript describes how.** Steps read like requirements. Selectors live
   in locator files, HTTP calls in API clients, each in one place.
3. **GUI and API share one browser context.** API calls use `context.request`, so they share cookies and
   session with the GUI steps, and share data with them through `data`.
4. **Pay only for what you use.** A fixture is created only when a step asks for it: API scenarios open no
   page.
5. **Config, not code, for environments.** URLs, waits, workers and retries come from
   `env/<TEST_ENV>.env` and can be overridden by environment variables.
6. **Failures carry their evidence.** Screenshots, trace, video and API calls are attached automatically.
7. **Tests clean up after themselves**, pass or fail, and their data never clashes with other scenarios.

## Layers

```mermaid
flowchart TB
    subgraph Spec["Specification"]
        F["features/<br/>api · ui · e2e · windows"]
    end

    subgraph Run["Runner"]
        CFG["playwright.config.ts<br/>defineBddConfig · workers · retries · reporters"]
        GEN["bddgen<br/>features → .features-gen/*.spec.js"]
        PT["Playwright Test<br/>worker processes"]
    end

    subgraph Glue["Glue (src/)"]
        FX["fixtures/test.ts<br/>test.extend · Given/When/Then · hooks"]
        ST["steps/<br/>api · ui · core"]
    end

    subgraph Fw["Framework (src/)"]
        CORE["core/<br/>ScenarioState · Keys · Cleanup · unique"]
        PG["pages/<br/>ItemsPage · PricePage · WindowNavigator<br/>healing/: HealingPage<br/>ui/: PageElements · GridLibrary · GridActions"]
        LOC["pages/locators/grid.*.json"]
        API["api/<br/>ItemsApi · ApiLog"]
        ENV["config/env.ts"]
    end

    subgraph Ext["Outside"]
        BR["Chromium"]
        APP["App under test<br/>BASE_URL"]
        EF["env/*.env"]
        OUT["reports/"]
    end

    F --> GEN
    CFG --> GEN --> PT
    PT --> FX
    FX --> ST
    ST --> CORE & PG & API
    PG --> LOC
    PG --> BR --> APP
    API -->|context.request| APP
    ENV --> EF
    CFG --> ENV
    PT --> OUT
```

| Layer              | Folder                      | Responsibility                                                                       |
| ------------------ | --------------------------- | ------------------------------------------------------------------------------------ |
| Specification      | `features/`                 | what is tested, in Gherkin, tagged `@api`, `@ui`, `@e2e`, `@windows`, `@smoke`       |
| Runner config      | `playwright.config.ts`      | where features and steps are, workers, retries, timeouts, browser options, reporters |
| Generation         | `bddgen` → `.features-gen/` | one Playwright test file per feature; fails on a step with no definition             |
| Fixtures and hooks | `src/fixtures/test.ts`      | every fixture (set-up, tear-down), the step functions, the `BeforeStep` data table, the `AfterStep` screenshot |
| Steps              | `src/steps/`                | turn Gherkin into calls on page objects and API clients; no selectors, no URLs       |
| Scenario data      | `src/core/`                 | `ScenarioState` + `Keys` (typed shared data), `Cleanup`, unique names                |
| GUI                | `src/pages/`, `src/ui/`     | page objects by module, locator files, windows; the building blocks in `src/ui/` (page-objects.md) |
| API                | `src/api/`                  | API clients on `context.request`, the API call log                                   |
| Config             | `src/config/env.ts`, `env/` | typed settings from env files and environment variables                              |

## Key components

```mermaid
classDiagram
    class ScenarioState {
        +put(key, value) T
        +get(key) T
        +find(key) T?
        +has(key) bool
        +add(key, item) T[]
    }
    class DataKey~T~ {
        +name
        +of(name)$ DataKey
    }
    class Cleanup {
        +add(name, run)
        +runAll() string[]
    }
    class ItemsApi {
        +create(input) Item
        +createResponse(input) APIResponse
        +get(id) Item
        +update(id, input) Item
        +track(id)
        +deleteTracked() string[]
    }
    class ApiLog {
        +call(method, path, request, send) APIResponse
    }
    class PageComponent {
        +locatorNamed(name) Locator
        +verifyDisplayed()
        +window() Page
        +grid(column) GridLibrary
    }
    class ItemsPage {
        +open()
        +search(name)
        +addItem(name, email)
        +grid() GridLibrary
    }
    class PageElements {
        +get(name, params) Locator
        +selector(name, params) string
    }
    class GridLibrary {
        +waitUntilLoaded()
        +cells(match, targetHeader)
        +values(match, targetHeader)
        +elements(match, type, targetHeader)
        +columnValues(header)
        +actions() GridActions
    }
    class GridActions {
        +verifyColumnsVisible(headers)
        +resizeColumn(header, by)
        +filterButton(header)
        +verifyFilters(columns)
        +setChecked(match, checked)
        +clickElement(match, type, targetHeader)
    }
    class WindowNavigator {
        +switchToWindow(window) PageComponent
        +open(action, title) Page
        +switchTo(title) Page
        +current() PageComponent
    }
    ScenarioState --> DataKey : keyed by
    ItemsApi --> ApiLog : sends and records calls
    PageComponent <|-- ItemsPage
    WindowNavigator --> PageComponent : current page
    ItemsPage --> GridLibrary
    GridLibrary --> PageElements
    GridActions --> GridLibrary
```

## Workflow: what happens on `npm run bdd:test`

```mermaid
sequenceDiagram
    autonumber
    participant N as npm run bdd:test
    participant G as bddgen
    participant P as Playwright (main)
    participant W as Worker process
    participant FX as Fixtures
    participant S as Steps
    participant A as App
    participant R as Reporters

    N->>N: scripts/clean.cjs (delete last results)
    N->>G: features + steps
    G->>G: .features-gen/*.spec.js (fail if a step is missing)
    N->>P: playwright test
    P->>P: load config + env/<TEST_ENV>.env
    P->>W: start WORKERS workers
    loop each scenario, in some worker
        W->>FX: Before hooks: create the fixtures they ask for
        loop each step
            S->>FX: ask for fixtures by name (created on first use)
            FX->>A: browser context / page, context.request
            S->>A: page actions, API calls
            S->>S: expect(...)
            W->>R: AfterStep: screenshot of the current window
        end
        W->>FX: After hooks, then fixture tear-downs (newest first)
        FX->>A: delete tracked items, run cleanup actions
        FX->>R: failure screenshot, clean-up failures
        W->>R: trace + video if failed
        opt failed and retries left
            P->>W: new worker, run the scenario again
        end
    end
    W->>FX: worker tear-down: close the browser
    P->>R: list · html · allure · extent · summary · healing, then PublishReporter
```

### Scenario lifecycle in words

1. **Generation.** `bddgen` reads `features/**/*.feature` and the step files listed in `steps`, and writes one
   test file per feature to `.features-gen/`. Each scenario becomes a `test(...)` that calls the matching step
   functions with the arguments from the Gherkin.
2. **Scheduling.** `fullyParallel: true` makes every scenario its own test. Playwright hands them to `WORKERS`
   worker processes; a worker runs one scenario at a time.
3. **Wiring.** When a hook or step needs a fixture, Playwright creates it and everything it depends on, once per
   scenario. `browser` is created once per worker.
4. **Before.** `Before` hooks whose tags match run: `@windows` skips unless `REAL_APP=true`, then opens the home
   page and signs in; `@klm` / `@gsn` skip unless their URL is set (`steps/ui/common.steps.ts`).
5. **Steps.** Steps call page objects and API clients, and store what later steps need in
   `data`. After each step the `AfterStep` hook screenshots the current window, if a page is open.
6. **After.** `After` hooks run. Then the fixtures are torn down, newest first and never before what they depend
   on: the failure screenshot is taken while the page is open, items are deleted while the context still has
   the session, then the context closes and Playwright keeps the trace and video if the scenario failed.
7. **Retry.** A failed scenario with retries left runs again in a new worker, with new fixtures.
8. **Reporting.** The reporters receive every step, attachment and result as the run goes, and write their
   reports at the end.

### Data flow in a mixed scenario

```mermaid
flowchart LR
    S1["Given an item named 'Ada Lovelace' exists"] --> API1["itemsApi.create → POST /items"]
    API1 --> K["data: Keys.ITEM<br/>Ada Lovelace 3f9c2a1b, id 17"]
    API1 -.tracked.-> CL["itemsApi tear-down:<br/>DELETE /items/17"]
    K --> S2["When I search the items page for that item"] --> PG["pages.items().search → browser"]
    K --> S3["Then the results show only that item ..."] --> GR["GridLibrary.columnValues / cell"]
```

The API call and the page use the same browser context, so if the app needed a login, one login would cover both.

## Extension points

| You want to…                    | Change                                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| test a new endpoint             | a method on the API client in `src/api/`, then a step                                                       |
| talk to a new service           | a client class in `src/api/`, a fixture in `fixtures/test.ts`, steps in `src/steps/api/` ([api.md](api.md)) |
| test a new page                 | a page object with its locators, a method in `Pages.ts`, steps ([page-objects.md](page-objects.md))         |
| a new kind of grid              | a `grid.<name>.json` locator file ([page-objects.md](page-objects.md#grids-gridlibrary))                    |
| share a new value between steps | a key in `Keys` ([keys.md](keys.md))                                                                        |
| clean up a new kind of resource | `cleanup.add(...)` in the step, or a tear-down in its fixture                                               |
| a before/after action           | a fixture tear-down, or a hook ([hooks.md](hooks.md))                                                       |
| a new environment               | `env/<name>.env` and `TEST_ENV=<name>` ([running-tests.md](running-tests.md#adding-an-environment))         |
| a new report                    | a reporter in `playwright.config.ts` ([reporting.md](reporting.md))                                         |
| another browser                 | a project in `projects: [...]`, for example `{ name: 'firefox', use: { browserName: 'firefox' } }`          |

## Known limits

- **Self-healing looks at attributes only** (id, name, text, ...), in the main frame; see [healing.md](healing.md#limits-and-things-to-know).
- **One browser per worker process.** Scenarios are isolated by browser contexts; a browser crash fails the
  scenario running in it, and the next scenario in that worker gets a new browser.
- **Routing does not cover `context.request`.** `page.route(...)` applies to the browser only; API steps always
  reach the real backend.
- **Only Chromium is configured.** Other browsers need a project in the config and `npx playwright install`.
