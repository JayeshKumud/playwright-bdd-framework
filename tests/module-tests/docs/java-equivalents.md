# Java framework → this framework: what replaces what

This framework does the same job as the Java framework (agentic-qa-java): Cucumber features, GUI and API steps
in one scenario, data shared between steps, clean-up after every scenario, evidence on failure. It is built on
**Playwright Test** with **playwright-bdd**, not on Cucumber-JVM, TestNG and PicoContainer, so many pieces
have a different name or have disappeared because Playwright already provides them.

This page lists every Java piece and what replaces it. The other pages explain each part in detail.

## The short version

| Java | Here | Where |
|---|---|---|
| PicoContainer (creates glue classes, injects constructors) | **Playwright fixtures**: steps ask for objects by name in their first argument | [src/fixtures/test.ts](../src/fixtures/test.ts), [fixtures.md](fixtures.md) |
| `TestSession` (per-scenario state) | **no single class**: one fixture per thing (`data`, `cleanup`, `page`, `windows`, `customersApi`, ...) | [fixtures.md](fixtures.md) |
| `TestSession.data()` store, `DataKey<T>` | **`data` fixture**: `ScenarioState` with `DataKey<T>` | [src/core/ScenarioState.ts](../src/core/ScenarioState.ts), [keys.md](keys.md) |
| `Keys.java` | **`Keys`** in `core/keys.ts` | [src/core/keys.ts](../src/core/keys.ts) |
| `TestSession.current()` (session from static code) | **not needed**: pass the fixture in (see [explanation.md](explanation.md#q5-is-there-an-equivalent-of-testsessioncurrent)) | |
| `TestInitializeHooks` (`@Before` / `@After`) | **fixture teardown** (after `await use(...)`) and **`Before` / `After` / `AfterStep`** hooks | [hooks.md](hooks.md) |
| `@Before(order = n)`, `@After(order = n)` | fixture dependencies decide the order; hooks run in the order they are registered | [hooks.md](hooks.md#order) |
| `@BeforeAll` / `@AfterAll` | `BeforeAll` / `AfterAll` from `createBdd` (once per **worker**), or a worker-scoped fixture, or `globalSetup` | [hooks.md](hooks.md#once-per-worker-or-once-per-run) |
| `ServiceCleanup` + `cleanup.add(...)` | **`cleanup` fixture** (`Cleanup`) and `customersApi.track(id)` | [src/core/Cleanup.ts](../src/core/Cleanup.ts) |
| `Api` + `ApiFactory.getApi(...)` (one instance per run) | **one API client fixture per scenario** (`customersApi`), on the scenario's browser context; for any other API the generic `api` fixture and steps, no code | [api.md](api.md) |
| REST Assured `Response`, `Assert.fail` | Playwright `APIResponse`, `expect(...)` | [api.md](api.md) |
| Model classes + Jackson | TypeScript `type`s (`Customer`, `CustomerInput`), plain JSON | [src/api/CustomersApi.ts](../src/api/CustomersApi.ts) |
| `BrowserPool` (one browser per thread) | Playwright's worker-scoped `browser`: one browser per **worker process**, a new context per scenario | built in |
| `ui.maximize` (`--start-maximized`, no viewport) | `MAXIMIZE=true` (on in `env/common.env`, headed runs only, also with `--headed`): no viewport, and every window is maximized as it opens, popups too | [src/ui/maximize.ts](../src/ui/maximize.ts), [running-tests.md](running-tests.md#configuration) |
| Lazy `session.page()` | the `page` fixture is only created when a step or hook asks for it | built in |
| `Pages` + `PageComponentsFactory` + `TestSession.pageComponent` | **`Pages`**, as the `pages` fixture, with a [`PageComponentFactory`](../src/pages/PageComponentFactory.ts) (singular name; owned by the scenario's `Pages`, not static): `pages.customers()`, `pages.price()`, `pages.unique()`, `pages.get(Type)`; one per scenario, each page object created on first use | [page-objects.md](page-objects.md) |
| `PageComponents` (interface with default methods) | [`PageComponent`](../src/pages/PageComponent.ts) (singular name), an abstract class every page object extends: `getTitle()`, `elements()`, `window()`, `verifyDisplayed()`, `shared()`, `grid()`, `gridIn()` ... | [page-objects.md](page-objects.md#a-page-object) |
| `WindowNavigator`, `windows.current()`, `Window(text, page class)` | the same: `windows.current()` is the page object of the last switch; each window's page class is in `WINDOW_PAGES` in [`Window.ts`](../src/pages/Window.ts) | [page-objects.md](page-objects.md#windows-popups-windows) |
| `PageElements` + `LocatorRepository` + `locators/*.json` | `PageElements` + `src/pages/locators/*.json`, found by name: `new PageElements(page, CustomersPage.LOCATORS)` | [locators.md](locators.md) |
| `SmartLocator`, `Healer`, `Fingerprint`, `FingerprintStore`, `HealingScorer`, `HealEvent` (self-healing) | the same classes in [`src/healing/`](../src/healing); `el.get()` returns a self-healing `Locator`; the `healer` fixture; `"heal": false` in locator files | [healing.md](healing.md) |
| `Variables` (`${name}` in features) | [`core/variables.ts`](../src/core/variables.ts): `putVariable`, `resolve`; kept per scenario in `ScenarioState` | [unique-data.md](unique-data.md) |
| `{unique}` in features | names are made unique per scenario by `scenarioName(...)` | [unique-data.md](unique-data.md) |
| `UniqueData`, `BASE_UNIQUE` | `unique()`, `uniqueEmail()`, `uniqueSuffix()`, `Keys.SUFFIX` | [src/core/unique.ts](../src/core/unique.ts) |
| `TestRunner` (`@CucumberOptions`, TestNG `DataProvider(parallel = true)`) | `playwright.config.ts` + `defineBddConfig(...)`; `bddgen` turns features into Playwright tests | [playwright.config.ts](../playwright.config.ts) |
| Surefire `-Dthreads` | `WORKERS` (env file) or `--workers=N` | [running-tests.md](running-tests.md) |
| `@Parallel` / `@Sequential`, `execution.defaultMode` | the same tags, `EXECUTION_MODE` (sequential by default); plus `SUITES` for suites side by side | [execution-modes.md](execution-modes.md) |
| `ScenarioRetry`, `retry.count`, `retry.tags` | `RETRIES` (env file), `--retries=N`, `@retries:N` tag | [running-tests.md](running-tests.md#retries) |
| `-Dcucumber.filter.tags="@api and not @slow"` | `TAGS="@api and not @slow" npm run bdd:test`, or `--grep @api` / `--grep-invert @slow`, or the `test:*` scripts | [running-tests.md](running-tests.md#tags) |
| `failed-scenarios.txt` rerun | `npx playwright test --last-failed` | [running-tests.md](running-tests.md#re-running-only-what-failed) |
| `EnvConfig` + `Settings` + `config/common.properties` + `config/env/<env>.properties` | `env` in `config/env.ts` + `env/common.env` + `env/<TEST_ENV>.env` (+ `env/local.env`); `getUrl(moduleName)` → `getUrl(moduleName)` in `config/urls.ts` | [src/config/env.ts](../src/config/env.ts), [running-tests.md](running-tests.md#configuration) |
| `-Denv=uat`, `-Dui.baseUrl=...`, `-Dnamespace=...` | `TEST_ENV=kt-1`, `BASE_URL=...`, `NAMESPACE=...` (environment variables) | [running-tests.md](running-tests.md) |
| `RunSummaryPlugin`, `ReportSetupPlugin`, Extent | Playwright `list` + HTML reporter, Allure, `ExtentReporter`, `SummaryReporter` | [reporting.md](reporting.md) |
| `AllureReportLogFilter` (request and response in Allure) | `ApiLog`: `Request: ...` / `Response: ...` attachments in the step, in Allure and Extent | [reporting.md](reporting.md#per-scenario-what-gets-attached) |
| `TestRunner.afterSuite`: `ArtifactoryPublisher.publishArtifactoryReports()`, `AllurePublisher.publishAllureReports()`, `Config.isRunningInPipeline()` | `PublishReporter` (last reporter): `publishArtifactoryReports`, `publishAllureReports`, `shouldPublish` in `src/reporting/publish/` | [reporting.md](reporting.md#publishing-allure-docker-service-and-jfrog-artifactory) |
| Screenshot and trace in `TestInitializeHooks.closeBrowser` | `windows` fixture teardown (screenshot on failure), `trace` / `video: 'retain-on-failure'` in the config | [reporting.md](reporting.md) |
| Cleaning reports before a run (`cleanup.beforeRun`) | `scripts/clean.cjs`, run by `npm run bdd:test` | [running-tests.md](running-tests.md#clean-results-before-each-run) |
| — | popups (`windows`), grids (`GridLibrary`) | [page-objects.md](page-objects.md) |

## Same code, both ways

### A step that stores data for later steps

```java
// Java: PicoContainer injects TestSession into the constructor
public class CustomerApiSteps {
    private final TestSession session;
    public CustomerApiSteps(TestSession session, ServiceCleanup cleanup) { this.session = session; ... }

    @Given("a customer named {string} exists")
    public void createCustomer(String name) {
        Customer customer = ApiFactory.getApi(CustomerApi.class).postCustomer(new Customer(name, email)).as(Customer.class);
        cleanup.add("customer " + customer.getId(), () -> ApiFactory.getApi(CustomerApi.class).deleteCustomer(customer.getId()));
        session.data().put(Keys.CUSTOMER, customer);
    }
}
```

```ts
// Here: the step asks for the fixtures it needs by name
Given('a customer named {string} exists', async ({ customersApi, data }, name: string) => {
  data.put(Keys.CUSTOMER, await customersApi.create({ name: scenarioName(data, name), email: uniqueEmail() }));
  // create() tracks the id; the customersApi fixture deletes it after the scenario
});
```

There is no class, no constructor and no injection container. The step function's **first argument** is an
object of fixtures; Playwright reads which names the function destructures (`customersApi`, `data`) and creates
just those, once per scenario.

### Reading it in a step of another file

```java
// Java: CustomerUiSteps, the same TestSession injected
page().open().search(session.data().get(CUSTOMER).getName());
```

```ts
// Here: src/steps/ui/customers.steps.ts, the same `data` object for this scenario
When('I search the customers page for that customer', async ({ pages, data }) => {
  await pages.customers().open();
  await pages.customers().search(data.get(Keys.CUSTOMER).name);
});
```

### Before and after a scenario

```java
// Java: TestInitializeHooks
@Before(order = 1) public void bindSession(Scenario s) { session.scenarioName(s.getName()); session.bindToCurrentThread(); }
@After(order = 4)  public void closeBrowser(Scenario s) { if (s.isFailed()) screenshot(); session.close(s.isFailed()); }
```

```ts
// Here: the set-up and tear-down of the thing itself, in its fixture (src/fixtures/test.ts)
windows: async ({ page, pages, ui }, use, testInfo) => {
  const windows = new WindowNavigator(page, pages, ui);   // before: set up
  await use(windows);                              // the scenario runs here
  if (failed(testInfo)) { /* full-page screenshot of the current window */ }   // after: tear down
},

// or a Cucumber-style hook, for things that are not one object's set-up
Before({ tags: '@api' }, async ({ $testInfo }) => { ... });
After(async ({ $testInfo, data }) => { ... });
```

Nothing has to "bind" or "close" the session: Playwright creates a fixture when it is first asked for and
tears it down when the scenario ends, pass or fail.

## What is different on purpose

- **No `TestSession` god object.** Each piece of scenario state is its own small fixture, so a scenario only
  pays for what it uses: an API-only scenario never creates a page.
  `data` plays the part of `TestSession`'s store.
- **No ThreadLocal at all.** JavaScript runs one scenario at a time per worker process, and the fixtures are
  passed into each step, so there is nothing to bind to a thread and nothing to clear.
- **API calls share the browser's session.** The Java API classes call REST Assured directly and do not share
  the browser's cookies. Here `customersApi` uses `context.request`, the request object of the scenario's
  browser context, so a login done in the GUI is also used by API calls, and the other way round. That is why
  the API client is created per scenario instead of once per run like `ApiFactory`.
- **Parallel by processes, not threads.** Playwright runs scenarios in separate worker processes (`WORKERS`).
  Worker-scoped fixtures (Playwright's `browser`) are shared by the scenarios of one worker; everything
  else is per scenario.

## Pages, steps and features

Every page object, step class and feature of agentic-qa-java has its counterpart here.

| Java page object | Here | Locators |
|---|---|---|
| `HomePage` | [`HomePage`](../src/pages/fe-module/HomePage.ts), `pages.home()` | `locators/home.json` |
| `LoginPage` | [`LoginPage`](../src/pages/fe-module/LoginPage.ts), `pages.login()` | `locators/login.json` |
| `CustomersPage` | [`CustomersPage`](../src/pages/sample/CustomersPage.ts), `pages.customers()` | `locators/customers.json` |
| `PricePage` | [`PricePage`](../src/pages/fe-module/PricePage.ts), `pages.price()` | `locators/price.json` |
| `UniquePage` | [`UniquePage`](../src/pages/fe-module/UniquePage.ts), `pages.unique()` | `locators/unique.json` |
| `KlmPage` | [`KlmPage`](../src/pages/klm/KlmPage.ts), `pages.klm()` | `locators/klm.json` |
| `GsnPage` | [`GsnPage`](../src/pages/gsn/GsnPage.ts), `pages.gsn()` | `locators/gsn.json` |
| `CommonActions`, `SharedElements` | [`CommonActions`](../src/pages/shared/CommonActions.ts), [`SharedElements`](../src/pages/shared/SharedElements.ts) | `locators/common.json` |

| Java step class | Here |
|---|---|
| `CustomerApiSteps` | [`steps/api/customers.steps.ts`](../src/steps/api/customers.steps.ts) |
| `CustomerUiSteps` | [`steps/ui/customers.steps.ts`](../src/steps/ui/customers.steps.ts) |
| `GridSteps` | [`steps/ui/grid.steps.ts`](../src/steps/ui/grid.steps.ts): the grid of the current window, as in Java |
| `PriceSteps` | [`steps/ui/price.steps.ts`](../src/steps/ui/price.steps.ts) |
| `WindowSteps` | [`steps/ui/windows.steps.ts`](../src/steps/ui/windows.steps.ts) |
| `CommonSteps` | [`steps/ui/common.steps.ts`](../src/steps/ui/common.steps.ts) (also sign in, and the hooks that skip real-app scenarios) |
| `HomeSteps` | [`steps/ui/home.steps.ts`](../src/steps/ui/home.steps.ts) (also the KLM and GSN GUIs) |
| `ZoneSteps` | [`steps/core/zone.steps.ts`](../src/steps/core/zone.steps.ts) |
| `TestDataSteps` + `TestDataSetup` | [`steps/core/test-data.steps.ts`](../src/steps/core/test-data.steps.ts) |

| Java feature | Here | Runs against |
|---|---|---|
| `api/customers_api.feature` | `features/api/customers_api.feature` | sample app |
| `api/zone_id.feature` | `features/api/zone_id.feature` | nothing (in memory) |
| `ui/customers_page.feature` | `features/ui/customers_page.feature` | sample app |
| `e2e/customer_journey.feature` | `features/e2e/customer_journey.feature` | sample app |
| `windows/windows.feature` | `features/windows/windows.feature` | real application (`REAL_APP=true`) |
| `windows/grid.feature` | `features/windows/grid.feature` | real application (`REAL_APP=true`) |
| `ui/self_healing.feature` | `features/ui/self_healing.feature` (+ [`healing.steps.ts`](../src/steps/ui/healing.steps.ts)) | sample app |
| — | `features/windows/home_login.feature`: roles, log out, sign in | real application (`REAL_APP=true`) |
| — | `features/windows/klm_gsn.feature` | KLM / GSN GUIs (`getUrl('FE_KLM')`, `getUrl('FE_GSN')`) |

The `@PRGBATR-` tags are kept on the scenarios ported from Java, so results can be matched to the same Jira test
cases. Java's `@Parallel` / `@Sequential` are not needed: every scenario uses its own data.

## What the Java framework has that this one does not

| Java feature | Status here |
|---|---|
| `{unique}` in feature files | not built; steps make names unique with `scenarioName(...)` |
| `job_summary.py` (GitHub job summary) | not built; `reports/run-summary.json` has the data for one |
| `TestSession.current()` for code outside steps | not needed; see [explanation.md](explanation.md#q5-is-there-an-equivalent-of-testsessioncurrent) |
| `MqSteps` and `api/mq.feature` (ActiveMQ) | removed; no messaging client or steps |
| `UniqueSteps`, `BackUniqueTransit` and `api/back_unique_transit.feature` | removed |
| A `tests.yml` CI workflow | only a format check so far (`.github/workflows/checks.yml`); the commands for a test workflow are in [running-tests.md](running-tests.md#ci) |
