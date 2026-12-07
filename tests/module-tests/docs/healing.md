# Self-healing locators

When a page object's selector stops matching (say a release renamed `#search-input` to `#item-search`), the
framework finds the element anyway. It compares what is on the page with a **fingerprint** of the element, saved the
last time the selector worked. The test keeps running, and the heal is reported in every report, so someone updates
the page object.

Healing does not replace fixing selectors. It keeps one renamed id from failing the whole suite, and it tells you
exactly what to fix. The [worked examples](#worked-examples) show how it scores.

## The pieces

| File | Role |
|---|---|
| [`healing/Healer.ts`](../src/healing/Healer.ts) | The engine, one per scenario (the `healer` fixture). Decides between "selector works", "heal" and "give up"; keeps the scenario's heals and its last element lookups. |
| [`healing/HealingLocator.ts`](../src/healing/HealingLocator.ts) | Makes a self-healing element look like a normal Playwright `Locator`, so page objects and steps do not change (see [How a Locator heals](#how-a-locator-heals)). |
| [`healing/HealingPage.ts`](../src/healing/HealingPage.ts) | `this.page` of a page object: a Playwright `Page` whose `getBy*()` and `locator()` return self-healing locators ([Locators written in page objects](#turning-it-on-for-an-element)); `plainPage()` gives back the window. |
| [`healing/Fingerprint.ts`](../src/healing/Fingerprint.ts) | What an element looked like: tag, id, name, type, placeholder, aria-label, text, classes. Holds the browser code that reads them (`CAPTURE_SOURCE`) and that lists the page's elements (`CANDIDATES_SOURCE`). |
| [`healing/HealingScorer.ts`](../src/healing/HealingScorer.ts) | Pure scoring, no browser: how similar a page element is to the stored fingerprint (0..1). Unit tested. |
| [`healing/FingerprintStore.ts`](../src/healing/FingerprintStore.ts) | The baseline of the environment, [`healing/fingerprints.dev-z.json`](../healing/fingerprints.dev-z.json) or [`fingerprints.kt-1.json`](../healing/fingerprints.kt-1.json): read by every worker, merged after the run. |
| [`healing/HealEvent.ts`](../src/healing/HealEvent.ts) | The record of one heal: element, where it is written, old and new selector, score, runner-up score, URL, time, scenario. |
| [`reporting/HealingReporter.ts`](../src/reporting/HealingReporter.ts) | Writes the healing report and merges the run's fingerprints into the baseline. |
| [`steps/ui/healing.steps.ts`](../src/steps/ui/healing.steps.ts), [`features/ui/self_healing.feature`](../features/ui/self_healing.feature) | The steps and scenarios that show healing working (tagged `@healing`). |

## Configuration

In `env/common.env`; an environment variable or `env/local.env` wins, as for every setting:

| Setting | Default | What it does |
|---|---|---|
| `HEALING_ENABLED` | `true` | `false`: every element is a plain Playwright locator; nothing is captured or healed |
| `HEALING_PROBE_TIMEOUT_MS` | `2000` | how long the element's own selector may take to appear before healing starts |
| `HEALING_MIN_SCORE` | `0.6` | the lowest similarity accepted for a replacement |
| `HEALING_MIN_MARGIN` | `0.15` | the best candidate must beat the second best by this much |
| `HEALING_FINGERPRINTS_FILE` | `healing/fingerprints.<TEST_ENV>.json` | the baseline, one per environment (keep them in git) |
| `HEALING_UPDATE_BASELINE` | `true` on your machine, `false` in a pipeline (`CI` set) | write the run's new fingerprints back to the baseline; with `false` they go to `reports/healing/fingerprints.<TEST_ENV>.updated.json` ([accepting them](#accepting-a-pipelines-fingerprints)) |
| `HEALING_REPORT_DIR` | `reports/healing` | `heals.jsonl`, the healing report, the run's captured fingerprints |

## Turning it on for an element

Every locator a page object writes on `this.page` heals; one on `this.plainPage` never does. Page objects contain
no healing code ([locators.md](locators.md#locators-in-page-objects)):

```ts
readonly searchInput = this.page.locator('#search-input');       // heals if #search-input is gone
readonly rows = this.plainPage.locator('#items-table tbody tr');  // may be none: never healed
```

- **Key:** `<page class> > <locator code>`: `CustomersPage > locator('#search-input')`. The value of a method is in
  the code, so `textButton('Admin')` and `textButton('Log Out')` are two elements, each with its own fingerprint,
  and a heal never returns another option. The key follows the code: change a locator (or the value passed to it)
  and it starts over without a baseline; the next passing run captures it. The old one stays in
  the baseline until removed.
- **Chains** (`.filter()`, `.getByRole()`, `.first()`): the whole chain is one element, fingerprinted and healed.
- **Name in reports:** the locator code, or `.describe('...')` if given (it does not change the key). What
  `the "..." locator was healed to "..."` matches; the key works there too.
- **"Update" points to** the line the locator is written on: `src/pages/sample/CustomersPage.ts:20`.
- **The new locator in a heal** is Playwright code to paste there: the first of `getByTestId`, `getByRole` with the
  element's name, `getByLabel`, `getByPlaceholder`, `getByAltText`, `getByTitle`, `getByText` that matches
  **exactly** the healed element on the page, else `locator('<the selector the heal used>')`. The test itself
  goes on with the selector the heal used.
- **Use it only for elements that are always there:** inputs, buttons, links, headings. Elements that can
  legitimately be missing, such as result rows, a "No items found." message, a banner that comes and goes or a
  dropdown list that closes, go on `this.plainPage`. Otherwise their absence would start a search for a
  look-alike, and a wrong element could pass an assertion.
- **Never healed:** grid elements (`GridLibrary` reads its locator file with `{ heal: false }`).

## How a Locator heals

Finding an element is asynchronous, but `this.page.locator()` must still return a `Locator` at once, so that
`await this.x.click()` and `await expect(this.x).toBeVisible()` keep working. It therefore returns
a **healing locator**: a `Locator` whose browser calls first ask the healer for the element:

| You call | What happens |
|---|---|
| an action: `click`, `fill`, `press`, `check`, `selectOption`, `hover`, `textContent`, `inputValue`, ... | the element is resolved (healed if needed), then the action runs on it |
| a positive assertion: `expect(...).toBeVisible()`, `toHaveText()`, `toHaveValue()`, ... | the same: assertions heal too |
| `count()`, `isVisible()`, `isHidden()`, `all()`, `allTextContents()`, `waitFor({ state: 'hidden' })` | **checked as it is**: these may rightly find nothing, so they never start a heal (an earlier heal of the scenario is still used) |
| a `not.` assertion, `toBeHidden()`, `toBeAttached({ attached: false })`, `toHaveCount()` | checked as it is, for the same reason: a missing element must not be replaced to make "it is gone" fail, or "it is there" pass |
| `first()`, `nth()`, `locator()`, `filter()`, `getByRole()`, ... | another healing locator: the element is healed first, then the same chain is applied |
| `page()`, `toString()` | the original locator's |



## Complete flow

```mermaid
flowchart TD
    A["Page object uses this.searchInput<br/>(an action or an assertion)"] --> B{"HEALING_ENABLED and<br/>on this.page?"}
    B -- no --> P["plain page.locator(selector)"]
    B -- yes --> C{"Already healed in<br/>this scenario?"}
    C -- yes --> H["use the healed selector"]
    C -- no --> Q{"count / not / hidden check?"}
    Q -- yes --> O["use the original selector"]
    Q -- no --> D{"Selector attached within<br/>HEALING_PROBE_TIMEOUT_MS?"}
    D -- yes --> E{"Exactly 1 match?"}
    E -- yes --> F["capture the fingerprint<br/>(once per element per scenario)"]
    E -- no --> O
    F --> O
    D -- no --> G{"Baseline fingerprint<br/>for this key?"}
    G -- no --> X["log 'no baseline'; original selector<br/>(the step fails normally)"]
    G -- yes --> I["score every element of the page<br/>against the baseline, best first"]
    I --> K{"best >= HEALING_MIN_SCORE?"}
    K -- no --> X2["log 'below the minimum'; original"]
    K -- yes --> L{"best - runner-up >=<br/>HEALING_MIN_MARGIN?"}
    L -- no --> X3["log 'too similar'; original"]
    L -- yes --> M["record the heal, reuse it for the scenario,<br/>log [HEAL], append to heals.jsonl"]
    M --> N["use the new selector; the step goes on"]
```

### 1. Resolving an element

1. **Healing off**, or `this.plainPage`: the plain locator; nothing is captured.
2. **Already healed in this scenario:** the cached replacement, so the probe wait is paid once per element per
   scenario. The cache lives in the scenario's `Healer`, so the next scenario starts clean.
3. **A check that may find nothing** (see the table above): the original selector, as it is.
4. **Probe:** `locator.first().waitFor({ state: 'attached', timeout: HEALING_PROBE_TIMEOUT_MS })`.
   - **It matches** exactly one element: its fingerprint is captured (below). Several matches: nothing is captured,
     because it would be unclear which element is meant. Either way the original locator is used.
   - **It matches nothing** within the timeout: healing starts.

Lookups run one at a time per scenario, so one element is never healed twice at once.

### 2. Fingerprints: how the baseline is built

`CAPTURE_SOURCE` runs in the browser on the matched element:

| Field | Source | Notes |
|---|---|---|
| `tag` | `tagName`, lowercased | |
| `id` | `el.id` | |
| `name`, `type`, `placeholder`, `ariaLabel` | the attributes | trimmed; blank values left out |
| `text` | `innerText` | whitespace collapsed, cut to 80 characters; never set for `input`, `textarea` and `select` |
| `classes` | `classList` | |
| `role` | the `role` attribute, else the role the browser gives the element | `input type=text` → `textbox`, `button` → `button`, `a href` → `link`; none for a password field |
| `label` | the text of the element's `<label>`s and of the elements its `aria-labelledby` names | what `getByLabel` finds by; cut to 80 characters |
| `alt`, `title` | the attributes | what `getByAltText` and `getByTitle` find by |
| `testId` | `data-testid` | what `getByTestId` finds by |
| `accessibleName` | `aria-label`, else its labels, the `alt` of an image, its text (buttons, links, headings, cells ...), `title`, `placeholder` | the name `getByRole(role, { name })` matches; cut to 80 characters |
| `container` | the nearest `form`, `dialog`, `fieldset`, landmark (`section`, `nav`, `main` ...), element with a container role, or element with an id around it | its tag, `#id` and label: `form#kc-form-login`, `dialog Help`. Tells look-alikes in different forms or dialogs apart |

The fields after `classes` come after the others, so an element that has none of them keeps the fingerprint and
score it had before they were added. A baseline captured before `accessibleName` and `container` existed scores as
it did; the next passing run adds them.

Empty values are left out of the file, and the scorer ignores them. The search input:

```json
"CustomersPage > locator('#search-input')": {
  "tag": "input",
  "id": "search-input",
  "name": "q",
  "type": "text",
  "placeholder": "Search by name"
}
```

**Workers and the baseline.** Playwright runs workers as separate processes, which must not write the same file,
so:

1. Every worker reads the environment's baseline (`healing/fingerprints.<TEST_ENV>.json`) once, on first use.
2. When a fingerprint differs from the one it knows, the worker uses it at once and writes it to its own file,
   `reports/healing/captures/worker-<pid>.json`.
3. After the run, `HealingReporter` merges those files into the baseline: the newest capture of each key wins, keys
   are sorted so the file diffs cleanly in git. In a pipeline (`CI` set, so `HEALING_UPDATE_BASELINE=false`) the
   merged baseline goes to `reports/healing/fingerprints.<TEST_ENV>.updated.json` instead, so a pipeline never
   changes the checked-in file but publishes the new one with its reports.

**One baseline per environment.** dev-z and kt-1 may run different builds of the application, so each keeps its
own fingerprints: a run on one never overwrites the other's. An element captured on dev-z does not help kt-1 heal
until a kt-1 run has captured it too.

### Accepting a pipeline's fingerprints

A pipeline's run leaves the baseline as it is. To take its new fingerprints, put its
`fingerprints.<env>.updated.json` (from the job's reports artifact) somewhere and run, in the repository root:

```bash
npm run bdd:healing:accept -- <path>/fingerprints.kt-1.updated.json   # -> healing/fingerprints.kt-1.json
npm run bdd:healing:accept                                            # every updated copy in reports/healing/
```

Then review the git diff of `healing/` and commit it. The same works for a local run with
`HEALING_UPDATE_BASELINE=false` in `env/local.env`.


- **The baseline is always the last good state.** Each run refreshes it, so small changes (a new class, a
  reworded label) are absorbed step by step, and a later rename is compared with a recent picture of the element.
- **Heals never write to the baseline.** A healed element is not captured, so the baseline keeps describing the
  element the page object *means* until someone fixes the locator. After the fix, the next passing run captures
  the new fingerprint.
- **A fresh checkout without the file heals nothing** until each element has worked once. Inside one worker, an
  element captured earlier in the run can heal later in the same run: that is how
  [self_healing.feature](../features/ui/self_healing.feature) passes even without a baseline file.

> Keep `healing/fingerprints.*.json` in git and review their diffs like code: they show what the UI looked like when the
> tests last passed.

### 3. Collecting candidates

When the selector fails, the healer waits for the page's `DOMContentLoaded`, then one `page.evaluate` goes through
`document.body.querySelectorAll('*')`. It skips `script`, `style` and `template`, and stops after 3000 elements. For
each element it returns its fingerprint (the same capture code, so stored and live values are always computed the
same way) and a **selector that finds exactly that element**, in this order of preference:

1. `#id`, if that id is unique on the page
2. `tag[name="…"]`, if that is unique
3. a `tag:nth-of-type(n) > …` path that climbs to the nearest ancestor with a unique id (or up to `<body>`)

The selector a heal uses is therefore usually a clean `#id`. On pages without ids it may be a positional path,
which is a good reason to update the page object soon rather than rely on the heal.

If the page navigates during the scan ("Execution context was destroyed", a redirect or a form post), the healer
waits for the new page, checks the original selector again, and scans the new page once more.

### 4. Scoring

Each candidate is compared with the stored fingerprint, one property at a time. **Only properties the stored
fingerprint has count.**

| Property | Weight | Comparison |
|---|---|---|
| `id` | 3 | words |
| `name` | 3 | words |
| `placeholder` | 2 | words |
| `ariaLabel` | 2 | words |
| `text` | 2 | words |
| `tag` | 1 | exact, case-insensitive |
| `type` | 1 | exact, case-insensitive |
| `classes` | 1 | set overlap |
| `testId` | 3 | words |
| `label`, `alt`, `title` | 2 | words |
| `role` | 1 | exact, case-insensitive |
| `accessibleName` | 3 | words |
| `container` | 2 | words |

`accessibleName`, `role` and `container` are what usually stays when a release renames ids and names: the name a
user reads, what kind of element it is, and where it is.

- **exact**: full weight if equal, 0 otherwise.
- **words**: full weight if equal (ignoring case), otherwise `weight × Jaccard` of the two word sets. Values are
  split into lowercase words at any character that is not a letter or digit (`search-input` → `{search, input}`).
  That is how a renamed id still earns partial credit.
- **set overlap**: `weight × Jaccard` of the class lists.

```
score = Σ matched weight / Σ weight of the properties the baseline has      (0 if the baseline is empty)
```

### 5. Deciding: heal or give up

Candidates are sorted best first. The best one is used only if **both** checks pass:

1. **Good enough:** `best >= HEALING_MIN_SCORE` (0.6).
2. **Clearly the best:** `best − runner-up >= HEALING_MIN_MARGIN` (0.15). Without this the framework might pick one
   of two similar fields, which is worse than failing.

If either fails, or there is no baseline for the key, or the page has no elements, the healer logs why
(`[HEAL] cannot heal …`) and the **original** locator is used: the step fails with Playwright's normal error,
exactly as without healing (it only cost the probe and the scan).

On success the healer:

1. records a heal (scores rounded to 2 decimals),
2. reuses the new selector for that element for the rest of the scenario,
3. logs `[HEAL] HEALED locator('#search-input'): 'locator('#search-input')' -> 'getByPlaceholder('Search by name', { exact: true })' (score 0.88, runner-up 0.42) on http://… - update src/pages/sample/CustomersPage.ts:20`,
4. appends the heal as one JSON line to `reports/healing/heals.jsonl`,
5. runs the action on the new element, and the step goes on.

## Worked examples

These are the two scenarios in [`self_healing.feature`](../features/ui/self_healing.feature). The step
`the app's HTML renames the id "X" to "Y"` routes the scenario's browser context, so every HTML page it loads from
then on (any window) has the id replaced. It simulates a release; the app is not changed, and API calls are not
routed.

### Search input: `#search-input` → `#item-search`

Baseline: `input`, id `search-input`, name `q`, type `text`, placeholder `Search by name`. Total weight = 1 + 3 + 3 + 1 + 2 = **10**.

| Property (weight) | `#item-search` | `#new-item-name` (runner-up) |
|---|---|---|
| tag (1) | input ✔ → 1 | input ✔ → 1 |
| id (3) | {search,input} vs {item,search} → 1/3 → 1.00 | no common word → 0 |
| name (3) | `q` ✔ → 3 | `name` ✘ → 0 |
| type (1) | text ✔ → 1 | text ✔ → 1 |
| placeholder (2) | equal → 2 | {search,by,name} vs {name} → 1/3 → 0.67 |
| **score** | **8 / 10 = 0.80** | **2.67 / 10 = 0.27** |

0.80 ≥ 0.6 and the margin 0.53 ≥ 0.15, so the heal goes ahead.

### Add button: `#add-item-button` → `#create-item`

Baseline: `button`, id `add-item-button`, type `submit`, text `Add Item`. Total weight = 1 + 3 + 1 + 2 = **7**.

| Property (weight) | `#create-item` | `#search-button` |
|---|---|---|
| tag (1) | 1 | 1 |
| id (3) | {add,item,button} vs {create,item} → 1/4 → 0.75 | vs {search,button} → 1/4 → 0.75 |
| type (1) | 1 | 1 |
| text (2) | `Add Item` ✔ → 2 | `Search` ✘ → 0 |
| **score** | **4.75 / 7 = 0.68** | **2.75 / 7 = 0.39** |

The id alone cannot tell the two buttons apart; the visible text decides, with a margin of 0.29.

(These two use the sample app's baseline as committed, without `role`, `accessibleName` and `container`. Once a run
has captured those, both score higher, and so do their runner-ups, which share the form and the role.)

### Login input: id and name both renamed

A release renames the username input's id and name (`username` → `login`); its label stays. The locator is
`locator('#username')`, which now finds nothing.

| Property (weight) | the renamed input | the password field |
|---|---|---|
| tag (1) | input → 1 | input → 1 |
| id (3), name (3) | `login` ✘ → 0 | `password` ✘ → 0 |
| type (1) | text → 1 | `password` ✘ → 0 |
| label (2) | `Username or email` → 2 | `Password` ✘ → 0 |
| role (1) | textbox → 1 | none ✘ → 0 |
| accessibleName (3) | `Username or email` → 3 | `Password` ✘ → 0 |
| container (2) | `form#kc-form-login` → 2 | `form#kc-form-login` → 2 |
| **score** | **10 / 16 = 0.63** | **3 / 16 = 0.19** |

It heals, and suggests `getByRole('textbox', { name: 'Username or email', exact: true })`. Without the last three
properties it would have been 4 / 10 = 0.40, below the minimum.

If another form on the page has the same field (a `Username or email` input in `form#register`), that one scores
0.53: everything matches except the form. 0.63 against 0.53 is less than the 0.15 margin, so the healer refuses
rather than guess, and the step fails with both scores in the message.
[`Fingerprint.test.ts`](../src/healing/Fingerprint.test.ts) checks all three cases.
[`HealingScorer.test.ts`](../src/healing/HealingScorer.test.ts) checks both cases, and three more.

## Where heals show up

```
Healer ──► console and reports/logs/run.log     [HEAL] HEALED …
       ──► reports/healing/heals.jsonl           one JSON line per heal, whole run, written as it happens
       ──► healer.events() ──► `healer` fixture tear-down attaches to the scenario:
                                 • "self-healing"      text: "Locators healed - update the locator file …"
                                 • "self-healing.json" the heals as data
                                     │  (Allure, Playwright HTML and Extent show both)
              ┌──────────────────────┴─────────────────────────┐
     SummaryReporter / ExtentReporter                 HealingReporter
       • "locators healed" tile                         • reports/healing/healing-report.html and .json:
       • "healed N" chip on the scenario                  what to change in which locator file (with a snippet),
       • "Healed locators" section                        expected heals (@healing), every heal, the baseline changes
       • heals in run-summary.json                      • the baseline merge (fingerprints.<env>.json)
       • "N locator(s) healed" in the [REPORT] line     • [HEAL] lines in the console: what to update
```

Heals from scenarios tagged `@healing` are **expected** (they heal on purpose) and are listed apart in the
healing report, so the "Locators to update" table only shows real work. When a scenario fails, the `healer` fixture
also attaches **element lookups**: the last 20 elements it looked for, newest first, with the selector used, what
the lookup found (or why it could not heal) and how many elements match now. A bare timeout then shows which
element it was waiting for.

Steps can check heals: `Then no locator was healed` and `Then the "<description or key>" locator was healed to "<selector>"`.

In CI, publish `reports/` (it holds `reports/healing/` with the report, `heals.jsonl` and the updated baseline,
`fingerprints.<TEST_ENV>.updated.json`).

## Running

```bash
npm run bdd:test:healing                # the self-healing scenarios (need the sample app)
npm run bdd:test:unit                   # scorer, healer, baseline merge: no app needed, a few seconds
HEALING_ENABLED=false npm run bdd:test  # everything with plain locators
```

## Limits and things to know

- **Cost:** a broken selector costs up to `HEALING_PROBE_TIMEOUT_MS` (2 s) per element per scenario before healing
  starts, plus one page scan. A working selector costs one quick check per use, plus one capture per element per
  scenario.
- **An element that appears late** (after more than the probe timeout) is looked for on the page as it is then. The
  minimum score and the margin protect against a wrong pick; if they refuse, the action still waits for the original
  selector as usual.
- **Attributes only:** no visual or layout matching. An element that changes its id, name *and* text at once will
  probably not reach 0.6, and the test fails normally.
- **The main frame only:** elements inside iframes are not scanned.
- **Cached heals are not checked again** for the rest of the scenario.
- **Changing text:** for elements like `pageIndicator` ("Page 1 of 2") the text is part of the fingerprint,
  so the baseline changes whenever the text does. Harmless, but it shows as churn in the baseline.
- **Local runs rewrite the baseline** of their environment: review those diffs before committing.
- **A heal is a to-do, not a fix:** update the locator in the page object. The healing report gives the line to
  change.
