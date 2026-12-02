# Running and debugging from IntelliJ IDEA

What to install to write, run and debug these tests from IntelliJ IDEA, with one line on what each piece does.
Plugin names are as they appear in **Settings → Plugins**; "bundled" ones come with the IDE and only need to be
switched on. Using VS Code instead? See [vscode-setup.md](vscode-setup.md).

## The IDE edition

**IntelliJ IDEA Ultimate** is needed: JavaScript, TypeScript and Node.js support (the plugins below marked
"Ultimate") are not available in the free Community edition. WebStorm works too, with all of them bundled.

## Needed

| Install | Where | What it does |
|---|---|---|
| **Node.js** (the runtime, 20 LTS or newer) | [nodejs.org](https://nodejs.org), then *Settings → Languages & Frameworks → Node.js* | runs npm, Playwright and the tests; the IDE uses it for every run configuration |
| **JavaScript and TypeScript** plugin | bundled (Ultimate) | TypeScript editing, type errors, refactoring and navigation in `src/` |
| **Node.js** plugin | bundled (Ultimate) | npm and Node.js run configurations, the npm tool window, and the debugger that stops on breakpoints in the step files |
| **Gherkin** plugin | bundled, or Marketplace | colours and checks `.feature` files: keywords, tables, doc strings, tags |
| **Cucumber.js** plugin | Marketplace (Ultimate) | links Gherkin steps to their step definitions: highlights steps that have none, Ctrl+click from a step to its code |

After installing: open the repository root (or the `tests/module-tests/` folder) and run `npm install` in the repository root once in the terminal or
from the npm tool window. The scenarios run in the installed Microsoft Edge (`BROWSER_CHANNEL=msedge`): no browser download.

## Useful

| Plugin | Where | What it does |
|---|---|---|
| **Test Automation** (JetBrains) | Marketplace, if your IDE version offers it | Playwright support from JetBrains: run and debug Playwright tests from the editor gutter, locator help |
| **.env files support** | Marketplace | syntax colours and completion in `env/*.env` |
| **JSON** | bundled | checks the locator files (`src/pages/locators/*.json`) and the request templates (`testdata/requests/*.json`) |
| **Git** | bundled | version control from the IDE |
| **Markdown** | bundled | preview of the docs in `docs/` |
| **Prettier**, **EditorConfig** | bundled (Ultimate) | format on save with the project's layout ([code-formatting.md](code-formatting.md)) |

## Format code on save

The code is formatted by **Prettier** with the layout of agentic-qa-java (IntelliJ's Java defaults): 4 spaces in
TypeScript, lines up to 120 characters, single quotes; 2 spaces in JSON and Gherkin. The settings are in
`tests/module-tests/.prettierrc.json` and `tests/module-tests/.editorconfig`, so every IDE and the command line format the same way.
`.idea/` is not in git (it holds personal settings), so switch it on once per machine:

1. `npm install` in the repository root (Prettier is a dev dependency of the root `package.json`).
2. **Settings → Languages & Frameworks → JavaScript → Prettier**: choose **Automatic Prettier configuration** and
   tick **Run on save**. IntelliJ then finds `node_modules/prettier` (in the repository root) and `tests/module-tests/.prettierrc.json`, and formats
   `.ts`, `.js` and `.json` files when you save. Markdown is left as it is (`.prettierignore`).
3. **Settings → Editor → Code Style**: keep **Enable EditorConfig support** ticked (the default), so indentation
   while you type follows `tests/module-tests/.editorconfig`, also in `.feature` files, which Prettier does not format.
4. Optional, **Settings → Tools → Actions on Save**: tick **Optimize imports**. Leave **Reformat code** off: Prettier
   already formats, and the two formatters would fight over the same file.

From the command line: `npm run bdd:format` formats every file, `npm run bdd:format:check` lists the files that are not
formatted (for a pipeline). Every setting, the plugins and the troubleshooting are in [code-formatting.md](code-formatting.md).

## Running

The tests run through Playwright, not through the Cucumber.js runner: playwright-bdd turns the features into
Playwright tests (`npx bddgen`), and Playwright runs those. So use an **npm** run configuration:

1. *Run → Edit Configurations → + → npm*.
2. *package.json*: the root `package.json`; *Command*: `run`; *Scripts*: `bdd:test` (or `bdd:test:smoke`, `bdd:test:api`, ...).
3. *Arguments* for extra filters, after `--`: `-- --grep "Add a customer through the form"`.
4. *Environment*: `TEST_ENV=dev-z;EXECUTION_MODE=parallel;SUITES=` and any other setting from `env/*.env`.

Or right-click a `bdd:` script in the root `package.json` → *Run*. The Cucumber.js plugin's own run configurations ("Run Feature")
start cucumber-js, which does not know playwright-bdd's steps: use the npm configuration instead.

## Debugging a scenario

You can't put a breakpoint on a line of a `.feature` file; put it in the **step definition** the line calls
(`src/steps/**/*.ts`, Ctrl+click on the step with the Cucumber.js plugin, or find it with `npm run bdd:steps:list`):

1. `npx bddgen` once, so the generated tests are up to date (or add it as *Before launch* below).
2. *Run → Edit Configurations → + → Node.js*:
   - *Working directory*: the `tests/module-tests` folder
   - *JavaScript file*: `../../node_modules/@playwright/test/cli.js` (the root `node_modules`)
   - *Application parameters*: `test --grep "Add a customer through the form" --workers=1 --headed --timeout=0`
   - *Environment variables*: `TEST_ENV=dev-z` (and `PWDEBUG=1` to open the Playwright Inspector as well)
   - *Before launch*: *Run npm script* `bdd:gen` (root `package.json`)
3. Click **Debug**. The run stops at your breakpoints in the `.ts` step files, page objects and API clients; the
   variables view shows `data`, the page objects and the API responses.

`--timeout=0` keeps Playwright from stopping the scenario while you wait at a breakpoint; `--workers=1` keeps one
scenario at a time. To debug a `@Sequential` scenario, the same works: its filter takes `--grep` too.

## Reports from the IDE

Open `reports/extent/index.html`, `reports/run-summary.html` or `reports/cucumber/report.html` with
right-click → *Open In → Browser*; `npm run bdd:report:html` and `npm run bdd:allure:serve` open the Playwright and Allure
reports. See [reporting.md](reporting.md).

## If something does not work

| Symptom | Fix |
|---|---|
| Steps are underlined as undefined in `.feature` files | the Cucumber.js plugin may not see steps made with playwright-bdd's `createBdd`; the tests are not affected. `npx bddgen` reports real missing steps (it fails on them) |
| Ctrl+click on a step goes nowhere | the same; find the step with `npm run bdd:steps:list` or *Find in Files* on its text |
| Breakpoints are not hit | debug with a **Node.js** configuration as above (an npm configuration started with *Run* does not attach the debugger), and run `npx bddgen` after changing features |
| `Cannot find module` on run | run `npm install` in the repository root, and set the working directory of a Node.js configuration to `tests/module-tests/` |
