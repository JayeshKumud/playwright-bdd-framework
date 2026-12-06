# Documentation

How the framework works, and what each part of the Java framework (agentic-qa-java) became here.

**Where to run the commands in these pages:** `npm install` and `npm run bdd:...` in the repository root (the shared
`package.json`); `npx bddgen` and `npx playwright test ...` in `tests/module-tests/` (where `playwright.config.ts`
is). Paths such as `reports/` and `features/` are inside `tests/module-tests/`.

## Start here

| Page | Read it for |
|---|---|
| [setup-in-existing-repo.md](setup-in-existing-repo.md) | **adding the framework to an existing application repository**: copy the folder, merge `package.json`, install, check, first run |
| [getting-started.md](getting-started.md) | **new here? start with this**: where to start, design a test, write the feature, steps, page objects, test data, API clients, tags, run and debug, a checklist |
| [java-equivalents.md](java-equivalents.md) | **every Java piece and what replaces it**: `TestSession`, PicoContainer, hooks, `ApiFactory`, `Settings`, ... |
| [workflow.md](workflow.md) | **the architecture and the control flow in block diagrams** (plain text, shown in any Markdown preview): layers, the run, workers, a scenario, a GUI step, an API step, fixtures, a window switch, settings, reports |
| [execution-flow.md](execution-flow.md) | **what runs, in which order**: `npm run bdd:test`, bddgen, workers, fixtures, hooks, steps, page objects, API, test data, clean-up, reports, publishing |
| [architecture.md](architecture.md) | layers, components, what happens on `npm run bdd:test`, a scenario's lifecycle, extension points |
| [explanation.md](explanation.md) | questions and answers: how a step gets its objects, `TestSession.current()`, breakpoints, ... |

## How it works

| Page | Covers |
|---|---|
| [fixtures.md](fixtures.md) | every fixture, set-up and tear-down, scenario vs worker scope, adding one |
| [hooks.md](hooks.md) | `Before`, `After`, `AfterStep`, `BeforeAll`; hook or fixture; order |
| [keys.md](keys.md) | sharing data between steps: `data`, `DataKey<T>`, `Keys` |
| [unique-data.md](unique-data.md) | unique names per scenario, so parallel runs never clash |

## Writing tests

| Page | Covers |
|---|---|
| [naming-conventions.md](naming-conventions.md) | **how to name things**: folders, files, classes, methods, locators, settings, module keys, features, tags; a checklist |
| [api.md](api.md) | API clients on the browser context, sharing data with GUI steps, clean-up |
| [page-objects.md](page-objects.md) | page objects as fixtures, waiting until a page is ready, popups (`windows`), grids (`GridLibrary`) |
| [multiple-grids.md](multiple-grids.md) | grids on several windows (switch and use the current grid, or `pages.price().grid()` without switching) and several grids on one page: `I use the grid with column "..."`, `I use the grid in "..."`, `grid('column')`, `gridIn('container')`, `root()`, how long a choice lasts, errors, limits |
| [locators.md](locators.md) | locator JSON files and `PageElements` |
| [healing.md](healing.md) | self-healing locators: fingerprints, scoring, the baseline, the healing report, settings |
| [locator-guide.md](locator-guide.md) | finding an element and choosing a selector that keeps working |
| [request-templates.md](request-templates.md) | JSON request templates changed at run time, checked, sent, and used on the page |

## Running and results

| Page | Covers |
|---|---|
| [running-tests.md](running-tests.md) | commands, environments and settings, tags, parallel runs, retries, debugging, CI |
| [execution-modes.md](execution-modes.md) | `@Parallel` / `@Sequential` per feature, `EXECUTION_MODE`, suites side by side (`SUITES`) |
| [code-formatting.md](code-formatting.md) | Prettier and EditorConfig: the layout (4 spaces, 120 columns, like Java), plugins, every setting, format on save |
| [intellij-setup.md](intellij-setup.md) | plugins for IntelliJ IDEA, run and debug configurations |
| [vscode-setup.md](vscode-setup.md) | extensions for VS Code (Cucumber, Playwright, Prettier), tasks, debug configurations |
| [reporting.md](reporting.md) | Allure, Extent-style, run summary and Playwright reports; step screenshots, data tables, API requests and responses; publishing to Allure Docker Service and JFrog |
| [logging.md](logging.md) | logging from your code: `Logger.of(__filename)`, `log.info` / `warn` / `error` / `debug`, `{}` placeholders, where the lines go, `LOG_LEVEL` |
