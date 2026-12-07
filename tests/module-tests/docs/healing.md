# Self-healing locators

When a page object's selector stops matching (say a release renamed `#search-input` to `#item-search`), the
framework finds the element anyway. It compares what is on the page with a **fingerprint** of the element, saved the
last time the selector worked. The test keeps running, and the heal is reported in every report, so someone updates
the locator file.

Healing does not replace fixing selectors. It keeps one renamed id from failing the whole suite, and it tells you
exactly what to fix. The [worked examples](#worked-examples) show how it scores.

## The pieces

| File | Role |
|---|---|
| [`healing/Healer.ts`](../src/healing/Healer.ts) | The engine, one per scenario (the `healer` fixture). Decides between "selector works", "heal" and "give up"; keeps the scenario's heals and its last element lookups. |
| [`healing/HealingLocator.ts`](../src/healing/HealingLocator.ts) | Makes a self-healing element look like a normal Playwright `Locator`, so page objects and steps do not change (see [How a Locator heals](#how-a-locator-heals)). |
| [`healing/HealingPage.ts`](../src/healing/HealingPage.ts) | `this.page` of a page object: a Playwright `Page` whose `getBy*()` and `locator()` return self-healing locators ([Locators written in page objects](#locators-written-in-page-objects)); `plainPage()` gives back the window. |
| [`healing/Fingerprint.ts`](../src/healing/Fingerprint.ts) | What an element looked like: tag, id, name, type, placeholder, aria-label, text, classes. Holds the browser code that reads them (`CAPTURE_SOURCE`) and that lists the page's elements (`CANDIDATES_SOURCE`). |
| [`healing/HealingScorer.ts`](../src/healing/HealingScorer.ts) | Pure scoring, no browser: how similar a page element is to the stored fingerprint (0..1). Unit tested. |
| [`healing/FingerprintStore.ts`](../src/healing/FingerprintStore.ts) | The baseline, [`healing/fingerprints.json`](../healing/fingerprints.json): read by every worker, merged after the run. |
| [`healing/HealEvent.ts`](../src/healing/HealEvent.ts) | The record of one heal: element, locator file, old and new selector, score, runner-up score, URL, time, scenario. |
| [`ui/PageElements.ts`](../src/ui/PageElements.ts) | `el.get(name)` returns a self-healing locator, unless the locator file says `"heal": false`. |
| [`reporting/HealingReporter.ts`](../src/reporting/HealingReporter.ts) | Writes the healing report and merges the run's fingerprints into the baseline. |
| [`steps/ui/healing.steps.ts`](../src/steps/ui/healing.steps.ts), [`features/ui/self_healing.feature`](../features/ui/self_healing.feature) | The steps and scenarios that show healing working (tagged `@healing`). |

## Configuration

In `env/common.env`, except `HEALING_UPDATE_BASELINE` (`env/dev-z.env`, `env/kt-1.env`); an environment variable or
`env/local.env` wins, as for every setting:

| Setting | Default | What it does |
|---|---|---|
| `HEALING_ENABLED` | `true` | `false`: every element is a plain Playwright locator; nothing is captured or healed |
| `HEALING_PROBE_TIMEOUT_MS` | `2000` | how long the element's own selector may take to appear before healing starts |
| `HEALING_MIN_SCORE` | `0.6` | the lowest similarity accepted for a replacement |
| `HEALING_MIN_MARGIN` | `0.15` | the best candidate must beat the second best by this much |
| `HEALING_FINGERPRINTS_FILE` | `healing/fingerprints.json` | the baseline (keep it in git) |
| `HEALING_UPDATE_BASELINE` | `true` (dev-z), `false` (kt-1) | write the run's new fingerprints back to the baseline; with `false` they go to `reports/healing/fingerprints.updated.json` |
| `HEALING_REPORT_DIR` | `reports/healing` | `heals.jsonl`, the healing report, the run's captured fingerprints |

## Turning it on for an element

Healing is on for every element of a locator file unless the entry says otherwise
(`locators/items.json`), so page objects contain no healing code:

```json
"searchInput": { "selector": "#search-input", "description": "search by name input" },
"rows":        { "selector": "#items-table tbody tr.item-row", "description": "the item rows", "heal": false }
```

```ts
await this.el.get('searchInput').fill(name);   // heals if #search-input is gone
```

- **Key:** `<locator file>.<name>` (`items.searchInput`); with placeholders, each value is part of the key
  (`common.dropdownOption.Price Item`), so each option has its own fingerprint and a heal never returns another
  option. The key names the stored fingerprint: rename the entry and it starts over without a baseline.
- **Description:** what people read in logs and reports, and what `the "..." locator was healed to "..."` matches
  (the key works there too).
- **Use it only for elements that are always there:** inputs, buttons, links, headings. Elements that can
  legitimately be missing, such as result rows, a "No items found." message, a banner that comes and goes or a
  dropdown list that closes, get `"heal": false`. Otherwise their absence would start a search for a look-alike,
  and a wrong element could pass an assertion. The files already mark these.
- **Never healed:** grid elements (`GridLibrary` uses `{ heal: false }` for its whole file), and selectors taken
  with `el.selector(name)` to build other selectors.

## How a Locator heals

Finding an element is asynchronous, but `el.get()` must still return a `Locator` at once, so that
`await el.get('x').click()` and `await expect(el.get('x')).toBeVisible()` keep working. `el.get()` therefore returns
a **healing locator**: a `Locator` whose browser calls first ask the healer for the element:

| You call | What happens |
|---|---|
| an action: `click`, `fill`, `press`, `check`, `selectOption`, `hover`, `textContent`, `inputValue`, ... | the element is resolved (healed if needed), then the action runs on it |
| a positive assertion: `expect(...).toBeVisible()`, `toHaveText()`, `toHaveValue()`, ... | the same: assertions heal too |
| `count()`, `isVisible()`, `isHidden()`, `all()`, `allTextContents()`, `waitFor({ state: 'hidden' })` | **checked as it is**: these may rightly find nothing, so they never start a heal (an earlier heal of the scenario is still used) |
| a `not.` assertion, `toBeHidden()`, `toBeAttached({ attached: false })`, `toHaveCount()` | checked as it is, for the same reason: a missing element must not be replaced to make "it is gone" fail, or "it is there" pass |
| `first()`, `nth()`, `locator()`, `filter()`, `getByRole()`, ... | another healing locator: the element is healed first, then the same chain is applied |
| `page()`, `toString()` | the original locator's |


## Locators written in page objects

A page object can write its locators with Playwright's own methods instead of a locator file
([locators.md](locators.md#locators-in-page-objects)):

```ts
readonly searchButton = this.page.getByRole('button', { name: 'Search' }).describe('search button');
```

They heal the same way (the same probe, fingerprint, scoring, thresholds, baseline, reports and "checked as it is"
rule). What differs:

| | Locator file entry | Locator in a page object |
|---|---|---|
| Turned on | `"heal"` not `false` | written on `this.page`; `this.plainPage` never heals |
| Key (names the fingerprint) | `items.searchInput` | `<page class> > <locator code>`: `SearchPage > getByRole('button', { name: 'Search' })` |
| Values | one key per placeholder value | the value is in the code, so one key per value: `textButton('Admin')` and `textButton('Log Out')` are two elements |
| Chains (`.filter()`, `.getByRole()`, `.first()`) | heal the entry, then apply the chain | the whole chain is one element: the one the page object uses is fingerprinted and healed |
| Name in reports | `description` | `.describe('...')`, else the locator code; `describe` does not change the key |
| "Update" points to | `locators/items.json` | the line the locator is written on: `src/pages/fe-module/HomePage.ts:24` |
| The new locator in a heal | the CSS selector that worked: `#item-search` | Playwright code to paste there: `getByRole('button', { name: 'Find', exact: true })` |

The new locator is the first of these that matches **exactly** the healed element, checked on the page:
`getByTestId`, `getByRole` with the element's name, `getByLabel`, `getByPlaceholder`, `getByAltText`, `getByTitle`,
`getByText`, and else `locator('<the selector the heal used>')`. The test itself goes on with the selector the heal
used, as for a locator file.

**The key follows the code.** Changing a locator (or the value passed to it) starts a new fingerprint, the same as
renaming a locator file entry: the next passing run captures it. The old one stays in `fingerprints.json` until
removed.

[`HealingPage.test.ts`](../src/healing/HealingPage.test.ts) shows it on real pages: a button whose name changes
(`getByRole`), a field whose label changes (`getByLabel`), a renamed test id (`getByTestId`), chains, and what never
heals.

## Complete flow

```mermaid
flowchart TD
    A["Page object uses el.get('searchInput')<br/>(an action or an assertion)"] --> B{"HEALING_ENABLED and<br/>heal not false?"}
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

1. **Healing off**, or `"heal": false`: the plain locator; nothing is captured.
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
| `role` | the `role` attribute | only an explicit one: a button's implied role is already in `tag` |
| `label` | the text of the element's `<label>`s and of the elements its `aria-labelledby` names | what `getByLabel` finds by; cut to 80 characters |
| `alt`, `title` | the attributes | what `getByAltText` and `getByTitle` find by |
| `testId` | `data-testid` | what `getByTestId` finds by |

The last five come after the others, so an element that has none of them keeps the fingerprint and score it had
before they were added.

Empty values are left out of the file, and the scorer ignores them. The search input:

```json
"items.searchInput": {
  "tag": "input",
  "id": "search-input",
  "name": "q",
  "type": "text",
  "placeholder": "Search by name"
}
```

**Workers and the baseline.** Playwright runs workers as separate processes, which must not write the same file,
so:

1. Every worker reads `healing/fingerprints.json` once, on first use.
2. When a fingerprint differs from the one it knows, the worker uses it at once and writes it to its own file,
   `reports/healing/captures/worker-<pid>.json`.
3. After the run, `HealingReporter` merges those files into `healing/fingerprints.json`: the newest capture of each
   key wins, keys are sorted so the file diffs cleanly in git. With `HEALING_UPDATE_BASELINE=false` (the kt-1 default)
   the merged baseline goes to `reports/healing/fingerprints.updated.json` instead, so a pipeline never changes the
   checked-in file but can publish the new one.


- **The baseline is always the last good state.** Each run refreshes it, so small changes (a new class, a
  reworded label) are absorbed step by step, and a later rename is compared with a recent picture of the element.
- **Heals never write to the baseline.** A healed element is not captured, so the baseline keeps describing the
  element the locator file *means* until someone fixes the selector. After the fix, the next passing run captures
  the new fingerprint.
- **A fresh checkout without the file heals nothing** until each element has worked once. Inside one worker, an
  element captured earlier in the run can heal later in the same run: that is how
  [self_healing.feature](../features/ui/self_healing.feature) passes even without a baseline file.

> Keep `healing/fingerprints.json` in git and review its diffs like code: they show what the UI looked like when the
> tests last passed.

### 3. Collecting candidates

When the selector fails, the healer waits for the page's `DOMContentLoaded`, then one `page.evaluate` goes through
`document.body.querySelectorAll('*')`. It skips `script`, `style` and `template`, and stops after 3000 elements. For
each element it returns its fingerprint (the same capture code, so stored and live values are always computed the
same way) and a **selector that finds exactly that element**, in this order of preference:

1. `#id`, if that id is unique on the page
2. `tag[name="…"]`, if that is unique
3. a `tag:nth-of-type(n) > …` path that climbs to the nearest ancestor with a unique id (or up to `<body>`)

The new selector in a heal is therefore usually a clean `#id`. On pages without ids it may be a positional path,
which is a good reason to update the locator file soon rather than rely on the heal.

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
3. logs `[HEAL] HEALED search by name input: '#search-input' -> '#item-search' (score 0.80, runner-up 0.27) on http://… - update locators/items.json`,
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
       • heals in run-summary.json                      • the baseline merge (healing/fingerprints.json)
       • "N locator(s) healed" in the [REPORT] line     • [HEAL] lines in the console: what to update
```

Heals from scenarios tagged `@healing` are **expected** (they heal on purpose) and are listed apart in the
healing report, so the "Locators to update" table only shows real work. When a scenario fails, the `healer` fixture
also attaches **element lookups**: the last 20 elements it looked for, newest first, with the selector used, what
the lookup found (or why it could not heal) and how many elements match now. A bare timeout then shows which
element it was waiting for.

Steps can check heals: `Then no locator was healed` and `Then the "<description or key>" locator was healed to "<selector>"`.

In CI, publish `reports/` (it holds `reports/healing/` with the report, `heals.jsonl` and, with
`HEALING_UPDATE_BASELINE=false`, `fingerprints.updated.json`).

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
- **Changing text:** for elements like `items.pageIndicator` ("Page 1 of 2") the text is part of the fingerprint,
  so the baseline changes whenever the text does. Harmless, but it shows as churn in `fingerprints.json`.
- **Local runs rewrite the baseline** (`HEALING_UPDATE_BASELINE=true` in dev): review those diffs.
- **A heal is a to-do, not a fix:** update the selector in the locator file. The healing report gives the line to
  change.
