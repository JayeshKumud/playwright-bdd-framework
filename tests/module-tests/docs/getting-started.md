# Getting started: writing your first tests

A guide for someone new to this framework. It says where to start and in which order to do things: design the
test, write the feature, find or write the steps, add a page object, add test data, call an API. Every part links
to the detailed page if you want more.

Read it once from top to bottom, then keep [the checklist](#checklist-before-you-open-a-pull-request) open while
you work.

## 1. Set up and run what is there (30 minutes)

```bash
npm install                       # the libraries, in the repository root (the shared package.json)
```

Start the sample application the tests run against (another terminal, in `sample-target-app`):

```bash
uv run uvicorn app.main:app --port 8000
```

Then run the tests and open a report:

```bash
npm run bdd:test                          # every scenario
npm run bdd:report:html                   # Playwright's report; or open reports/extent/index.html in a browser
```

You should see scenarios pass and some **skipped**: those need the real application, and are skipped on
purpose. If something fails here, fix it before writing anything (ask a colleague: it is usually the app not running).

Using IntelliJ IDEA? Set it up with [intellij-setup.md](intellij-setup.md). Using VS Code? [vscode-setup.md](vscode-setup.md).

## 2. The map: where things live

```
tests/module-tests/
├── features/              ← 1. you start here: the scenarios, in plain English (Gherkin)
│   ├── api/  ui/  e2e/  windows/
├── src/
│   ├── steps/             ← 2. what each line of a scenario does (TypeScript)
│   │   ├── api/  ui/  core/
│   ├── pages/             ← 3. page objects: how to work with one page of the app
│   │   ├── Pages.ts       ←    the list of page objects steps can use (pages.customers(), ...)
│   │   └── locators/      ←    the selectors of each page, in JSON
│   ├── api/               ← 4. API clients (CustomersApi, and ApiClient for any API)
│   ├── core/keys.ts       ← 5. names of the data steps share (Keys.CUSTOMER, ...)
│   └── fixtures/test.ts   ←    what steps can ask for (pages, data, customersApi, api, ...)
├── testdata/requests/     ← 6. JSON request templates
└── env/                   ← settings per environment (BASE_URL, workers, ...)
```

How one line of a scenario runs:

```mermaid
flowchart LR
    F["Feature line<br/>When I search the customers page for that customer"] --> S["Step definition<br/>src/steps/ui/customers.steps.ts"]
    S --> D["data<br/>(what earlier steps stored)"]
    S --> P["Page object<br/>pages.customers().search(name)"]
    P --> L["Locators<br/>locators/customers.json"]
    S --> A["API client<br/>customersApi / api"]
```

**The rule that keeps tests easy to change:** a feature never contains selectors or URLs, a step never contains
selectors, and a page object never contains `expect` checks of the test's result. Each thing has one place.

## 3. The order to work in

Always in this order. Each step tells you what the next one needs.

| # | Do | Where | Details |
|---|---|---|---|
| 1 | Design the test: what behaviour, what data, what result | on paper / the ticket | [§4](#4-design-the-test-first) |
| 2 | Write the scenario | `features/<area>/<name>.feature` | [§5](#5-write-the-feature) |
| 3 | Find the steps that exist already | `npm run bdd:steps:list` | [§6](#6-reuse-steps-before-writing-new-ones) |
| 4 | Run `npx bddgen`: it lists the steps still missing | terminal | [§6](#6-reuse-steps-before-writing-new-ones) |
| 5 | New page? Add its locators and page object, and add it to `Pages.ts` | `src/pages/` | [§8](#8-a-new-page) |
| 6 | Test data: unique names, a request template, a key | `testdata/`, `core/keys.ts` | [§9](#9-test-data) |
| 7 | New API? Use the generic steps first; write a client only if many steps use it | `src/api/` | [§10](#10-calling-an-api) |
| 8 | Write the missing steps | `src/steps/<area>/` | [§7](#7-write-a-step) |
| 9 | Tag it | the feature | [§11](#11-tags) |
| 10 | Run it, debug it, look at the report | terminal / IDE | [§12](#12-run-and-debug) |

## 4. Design the test first

Before typing, answer these four questions. If you can't, ask the person who wrote the ticket.

1. **What behaviour?** One thing a user or system does: "a customer added on the form can be found through the
   API". Not "test the customers page".
2. **Starting point?** What must exist before (a customer, a logged-in user, a saved request)? Create it in the
   scenario (through the API is fastest), never rely on data someone created by hand.
3. **Action?** The one thing the scenario does.
4. **Result?** What you can check: a row on the page, a status in the API, a field in a response.

Good scenarios are **independent**: each creates its own data and cleans up after itself, so they can run in any
order and side by side. The framework helps with both (unique names, automatic clean-up); you just need to use it.

## 5. Write the feature

A feature file is a list of scenarios about one area, in business language:

```gherkin
@ui @Parallel @CustomerSuite
Feature: Customers page
  Users can find customers by name, page through results and add new customers.

  @smoke
  Scenario: An inactive customer is shown with its status
    Given a customer named "Grace Hopper" exists
    When I change the customer status to "inactive"
    And I search the customers page for that customer
    Then the results show only that customer with status "inactive"
```

- **Given** sets up the starting point, **When** does the action, **Then** checks the result. `And` continues the
  one before it.
- Write what the user does, not how: `I search the customers page for that customer`, not
  `I type into #search-input and click #search-button`.
- Refer to data created earlier as **"that customer"**: the step finds it in the scenario's data (§9). Don't write
  ids or emails in the feature.
- One behaviour per scenario. Five to ten lines is normal; thirty means it tests too much.
- Put the file in the folder of its area: `ui/` (only the page), `api/` (only the API), `e2e/` (GUI and API
  together), `windows/` (the real application).

## 6. Reuse steps before writing new ones

Most lines you need exist already. List every step with its text:

```bash
npm run bdd:steps:list
```

Then let the generator tell you what is missing:

```bash
npx bddgen                        # in tests/module-tests (or npm run bdd:gen from anywhere)
```

`bddgen` turns the features into Playwright tests. It **fails** when a line has no step definition and prints a
ready-to-paste skeleton for it ("Missing step definitions: 1", then `Given('an order for {string} exists', ...)`). A line that matches two steps is an error too: change your wording, or the steps.

Common steps you will use all the time:

| Need | Step |
|---|---|
| a customer to work with | `Given a customer named "Ada Lovelace" exists` |
| several | `Given these customers exist:` + a table |
| an API check | `Then the API responds with status 200`, `Then the customer can be found by id with status "active"` |
| the customers page | `When I search the customers page for that customer`, `Then the results show only that customer with status "active"` |
| a grid | `Then the grid column "Name" contains "Ada Lovelace"`, `When I check the grid rows matching` + table ([page-objects.md](page-objects.md#grids-gridlibrary)) |
| any REST call | `When I send GET to "/customers/${customerId}"`, `Then the response field "status" is "active"` ([api.md](api.md#any-api-with-no-code-the-api-fixture-and-the-generic-steps)) |
| a JSON request | `Given I load the "create-customer" request template` ([request-templates.md](request-templates.md)) |

### Exercise: a scenario with existing steps only

Add this scenario to `features/ui/customers_page.feature`, then run it:

```gherkin
  Scenario: An inactive customer is shown with its status
    Given a customer named "Grace Hopper" exists
    When I change the customer status to "inactive"
    And I search the customers page for that customer
    Then the results show only that customer with status "inactive"
```

```bash
npm run bdd:test -- --grep "An inactive customer"
```

It passes without writing code: every line was a step already. Open `reports/extent/index.html` and find your
scenario: its steps, a screenshot after each GUI step, and its log. Then remove it again (or keep it, if it is
useful).

## 7. Write a step

When `bddgen` says a step is missing, add it to the step file of its area (`src/steps/ui/customers.steps.ts` for
the customers page, and so on). A step is a function:

```ts
import { Keys } from '../../core/keys';
import { expect, Then, When } from '../../fixtures/test';   // always from fixtures/test, never from playwright-bdd

When('I search the customers page for that customer', async ({ pages, data }) => {
  await pages.customers().open();
  await pages.customers().search(data.get(Keys.CUSTOMER).name);
});

Then('the page says no customers were found', async ({ pages }) => {
  await expect(pages.customers().noResultsMessage()).toHaveText('No customers found.');
});
```

- **The text** is a Cucumber expression: `{string}` matches `"..."`, `{int}` a number, `{word}` one word,
  `customer(s)` makes the `s` optional. The values come as the next parameters: `async ({ pages }, name: string) =>`.
- **The first parameter `{ ... }`** lists what the step needs: `pages`, `data`, `customersApi`, `api`, `windows`,
  `cleanup`. Ask only for what you use: an API step that doesn't ask for `pages` never opens a browser. The full list
  is in `src/fixtures/test.ts` and [fixtures.md](fixtures.md).
- **A table** in the feature arrives as the last parameter, `table: DataTable` (`table.raw()`, `table.hashes()`).
- **Keep steps thin**: two to five lines that call a page object or an API client. Logic that another step could use
  goes into the page object or client.
- **Checks** use `expect` with a message, so a failure says what was expected:
  `expect(status, 'status of the customer in the API').toBe('active')`.
- **Never wait a fixed time** (`waitForTimeout`). Playwright's actions and `expect` wait by themselves.
- **Log** what helps when it fails: `const log = Logger.of(__filename); log.info('Created order {}', id);`
  ([logging.md](logging.md)).

## 8. A new page

Example: the application gets an **Orders** page. (The sample app has no orders: this is the pattern to copy for a
real page.)

**a) Locators** – `src/pages/locators/orders.json`, one name per element you use
([locators.md](locators.md), choosing selectors: [locator-guide.md](locator-guide.md)):

```json
{
  "_comment": "Locators of the orders page (OrdersPage).",
  "heading": { "selector": "h1:text-is('Orders')", "description": "page heading" },
  "newOrderButton": { "selector": "[data-testid='new-order']", "description": "New order button" },
  "itemInput": { "selector": "#order-item", "description": "item of the new order" },
  "saveButton": { "selector": "button:text-is('Save')", "description": "Save button" },
  "orderRow": { "selector": "tr:has(td:text-is('ITEM'))", "description": "the row of the order with item ITEM" }
}
```

Upper-case words like `ITEM` are placeholders: `get('orderRow', { ITEM: 'book' })` fills them in.

**b) Page object** – `src/pages/<module>/OrdersPage.ts` (for example `src/pages/fe-module/`). It extends
`PageComponent`, which gives it what every page has (`getTitle()`, `shared()`, `grid()`, `window()` ...), names its
locator file in `LOCATORS`, and has one method per thing a user does, plus `verifyDisplayed`:

```ts
import { expect, Locator, Page } from '@playwright/test';
import { PageElements } from '../../ui/PageElements';
import { PageComponent } from '../PageComponent';

export class OrdersPage extends PageComponent {
  static readonly LOCATORS = 'orders';     // src/pages/locators/orders.json
  static readonly PATH = '/orders';
  static readonly TITLE = 'Orders';

  private readonly el: PageElements;

  constructor(page: Page) {
    super(page);
    this.el = new PageElements(page, OrdersPage.LOCATORS);
  }

  elements(): PageElements {
    return this.el;
  }

  async open(): Promise<this> {
    await this.page.goto(OrdersPage.PATH);
    return this.verifyDisplayed();
  }

  async verifyDisplayed(): Promise<this> {
    await expect(this.page).toHaveTitle(OrdersPage.TITLE);
    await expect(this.el.get('heading'), 'the orders heading').toBeVisible();
    await this.shared().waitUntilReady();   // finished loading (docs/page-objects.md)
    return this;
  }

  async addOrder(item: string): Promise<this> {
    await this.el.get('newOrderButton').click();
    await this.el.get('itemInput').fill(item);
    await this.el.get('saveButton').click();
    return this;
  }

  /** The row of an order, for the step to check. */
  orderRow(item: string): Locator {
    return this.el.get('orderRow', { ITEM: item });
  }
}
```

The page object does things and returns `Locator`s; the **step** does the `expect` on them.

**c) Add it to `Pages.ts`**, so steps can use `pages.orders()`:

```ts
/** @returns its page object (created on the scenario's first window) */
orders(): OrdersPage {
  return this.get(OrdersPage);
}
```

(Without this line `pages.get(OrdersPage)` works too, but the named method is easier to find.) A page that opens in
a **popup** window also gets a line in `Window` and `WINDOW_PAGES` (`src/pages/Window.ts`): `switchToWindow` then
creates it on the popup, see [page-objects.md](page-objects.md#windows-popups-windows).

**d) If the page has a table** that is not an AG Grid, override `grid()` in the page object with its grid locator
file, so the grid steps (`windows.current().grid()`) work on it:
`grid(): GridLibrary { return new GridLibrary(this.page, 'grid.orders-table'); }`.

## 9. Test data

Three rules, and the framework has a tool for each:

| Rule | Tool |
|---|---|
| **Make every name unique**, so parallel scenarios and other people's runs never clash | in steps: `scenarioName(data, 'Ada Lovelace')` → `"Ada Lovelace 3f9c2a1b"`; in templates: `"Ada Lovelace {unique}"`; emails: `uniqueEmail()` |
| **Pass data between steps through `data`**, never through variables in the step file | `data.put(Keys.ORDER, order)` in one step, `data.get(Keys.ORDER)` in the next |
| **Delete what you created** | typed clients: `customersApi.create(...)` deletes it after the scenario; generic: `"/orders/${orderId}" is deleted after the scenario` |

**A new kind of data** gets a key in `src/core/keys.ts`, so it is typed and named once:

```ts
/** The order the scenario works with ("that order"). */
ORDER: DataKey.of<Order>('order'),
```

Then `data.get(Keys.ORDER)` is an `Order` everywhere, and a step that runs before the order exists fails with
"No "order" in this scenario yet". More in [keys.md](keys.md) and [unique-data.md](unique-data.md).

**Values in the feature** can come from earlier steps: `I save the response field "id" as "orderId"`, then
`"/orders/${orderId}"`. A setting from the env file: `${env:ORDERS_URL}`.

**JSON request bodies** go in `testdata/requests/<name>.json`, changed in the scenario before they are sent:

```json
{ "item": "Book {unique}", "quantity": 1, "customerEmail": "ada.{unique}@example.com" }
```

```gherkin
Given I load the "create-order" request template
When I update the request
  | quantity | 3 |
```

See [request-templates.md](request-templates.md).

## 10. Calling an API

**First choice: the generic steps** – no code at all. A template and a feature:

```gherkin
@api @Parallel
Feature: Orders API

  Scenario: An order is created
    Given I load the "create-order" request template
    When I send the request with POST to "/orders"
    Then the API responds with status 201
    And the response field "quantity" is "1"
    When I save the response field "id" as "orderId"
    And "/orders/${orderId}" is deleted after the scenario
```

**A typed client** when many steps call the API (it gives names and types, and the steps read better):

1. The model, `src/api/model/Order.ts`: the shape of the JSON, like a Java model class but a TypeScript type (no
   constructor, no getters: read `order.item` directly). See `model/Customer.ts`:

   ```ts
   export type Order = { id: number; item: string; quantity: number };
   ```

   A field with a fixed set of values gets its own type, so the editor suggests them and a typo is caught:
   `status: 'new' | 'shipped'`.

2. The client, `src/api/OrdersApi.ts`, the same shape as `CustomersApi`:

   ```ts
   import { APIRequestContext, expect } from '@playwright/test';
   import { ApiLog } from './ApiLog';
   import { Order } from './model/Order';

   export class OrdersApi {
     static readonly PATH = '/orders';
     private readonly tracked = new Set<number>();

     constructor(private readonly request: APIRequestContext, private readonly log: ApiLog) {}

     async create(input: Omit<Order, 'id'>): Promise<Order> {
       const response = await this.log.record('POST', await this.request.post(OrdersApi.PATH, { data: input }));
       expect(response.status(), `POST ${OrdersApi.PATH} (body: ${await response.text()})`).toBe(201);
       const order = (await response.json()) as Order;
       this.tracked.add(order.id);      // deleted after the scenario
       return order;
     }

     async deleteTracked(): Promise<string[]> {
       const failures: string[] = [];
       for (const id of [...this.tracked].reverse()) {
         const response = await this.log.record('DELETE', await this.request.delete(`${OrdersApi.PATH}/${id}`));
         if (![204, 404].includes(response.status())) failures.push(`delete order ${id}: ${response.status()}`);
       }
       return failures;
     }
   }
   ```

3. A fixture in `src/fixtures/test.ts`: its type in `TestFixtures`, and the function next to `customersApi`:

   ```ts
   /** The orders API, on the scenario's browser context. */
   ordersApi: OrdersApi;
   ```

   ```ts
   ordersApi: async ({ context, apiLog }, use, testInfo) => {
     const api = new OrdersApi(context.request, apiLog);
     await use(api);
     const failures = await api.deleteTracked();   // before the context closes
     if (failures.length) await testInfo.attach('clean-up failures', { body: failures.join('\n'), contentType: 'text/plain' });
   },
   ```

4. Steps ask for it: `async ({ ordersApi, data }) => data.put(Keys.ORDER, await ordersApi.create({ ... }))`.

More in [api.md](api.md).

### Putting it together: the orders steps

`src/steps/ui/orders.steps.ts`, using the page, the client and the key from above:

```ts
import { Keys } from '../../core/keys';
import { unique } from '../../core/unique';
import { expect, Given, Then, When } from '../../fixtures/test';

Given('an order for {string} exists', async ({ ordersApi, data }, item: string) => {
  data.put(Keys.ORDER, await ordersApi.create({ item: unique(item), quantity: 1 }));
});

When('I add an order for {string} on the orders page', async ({ pages, data }, item: string) => {
  const name = unique(item);
  await pages.orders().open();
  await pages.orders().addOrder(name);
  data.put(Keys.ORDER, { id: 0, item: name, quantity: 1 });
});

Then('the orders page shows that order', async ({ pages, data }) => {
  await pages.orders().open();
  await expect(pages.orders().orderRow(data.get(Keys.ORDER).item), 'the order row').toBeVisible();
});
```

## 11. Tags

Tags go on the line above `Feature:` (they then apply to every scenario) or above one `Scenario:`.

| Tag | Use it for |
|---|---|
| `@ui`, `@api`, `@e2e` | what the scenario touches; `npm run bdd:test:ui` runs one of them |
| `@smoke` | the few scenarios that prove the main flows work; `npm run bdd:test:smoke` |
| `@Parallel` | the scenarios make their own data: they can run side by side (**most features**) |
| `@Sequential:<group>` | scenarios that clash only with each other (same user, same record): one at a time within the group, beside everything else |
| `@Sequential` | must run alone, after everything else (rare: a reset of shared data) |
| `@CustomerSuite`, `@PriceSuite` | the pipeline suite it belongs to |
| `@windows`, `@klm`, `@gsn` | needs the real application / KLM / GSN; skipped elsewhere |
| `@PRGBATR-1234` | the Jira test case, shown in the reports' test id |

Without `@Parallel` or `@Sequential...`, a feature runs sequentially (the default, `EXECUTION_MODE`). New features
should normally be `@Parallel`. Details: [execution-modes.md](execution-modes.md).

## 12. Run and debug

| Want | Command |
|---|---|
| one scenario | `npm run bdd:test -- --grep "An order is created"` |
| one tag | `npm run bdd:test:api`, or `npm run bdd:test -- --grep @api --grep-invert @smoke` |
| a tag expression | `TAGS="@api and not @smoke" npm run bdd:test` (PowerShell: `$env:TAGS='@api and not @smoke'; npm run bdd:test`) |
| see the browser | `npm run bdd:test:headed -- --grep "An order is created"` |
| step through with the Playwright Inspector | PowerShell: `$env:PWDEBUG='1'; npm run bdd:test -- --grep "An order"` |
| breakpoints in your steps | a Node.js debug configuration ([intellij-setup.md](intellij-setup.md#debugging-a-scenario)) |
| the failed ones again | `npx playwright test --last-failed` (in `tests/module-tests`) |

When a scenario fails, look in this order:

1. **The console**: the failing step and the `expect` message.
2. **The report** (`reports/extent/index.html` or `npm run bdd:report:html`): the screenshot after each step, the
   failure screenshot, the scenario's log, the API calls it made.
3. **The trace** (`npm run bdd:report:html`, open the failed test, *Trace*): every action with the page before and after.

## Common mistakes

| You see | Why | Fix |
|---|---|---|
| `bddgen` fails: missing step | a line has no step, or a typo | `npm run bdd:steps:list`; reuse or write the step |
| an error that several step definitions match a line | two steps match the same text | change the wording of the new one |
| a step change has no effect, or "Cannot read properties of undefined" | the generated tests are old | run `npx bddgen` (`npm run bdd:test` does it for you) |
| passes alone, fails with the others | a name or record that is not unique | `scenarioName(...)`, `{unique}`, `uniqueEmail()` |
| "No "customer" in this scenario yet" | a step reads data no earlier step stored | add the step that creates it, before |
| flaky timing | a fixed wait, or a check before the page is ready | remove `waitForTimeout`; check with `expect(...).toBeVisible()` |
| data left behind | created without the client's `create` or a "deleted after the scenario" step | use them, so the framework cleans up |
| a selector in a step | logic in the wrong place | move it to the locator file and the page object |

## Checklist before you open a pull request

- [ ] The scenario describes one behaviour, in business language, with no selectors, URLs or ids.
- [ ] I reused existing steps where they fit (`npm run bdd:steps:list`).
- [ ] New steps are thin: they call page objects or API clients and check with `expect` + a message.
- [ ] New selectors are in a locator file, new page objects are in `Pages.ts`.
- [ ] Names and emails are unique (`scenarioName`, `{unique}`, `uniqueEmail()`); data passes through `Keys`.
- [ ] Everything the scenario creates is deleted after it.
- [ ] The feature has its tags: area (`@ui` / `@api` / ...), `@Parallel` (or why not), suite, Jira id.
- [ ] `npm run bdd:typecheck` passes.
- [ ] The scenario passes three times in a row, and also with the others (`npm run bdd:test`).
- [ ] I looked at it in the report: steps, screenshots and log make sense to someone else.

## Where to read next

| Page | When |
|---|---|
| [execution-flow.md](execution-flow.md) | what runs when: fixtures, hooks, steps, clean-up, reports |
| [page-objects.md](page-objects.md) | windows (popups), grids, the `pages` fixture |
| [fixtures.md](fixtures.md) | what each fixture is and when it is created |
| [api.md](api.md) | API clients, the generic steps, clean-up |
| [request-templates.md](request-templates.md) | JSON templates in detail |
| [execution-modes.md](execution-modes.md) | parallel, sequential, suites |
| [reporting.md](reporting.md) | the reports |
| [logging.md](logging.md) | logging: `log.info`, `log.error` and the others |
| [java-equivalents.md](java-equivalents.md) | if you know agentic-qa-java: what each Java piece became here |
