# Running tests: environments, tags, parallel runs and retries

`npm install` and the `npm run bdd:...` scripts run in the repository root, where the shared `package.json` is (they
also work from any folder below it). `npx bddgen` and `npx playwright ...` run in `tests/module-tests/`, where
`playwright.config.ts` is.

## Installing from a private registry (JFrog)

The libraries are in the root `package.json`, so `npm install` in the root reads the root `.npmrc`, the same as for
the application. Log in once per machine if the registry needs it:

```bash
npm login --registry=<the registry URL of the root .npmrc>   # saves the token in your user .npmrc
npm install
```

## Quick reference

```bash
npm install                                               # once per machine, in the repository root
npm run bdd:test                                          # every scenario, dev environment
npm run bdd:test:api                                      # one tag: bdd:test:ui, bdd:test:api, bdd:test:e2e, bdd:test:smoke
TAGS="@api and not @smoke" npm run bdd:test               # a Cucumber tag expression (PowerShell: $env:TAGS='...')
npm run bdd:test -- --grep "@api" --grep-invert "@smoke"  # the same with Playwright's --grep
npm run bdd:test -- --grep "Create an item"            # by scenario name
npm run bdd:test:headed                                   # visible browser, one worker
npm run bdd:test -- --workers=8                           # 8 scenarios at a time
npm run bdd:test -- --retries=2                           # retry failed scenarios up to twice
npx playwright test --last-failed                         # only what failed last time (in tests/module-tests)
npm run bdd:typecheck                                     # TypeScript check
npm run bdd:steps:list                                    # every step definition
```

PowerShell sets environment variables differently from bash:

```powershell
$env:TEST_ENV='kt-1'; npm run bdd:test
```

```bash
TEST_ENV=kt-1 npm run bdd:test
```

Or put `TEST_ENV=kt-1` in `env/local.env` (git-ignored): every run then uses kt-1, also runs from the VS Code
Testing view, until you remove the line. A `TEST_ENV` set in the shell still wins.

## What `npm run bdd:test` does

```
npm run bdd:test
 ├─ node scripts/clean.cjs  deletes reports/, .features-gen/
 ├─ bddgen                   reads features/**/*.feature and the steps; writes one Playwright test file per
 │                           feature into .features-gen/. Fails if a step has no definition (missingSteps: 'fail-on-gen')
 └─ playwright test          runs the generated tests with playwright.config.ts
```

`npm run bdd:test -- <args>` passes the arguments to `playwright test`. Running `npx playwright test` alone uses the
generated files from the last `bddgen`, so run `npx bddgen` first after changing features or steps.

## Configuration

Settings come from [src/config/env.ts](../src/config/env.ts), which reads the `.env` files once per process.
Highest priority first:

| Source | Example | Use |
|---|---|---|
| a real environment variable | `NAMESPACE=my-namespace npm run bdd:test` | secrets, one-off overrides |
| `env/local.env` | your own `HEADLESS=false` | personal settings, git-ignored |
| `env/<TEST_ENV>.env` | `env/kt-1.env` | what differs per environment (`NAMESPACE`, `BASE_DOMAIN`, the front-end modules, `BASE_MODULE`, timeouts, workers); `TEST_ENV` is `dev-z` (the default) or `kt-1` |
| `env/common.env` | `BE_MODULE01=app.xhau` | what every environment shares: the back-end modules, browser, folders, logs, healing |
| the default in `env.ts` | `WORKERS` → 4 | everything not set above |

| Setting | dev-z | kt-1 | Used for |
|---|---|---|---|
| `NAMESPACE` | empty (set it in the shell) | — | every module's URL in dev-z ([Module URLs](#module-urls)) |
| `BASE_DOMAIN` | `.apps.dev.aviation` | `.app.kt-1.xx` | the end of every module's URL |
| `FE_...` (front ends) | `FE_MODULE01=`, `FE_MODULE02=` | `FE_MODULE=fe-module-app` | the environment's front-end modules; the value is the module's part of the host name, used outside dev-z ([Module URLs](#module-urls)) |
| `BE_...` (back ends) | `BE_MODULE01`, `BE_MODULE02` (common) | same | the APIs, in every environment |
| `BASE_MODULE` | `FE_MODULE01` | `FE_MODULE` | the module whose URL is Playwright's base URL |
| `BASE_URL` | `http://127.0.0.1:8000` | — | Playwright's base URL instead of BASE_MODULE's while `NAMESPACE` is empty; here the sample app |
| `HEADLESS` | `false` | `true` | browser visible or not |
| `BROWSER_CHANNEL` | `msedge` (common) | same | `msedge` / `chrome`: the Edge or Chrome installed on the machine, nothing to download; empty: Playwright's own Chromium (`npx playwright install chromium`). On a machine without Edge, put `BROWSER_CHANNEL=` in `env/local.env` |
| `VIDEO` | `off` | `retain-on-failure` | video of the scenarios: `retain-on-failure` (failed ones), `on` (all) or `off`. Recording needs Playwright's ffmpeg (`npx playwright install chromium`); the trace of a failed scenario is kept either way |
| `VIEWPORT_WIDTH` / `_HEIGHT` | 1440 × 900 | same | browser size |
| `MAXIMIZE` | `true` (common) | same | real, maximized windows instead of the viewport: the first window and every popup ([src/ui/maximize.ts](../src/ui/maximize.ts)). Headed runs only: `HEADLESS=false`, or `--headed` (the VS Code debug configurations, `npm run bdd:test:headed`, "Show browser" in the Playwright extension). Headless runs keep the viewport, so their screenshots have the same size on every machine. Screenshots and videos of headed runs have the screen's size; `MAXIMIZE=false` in `env/local.env` keeps the viewport there too |
| `ACTION_TIMEOUT_MS` | 10000 | 15000 | click, fill, locator waits |
| `NAVIGATION_TIMEOUT_MS` | 30000 | 45000 | `goto`, load waits |
| `EXPECT_TIMEOUT_MS` | 10000 | 15000 | `expect(locator).toHaveText(...)` and other web assertions |
| `TEST_TIMEOUT_MS` | 120000 | 180000 | a whole scenario, including its hooks and fixtures |
| `WORKERS` | 4 | 2 | scenarios at a time |
| `RETRIES` | 0 | 1 | retries of a failed scenario |
| `SCREENSHOT_EVERY_STEP` | `true` | `true` | screenshot after each GUI step |
| `REPORT_EMBED_SCREENSHOTS_MB` | `5` (common) | same | the run summary embeds its failure screenshots up to this total, else links them; the Extent report always embeds |
| `PUBLISH_REPORTS` | empty (common) | same | publish the reports at the end: empty = in a pipeline only (`CI` set), `true` always, `false` never ([reporting.md](reporting.md#publishing-allure-docker-service-and-jfrog-artifactory)) |
| `ALLURE_SERVICE_URL`, `ALLURE_PROJECT_ID` | empty, `module-tests` (common) | same | Allure Docker Service's API (`http://allure:5050/allure-docker-service`) and project; empty URL: not published. `ALLURE_USERNAME` / `ALLURE_PASSWORD` in CI secrets |
| `ARTIFACTORY_URL`, `ARTIFACTORY_REPO`, `ARTIFACTORY_PATH` | empty, empty, `module-tests/reports` (common) | same | where the Extent report's zip is uploaded (`<path>/<env>/extent-report-<env>-<run id>.zip`); empty URL or repo: not uploaded. `ARTIFACTORY_TOKEN` (or `ARTIFACTORY_USER` / `ARTIFACTORY_PASSWORD`) in CI secrets |
| `HEALING_*` | on, `healing/fingerprints.dev-z.json` | on, `healing/fingerprints.kt-1.json` | self-healing locators, one baseline per environment: updated by local runs, not by a pipeline's (see [healing.md](healing.md#configuration)) |

A URL that can't be composed fails, naming the missing key, for example
`Did not find the application url in the config properties for: FE_MODULE`, or `FE_MODULE01 is not a module of kt-1`.
BASE_MODULE's fails at start-up, since it is Playwright's base URL. A number that is not a whole number fails the same way. An unknown
`TEST_ENV` fails with `there is no env/<name>.env`.

### Module URLs

`getUrl(moduleName)` in [src/config/urls.ts](../src/config/urls.ts) composes a module's URL:

| Environment | Module | URL |
|---|---|---|
| dev-z | any | `https://<NAMESPACE><BASE_DOMAIN>` |
| kt-1 | `BASE_MODULE` (`FE_MODULE`) | `https://<FE_MODULE>-kt-1<BASE_DOMAIN>/?enableV=1&disableMultiMonitor=1` |
| kt-1 | any other | `https://<its key's value>kt-1<BASE_DOMAIN>` (no hyphen) |

A module exists only in the environments whose files have its key, even with an empty value:

| Module | dev-z | kt-1 | Opens on |
|---|---|---|---|
| `FE_MODULE` | — | `env/kt-1.env` | the application: `HomePage` and the windows opened from it |
| `FE_MODULE01`, `FE_MODULE02` | `env/dev-z.env` (empty: the URL is the namespace's) | — | their own page, no sign in (individual components) |
| `BE_MODULE01`, `BE_MODULE02` | `env/common.env` | `env/common.env` | — (APIs) |

The same features run in both environments: a scenario for a module the environment does not have is skipped, with
the reason in the report. In dev-z a real `NAMESPACE` environment variable wins over the one in `env/dev-z.env`:

```powershell
$env:NAMESPACE="frondend-pr-component"; npm.cmd run bdd:test
```

| Where | How |
|---|---|
| Playwright's base URL (`page.goto('/')`, API paths like `/items`) | `baseUrl`: BASE_MODULE's URL, or `BASE_URL` while `NAMESPACE` is empty |
| a page object | `pages.module01().open()` (dev-z: checks its page title) |
| a feature | `When I open the module "FE_MODULE01"` / `Then the page of the module "FE_MODULE01" is displayed`; `Given the module "BE_MODULE01" is available` then `${url:BE_MODULE01}/orders` in an API step. Each skips where the module is not available |
| code | `getUrl('BE_MODULE01')`; `hasUrl('BE_MODULE01')` says whether it can be composed, `missingUrlReason` why not |

Another module: add its key to `env/<TEST_ENV>.env` of each environment that has it (or `env/common.env` if they
all have it, with the same value) and call `getUrl('<KEY>')`. A front end that opens on its own page also needs a
page object (see `Module01Page`) and an entry in `Pages.module()`.

### Reading settings in code

```ts
import { env } from '../config/env';
import { baseUrl, getUrl } from '../config/urls';

env.workers;            // typed: number
baseUrl;                 // Playwright's base URL: BASE_MODULE's
getUrl('BE_MODULE01');   // https://app.xhaukt-1.app.kt-1.xx in kt-1
```

`env.ts` holds the defaults.

### Adding an environment

1. Copy `env/kt-1.env` to `env/uat.env` and change what differs (`BASE_DOMAIN`, timeouts, `RETRIES`). The
   environment's name (`uat`) is part of its module URLs.
2. Run with `TEST_ENV=uat npm run bdd:test`.
3. Keep passwords out of the file: set them as environment variables (CI secrets).

### Adding a setting

Add it to `env` in `env.ts` with `text(...)`, `int(...)` or `bool(...)` and a default, then to the env files.

## Parallel or sequential

Tag a feature `@Parallel` or `@Sequential`; untagged features use `EXECUTION_MODE` (`sequential` by default).
`@Parallel` scenarios run side by side on up to `WORKERS` worker processes; `@Sequential` ones run alone, one after
the other, after the parallel ones. For pipelines, `SUITES=@ItemSuite,@PriceSuite` runs those suites at the same
time instead. All of it is in [execution-modes.md](execution-modes.md). A worker runs one scenario at a time.

| Need | Do |
|---|---|
| a feature side by side, or alone | tag it `@Parallel` / `@Sequential` |
| untagged features side by side | `EXECUTION_MODE=parallel` |
| suites at the same time (pipeline) | `SUITES=@ItemSuite,@PriceSuite`, `SUITE_WORKERS=1` |
| more or fewer at once | `WORKERS=8`, or `--workers=8` |
| everything one by one | `--workers=1` (`npm run bdd:test:headed` does this) |
| the scenarios of one feature one after the other, in order | tag the feature `@mode:serial` |
| a feature back to normal | `@mode:parallel` / `@mode:default` |

With `@mode:serial`, a failing scenario skips the rest of that feature. Prefer independent scenarios: each one
creates its own data (see [unique-data.md](unique-data.md)), so they don't need an order.

What is shared between scenarios:

| Scope | What |
|---|---|
| per scenario | browser context, pages, `data`, `cleanup`, API clients |
| per worker | the browser process |
| per run | nothing, unless you add `globalSetup` (see [hooks.md](hooks.md#once-per-worker-or-once-per-run)) |

## Tags

Tags are written as in Cucumber (`@api`, `@smoke`). Two ways to run by tag:

**`TAGS`: a Cucumber tag expression**. Only the matching scenarios are
generated (`bddgen`), so only they run:

```bash
TAGS="@api and not @smoke" npm run bdd:test                      # bash
$env:TAGS='@api and not @smoke'; npm run bdd:test                # PowerShell
TAGS="(@ui or @api) and @ItemSuite" npm run bdd:test
```

`and`, `or`, `not` and brackets work. `TAGS` can also go in `env/<env>.env` (for example a pipeline env file);
an environment variable wins. `npm run bdd:test` must be the command: it regenerates the tests with the filter. With
`npx playwright test` alone, the last generated tests run.

**`--grep`: a regular expression** over the scenario's name and tags, Playwright's own filter. Handy for one tag or
a scenario name; for combinations, prefer `TAGS`:

| Cucumber expression | `TAGS` | `--grep` |
|---|---|---|
| `@api` | `TAGS=@api` | `--grep @api` |
| `@api and @smoke` | `TAGS="@api and @smoke"` | `--grep "(?=.*@api)(?=.*@smoke)"` |
| `@api or @ui` | `TAGS="@api or @ui"` | `--grep "@api\|@ui"` |
| `not @slow` | `TAGS="not @slow"` | `--grep-invert @slow` |

`--grep "@api and not @smoke"` matches nothing: `--grep` looks for that text as it is. `TAGS` and `--grep` can be
combined; a scenario runs when it matches both.

playwright-bdd also reads special tags:

| Tag | Effect |
|---|---|
| `@skip` / `@fixme` | the scenario is skipped |
| `@only` | only these scenarios run (refused in CI by `forbidOnly`) |
| `@slow` | three times the timeout |
| `@fail` | the scenario is expected to fail |
| `@timeout:30000` | its own timeout, in ms |
| `@retries:2` | its own retry count |
| `@mode:serial` (feature) | its scenarios run one after the other |

## Real-application scenarios

The features in `features/windows/` test the real application (home page, windows), not the sample app.
They are **skipped**, with the reason in the
report, unless their settings are there:

| Tag | Runs when | Settings (put them in `env/local.env`) |
|---|---|---|
| `@windows` | `REAL_APP=true` | the real application's URL ([Module URLs](#module-urls)) |
| `@modules` | dev-z: `FE_MODULE01` / `FE_MODULE02` | `NAMESPACE`, `BASE_DOMAIN` (`env/dev-z.env`); the real page titles in `Module01Page` / `Module02Page` |
| `@klm` | `getUrl('FE_KLM')` can be composed | `NAMESPACE` (dev-z) or `FE_KLM`, `BASE_DOMAIN`, `APP_USERNAME`, `APP_PASSWORD` |
| `@gsn` | `getUrl('FE_GSN')` can be composed | `NAMESPACE` (dev-z) or `FE_GSN`, `BASE_DOMAIN`, `APP_USERNAME`, `APP_PASSWORD` |

```bash
npm run bdd:test:windows        # with REAL_APP=true in env/local.env
```

## Retries

`RETRIES` (or `--retries=N`, or a `@retries:N` tag) lets a failed scenario run again. A retry starts in a **new
worker process** with new fixtures, so nothing from the failed attempt leaks into it: new browser context, new
`data`, and the failed attempt's clean-up has already run.

A scenario that passes on a retry is reported as **flaky**. Keep retries for CI against shared environments;
locally, `RETRIES=0` shows failures straight away.

## Re-running only what failed

```bash
npx playwright test --last-failed     # in tests/module-tests
```

Playwright remembers the failed tests of the last run in `reports/test-results/.last-run.json`. Don't run `npm run bdd:test`
in between: its clean step deletes that file.

## Clean results before each run

`npm run bdd:test` starts with `scripts/clean.cjs`, which deletes `reports/` and
`.features-gen/`, so the reports only show this run. To keep earlier results, run the steps yourself:
`npx bddgen && npx playwright test`, in `tests/module-tests/`.

## Debugging

| Want | Do |
|---|---|
| see the browser | `npm run bdd:test:headed -- --grep "scenario name"` |
| step through actions | `PWDEBUG=1` (PowerShell `$env:PWDEBUG='1'`) then the test command |
| a time-travel view of a failure | open the trace from `npm run bdd:report:html` |
| Playwright's UI mode | `npm run bdd:open` (or `npx bddgen && npx playwright test --ui` in `tests/module-tests/`) |
| breakpoints in VS Code | the Playwright Test extension, on files in `.features-gen/` (they call your steps) |

## CI

[`.github/workflows/checks.yml`](../../../.github/workflows/checks.yml) (GitHub Actions) checks the code formatting on
every push to `main` and every pull request: `npm ci`, then `npm run bdd:format:check`, in the repository root. It
fails when a file is not formatted; fix it with `npm run bdd:format` ([code-formatting.md](code-formatting.md)).

There is no workflow that runs the scenarios yet, because they need the application under test. The commands for one:

```bash
npm ci                                          # in the repository root
npx playwright install ffmpeg                   # once per agent: kt-1 records videos of failures (or VIDEO=off)
TEST_ENV=kt-1 npm run bdd:test                  # in the agent's installed Edge: nothing else to install
```

The agent needs Microsoft Edge (Windows agents have it). On one without Edge, set `BROWSER_CHANNEL=` in the job and
run `npx playwright install --with-deps chromium` instead, which downloads Playwright's Chromium.

With `CI` set (every pipeline sets it) and `ALLURE_SERVICE_URL` / `ARTIFACTORY_URL` and their secrets given, the run
publishes the Allure and Extent reports itself ([reporting.md](reporting.md#publishing-allure-docker-service-and-jfrog-artifactory)).
Keep `tests/module-tests/reports` as the job's artifact too (the HTML report, traces and videos of failures in
`reports/test-results`).

## Prerequisites

- **The app under test** on `BASE_URL`. For the examples: `sample-target-app`,
  `uv run uvicorn app.main:app --port 8000`.
