# Setting up the framework in an existing application repository

Step by step: from an application repository with its own `package.json` (and maybe its own Playwright tests) to the
BDD framework running in `tests/module-tests/`, sharing that `package.json`. **Every step ends with a check**: do not
go on to the next step until the check passes.

The end result:

```
<app repo>/
├── package.json          the application's, plus the framework's devDependencies and bdd:* scripts (step 3, 4)
├── .npmrc                the application's (for example JFrog), used for every npm install
├── playwright.config.ts  the application's own Playwright tests, if it has some (told to skip ours in step 6)
└── tests/
    ├── ...               the application's existing tests, untouched
    └── module-tests/     this framework, copied as it is (step 1)
```

All commands are PowerShell. Run them in the **application repository root** unless a step says otherwise.

## 0. Before you start

```powershell
node -v                         # Node 20 or newer
npm config get registry         # the registry npm installs from (your JFrog URL, if the app uses JFrog)
git status                      # clean, so you can see exactly what the setup changes
git switch -c bdd-framework-setup
```

**Check:** `npm install` works in the application root as it is today. If it does not (401 / 404 / it goes to
npmjs.com), fix that first: `npm login --registry=<the JFrog URL of the root .npmrc>`, see
[running-tests.md](running-tests.md#installing-from-a-private-registry-jfrog).

## 1. Copy the framework folder

**With git:**

```powershell
git clone https://github.com/JayeshKumud/playwright-bdd-framework.git $env:TEMP\bdd-framework
Copy-Item -Recurse $env:TEMP\bdd-framework\tests\module-tests .\tests\module-tests
Remove-Item -Recurse -Force $env:TEMP\bdd-framework
```

**Or with the ZIP:** on the GitHub page, *Code → Download ZIP*, extract it, and copy its `tests\module-tests` folder
to `<app repo>\tests\module-tests`.

Copy the folder only: not the framework repository's root `package.json`, `package-lock.json` or `.github/`. The
`package.json` is merged by hand in steps 3 and 4.

**Check:**

```powershell
Test-Path tests\module-tests\playwright.config.ts     # True
Test-Path tests\module-tests\package.json             # False: the framework uses the root package.json
Test-Path tests\module-tests\node_modules             # False: nothing installed yet
```

## 2. Look at the application's package.json

Three things decide what you add in the next steps:

```powershell
npm pkg get type                                         # "module", "commonjs" or {}
npm ls @playwright/test typescript prettier @types/node dotenv --depth=0
```

Write down:

| What | Result | What it means |
|---|---|---|
| `type` | `"module"` | do step 5 |
| | `"commonjs"` or `{}` | skip step 5 |
| `@playwright/test` | a version | keep it; do not install another one in step 3 |
| | `(empty)` | install it in step 3 |
| `typescript`, `prettier`, `@types/node`, `dotenv` | a version / `(empty)` | the same: keep what is there, add what is missing |

## 3. Add the libraries

Install with npm instead of editing `devDependencies` by hand: npm takes them from your registry (JFrog), writes the
versions it found into `package.json` and updates `package-lock.json`.

The framework's own libraries, always:

```powershell
npm install -D playwright-bdd@^9.2.1 allure-playwright@^3.15.0 allure-commandline@^2.46.1
```

The ones step 2 showed as missing, only those:

```powershell
npm install -D @playwright/test@^1.65.1     # only if the app has no @playwright/test
npm install -D typescript@^7.0.2            # only if missing
npm install -D prettier@^3.10.1             # only if missing
npm install -D @types/node                  # only if missing
npm install -D dotenv@^18.0.10              # only if missing
```

**If npm reports `ERESOLVE` / a peer dependency conflict:** `playwright-bdd` does not support the application's
Playwright version. See which versions of it fit:

```powershell
npm ls @playwright/test --depth=0               # the app's Playwright
npm view playwright-bdd@9 peerDependencies      # what playwright-bdd 9 needs
npm view playwright-bdd versions                # all versions
```

Install the newest `playwright-bdd` whose `peerDependencies` accept the app's `@playwright/test`, for example
`npm install -D playwright-bdd@8`. Do not use `--force` or `--legacy-peer-deps`.

**Check:**

```powershell
npm ls playwright-bdd allure-playwright allure-commandline @playwright/test typescript prettier dotenv --depth=0
```

Every line has a version; none says `missing`, `invalid` or `UNMET`.

## 4. Add the bdd: scripts

Open the root `package.json` and paste these lines **inside** the existing `"scripts": { ... }`, after the
application's last script. Put a comma after the script that was last before.

```json
    "bdd:clean": "node tests/module-tests/scripts/clean.cjs",
    "bdd:gen": "bddgen -c tests/module-tests/playwright.config.ts",
    "bdd:test": "npm run bdd:clean && bddgen -c tests/module-tests/playwright.config.ts && playwright test -c tests/module-tests/playwright.config.ts",
    "bdd:test:ui": "npm run bdd:test -- --grep @ui",
    "bdd:test:api": "npm run bdd:test -- --grep @api",
    "bdd:test:e2e": "npm run bdd:test -- --grep @e2e",
    "bdd:test:smoke": "npm run bdd:test -- --grep @smoke",
    "bdd:test:windows": "npm run bdd:test -- --grep @windows",
    "bdd:test:headed": "npm run bdd:test -- --headed --workers=1",
    "bdd:test:healing": "npm run bdd:test -- --grep @healing",
    "bdd:healing:accept": "node tests/module-tests/scripts/accept-fingerprints.cjs",
    "bdd:test:unit": "playwright test -c tests/module-tests/playwright.unit.config.ts",
    "bdd:open": "npm run bdd:clean && bddgen -c tests/module-tests/playwright.config.ts && playwright test -c tests/module-tests/playwright.config.ts --ui",
    "bdd:codegen": "playwright codegen --channel msedge",
    "bdd:steps:list": "bddgen export -c tests/module-tests/playwright.config.ts",
    "bdd:typecheck": "tsc --noEmit -p tests/module-tests",
    "bdd:allure:generate": "allure generate tests/module-tests/reports/allure-results -o tests/module-tests/reports/allure --clean",
    "bdd:allure:open": "allure open tests/module-tests/reports/allure",
    "bdd:allure:serve": "allure serve tests/module-tests/reports/allure-results",
    "bdd:report:html": "playwright show-report tests/module-tests/reports/html",
    "bdd:format": "prettier --write tests/module-tests --ignore-path tests/module-tests/.prettierignore --ignore-path .gitignore",
    "bdd:format:check": "prettier --check tests/module-tests --ignore-path tests/module-tests/.prettierignore --ignore-path .gitignore"
```

The names all start with `bdd:`, so they never replace one of the application's scripts. The application's own
`test`, `format`, ... stay as they are.

**Check:**

```powershell
npm pkg get scripts.bdd:test        # prints the bdd:test command (not {})
npm run                             # lists the application's scripts and the bdd: ones
```

If `npm` says `JSON.parse` / `Unexpected token`: a comma is missing or one too many around the pasted lines.

## 5. Only if `type` is "module"

The framework is CommonJS. In an application whose `package.json` says `"type": "module"`, give the framework folder
its own small `package.json`. Create `tests/module-tests/package.json` with exactly this content:

```json
{
  "type": "commonjs"
}
```

It only sets the module type; the libraries and scripts stay in the root `package.json`. Run the `npm run bdd:...`
commands from the root (npm would take this small file as the project inside `tests/module-tests/`).

**Check:** `npm run bdd:test:unit` in step 8 does not fail with `__dirname is not defined` or
`require is not defined in ES module scope`.

## 6. Keep the application's tools away from the framework

The application's own Playwright, TypeScript and ESLint settings may pick up the framework's files. Check each:

**The application's `playwright.config.ts`** (if it has one). Its `testDir` often covers `tests/`, and then the
application's `npx playwright test` would also run the framework's generated tests and unit tests. Add to its
`defineConfig({ ... })`:

```ts
    testIgnore: ['**/module-tests/**'],
```

If it already has a `testIgnore`, add `'**/module-tests/**'` to its list.

**The application's root `tsconfig.json`** (if its `include` covers `tests/` or `**/*`): add the folder to its
`exclude`, as the framework has its own `tests/module-tests/tsconfig.json`:

```json
  "exclude": ["node_modules", "tests/module-tests"]
```

**ESLint** (if the application uses it): add `tests/module-tests/` to its ignores (`ignores` in `eslint.config.*`,
or `.eslintignore`).

**Check:**

```powershell
npx playwright test --list | Select-String module-tests     # nothing: the app's own tests do not include ours
git status --short                                           # no node_modules, reports or .features-gen listed
```

The framework's `tests/module-tests/.gitignore` already keeps its `reports/` and `.features-gen/` out of git.

## 7. Point the settings at your application

The settings are in `tests/module-tests/env/common.env` (shared by every environment), `env/dev-z.env` / `env/kt-1.env`
(what differs per environment), all committed, and `tests/module-tests/env/local.env` (yours, not committed).

First the module URLs ([running-tests.md](running-tests.md#module-urls)):

- `env/common.env`: `BE_MODULE01`, `BE_MODULE02`, the back ends every environment has, each module's part of its
  host name (like `app.xhau`), used in kt-1.
- `env/dev-z.env`: `BASE_DOMAIN` is `.apps.dev.aviation`; its front ends `FE_MODULE01=` and `FE_MODULE02=` (empty:
  their URL is the namespace's), `BASE_MODULE=FE_MODULE01`; empty `BASE_URL=` (it points at the sample app) so
  BASE_MODULE's URL is the base URL.
- `env/kt-1.env`: `BASE_DOMAIN`, with its leading dot (`.app.kt-1.xx`); its front end `FE_MODULE`, `BASE_MODULE=FE_MODULE`.

In dev-z every module is your namespace, `https://<NAMESPACE><BASE_DOMAIN>`:

```powershell
$env:NAMESPACE="frondend-pr-component"; npm.cmd run bdd:test       # dev-z, the default
$env:TEST_ENV='kt-1'; npm.cmd run bdd:test                          # kt-1
```

Create `tests/module-tests/env/local.env` for your own settings:

```properties
# My own settings, not committed. Any key of env/common.env or env/dev-z.env can be set here.
HEADLESS=false
```

Put user names and passwords only in `local.env`, never in `dev-z.env`.

**Check:**

```powershell
git check-ignore tests/module-tests/env/local.env     # prints the path: git ignores the file
```

## 8. Check that everything works, without the application

These need neither the application nor a browser window. Run them in order:

```powershell
npm run bdd:typecheck          # TypeScript: no output means no errors
npm run bdd:format:check       # "All matched files use Prettier code style!"
npm run bdd:test:unit          # "22 passed": the framework's own unit tests
npm run bdd:gen                # generates the tests from the features; fails on a step with no definition
npm run bdd:steps:list         # lists every step definition
```

Then a first scenario run, in the Microsoft Edge installed on the machine (`BROWSER_CHANNEL=msedge`, the default
in `env/common.env`): nothing to download:

```powershell
npm run bdd:test -- --grep "zone id"        # "3 passed": scenarios that need no application
```

And from inside the framework folder:

```powershell
cd tests\module-tests
npx playwright test --list                  # every scenario, with its project ([parallel], [sequential])
cd ..\..
```

**Check:** all of the above pass, and the reports are in `tests/module-tests/reports/`
(`tests/module-tests/reports/run-summary.html`), not in the root.

Only a machine without Edge (`BROWSER_CHANNEL=` in `env/local.env`) or a run with video needs Playwright's own
Chromium and ffmpeg: `npx playwright install chromium` in the repository root. On a blocked network, ask your JFrog
admin for a remote repository for the Playwright browsers and set `$env:PLAYWRIGHT_DOWNLOAD_HOST='<its URL>'` first.

## 9. The example scenarios

The other example features (`features/ui`, `api`, `e2e`) test the framework's sample application on
`http://127.0.0.1:8000`, and `features/windows` a specific real application. Against your application they fail with
`ECONNREFUSED` or missing elements: that is expected, not a setup problem.

When your own first scenario runs (step 10), delete the examples you do not need: their `.feature` files, and the
steps and page objects only they use. `npm run bdd:gen` tells you if a remaining feature still needs a deleted step.

## 10. Your first scenario

Follow [getting-started.md](getting-started.md), from "Design the test" on: a feature in `features/`, its steps in
`src/steps/`, a page object with its locators in `src/pages/`. Then:

```powershell
npm run bdd:test -- --grep "<your scenario name>"
npm run bdd:open                  # or pick and watch it in Playwright's UI mode
```

## 11. Commit

```powershell
git status --short          # package.json, package-lock.json, tests/module-tests/, and the files of step 5 / 6
git add package.json package-lock.json tests/module-tests
git commit -m "Add the BDD test framework in tests/module-tests"
```

Do not commit `tests/module-tests/env/local.env` (git ignores it), `node_modules/` or `tests/module-tests/reports/`.

## If something goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `npm install` gives `E401` / `E404`, or `npm login` opens npmjs.com | npm does not use or is not logged in to JFrog | `npm config get registry`, then `npm login --registry=<JFrog URL>` ([running-tests.md](running-tests.md#installing-from-a-private-registry-jfrog)) |
| `ERESOLVE unable to resolve dependency tree` | `playwright-bdd` does not fit the app's Playwright | step 3: pick a matching `playwright-bdd` version |
| `Cannot find module 'playwright-bdd'` (or `dotenv`, `allure-playwright`) | not installed in the root | step 3, in the root, then the step 3 check |
| `Missing script: "bdd:test"` | the scripts are not in the root `package.json`, or npm found another `package.json` first | step 4; run from the root |
| `__dirname is not defined` / `require is not defined in ES module scope` | the root `package.json` has `"type": "module"` | step 5 |
| The application's `npx playwright test` runs `.feature.spec.js` or `Healer.test.ts` files | its config collects `tests/module-tests` | step 6, `testIgnore` |
| The application's `tsc` or ESLint reports errors in `tests/module-tests` | its settings include the folder | step 6, `exclude` / ignores |
| `bddgen` fails with "Missing step definitions" | a feature line has no step | write the step, or check the text against `npm run bdd:steps:list` |
| `No URL for "app": set ... in the env files` | the URL pieces are not set, nor `BASE_URL` | step 7 |
| `ECONNREFUSED` / `net::ERR_CONNECTION_REFUSED` | `BASE_URL` is not reachable (or it is the sample app's address) | step 7; step 9 |
| `bdd:format:check` lists files (for example `src/config/execution.ts`) right after the copy | the application has another Prettier version, which lays out some lines differently | `npm run bdd:format` once, then commit the result |
| `bdd:format:check` says "No files matching the pattern" for `.gitignore` | the application root has no `.gitignore` | remove `--ignore-path .gitignore` from the two `bdd:format` scripts |

## Checklist

- [ ] 0. `npm install` works in the root as it is
- [ ] 1. `tests/module-tests/` copied, without a `package.json` or `node_modules`
- [ ] 2. `type` and the existing libraries written down
- [ ] 3. libraries installed; `npm ls ...` shows no `missing`
- [ ] 4. `bdd:` scripts in the root `package.json`; `npm run` lists them
- [ ] 5. only for `"type": "module"`: `tests/module-tests/package.json` with `"type": "commonjs"`
- [ ] 6. the app's Playwright, TypeScript and ESLint skip `tests/module-tests`
- [ ] 7. the front ends (`FE_...`, `BASE_MODULE`), `NAMESPACE` / `BASE_DOMAIN` per environment, the back ends (`BE_...`) in `env/common.env`; `env/local.env` ignored by git
- [ ] 8. typecheck, format check, unit tests, generation and the "zone id" scenarios pass
- [ ] 9. example features understood (kept for now, or deleted)
- [ ] 10. your first scenario runs
- [ ] 11. committed on a branch
