# Running and debugging from VS Code

What to install to write, run and debug these tests from Visual Studio Code, with one line on what each piece
does, and the settings that come with the folder. The IntelliJ version of this page is
[intellij-setup.md](intellij-setup.md).

## Open the right folder

Open **`tests/module-tests/`** (*File → Open Folder*), not the repository root. The shared VS Code settings are in
`tests/module-tests/.vscode/`, and VS Code only reads the `.vscode/` folder of the folder you open. The npm scripts
still run in the repository root: the tasks and debug configurations below go there by themselves (`../..`).

## Install first (outside VS Code)

| Install | Where | What it does |
|---|---|---|
| **VS Code** | [code.visualstudio.com](https://code.visualstudio.com) | the editor; the free edition has everything needed |
| **Node.js** 20 LTS or newer | [nodejs.org](https://nodejs.org) | runs npm, Playwright and the tests |
| **Git** | [git-scm.com](https://git-scm.com) | version control; VS Code's Source Control view uses it |
| The libraries | `npm install` in the repository root (from JFrog, as for the application), or the task `npm install` once the folder is open | Playwright, playwright-bdd, Prettier, TypeScript, Allure |
| The browser | nothing: the installed Microsoft Edge (`BROWSER_CHANNEL=msedge`) | runs the scenarios |
| **Java** 8 or newer (only for Allure) | any JDK/JRE | `npm run bdd:allure:serve` / `bdd:allure:generate` need it |

## Extensions

VS Code offers the recommended ones when you open the folder (`.vscode/extensions.json`). Or open the Extensions
view (`Ctrl+Shift+X`) and type `@recommended`.

### Needed

| Extension | ID | What it does |
|---|---|---|
| **Cucumber** (official) | `CucumberOpen.cucumber-official` | colours and checks `.feature` files, completes step text as you type, **Ctrl+click from a step to its step definition**, underlines steps that have none. This is VS Code's equivalent of IntelliJ's Gherkin + Cucumber.js plugins |
| **Playwright Test for VS Code** | `ms-playwright.playwright` | the Testing view: run and debug the generated tests, pick locators on the page, record actions, show the browser |
| **Prettier - Code formatter** | `esbenp.prettier-vscode` | formats `.ts`, `.js`, `.json`, `.yml` on save, with `.prettierrc.json` ([code-formatting.md](code-formatting.md)) |
| **EditorConfig for VS Code** | `EditorConfig.EditorConfig` | indentation while you type from `.editorconfig`, also in `.feature` files, which Prettier does not format |

TypeScript, JavaScript, JSON, Markdown preview, Git and the Node.js debugger are built into VS Code: nothing to
install.

### Useful

| Extension | ID | What it does |
|---|---|---|
| **DotENV** | `mikestead.dotenv` | colours in `env/*.env` |
| **Error Lens** | `usernamehw.errorlens` | shows type errors and Cucumber's "undefined step" at the end of the line |
| **GitHub Actions** | `github.vscode-github-actions` | checks `.github/workflows/*.yml` and shows the pipeline runs |
| **Live Preview** | `ms-vscode.live-server` | opens the HTML reports (`reports/extent/index.html`, `reports/run-summary.html`) inside VS Code |
| **TypeScript (Native Preview)** | `TypeScriptTeam.native-preview` | optional: the editor uses TypeScript 7 (the version in `package.json`) instead of VS Code's built-in TypeScript. See [TypeScript](#typescript) |

### Don't install (or disable for this folder)

| Extension | ID | Why |
|---|---|---|
| **Cucumber (Gherkin) Full Support** | `alexkrechik.cucumberautocomplete` | a second Gherkin extension: both colour and check `.feature` files, so steps are reported twice and completions are doubled. Keep only the official one |
| **Cucumber JS Runner** and similar "run feature" extensions | `nick-mandziak.vscode-cucumber-js-runner` | they start the cucumber-js runner, which does not know playwright-bdd's steps or fixtures, so the scenarios fail. Run through Playwright (below) |

To keep one installed for other projects: right-click it in the Extensions view → **Disable (Workspace)**.

## The Cucumber extension

Already configured in `.vscode/settings.json`, relative to `tests/module-tests/`:

```jsonc
"cucumber.features": ["features/**/*.feature"],
"cucumber.glue": ["src/steps/**/*.ts", "src/fixtures/test.ts"],
```

| Setting | Meaning |
|---|---|
| `cucumber.features` | the Gherkin files it checks |
| `cucumber.glue` | the files with step definitions. Steps are found by their call: `Given('...', ...)`, `When(...)`, `Then(...)`, which is how `src/steps/` writes them with playwright-bdd's `createBdd` (`src/fixtures/test.ts`) |
| `cucumber.parameterTypes` | not needed: the steps use only Cucumber's built-in `{string}`, `{int}`, ... Add an entry here if you ever add a custom parameter type with `defineParameterType` |

What you get in a `.feature` file:

- **Ctrl+click** (or `F12`) on a step → its step definition in `src/steps/`.
- **Completion** (`Ctrl+Space`) of the existing steps' text, with `{string}` places to fill in.
- A **yellow underline** on a step without a definition, with a quick fix (`Ctrl+.`) that adds a skeleton for the
  new step to a step file. It is written in plain cucumber-js style: change it to the `async ({ page, data }, ...)`
  form of the other steps. `npm run bdd:gen` is the real check: it fails on missing steps.
- **Format Document** (`Shift+Alt+F`) lines up the tables. Format on save is off for `.feature` files, so tables
  only move when you ask.

The extension does **not** run scenarios: that is Playwright's job.

## Running

The scenarios run through Playwright, not through cucumber-js: `bddgen` turns the features into Playwright tests in
`.features-gen/`, and Playwright runs those. Three ways:

### 1. Tasks (the npm scripts)

*Terminal → Run Task...* lists the `bdd:` scripts (`.vscode/tasks.json`): `bdd:test`, `bdd:test (grep)` (asks for a
scenario name or tag), `bdd:test:smoke`, `bdd:test:headed`, `bdd:open` (UI mode), `bdd:codegen` (Pick locator in
Edge, for a URL you type), `bdd:typecheck`, `bdd:format`,
`bdd:steps:list`, the reports, and `npm install`. `Ctrl+Shift+B` → *Run Test Task* runs `bdd:test`.

Or the integrated terminal (`` Ctrl+` ``), in the repository root: `npm run bdd:test -- --grep "@smoke"`. Settings
go in front, in PowerShell: `$env:TEST_ENV='kt-1'; npm run bdd:test`.

### 2. The Testing view (Playwright extension)

1. Run the task **`bdd:gen`** first, and again after changing a `.feature` file. The extension runs Playwright
   only; it does not run `bddgen`.
2. Open the Testing view (the flask icon). It lists the two configurations, `playwright.config.ts` (the scenarios)
   and `playwright.unit.config.ts` (unit tests): pick them in the Playwright panel at the bottom of the view.
3. Click ▶ next to a feature or a scenario; the bug icon next to it debugs it.
4. **Show browser** in the Playwright panel keeps the browser open; **Pick locator** gives you a selector for an
   element of the page ([locator-guide.md](locator-guide.md)). **Pick locator needs a browser that is already open:**
   check **Show browser**, run any scenario (it runs in Edge, `BROWSER_CHANNEL=msedge`, and stays open), then click
   **Pick locator**. Clicked with no browser open, the extension starts Playwright's own Chromium, whatever the
   configuration says, and fails with `Executable doesn't exist at ...ms-playwrightchromium-...chrome.exe` where it
   is not installed. Without a scenario: the task **`bdd:codegen`** (`npm run bdd:codegen -- <url>`) opens
   the page in Edge with the Inspector, whose **Pick locator** works the same.

**One environment at a time.** The Testing view runs one Playwright process, and its settings (URLs, timeouts) are
read once, so every test of a run uses the same environment: `dev-z` by default. To run against kt-1, put
`TEST_ENV=kt-1` in `env/local.env` (git-ignored) and press the Testing view's refresh button; remove the line to go
back. To compare both, run them one after the other.

### 3. UI mode

The task `bdd:open` (`npm run bdd:open`): Playwright's own window, with a timeline, watch mode and the trace.

## Debugging a scenario

Breakpoints go in the **step definitions** (`src/steps/**/*.ts`, Ctrl+click from the step), page objects and API
clients. You can't put one on a line of a `.feature` file.

1. Set a breakpoint (click left of the line number).
2. *Run and Debug* view (`Ctrl+Shift+D`) → choose **Debug scenarios (grep)** → `F5`.
3. Type the scenario name or a tag (for example `Add an item through the form`, or `@smoke`).

The configuration (`.vscode/launch.json`) runs `bdd:gen` first, then Playwright with `--workers=1 --headed
--timeout=0`: one scenario at a time, the browser visible, and no timeout while you wait at a breakpoint. The
Variables view shows `data`, the page objects and the API responses; the Debug Console evaluates expressions, also
`await page.locator('...').count()`.

| Configuration | Use it for |
|---|---|
| **Debug scenarios (grep)** | breakpoints in your code |
| **Debug scenarios with the Playwright Inspector (grep)** | the same, plus `PWDEBUG=1`: the Inspector pauses before each browser action |
| **Debug unit tests** | the framework's own unit tests (`playwright.unit.config.ts`) |

Other ways: the bug icon in the Testing view, or a **JavaScript Debug Terminal** (*Terminal → New Terminal* drop-down)
where any `npm run bdd:...` command stops at your breakpoints. `await page.pause()` in a step pauses there.

## Formatting

On save, already set up: Prettier for code and JSON, nothing for Markdown, `.feature` and `.env`. The layout, every
setting and the troubleshooting are in [code-formatting.md](code-formatting.md). `Shift+Alt+F` formats the open file
by hand; `npm run bdd:format` formats them all.

## TypeScript

The project uses **TypeScript 7** (the native compiler) for `npm run bdd:typecheck`. TypeScript 7 does not ship
the `tsserver` that VS Code's built-in TypeScript support uses, so the editor runs VS Code's own bundled
TypeScript. That is fine for editing: the language is the same. Two choices:

- Leave it: errors, completion and refactoring work as they are. Run the task **`bdd:typecheck`** before a pull
  request; its errors land in the Problems view (`Ctrl+Shift+M`).
- Install **TypeScript (Native Preview)** (`TypeScriptTeam.native-preview`) and switch it on as its page explains,
  so the editor checks with TypeScript 7 as well.

Don't set `typescript.tsdk` to `node_modules/typescript/lib`: in TypeScript 7 that folder has no `tsserver.js`, and
VS Code would warn that it can't use it.

## Reports

Right-click `reports/extent/index.html` or `reports/run-summary.html` →
*Reveal in File Explorer* and open it in a browser, or *Show Preview* with Live Preview. The tasks `bdd:report:html`
and `bdd:allure:serve` open the Playwright and Allure reports. See [reporting.md](reporting.md).

## The settings, file by file

All in `tests/module-tests/.vscode/`, shared through git:

| File | Holds |
|---|---|
| `extensions.json` | the recommended extensions, and the ones not to use with this folder |
| `settings.json` | the Cucumber extension's paths, Prettier on save, `.features-gen/` hidden from the explorer, `reports/` left out of search, TypeScript import style (single quotes, no file extension) |
| `tasks.json` | the `bdd:` npm scripts and `npm install` as tasks, run in the repository root |
| `launch.json` | the debug configurations above |

Personal settings (theme, font) belong in your **User** settings (`Ctrl+,` → *User*), not in these files; a
different `TEST_ENV` goes in `env/local.env`.

## If something does not work

| Symptom | Fix |
|---|---|
| No recommended extensions offered, Cucumber does not find steps, no format on save | the open folder is the repository root: open `tests/module-tests/` |
| Steps are reported twice, or completions appear twice in `.feature` files | two Gherkin extensions: disable `alexkrechik.cucumberautocomplete` |
| A step is underlined as undefined, but `npm run bdd:gen` passes | reload the window (`Ctrl+Shift+P` → *Developer: Reload Window*); check the step file is under `src/steps/` and defines the step as `Given('...')`/`When`/`Then` |
| Testing view is empty, or shows old scenarios | run the task `bdd:gen`, then the refresh button of the Testing view |
| "Run feature" from a Cucumber runner extension fails with undefined steps | that is cucumber-js; run through Playwright (tasks, Testing view or `F5`) |
| Breakpoints are not hit (grey circle) | start with `F5` or a JavaScript Debug Terminal; a plain terminal does not attach the debugger. Run `bdd:gen` after changing features |
| The scenario stops with a timeout while at a breakpoint | debug with the configurations above (`--timeout=0`) |
| `Cannot find module '@playwright/test'` | run the task `npm install` (or `npm install` in the repository root) |
| `npm install` fails in `node_modules\cypress`: *The Cypress App could not be downloaded … unable to get local issuer certificate* | the application's Cypress downloads its app from the internet, which the company network blocks. The task `npm install` skips that download (`CYPRESS_INSTALL_BINARY=0`); in a terminal: `$env:CYPRESS_INSTALL_BINARY='0'; npm.cmd install`. Don't switch off certificate checks |
| `npm.ps1 cannot be loaded because running scripts is disabled on this system` in the terminal | PowerShell's execution policy (the tasks use `cmd.exe` and are not affected). Type `npm.cmd` instead of `npm`, switch the terminal to *Command Prompt* (`˅` next to `+`), or, if you are allowed to, `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `Executable doesn't exist` at `...\ms-playwright\chromium-...` after **Pick locator** or **Record new** | no browser was open, so the extension started Playwright's own Chromium (it ignores the configuration's Edge). Check **Show browser**, run a scenario first (it opens Edge and stays open), then pick; or run the task `bdd:codegen` (`npm run bdd:codegen -- <url>`) |
| `Executable doesn't exist` at `...\ms-playwright\chromium-...` when a scenario runs | `BROWSER_CHANNEL` is empty, so Playwright's own Chromium is used: set `BROWSER_CHANNEL=msedge` (the `env/common.env` default) to use the installed Edge, or run `npx playwright install chromium` in the repository root |
| `Executable doesn't exist` at `...\ms-playwright\ffmpeg-...\ffmpeg-win64.exe` | video recording needs Playwright's ffmpeg, which `npx playwright install chromium` downloads: keep `VIDEO=off` (the `env/dev-z.env` default), or run that |
| `Chromium distribution 'msedge' is not found` | the machine has no Edge (Mac, Linux): put `BROWSER_CHANNEL=` in `env/local.env` and run `npx playwright install chromium` in the repository root |
| VS Code warns about `typescript.tsdk` | remove it from your settings (see [TypeScript](#typescript)) |
