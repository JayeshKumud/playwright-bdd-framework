# Naming conventions

How to name folders, files, code, locators, settings and Gherkin in `tests/module-tests/`, so a new file looks like
the ones already there. The rules follow the usual TypeScript, Playwright and VS Code conventions, and stay close to
agentic-qa-java's where Java and TypeScript agree (one class per file, `PascalCase` classes, `UPPER_SNAKE_CASE`
constants).

**The short version**

| What | Case | Example |
|---|---|---|
| folders | `lowercase`, kebab-case for two words | `src/pages/fe-module/`, `features/api/` |
| a file named after its class or object | `PascalCase.ts` | `LoginPage.ts`, `GridLibrary.ts`, `Window.ts` |
| a file of functions or settings | `lowercase.ts` | `urls.ts`, `env.ts`, `unique.ts` |
| step definitions | `<area>.steps.ts`, kebab-case | `customers.steps.ts`, `test-data.steps.ts` |
| unit tests | `<File>.test.ts`, next to the file | `Healer.test.ts` |
| JSON data | `kebab-case.json` | `login.json`, `create-customer.json` |
| feature files | `kebab-case.feature` (new files) | `module-pages.feature` |
| classes, interfaces, types | `PascalCase` | `LoginPage`, `RowMatch`, `PageGrid` |
| functions, methods, variables | `camelCase` | `getUrl`, `verifyDisplayed`, `moduleName` |
| constants | `UPPER_SNAKE_CASE` | `BASE_MODULE`, `LoginPage.TITLE` |
| locator names | `camelCase`, element type last | `signInButton`, `searchInput` |
| placeholders in selectors | `UPPER_SNAKE_CASE` | `{ OPTION: 'Price Booking' }` |
| settings (env files) | `UPPER_SNAKE_CASE`, unit last | `ACTION_TIMEOUT_MS`, `BASE_DOMAIN` |
| module keys | `FE_` / `BE_` + `UPPER_SNAKE_CASE` | `FE_MODULE01`, `BE_MODULE02` |
| tags | see [Tags](#tags) | `@smoke`, `@Parallel`, `@CustomerSuite`, `@PRGBATR-1007` |
| saved scenario variables | `camelCase` | `"customerId"` |

## Folders

Folders are lowercase nouns, in the plural when they hold many things of a kind (`features/`, `steps/`, `pages/`,
`locators/`), and named after the area otherwise (`config/`, `core/`, `healing/`, `reporting/`).

| Folder | What goes there | Named after |
|---|---|---|
| `src/pages/<module>/` | page objects | the module: `fe-module/`, `klm/`, `module01/`, `sample/`; what the modules share: `shared/` ([page-objects.md](page-objects.md#where-the-files-are)) |
| `src/ui/` | the framework's UI building blocks | — |
| `src/steps/<layer>/` | step definitions | the layer: `api/`, `ui/`, `core/` (steps that are neither) |
| `features/<layer>/` | feature files | the layer or test type: `api/`, `ui/`, `e2e/`, `windows/` (the real application) |
| `testdata/requests/` | request templates | — |

A module's folder is named after the module, not its number, once the real name is known: `src/pages/pricing/`
rather than `src/pages/module01/`.

## Files

### TypeScript

| Kind of file | Name | Examples |
|---|---|---|
| its main export is a class, an enum, or an object used like one (a namespace) | `PascalCase.ts`, the same as the export | `LoginPage.ts` (`class LoginPage`), `Window.ts` (`enum Window`), `CommonActions.ts` (`const CommonActions`) |
| it holds functions, settings or several small exports | `lowercase.ts`, one word if it can be | `env.ts`, `urls.ts`, `log.ts`, `keys.ts`, `unique.ts`, `grids.ts` |
| step definitions | `<area>.steps.ts`, the area in kebab-case | `common.steps.ts`, `test-data.steps.ts` |
| unit tests of a file | `<File>.test.ts`, in the same folder | `Healer.test.ts`, `HealingScorer.test.ts` |
| Playwright configuration | `playwright.config.ts`, `playwright.<purpose>.config.ts` | `playwright.unit.config.ts` |

One class per file, as in Java. A page object ends in `Page` (`LoginPage`), an API client in `Api` (`CustomersApi`),
and a class that works across pages says what it is (`GridLibrary`, `WindowNavigator`, `PageElements`).

The unit tests run with `playwright.unit.config.ts`, which takes every `src/**/*.test.ts`: never end a file that is not
a test like that.

### JSON

| Kind of file | Name | Examples |
|---|---|---|
| locator file of a page | `<page>.json`, the page object's name without `Page`, lowercase | `login.json` (LoginPage), `customers.json` (CustomersPage) |
| locator file of a grid | `grid.<kind>.json` | `grid.ag-grid.json`, `grid.customers-table.json` |
| locator file of a module's page | `<module>.<page>.json` | `module01.home.json` |
| request template | `<verb>-<resource>.json`, kebab-case | `create-customer.json`, `update-customer.json` |
| tool configuration | the tool's own name | `tsconfig.json`, `.prettierrc.json`, `.vscode/settings.json` |

Locator files all stay in `src/pages/locators/`, and each name must be unique: the self-healing baseline keys every
element by its file name (`login.signInButton`, [healing.md](healing.md)), so two `home.json` files would mix their
fingerprints. Renaming a locator file renames those keys too, so the baseline has to be captured again.

### Features

New feature files are kebab-case, named after what they test: `module-pages.feature`, `customer-journey.feature`.
The existing ones are snake_case (`customers_api.feature`); see [Known exceptions](#known-exceptions).

### Env files

`env/<environment>.env` with the environment's name exactly as `TEST_ENV` gives it (`dev-z.env`, `kt-1.env`), plus
`common.env` and the personal `local.env`.

## Code

| What | Case | Examples | Notes |
|---|---|---|---|
| class, interface, type, enum | `PascalCase` | `LoginPage`, `GridContainer`, `RowMatch` | no `I` prefix on interfaces |
| function, method | `camelCase`, starting with a verb | `getUrl`, `openHelp`, `selectRole` | see [Page object methods](#page-object-methods) |
| variable, parameter, property | `camelCase` | `moduleName`, `targetHeader` | |
| boolean | `camelCase`, reads as a yes/no | `hasUrl`, `isClosed`, `realApp`, `enabled` | `is` / `has` / `can` for functions |
| constant (module-level or `static readonly`) | `UPPER_SNAKE_CASE` | `BASE_MODULE`, `DEV_ENVIRONMENT`, `LoginPage.TITLE` | |
| enum | `PascalCase` enum, `UPPER_SNAKE_CASE` members | `Window.PRICE_BOOKING` | like a Java enum |
| object of constants used like an enum (values that are not text) | `PascalCase` object, `UPPER_SNAKE_CASE` members | `Keys.CUSTOMER` | |
| private member | `camelCase`, no `_` prefix | `private readonly el` | `private` is enough |

Names are whole words (`moduleName`, not `modNm`); well-known short forms are fine (`url`, `api`, `id`, `el` for a
page object's elements).

### Page object methods

| Method | Does | Returns |
|---|---|---|
| `open()` | goes to the page, then `verifyDisplayed()` | the page object |
| `verifyDisplayed()` | checks the page is shown (title, a key element) | the page object |
| `verify<Something>()` | checks something on the page, failing if not so | the page object |
| a user action: `signIn`, `search`, `selectRole`, `addCustomer` | what a user does, named as the user would say it | the page object, or the page it leads to (`signIn` returns `HomePage`) |
| an element: `helpButton()`, `rows()`, `invalidLoginError()` | the element, for a step to check or act on | a `Locator` |
| `elements()` | the page's `PageElements` | `PageElements` |

### Steps

Step files are named after the area (`customers.steps.ts`); the step text reads as a sentence, with the values in
double quotes:

| Kind | Starts with | Example |
|---|---|---|
| set-up | `Given` + a state | `Given the module "BE_MODULE01" is available` |
| action | `When I` + a verb | `When I open the module "FE_MODULE01"` |
| check | `Then` + what is seen | `Then the page of the module "FE_MODULE01" is displayed` |

## Locators

Locator names in a locator file are `camelCase`, with the element's type last, so they read like the page:

| Element | Name | Not |
|---|---|---|
| button | `signInButton`, `addButton` | `btnSignIn`, `signin_btn` |
| text field | `searchInput`, `usernameInput` | `txtSearch` |
| dropdown and its options | `filterDropdownInput`, `dropdownOption` | |
| message | `invalidLoginError`, `noResults` | |
| row, cell, list | `rows`, `headerCell`, `dropdownList` | |
| a container of a grid | `bookingsGrid` | |

Placeholders inside a selector are `UPPER_SNAKE_CASE` words that say what they hold (`OPTION`, `ROLE`, `HEADER`,
`TEXT`), and `get()` gets the same names: `el.get('dropdownOption', { OPTION: 'Price Booking' })`. Keys starting
with `_` are comments (`_comment`).

## Settings and module keys

| What | Case | Examples |
|---|---|---|
| a setting | `UPPER_SNAKE_CASE` | `BASE_DOMAIN`, `NAMESPACE`, `WORKERS` |
| a duration | ends in its unit | `ACTION_TIMEOUT_MS`, `GUI_OPEN_TIMEOUT_MS` |
| a switch | says what is on, with `true` / `false` | `HEADLESS`, `REAL_APP`, `HEALING_ENABLED` |
| settings of one feature | share a prefix | `HEALING_*`, `VIEWPORT_WIDTH` / `VIEWPORT_HEIGHT` |
| a front-end module | `FE_` + its name | `FE_MODULE`, `FE_MODULE01`, `FE_KLM` |
| a back-end module (API) | `BE_` + its name | `BE_MODULE01` |

`getUrl('<KEY>')` takes the module's whole key (`getUrl('FE_MODULE01')`), as written in the env file
([running-tests.md](running-tests.md#module-urls)).

## Gherkin

| What | Rule | Example |
|---|---|---|
| `Feature:` | what is tested, as a title | `Feature: Pages of the front-end modules` |
| `Scenario:` | what happens, as a sentence; unique in its feature | `Scenario: The login page of FE_MODULE is displayed` |
| `Scenario Outline:` | the same, with its `<column>` names | `Scenario Outline: The page of <module> is displayed` |
| `Examples:` columns | `camelCase` or one lowercase word | `module`, `customerName` |
| saved variables | `camelCase` | `When I save the response field "id" as "customerId"` |

### Tags

| Kind | Case | Examples | What they do |
|---|---|---|---|
| test type and area | `lowercase` | `@api`, `@ui`, `@e2e`, `@windows`, `@smoke`, `@login`, `@modules`, `@backend`, `@klm` | select scenarios (`--grep @smoke`), skip hooks ([running-tests.md](running-tests.md)) |
| execution mode | exactly `@Parallel`, `@Sequential`, `@Sequential:<Group>` | `@Sequential:Session` | read by the framework, so the spelling must be exact ([execution-modes.md](execution-modes.md)) |
| suite | `PascalCase`, ending in `Suite` | `@CustomerSuite`, `@PriceSuite` | `SUITES=@CustomerSuite,...` |
| ticket | the ticket id as the tracker writes it | `@PRGBATR-1007` | links the scenario to its ticket |

A misspelt execution tag (`@Sequencial`, `@Parallal`) is an ordinary tag, so the feature silently runs in the default
mode.

## npm scripts

`bdd:` + what it does, more words after a further `:`: `bdd:test`, `bdd:test:smoke`, `bdd:allure:open`. The `bdd:`
prefix keeps them apart from the application's scripts in the shared `package.json`.

## Known exceptions

Names in the code that do not follow these rules yet. Leave them, or fix them in a change of their own (a rename
touches every place that uses the name):

| Name | Rule | Would be | Touches |
|---|---|---|---|
| feature files in snake_case (`customers_api.feature`, ...) | [Features](#features) | `customers-api.feature` | the paths in reports and `.features-gen/` |
| locator `btnLogOut` (home.json) | [Locators](#locators) | `logOutButton` | home.json only: no code uses it |
| locators `notiTableRow...` (home.json) | [Code](#code): whole words | `notificationRow...` | home.json, HomePage, their self-healing fingerprints |
| placeholders `MYNAME`, `MYROW` (home.json) | [Locators](#locators) | `NAME`, `ROW` | home.json and HomePage |
| `module01/`, `Module01Page`, `FE_MODULE01` (and 02) | [Folders](#folders) | the modules' real names | the folder, the classes, the env keys, the features |

## Checklist for a new file

- [ ] the file name follows [Files](#files): `PascalCase.ts` for a class, `<area>.steps.ts` for steps, `kebab-case`
      for JSON and features
- [ ] it is in the right folder ([Folders](#folders)), a module's pages in the module's folder
- [ ] a page object ends in `Page`, has `verifyDisplayed()`, and its locator file is `<page>.json` with a unique name
- [ ] locator names are `camelCase` with the type last; placeholders `UPPER_SNAKE_CASE`
- [ ] new settings are `UPPER_SNAKE_CASE`, durations end in `_MS`, modules start with `FE_` / `BE_`
- [ ] tags: lowercase for types, exact spelling for `@Parallel` / `@Sequential`
- [ ] comments follow the style of the other files: a summary, `@param name -`, `@returns`, `@throws`, `@example`
