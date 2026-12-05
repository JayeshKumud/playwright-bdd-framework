# Reporting

Every run produces the same reports as agentic-qa-java (Allure, an Extent-style report, the run summary) plus
Playwright's own, from the same results. Every report has a summary of the run; every step has its data table or doc
string, its API requests and responses, and a screenshot after it (GUI steps); every scenario has its log, and every
failed one carries its own evidence (stack trace, failure screenshot, trace). No step has to collect anything. In a
pipeline, the Allure report is published to Allure Docker Service and the Extent report, zipped, to JFrog Artifactory
([Publishing](#publishing-allure-docker-service-and-jfrog-artifactory)).

## Output at a glance

| Output | Where | Made by | Open with |
|---|---|---|---|
| console | — | `list` reporter | — |
| Playwright HTML report | `reports/html/` | `html` reporter | `npm run bdd:report:html` |
| Allure results | `reports/allure-results/` | `allure-playwright` | `npm run bdd:allure:serve` |
| Allure static report | `reports/allure/` | `npm run bdd:allure:generate` | `npm run bdd:allure:open` |
| Extent-style report | `reports/extent/index.html` | [`ExtentReporter`](../src/reporting/ExtentReporter.ts) | a browser (one file, screenshots inside) |
| run summary | `reports/run-summary.html`, `run-summary.json` | [`SummaryReporter`](../src/reporting/SummaryReporter.ts) | a browser; the JSON for scripts |
| test execution summary | `reports/test-execution-summary.json` | `SummaryReporter` | `{ total, passed, failed, testResults: [{ testId, duration, status }] }`, as agentic-qa-java's JsonReporter; plus `jfrog_report_url` and `allure_report_url` when published |
| failed scenarios | `reports/failed-scenarios.txt` | `SummaryReporter` | one `feature-file:line title` per line |
| healing report | `reports/healing/healing-report.html`, `.json`, `heals.jsonl` | [`HealingReporter`](../src/reporting/HealingReporter.ts), `Healer` | what to change in which locator file; every heal; baseline changes ([healing.md](healing.md)) |
| `[REPORT]` line | console, at the end | `SummaryReporter` | totals and where the reports are |
| published reports | Allure Docker Service, JFrog Artifactory | [`PublishReporter`](../src/reporting/PublishReporter.ts) | the URLs it prints: `ALLURE REPORT URL`, `JFROG ARTIFACTORY REPORT URL` |
| run log | `reports/logs/run.log` | [`Logger`](../src/core/log.ts) | every log line of the run, all workers |
| traces, videos, screenshots of failed scenarios | `reports/test-results/<test>/` | Playwright | the HTML report, or `npx playwright show-trace <zip>` |

All of these are deleted at the start of `npm run bdd:test` (see [running-tests.md](running-tests.md#clean-results-before-each-run)),
and none is committed.

## Complete flow

```mermaid
sequenceDiagram
    autonumber
    participant BS as BeforeStep hook
    participant St as Step
    participant AS as AfterStep hook
    participant F as Fixture tear-downs
    participant PW as Playwright
    participant R as Reporters

    loop each step
        BS->>R: attach "Data table" (csv) or "Doc string", if the step has one
        St->>St: runs (GUI, API)
        St->>R: apiLog: "Request: POST /customers", "Response: 201 POST /customers" per API call
        AS->>AS: screenshot of the current window (SCREENSHOT_EVERY_STEP, GUI only)
        AS->>R: attach "<step title>" jpeg
    end
    Note over F: scenario done, pass or fail
    F->>R: windows: "failure screenshot" (full page, current window), if failed
    F->>R: customersApi / cleanup: "clean-up failures", if any
    PW->>R: trace.zip + video, if failed (retain-on-failure)
    R->>R: list · html · allure · extent · summary · healing
    R->>R: PublishReporter, last: Allure Docker Service, JFrog (pipeline only)
```

## Summaries

| Report | Its summary |
|---|---|
| Extent-style | Dashboard: totals, pass rate, charts of scenarios and steps, start/end time, a table per feature and per tag; plus Tests (filter by status, search), Tags, Environment |
| run summary | totals, pass rate, environment, one row per scenario with errors and failure screenshots |
| Allure | Overview: totals, trend, environment (env, base URL, execution mode), categories (failed checks, timeouts, not reachable, skipped), suites, timeline |
| Playwright HTML | totals by status at the top, filter by status and project |
| console | `list` reporter per scenario, then the `[REPORT]` line |

## The Extent-style report

agentic-qa-java writes an Extent Spark report (`target/reports/extent/index.html`) with the ExtentReports adapter.
ExtentReports is a Java / .NET library with no maintained Node.js version, so
[`ExtentReporter`](../src/reporting/ExtentReporter.ts) writes the same kind of page from Playwright's results:
a Dashboard, the Tests, Tags (Extent's categories) and Environment (its system info). Each scenario shows:

| Part | Shown as |
|---|---|
| each Gherkin step | status, text, duration; its start time on hovering the duration |
| the step's data table | a table under the step |
| the step's doc string | its text, open under the step |
| the step's API calls | `Request: POST /customers` and `Response: 201 POST /customers`, collapsed: method, URL, headers (secrets as `***`), body |
| the screenshot after the step | a camera icon on the step's line: click it for the full-size screenshot, click again or press Esc to close |
| a failed step | its error, and its stack trace collapsed under it |
| the failure screenshot | a camera icon under Screenshots |
| the scenario's log | the log lines |

**Screenshots are embedded** in `index.html` (base64), the same as Java's `extent.reporter.spark.base64imagesrc=true`,
so the report is one file to publish, mail or archive. Step screenshots are JPEGs, a fraction of a PNG's size, and a
screen that does not change between steps is embedded once. While the run goes they are written to
`reports/extent/screenshots/`, so the reporter never holds them in memory; the folder is removed when they are
embedded. `run-summary.html` embeds its failure screenshots while they total at most `REPORT_EMBED_SCREENSHOTS_MB`
(5 by default) and links to `reports/run-summary-screenshots/` above that.

Change its title in `playwright.config.ts`.

## Logs

Classes and steps log with [`Logger`](../src/core/log.ts), the same as agentic-qa-java's SLF4J (`@Slf4j`). All the
details (levels, placeholders, names, settings, examples) are in [logging.md](logging.md); in short:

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
(the `log` attachment in Allure, Playwright HTML and Extent), and to the console unless
`LOG_TO_CONSOLE=false`. `LOG_LEVEL` (`debug`, `info`, `warn`, `error`) drops lines below it.

The framework already logs every API call (`ApiLog`), every window
switch (`WindowNavigator`), clean-up failures (`Cleanup`, `ApiClient`), the request templates (`request.steps`), and
the start and result of each scenario with its error (`Scenario`).

## Per scenario: what gets attached

| Attachment | When | From |
|---|---|---|
| `Data table` (CSV: a table in Allure and Extent) or `Doc string`, in the step | the step has one | `BeforeStep` hook in `fixtures/test.ts`, read from the feature file ([stepArgument.ts](../src/reporting/stepDataReader.ts)) |
| `Request: <method> <path>` and `Response: <status> <method> <path>`, in the step | every API call, passed or failed (`Response: none ...` with the error when there was no answer) | `apiLog` fixture ([ApiLog.ts](../src/api/ApiLog.ts)) |
| a screenshot after each step (JPEG), named by the step, in the step | `SCREENSHOT_EVERY_STEP=true` and the scenario has a page open | `AfterStep` hook in `fixtures/test.ts` |
| `log`: the scenario's log lines | always, when it logged anything | `scenarioLog` fixture (automatic) |
| `failure screenshot` (full page) | failed, and a page was opened | `windows` fixture tear-down |
| `clean-up failures` | a clean-up action or a delete failed | `cleanup` and `customersApi` tear-downs |
| trace | failed (`trace: 'retain-on-failure'`) | Playwright |
| video | failed (`VIDEO=retain-on-failure`, kt-1); none in dev-z (`VIDEO=off` in `env/dev-z.env`: no ffmpeg download needed) | Playwright |

Screenshots are of the window the scenario **is on** (`ui.current`), not always the first page. That is why
Playwright's own `screenshot` option is `off` in the config: it only captures the first page.

API scenarios get no screenshots: the hook asks for `ui`, which stays empty without a page.

**Request and response.** Each API call is two attachments in the step that made it, the same as agentic-qa-java's
`AllureReportLogFilter` ("Request: ..." and "Response: ..."):

```text
POST https://be-module01.../customers          200 OK
Content-Type: application/json                 Content-Type: application/json
Authorization: ***                             Set-Cookie: ***

{                                              {"id":42,"name":"Ada Lovelace", ...}
  "name": "Ada Lovelace"
}
```

`Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie` and `X-API-Key` are shown as `***`; a body longer
than 4000 characters is cut ([apiCallFormatter.ts](../src/api/apiCallFormatter.ts)). Both reports keep them in passed scenarios
too, so a report published to Allure Docker Service shows what every step sent and got.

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
| `AllureReportLogFilter`: "Request: ..." and "Response: ..." | `ApiLog`: `Request: ...` and `Response: ...` attachments in the step, in Allure and Extent |
| `stepDataTable` in the Extent model | the step's `Data table` attachment, a table in Allure and Extent |
| `TestRunner.afterSuite`: `ArtifactoryPublisher.publishArtifactoryReports()`, `AllurePublisher.publishAllureReports()` | `PublishReporter`, the last reporter: the same two functions in `src/reporting/publish/` |
| Cucumber `html` / `json` plugins | not used (nothing reads them) |
| `failed-scenarios.txt` | `reports/failed-scenarios.txt`; to run them again: `npx playwright test --last-failed` |
| `job_summary.py` (GitHub summary) | not built |

## Allure

`allure-playwright` is configured in [playwright.config.ts](../playwright.config.ts):

```ts
['allure-playwright', { resultsDir: 'reports/allure-results', detail: true, suiteTitle: true,
  environmentInfo: { env: env.name, baseUrl } }],
```

- Every Gherkin step is an Allure step; its data table (shown as a table), API requests and responses and
  screenshot show under it, the failure screenshot, log, trace and video under the test.
- `environmentInfo` puts the environment name and base URL on the overview page.
- Retries are shown as retries of one test, not as separate tests.
- `bdd:allure:serve` builds a temporary report and opens it; `bdd:allure:generate` + `bdd:allure:open` makes a static one
  in `reports/allure` (needs Java, which `allure-commandline` uses).

## Publishing: Allure Docker Service and JFrog Artifactory

At the end of a run, [`PublishReporter`](../src/reporting/PublishReporter.ts) does what agentic-qa-java's
`TestRunner.afterSuite` does: `publishArtifactoryReports` zips the Extent report and uploads the zip to JFrog
Artifactory, then
`publishAllureReports` sends the Allure results to Allure Docker Service, which builds the report (and keeps the
history of earlier runs). It is the last reporter in `playwright.config.ts`, because Playwright ends the reporters in
their order: by then every report is written.

| | Allure Docker Service | JFrog Artifactory |
|---|---|---|
| function | `publishAllureReports` ([AllurePublisher.ts](../src/reporting/publish/AllurePublisher.ts)) | `publishArtifactoryReports` ([ArtifactoryPublisher.ts](../src/reporting/publish/ArtifactoryPublisher.ts)) |
| sends | every file of `reports/allure-results/` | `reports/extent/` zipped as `reports/extent-report-<env>-<run id>.zip` (`index.html`, screenshots inside); the zip stays there for the pipeline too |
| how | login (if a user is set) → create the project if missing → `clean-results` → `send-results` (in batches) → `generate-report` | one `PUT` of the zip, with its SHA-1 and SHA-256, to `<ARTIFACTORY_URL>/<ARTIFACTORY_REPO>/<ARTIFACTORY_PATH>/<env>/extent-report-<env>-<run id>.zip` |
| settings | `ALLURE_SERVICE_URL`, `ALLURE_PROJECT_ID`; `ALLURE_USERNAME`, `ALLURE_PASSWORD` when security is on | `ARTIFACTORY_URL`, `ARTIFACTORY_REPO`, `ARTIFACTORY_PATH`; `ARTIFACTORY_TOKEN` (Bearer), or `ARTIFACTORY_USER` and `ARTIFACTORY_PASSWORD` |
| gives | `allure_report_url` (the report, built by the service) | `jfrog_report_url` (the zip: download it and open `index.html`) |

**When.** In a pipeline only, the same as Java's `Config.isRunningInPipeline`: when `CI` is set (and not `false`).
`PUBLISH_REPORTS=true` publishes from your machine too; `PUBLISH_REPORTS=false` never publishes. A publisher whose
URL is empty is skipped with a warning, so set only the one you use.

**Run id.** The pipeline's build number (`BUILD_NUMBER`, `CI_PIPELINE_ID`, `GITHUB_RUN_ID` or `BUILD_BUILDID`), else the
start time (`20261204-153012`). It names the zip (`kt-1/extent-report-kt-1-1234.zip`) and the Allure execution
(`kt-1 1234`, linked to `BUILD_URL` / `CI_JOB_URL` when the pipeline gives it).

**Result.** The URLs are printed at the end and added to `test-execution-summary.json`:

```text
JFROG ARTIFACTORY REPORT URL : https://company.jfrog.io/artifactory/qa-reports/module-tests/reports/kt-1/extent-report-kt-1-1234.zip
ALLURE REPORT URL : http://allure:5050/allure-docker-service/projects/module-tests/reports/7/index.html
```

The zip is written with Node's own zlib ([zip.ts](../src/reporting/publish/zip.ts)), so nothing is installed for it.
If the repository has archive browsing on, Artifactory also shows the page inside the zip:
`.../extent-report-kt-1-1234.zip!/index.html`.

A service that cannot be reached or refuses the upload is logged as an error (with its status and answer) and never
fails the run; the other one still publishes.

**Secrets.** Passwords and tokens go in CI secrets (or `env/local.env` to try it from your machine), never in a
committed file. In a pipeline, for example:

```bash
CI=true ALLURE_SERVICE_URL=http://allure:5050/allure-docker-service \
ARTIFACTORY_URL=https://company.jfrog.io/artifactory ARTIFACTORY_REPO=qa-reports ARTIFACTORY_TOKEN=$JFROG_TOKEN \
TEST_ENV=kt-1 npm run bdd:test
```

## Retries in the reports

With `RETRIES` > 0, a scenario that fails and then passes is reported as **flaky** in the Playwright report and
the console summary. Each attempt keeps its own attachments.

## Adding to the reports

- **An attachment from a step:** ask for `$testInfo` in a hook, or use `testInfo` in a fixture:
  `await testInfo.attach('order', { body: JSON.stringify(order, null, 2), contentType: 'application/json' })`.
- **A reporter:** add it to `reporter: [...]` in `playwright.config.ts`, for example `['junit', { outputFile: 'reports/junit.xml' }]`.
