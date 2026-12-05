# Logging

Log from any step, page object, API client, hook or helper with [`Logger`](../src/core/log.ts), the same as
agentic-qa-java's SLF4J (`@Slf4j` + `log.info(...)`). Every line goes to the run log, to the report of the scenario
that wrote it, and to the console.

## Quick start

```ts
import { Logger } from '../../core/log'; // the path from your file to src/core/log.ts

const log = Logger.of(__filename); // once, at the top of the file

log.info('Opened the Price window for booking {}', bookingId);
```

That is all: no fixture to ask for, nothing to pass around.

## The levels

| Method | Use it for | Shown when |
|---|---|---|
| `log.debug(message, ...values)` | details while investigating: bodies, element counts, values read | `LOG_LEVEL=debug` only |
| `log.info(message, ...values)` | what the test does: opened, created, searched, switched | `LOG_LEVEL` is `debug` or `info` (the default) |
| `log.warn(message, ...values)` | something unexpected that does not fail the scenario: a retry, a missing optional value | always, except `LOG_LEVEL=error` |
| `log.error(message, ...values)` | something that failed: a clean-up, a call, a check you catch yourself | always |

```ts
log.debug('Response body: {}', body);
log.info('Created customer {} ({})', customer.id, customer.name);
log.warn('Customer {} has no email', id);
log.error('Could not delete customer {}', id, error);
```

There is no `trace` level. Warnings and errors go to the console's error stream, the others to its standard output.

## Placeholders and values

| You write | You get |
|---|---|
| `log.info('Created {} in {}', 'Ada', 'London')` | `Created Ada in London`: each `{}` takes the next value, in order |
| `log.info('Created {}', { id: 42, name: 'Ada' })` | `Created {"id":42,"name":"Ada"}`: objects and arrays as JSON |
| `log.info('Rows: {}', 3)` | `Rows: 3`: numbers and booleans as they are |
| `log.error('Delete failed for {}', id, error)` | `Delete failed for 42`, then the error's stack trace on the next lines: an `Error` as the **last** value |
| `log.info('Failed: {}', error)` | `Failed: <the error's message>`: an `Error` in a `{}` gives its message, no stack |
| `log.info('Values', 1, 2)` | `Values 1 2`: values without a `{}` are added at the end |
| `log.info('Missing {}')` | `Missing {}`: a `{}` without a value stays as it is |

Use `{}` rather than building the text yourself (`` `Created ${name}` ``): it reads the same as in Java, and objects
come out as JSON instead of `[object Object]`.

## The logger's name

The name is the part after the level in each line, so you can see which file wrote it.

| You write | The logger's name |
|---|---|
| `Logger.of(__filename)` (the usual way) | the file's name without folder and extension: `PricePage.ts` → `PricePage`, `price.steps.ts` → `price.steps` |
| `Logger.of(CustomersApi)` | the class's name: `CustomersApi` |
| `Logger.of('Search')` | a name of your own, for a logger that is not about one file |

`Logger.of(__filename)` is the line Lombok's `@Slf4j` writes for you in Java. TypeScript has no annotation that adds
a variable, so you write this one line yourself; because it uses the file's name, it is never mistyped and follows a
rename.

## What a line looks like

```text
17:32:42.287 [worker-3] INFO  price.steps - Opened the Price window for booking 1234
│            │          │     │             └ the message, placeholders filled
│            │          │     └ the logger's name
│            │          └ the level
│            └ the worker (Playwright process) that ran it: tells parallel scenarios apart
└ the time, to the millisecond
```

## Where the lines go

| Where | What is in it |
|---|---|
| `reports/logs/run.log` | every line of the run, from all workers (agentic-qa-java's `target/logs/run.log`); deleted at the start of `npm run bdd:test` |
| the scenario's `log` attachment | the lines written while that scenario ran, from `Scenario - Started: ...` to `Scenario - PASSED: ...` / `FAILED: ...`; in Allure, the Extent report and the Playwright HTML report |
| the console | every line, unless `LOG_TO_CONSOLE=false` |

`console.log(...)` is not the same: it goes only to the console (and Playwright's stdout), not to `run.log` or the
scenario's `log`. Use `log.info(...)`.

## Settings

In `env/common.env` for everyone, `env/local.env` for yourself, or the shell for one run
(`LOG_LEVEL=debug npm run bdd:test`):

| Setting | Values | Default |
|---|---|---|
| `LOG_LEVEL` | `debug`, `info`, `warn`, `error`: lines below it are dropped everywhere | `info` |
| `LOG_TO_CONSOLE` | `true`, or `false` to keep the console to Playwright's own output (the lines still go to `run.log` and the reports) | `true` |

## Examples

**A step file**

```ts
import { When } from '../../fixtures/test';
import { Logger } from '../../core/log';

const log = Logger.of(__filename);

When('I apply the search on the Price window', async ({ windows }) => {
    log.info('Applying the search on {}', 'Price window');
    // ...
});
```

**A page object**

```ts
import { Logger } from '../core/log';

const log = Logger.of(__filename);

export class PricePage extends PageComponent {
    async applySearch(booking: string): Promise<void> {
        log.info('Searching for booking {}', booking);
        // ...
        log.debug('Bookings in the grid: {}', await this.grid().columnValues('Booking'));
    }
}
```

**Catching an error you do not want to fail the scenario**

```ts
try {
    await page.getByRole('button', { name: 'Accept cookies' }).click({ timeout: 2000 });
} catch (error) {
    log.warn('No cookie banner to close', error); // the Error last: its stack trace is in the log
}
```

## What the framework already logs

You do not need to log these yourself:

| Logger | Logs |
|---|---|
| `ApiLog` | every API call: `POST http://.../customers -> 201` (the request and response are also attached to the step) |
| `WindowNavigator` | every window switch |
| `Cleanup`, `ApiClient` | clean-up failures |
| `request.steps` | the request templates loaded and changed, and what they created |
| `Scenario` | the start of each scenario, and its result with the error |
| `PublishReporter`, `AllurePublisher`, `ArtifactoryPublisher` | publishing the reports at the end of a pipeline run |

## Good to know

- **No secrets.** The logger writes what you give it: never log passwords or tokens. (The API request and response
  attachments mask `Authorization`, `Cookie` and similar headers; the logger does not.)
- **Big values at `debug`.** Whole bodies or page contents belong in `log.debug(...)`, so the normal log stays readable.
- **Parallel runs.** `run.log` mixes the lines of all workers; the `[worker-N]` tells them apart, and each scenario's
  `log` attachment holds only its own lines.

## Compared with the Java framework

| Java | Here |
|---|---|
| `@Slf4j` on the class | `const log = Logger.of(__filename);` at the top of the file |
| `log.info("Created {}", id)` | `log.info('Created {}', id)` |
| `log.error("Failed {}", id, e)` | `log.error('Failed {}', id, error)` |
| `logback.xml` level | `LOG_LEVEL` |
| `target/logs/run.log` | `reports/logs/run.log` |
