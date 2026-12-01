# Reporting

Every run produces the same reports as agentic-qa-java (Allure, an Extent-style report, the run summary, Cucumber
HTML/JSON) plus Playwright's own, from the same results. Every report has a summary of the run, every scenario has a
screenshot after each GUI step and its log, and every failed scenario carries its own evidence. No step has to
collect anything.

## Output at a glance

| Output | Where | Made by | Open with |
|---|---|---|---|
| console | — | `list` reporter | — |
| Playwright HTML report | `reports/html/` | `html` reporter | `npm run bdd:report:html` |
| Allure results | `reports/allure-results/` | `allure-playwright` | `npm run bdd:allure:serve` |
| Allure static report | `reports/allure/` | `npm run bdd:allure:generate` | `npm run bdd:allure:open` |
| Cucumber HTML | `reports/cucumber/report.html` | `cucumberReporter('html')` | a browser |
| Cucumber JSON | `reports/cucumber/report.json` | `cucumberReporter('json')` | tools that read Cucumber JSON (Jira/Xray, ...) |
| Extent-style report | `reports/extent/index.html` | [`ExtentReporter`](../src/reporting/ExtentReporter.ts) | a browser (one file, screenshots inside) |
| run summary | `reports/run-summary.html`, `run-summary.json` | [`SummaryReporter`](../src/reporting/SummaryReporter.ts) | a browser; the JSON for scripts |
| test execution summary | `reports/test-execution-summary.json` | `SummaryReporter` | `{ total, passed, failed, testResults: [{ testId, duration, status }] }`, as agentic-qa-java's JsonReporter |
| failed scenarios | `reports/failed-scenarios.txt` | `SummaryReporter` | one `feature-file:line title` per line |
| healing report | `reports/healing/healing-report.html`, `.json`, `heals.jsonl` | [`HealingReporter`](../src/reporting/HealingReporter.ts), `Healer` | what to change in which locator file; every heal; baseline changes ([healing.md](healing.md)) |
| `[REPORT]` line | console, at the end | `SummaryReporter` | totals and where the reports are |
| run log | `reports/logs/run.log` | [`Logger`](../src/core/log.ts) | every log line of the run, all workers |
| traces, videos, screenshots of failed scenarios | `reports/test-results/<test>/` | Playwright | the HTML report, or `npx playwright show-trace <zip>` |

All of these are deleted at the start of `npm run bdd:test` (see [running-tests.md](running-tests.md#clean-results-before-each-run)),
and none is committed.

## Complete flow

```mermaid
sequenceDiagram
    autonumber
    participant St as Step
    participant AS as AfterStep hook
    participant F as Fixture tear-downs
    participant PW as Playwright
    participant R as Reporters

    loop each step
        St->>St: runs (GUI, API)
        AS->>AS: screenshot of the current window (SCREENSHOT_EVERY_STEP, GUI only)
        AS->>R: attach "<step title>" png
    end
    Note over F: scenario done, pass or fail
    F->>R: windows: "failure screenshot" (full page, current window), if failed
    F->>R: customersApi / cleanup: "clean-up failures", if any
    F->>R: apiLog: "api calls", if failed
    PW->>R: trace.zip + video, if failed (retain-on-failure)
    R->>R: list · html · allure · cucumber html/json
```

## Summaries

| Report | Its summary |
|---|---|
| Extent-style | Dashboard: totals, pass rate, charts of scenarios and steps, start/end time, a table per feature and per tag; plus Tests (filter by status, search), Tags, Environment |
| run summary | totals, pass rate, environment, one row per scenario with errors and failure screenshots |
| Allure | Overview: totals, trend, environment (env, base URL, execution mode), categories (failed checks, timeouts, not reachable, skipped), suites, timeline |
| Playwright HTML | totals by status at the top, filter by status and project |
| Cucumber HTML | totals and the features at the top |
| console | `list` reporter per scenario, then the `[REPORT]` line |

## The Extent-style report

agentic-qa-java writes an Extent Spark report (`target/reports/extent/index.html`) with the ExtentReports adapter.
ExtentReports is a Java / .NET library with no maintained Node.js version, so
[`ExtentReporter`](../src/reporting/ExtentReporter.ts) writes the same kind of page from Playwright's results:
a Dashboard, the Tests with their Gherkin steps (status, time, error), the screenshot after each step (click to
enlarge), the failure screenshot and the scenario's log, Tags (Extent's categories) and Environment (its system
info).

**Screenshots and size.** Screenshots are written to `reports/extent/screenshots/` while the run goes, once each
(named by their content, so the same screen twice costs nothing), and the report links to them; the reporter never
holds them in memory. At the end, when all of them together are at most `REPORT_EMBED_SCREENSHOTS_MB` (5 by
default), they are embedded in `index.html` and the folder is removed, so a small report is one file to mail or
archive (`base64imagesrc=true` in Java). A larger run keeps them as files: **archive or publish the whole
`reports/extent/` folder**, not only `index.html`. `run-summary.html` does the same with its failure screenshots
(`reports/run-summary-screenshots/`).

| `REPORT_EMBED_SCREENSHOTS_MB` | Result |
|---|---|
| `5` (default) | one file for small runs, linked files above 5 MB of screenshots |
| `0` | always linked files: the smallest HTML, for CI |
| `50` | embedded up to 50 MB: one file, slower to open |
Change its title in `playwright.config.ts`.

## Logs

Classes and steps log with [`Logger`](../src/core/log.ts), the same as agentic-qa-java's SLF4J (`@Slf4j`):

```ts
import { Logger } from '../core/log';
const log = Logger.of(__filename);                // in CustomersApi.ts: the logger "CustomersApi"

log.info('Created customer {} ({})', customer.id, customer.name);
log.warn('Customer {} has no email', id);
log.error('Could not delete customer {}', id, error);   // an Error last: its stack is printed
log.debug('Response body: {}', body);                   // only with LOG_LEVEL=debug
```

`Logger.of(__filename)` is the line Lombok's `@Slf4j` writes for you in Java: one line per file, named after the
file, so the name is never mistyped and follows a rename. TypeScript has no annotation that adds a variable, so this
line stays. A name of your own still works: `Logger.of('Scenario')`.

A line: `17:32:42.287 [worker-3] INFO  ApiLog - POST http://127.0.0.1:8000/customers -> 201`. The worker tells
parallel scenarios apart. Every line goes to `reports/logs/run.log`, to the report of the scenario that wrote it
(the `log` attachment in Allure, Playwright HTML, Extent and Cucumber), and to the console unless
`LOG_TO_CONSOLE=false`. `LOG_LEVEL` (`debug`, `info`, `warn`, `error`) drops lines below it.

The framework already logs every API call (`ApiLog`), every window
switch (`WindowNavigator`), clean-up failures (`Cleanup`, `ApiClient`), the request templates (`request.steps`), and
the start and result of each scenario with its error (`Scenario`).

## Per scenario: what gets attached

| Attachment | When | From |
|---|---|---|
| a screenshot after each step, named by the step | `SCREENSHOT_EVERY_STEP=true` and the scenario has a page open | `AfterStep` hook in `fixtures/test.ts` |
| `log`: the scenario's log lines | always, when it logged anything | `scenarioLog` fixture (automatic) |
| `failure screenshot` (full page) | failed, and a page was opened | `windows` fixture tear-down |
| `api calls`: every request with status and body | failed, and the scenario made API calls | `apiLog` fixture tear-down |
| `clean-up failures` | a clean-up action or a delete failed | `cleanup` and `customersApi` tear-downs |
| trace | failed (`trace: 'retain-on-failure'`) | Playwright |
| video | failed (`VIDEO=retain-on-failure`, ci); none locally (`VIDEO=off` in `env/dev.env`: no ffmpeg download needed) | Playwright |

Screenshots are of the window the scenario **is on** (`ui.current`), not always the first page. That is why
Playwright's own `screenshot` option is `off` in the config: it only captures the first page.

API scenarios get no screenshots: the hook asks for `ui`, which stays empty without a page.

### The trace

The trace is the most useful piece for a failed GUI scenario: every action with a before/after DOM snapshot,
the network calls, console messages and the source line. Open it from the HTML report, or with
`npx playwright show-trace reports/test-results/<test>/trace.zip` (in `tests/module-tests/`).

## Compared with the Java framework

| Java | Here |
|---|---|
| `TestInitializeHooks` screenshot on failure | `windows` tear-down |
| trace saved in `closeBrowser` if failed | `trace: 'retain-on-failure'` |
| video `ui.video=failed` | `video: 'retain-on-failure'` |
| heal events attached | `self-healing` attachments, run-summary tile and section, Extent chip, and `reports/healing/healing-report.html` ([healing.md](healing.md#where-heals-show-up)) |
| `RunSummaryPlugin` → `run-summary.html` / `.json`, `[REPORT]` line | `SummaryReporter` → the same files and line |
| `JsonReporter` → `test-execution-summary.json` | `SummaryReporter` → the same file and shape |
| Allure (`allure-cucumber`) | Allure (`allure-playwright`) |
| Extent Spark (`extentreports-cucumber7-adapter`) | `ExtentReporter`: an Extent-style page (ExtentReports has no Node.js version) |
| `@Slf4j` + `log.info(...)`, `target/logs/run.log` | `const log = Logger.of(__filename)` + `log.info(...)`, `reports/logs/run.log` |
| Cucumber `html` / `json` plugins | `cucumberReporter('html' / 'json')` from playwright-bdd |
| `failed-scenarios.txt` | `reports/failed-scenarios.txt`; to run them again: `npx playwright test --last-failed` |
| `job_summary.py` (GitHub summary) | not built |

## Allure

`allure-playwright` is configured in [playwright.config.ts](../playwright.config.ts):

```ts
['allure-playwright', { resultsDir: 'reports/allure-results', detail: true, suiteTitle: true,
  environmentInfo: { env: env.name, baseUrl: env.baseUrl } }],
```

- Every Gherkin step is an Allure step; attachments show under the step or the test.
- `environmentInfo` puts the environment name and base URL on the overview page.
- Retries are shown as retries of one test, not as separate tests.
- `bdd:allure:serve` builds a temporary report and opens it; `bdd:allure:generate` + `bdd:allure:open` makes a static one
  in `reports/allure` (needs Java, which `allure-commandline` uses).

## Retries in the reports

With `RETRIES` > 0, a scenario that fails and then passes is reported as **flaky** in the Playwright report and
the console summary. Each attempt keeps its own attachments.

## Adding to the reports

- **An attachment from a step:** ask for `$testInfo` in a hook, or use `testInfo` in a fixture:
  `await testInfo.attach('order', { body: JSON.stringify(order, null, 2), contentType: 'application/json' })`.
- **A reporter:** add it to `reporter: [...]` in `playwright.config.ts`, for example `['junit', { outputFile: 'reports/junit.xml' }]`.
