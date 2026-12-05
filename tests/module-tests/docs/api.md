# API clients

API calls are made by **API client classes**, one per service, such as
`ItemsApi`. Steps get the client as a fixture (`itemsApi`). It calls the
service through **the scenario's browser context** (`context.request`), so API steps and GUI steps of a scenario
share cookies and session: log in through the GUI and call the API as that user, or the other way round.

## The pieces

| Piece | Where | What it does |
|---|---|---|
| `ItemsApi` | `src/api/ItemsApi.ts` | One method per call. Typed body methods check the status; `...Response` methods return the raw response |
| `Item`, `ItemInput`, `ItemStatus` | `src/api/model/Item.ts` | The response body and the request body, as TypeScript types; `itemStatus(text)` turns a status from a feature into an `ItemStatus` and fails on a typo |
| `ApiLog` | `src/api/ApiLog.ts` | Sends a call (`call(...)`) and records it: the request and the response are attached to the step that made it, in Allure and Extent, with secret headers masked ([reporting.md](reporting.md#per-scenario-what-gets-attached)) |
| `itemsApi` fixture | `src/fixtures/test.ts` | Creates the client on `context.request`; deletes tracked items after the scenario |
| Steps | `src/steps/api/items.steps.ts` | Call the client and store results in `data` |
| Base URL | FE_MODULE's URL, `getUrl('FE_MODULE')` (or `BASE_URL`), [running-tests.md](running-tests.md#module-urls) | `use.baseURL` in `playwright.config.ts`; paths like `/items` are relative to it. A backend module: `${getUrl('BE_MODULE01')}/orders`, or `${url:BE_MODULE01}/orders` in a feature |

## Compared with the Java API classes

| Java (`ItemApi`, `ApiFactory`) | Here (`ItemsApi`, fixture) |
|---|---|
| REST Assured, its own HTTP client | Playwright `APIRequestContext` of the scenario's browser context |
| does not share the browser's cookies | shares them: same session as the GUI steps |
| `ApiFactory.getApi(...)`: one instance for the whole run | one instance **per scenario**, from the fixture |
| no per-scenario state allowed | can keep per-scenario state (the tracked ids) |
| `Assert.fail` on an unexpected status | `expect(response.status(), ...).toBe(201)` with the body in the message |
| `Response` + `.as(Item.class)` (Jackson) | `APIResponse` + `response.json()` typed as `Item` |
| model classes with getters and setters (`apis/model/Item.java`) | types in `src/api/model/`: `type Item = { id: number; name: string; ... }`, fields read directly; they exist only while compiling, so a response is not checked against them at run time (the steps' `expect` checks do that) |
| `baseUrl + itemsPath` from `Settings.getBaseUrl()` | a relative path; Playwright adds `baseURL` |
| `ServiceCleanup.add(...)` for each created item | `create()` tracks the id; the fixture deletes it |

## The client

```ts
export class ItemsApi {
  static readonly PATH = '/items';
  private readonly tracked = new Set<number>();

  constructor(private readonly request: APIRequestContext, private readonly log: ApiLog) {}

  /** Checks the status, returns the typed body, and has the item deleted after the scenario. */
  async create(input: ItemInput): Promise<Item> {
    const item = await this.ok<Item>(await this.createResponse(input), 201);
    this.track(item.id);
    return item;
  }

  /** The raw response, for steps that check status codes (201, 422, ...). */
  async createResponse(input: ItemInput): Promise<APIResponse> {
    return this.log.call('POST', ItemsApi.PATH, { body: input }, () =>
      this.request.post(ItemsApi.PATH, { data: input }),
    );
  }

  private async ok<T>(response: APIResponse, status: number): Promise<T> {
    expect(response.status(), `${response.url()} status (body: ${await response.text()})`).toBe(status);
    return (await response.json()) as T;
  }
}
```

Two methods per call:

| Method | For | On an unexpected status |
|---|---|---|
| `create`, `get`, `list`, `update` | steps that **need** the call to work (set-up, follow-up checks) | fails the step, with URL and body |
| `createResponse`, `getResponse`, `listResponse`, `deleteResponse` | steps that **check** the status (`Then the API responds with status 422`) | returns the response |

Every call goes through `this.log.call(method, path, { body }, send)`: it sends the request, logs
`POST .../items -> 201`, and attaches `Request: POST /items` and `Response: 201 POST /items` to the step that made
it, in passed and failed scenarios (secret headers shown as `***`, bodies cut at 4000 characters;
[reporting.md](reporting.md#per-scenario-what-gets-attached)). A call that gets no response is attached with its error.

## Sharing data between API and GUI steps

| Key | Written by | Read by |
|---|---|---|
| `Keys.ITEM` | API steps (created or updated item), GUI step "I add an item ... through the form" | API checks by id, GUI search and grid checks |
| `Keys.RESPONSE` | API steps that check a status | `Then the API responds with status {int}` and the response checks |

```gherkin
Given an item named "Ada Lovelace" exists                       # API: stores the item
When I search the items page for that item                 # GUI: searches for its name
Then the results show only that item with status "active"      # GUI: grid row compared with it
```

See `features/e2e/item_journey.feature` and [keys.md](keys.md).

## Clean-up

Whatever a scenario creates is deleted after it, pass or fail:

- `itemsApi.create(...)` tracks the new id itself.
- An item created another way (the GUI form, a message) is tracked with `itemsApi.track(id)`. The form
  step looks the item up by its unique name to get the id.
- After the scenario, the `itemsApi` fixture deletes the tracked items, newest first, **before** the
  browser context closes, so the deletes still have the scenario's session.
- `deleteIfExists` accepts 204 and 404: a scenario that deleted the item itself is fine.
- A failing delete doesn't hide the scenario's result. It is attached to the report as `clean-up failures`.

For resources that are not items, register an action with the `cleanup` fixture:

```ts
cleanup.add(`delete order ${id}`, () => ordersApi.delete(id));
```

## Adding an endpoint

A new endpoint of the items service is a new method on `ItemsApi`, in the same style:

```ts
async search(name: string): Promise<Item[]> {
  const path = `${ItemsApi.PATH}/search`;
  return this.ok(await this.log.call('GET', path, {}, () => this.request.get(path, { params: { name } })), 200);
}
```

## Any API with no code: the `api` fixture and the generic steps

An API a few scenarios call needs no class, fixture or steps of its own. [`ApiClient`](../src/api/ApiClient.ts)
(the `api` fixture) sends any request on the scenario's browser context, logs it like the typed clients, and
deletes what a scenario registered after it. The generic steps
([`steps/api/rest.steps.ts`](../src/steps/api/rest.steps.ts)) use it with a request template
([request-templates.md](request-templates.md)):

```gherkin
Given I load the "create-order" request template            # testdata/requests/create-order.json
When I send the request with POST to "/orders"
Then the API responds with status 201
And the response field "status" is "new"
When I save the response field "id" as "orderId"
And "/orders/${orderId}" is deleted after the scenario
When I send GET to "/orders/${orderId}"
Then the response has
  | item   | book |
  | status | new  |
When I send GET to "/orders" with the query
  | status | new |
Then the response field "items" has 1 item
```

| Step | Does |
|---|---|
| `I send the request with POST to "<path>"` | sends the loaded template as the body; any method: GET, POST, PUT, PATCH, DELETE |
| `I send GET to "<path>"` | no body |
| `I send GET to "<path>" with the query` + `\| name \| value \|` | query parameters |
| `"<path>" is deleted after the scenario` | DELETE after the scenario, newest first; dropped when the scenario deletes it itself |
| `the response field "<path>" is "<value>"` / `matches "<regex>"` / `has 3 items` | checks a field: `id`, `items[0].name`, `[0].id` |
| `the response has` + `\| path \| value \|` | checks several |
| `I save the response field "<path>" as "<name>"` | keeps it as `${name}` for the next steps |
| `the API responds with status 201`, `the response matches the request` | as for the items API |

A path is relative to `BASE_URL`, or a full URL. For **another service**, put its URL in the env file and use it
in the path: `ORDERS_URL=https://orders.test` and `"${env:ORDERS_URL}/orders"`. Values may hold `{unique}` and
`${variables}`. In code: `await api.send('POST', '/orders', { body })` and `api.deleteAfterScenario(path)`.

Write a typed client (below) when many steps call the API: it gives names and types, and the steps read better.

## Adding a service

1. `src/api/model/Order.ts` with its types, then `src/api/OrdersApi.ts`: a class with `(request: APIRequestContext, log: ApiLog)` and the methods.
   Copy `track` / `deleteTracked` if it creates data.
2. A fixture in `src/fixtures/test.ts`:
   ```ts
   ordersApi: async ({ context, apiLog }, use, testInfo) => {
     const api = new OrdersApi(context.request, apiLog);
     await use(api);
     const failures = await api.deleteTracked();
     if (failures.length) await testInfo.attach('clean-up failures', { body: failures.join('\n'), contentType: 'text/plain' });
   },
   ```
   and its type in `TestFixtures`.
3. Steps in `src/steps/api/orders.steps.ts` that ask for `ordersApi` and store results in `data`.

A service on **another host** passes full URLs (`request.get('https://orders.example.com/orders')`), or gets its
own `request.newContext({ baseURL })`. Note that a new request context does **not** share the browser's cookies.

## Things to know

- **API-only scenarios don't open a page.** `itemsApi` needs `context`, so a browser context is created,
  but no page is opened and nothing is rendered.
- **Routing doesn't affect API calls.** `page.route(...)` only intercepts the browser's traffic;
  `context.request` calls always go to the real backend.
- **Test the API's errors with `...Response` methods.** `create` would fail the step on a 422 before your
  `Then` could check it.
