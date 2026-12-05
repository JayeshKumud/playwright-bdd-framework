# Explanation: questions and answers

Questions that come up when moving from the Java framework (Cucumber-JVM, PicoContainer, `TestSession`) to this
one, with the answers.

---

## Q1. Is there an equivalent of `TestSession`?

Not as one class. `TestSession` did several jobs; here each job is its own fixture:

| `TestSession` job | Here |
|---|---|
| the data store (`put` / `get` with `DataKey<T>`) | `data` (`ScenarioState`) |
| the browser context and page, opened lazily | Playwright's `context` and `page` fixtures, created on first use |
| the page objects of the scenario (`pageComponent`) | the `pages` fixture ([`Pages`](../src/pages/Pages.ts)), which keeps one page object per window |
| the current window | `ui` and `windows` |
| `close(failed)`: trace, context, clean-up | fixture tear-downs and `trace: 'retain-on-failure'` |
| the scenario name | `$testInfo.title` in a hook, `testInfo.title` in a fixture |
| settings | `env` from `config/env.ts` |

What makes `TestSession` useful, **one object per scenario, given to every step class**, is exactly what a
fixture is. If you want "the session" in one word, it is `data`:

```ts
Given('an item named {string} exists', async ({ itemsApi, data }, name: string) => {
  data.put(Keys.ITEM, await itemsApi.create({ ... }));
});
```

---

## Q2. How does a step get its objects, without PicoContainer?

In the Java framework, Cucumber asks PicoContainer for an instance of the step class, PicoContainer looks at
the constructor and creates `TestSession`, `ServiceCleanup`, ... first, caching one of each per scenario.

Here there are no step classes. A step is a function, and its **first parameter** is an object of fixtures:

```ts
When('I search the items page for that item', async ({ pages, data }) => { ... });
```

Before calling it, Playwright:

1. Reads which names the function destructures: `pages` and `data`. (This is why the first parameter
   must be written as `{ ... }`, not as `(fixtures) =>`.)
2. For each name, returns the instance already made in this scenario, or creates it.
3. To create `pages`, it needs `page` and `healer` (from the fixture's own `({ page, healer }, use)`); `page`
   needs `ui` and Playwright's `page`, which needs `context`, which needs `browser`. It creates them in that
   order, from the bottom up.
4. Calls the step with the instances.

```
Scenario starts
│
├─ step "an item named {string} exists" asks for { itemsApi, data }
│    ├─ itemsApi needs { context, apiLog }
│    │    ├─ context  → browser (worker, already running) → new context      ← created
│    │    ├─ apiLog   → new ApiLog(attach to the current step)                ← created
│    │    └─ new ItemsApi(context.request, apiLog)                        ← created
│    └─ data → new ScenarioState()                                             ← created
│
├─ step "I search the items page for that item" asks for { pages, data }
│    ├─ pages needs { page, healer }
│    │    ├─ ui     → new UiState()                                           ← created
│    │    ├─ page   → context.newPage() (context reused), ui.current = page   ← created
│    │    ├─ healer → new Healer() on the page's context                      ← created
│    │    └─ new Pages(page); pages.items() → new ItemsPage(page)             ← created
│    │       (windows → new WindowNavigator(page, pages, ui) only when a step asks for it)
│    └─ data → already created in this scenario                               ← reused
│
├─ After hooks
├─ tear-downs, newest first (screenshot if failed, delete items, close context)
│
Scenario ends → every per-scenario fixture is gone
```

| PicoContainer | Playwright fixtures |
|---|---|
| constructor parameters decide what is injected | the destructured names of the function decide |
| injection by **type** | injection by **name** |
| one container per scenario, discarded after | one set of fixtures per scenario, torn down after |
| no clean-up; hooks have to close things | each fixture has its own tear-down after `use` |
| lazily created when a step class is first needed | lazily created when a fixture is first asked for |
| `new` on a step class gives a separate object | `new` on a fixture's class gives a separate object, too |

---

## Q3. Is there an equivalent of the Hooks class (`@Before` / `@After`)?

Yes, two:

- **Fixture tear-down** for clean-up that belongs to one object. The framework uses this for the failure
  screenshot (`windows`), deleting items (`itemsApi`), clean-up actions (`cleanup`) and the API log
  (`apiLog`).
- **Hooks**: `Before`, `After`, `BeforeStep`, `AfterStep` (exported from `fixtures/test.ts`), and `BeforeAll` /
  `AfterAll` (from `createBdd`, not exported yet). The framework uses one: the `AfterStep` screenshot.

Hooks can be limited to tags (`Before({ tags: '@api' }, ...)`) and can use any fixture. There is no
`order = n`: hooks run in the order they are registered, and fixture tear-downs run before the fixtures they
depend on. Details and examples are in [hooks.md](hooks.md).

---

## Q4. How do we share data across steps in different files?

Through the `data` fixture, with keys from `core/keys.ts`. Every step of the scenario that asks for `data` gets
the same `ScenarioState`:

```gherkin
Given an item named "Ada Lovelace" exists                       # steps/api/items.steps.ts
When I search the items page for that item                 # steps/ui/items.steps.ts
Then the results show only that item with status "active"      # steps/ui/items.steps.ts
```

```ts
data.put(Keys.ITEM, item);               // API step
const item = data.get(Keys.ITEM);        // GUI step: an Item, no cast
```

Other ways objects are shared:

- **Any fixture** is shared by all steps of the scenario: both API and GUI steps that ask for `itemsApi` get
  the same client, so every item either of them tracks is deleted at the end.
- **Within one step file**, don't use module-level variables: a worker runs many scenarios, so the value leaks
  into the next one.

See [keys.md](keys.md).

---

## Q5. Is there an equivalent of `TestSession.current()`?

No, and it is not needed. `TestSession.current()` exists because code that PicoContainer does not create (a
helper, a page factory) has no way to get the session injected, so the Java framework binds it to the thread.

Here every step receives its fixtures as arguments, so it passes what a helper needs:

```ts
// helper
export function scenarioName(data: ScenarioState, name: string): string { ... }

// step
await itemsApi.create({ name: scenarioName(data, name), email: uniqueEmail() });
```

This also avoids the trouble `current()` has: it can't be called outside a scenario or on another thread by
mistake, and helpers are easy to unit-test (pass a `new ScenarioState()`).

If you really need ambient access (for example from deep inside a library you don't control), Node's
`AsyncLocalStorage` can play the part of the ThreadLocal, set in an auto fixture. Prefer passing the fixture.

---

## Q6. Does a scenario share anything with the scenario before it?

Not through fixtures. Per-scenario fixtures are new for every scenario. What a worker keeps between its
scenarios:

| Kept | Why it is safe |
|---|---|
| the browser process | each scenario gets a new **context**: no cookies, storage or pages are shared |
| module-level variables in your code | **not safe**, which is why scenario data never goes in them |
| imported JSON (locator files) | read-only |

---

## Q7. Why does an API-only scenario not open a browser page?

Because nothing asks for `page`. `itemsApi` needs `context` (for `context.request`), so a browser context is
created, but a context without a page renders nothing. A scenario that asks for neither (only `data`, say) creates
no context at all. The `AfterStep` hook asks for `ui`, not `page`, for the same reason.

---

## Q8. If I have a new API endpoint, do I need a new class like `ItemsApi`?

**An endpoint of the items service:** no, add a method to `ItemsApi`, plus a `...Response` variant if a
step will check its status.

**A new service:** yes, one client class per service, and a fixture for it. See [api.md](api.md#adding-a-service).

---

## Q9. Where do I put a breakpoint?

In the step or page object, as usual. Playwright runs the generated files in `.features-gen/`, which call your
step functions, so:

- VS Code with the **Playwright Test** extension: run `npx bddgen` once, then debug a test from the Testing view
  or from a file in `.features-gen/`. Breakpoints in `src/` are hit.
- `PWDEBUG=1` opens the Playwright Inspector and pauses before each browser action.
- `await page.pause()` in a step pauses there.

---

## Q10. Can I rename `data` (to `session`, `world`, `context` ...)?

Yes, but pick a name Playwright does not already use: `context`, `page`, `request` and `browser` are taken.
Rename the key in `TestFixtures` and in `bddTest.extend({...})`, and every step's destructuring. Because
fixtures are injected by name, a step that still writes `{ data }` would then fail to compile: TypeScript checks
the names against the fixture types.

playwright-bdd also supports a Cucumber-style `this` world (`createBdd(test, { worldFixture: 'world' })`), if
you prefer `this.item` over `data.get(Keys.ITEM)`. This framework uses typed keys instead.
