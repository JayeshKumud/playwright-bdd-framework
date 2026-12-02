# Parallel, sequential and suites

How scenarios run side by side, the same as agentic-qa-java's `@Parallel` / `@Sequential` and
`execution.defaultMode`, plus suites that run at the same time for pipelines. Everything is in
[`src/config/execution.ts`](../src/config/execution.ts); `playwright.config.ts` takes its projects from there.

## Feature mode (the default, for local runs)

Tag a feature (or one scenario) to say how it runs:

| Tag | The scenarios |
|---|---|
| `@Parallel` | run side by side, on `WORKERS` workers (project `parallel`) |
| `@Sequential:<group>`, for example `@Sequential:Orders` | run one at a time **with the other scenarios of that group**, while other groups and the parallel scenarios run at the same time (project `sequential:<group>`) |
| `@Sequential` | run **alone, one after the other, after every other scenario has finished**, also when some of them failed (project `sequential`) |
| none of them | use `EXECUTION_MODE`: `sequential` (the default) or `parallel` |

When several apply, `@Sequential` wins, then `@Sequential:<group>`, then `@Parallel`; so one scenario of a
`@Parallel` feature can be `@Sequential`:

```gherkin
@api @Parallel
Feature: A zone id set in one step and read in the next steps

  Scenario: Set a unique zone id and read the same zone id in the next step   # parallel
    ...

  # @Sequential wins over the feature's @Parallel: this scenario runs alone, after the parallel ones.
  @Sequential @PRGBATR-1007
  Scenario: A second zone id in the same scenario replaces the first          # sequential
    ...
```

Change the default in `env/common.env` (or `env/local.env`, or as an environment variable):

```properties
EXECUTION_MODE=sequential   # untagged features run one at a time (the default)
EXECUTION_MODE=parallel     # untagged features run side by side
```

The console and the reports show the project of every scenario (`[parallel]` / `[sequential]`). To see where each
one will run without running it: `npx bddgen && npx playwright test --list` in `tests/module-tests/`.

**Which tags the features have now:** the sample-app, API and in-memory features are `@Parallel` (they make their
own data); the real-application features (`features/windows/`) have no tag, so they run sequentially by
default.

## Groups: sequential without slowing the run down

Plain `@Sequential` scenarios add their whole time to the run, one by one, because nothing else runs beside them.
Most scenarios that "must be sequential" only clash with **each other**: they log in as the same user, change the
same record. Give those a group instead:

```gherkin
@windows @Sequential:Session
Feature: Home page, roles and sign in      # one shared user: log out / sign in must not overlap
```

The scenarios of `@Sequential:Session` run one at a time, in order, on a worker of their own, while the
`@Parallel` scenarios and every other group keep running. Groups are found in the feature files when the run starts
(any `@Sequential:<name>` tag), so a new group is just a new tag; each group gets one extra worker on top of
`WORKERS`. Keep plain `@Sequential` for scenarios that must not run next to anything at all (a database reset, a
switch of a global setting).

At the end of a run the console says what the plain `@Sequential` scenarios cost, and suggests groups when it is a
large part of the run:

```
[REPORT] @Sequential: 8 scenario(s) ran alone after the others, 2m 10s (41% of the run). Tag scenarios that only
clash with each other @Sequential:<group> instead, so they run beside the rest (docs/execution-modes.md).
```

## Suite mode (for pipelines)

Set `SUITES` to the suites that should run, all at the same time:

```bash
SUITES=@CustomerSuite,@PriceSuite npm run bdd:test                 # bash
$env:SUITES='@CustomerSuite,@PriceSuite'; npm run bdd:test         # PowerShell
```

| Setting | Effect |
|---|---|
| `SUITES` | only the scenarios of these suites run, one Playwright project per suite, every suite at the same time. The `@` is optional |
| `SUITE_WORKERS` | workers of each suite: `1` (the default) runs a suite's scenarios one at a time, so every suite is one lane next to the others; `2` or more runs each suite in parallel too |

The suite **wins over** `@Parallel` / `@Sequential` / `EXECUTION_MODE`, which are not used in suite mode. A scenario in
two suites runs in the first one only. The reports show the suite as the project of each scenario.

Today's suites: `@CustomerSuite` (customers API, generic API, page, journeys, request templates) and
`@PriceSuite` (the windows and grid features, zone id). Move a feature to another suite by
changing its tag; a new suite is just a new tag in `SUITES`.

In a pipeline, set `SUITES` in the job's environment, for example in GitHub Actions:

```yaml
- run: npm run bdd:test
  working-directory: tests
  env:
    TEST_ENV: kt-1
    SUITES: '@CustomerSuite,@PriceSuite'
    SUITE_WORKERS: '2'
```

## With other filters

`TAGS` (a Cucumber tag expression), `--grep` and `--grep-invert` work in both modes; the `npm run bdd:test:<tag>`
scripts use `--grep`:

```bash
npm run bdd:test:api                                      # @api scenarios: @Parallel ones first, then @Sequential ones
npm run bdd:test -- --grep "zone"                         # by name
SUITES=@CustomerSuite npm run bdd:test -- --grep @smoke   # the smoke scenarios of one suite
```

Two things to know:

- In feature mode the sequential scenarios run as Playwright's *teardown* project of the parallel one, which is what
  makes them run after it whatever its result. Playwright does not apply command-line filters to a teardown project,
  so `execution.ts` folds `--grep` / `--grep-invert` into its own filter. A **file filter**
  (`npx playwright test some.feature.spec.js`) does not narrow the sequential scenarios: filter by tag or name.
- `@mode:serial` (playwright-bdd) still works inside a project: it runs a feature's scenarios in order in one worker and
  skips the rest after a failure. `@Sequential` is usually what you want instead.

## Compared with agentic-qa-java

| agentic-qa-java | Here |
|---|---|
| `@Parallel` / `@Sequential` on a feature or scenario, `@Sequential` wins | the same |
| `execution.defaultMode=parallel` in `common.properties` | `EXECUTION_MODE`, `sequential` by default |
| `-Dthreads=N` | `WORKERS` |
| sequential scenarios after the parallel ones, alone (`priority = 1`, `parallel = false`) | project `sequential`, the teardown of the others, 1 worker |
| — | `@Sequential:<group>`: one at a time within the group, beside everything else |
| — | `SUITES` / `SUITE_WORKERS`: suites at the same time |
