# Code formatting

The code is formatted automatically by **[Prettier](https://prettier.io)**, with a layout close to
agentic-qa-java's (IntelliJ's Java defaults): 4 spaces of indentation and lines up to 120 characters. Everyone gets
the same layout whatever IDE they use, because the settings are files in `tests/module-tests/`, not IDE settings.

## What you need

| Where you work | Install | Notes |
|---|---|---|
| **Command line** | nothing extra: `npm install` in the repository root | Prettier is a dev dependency of the root `package.json` |
| **IntelliJ IDEA Ultimate / WebStorm** | nothing extra: the **Prettier** and **EditorConfig** plugins are bundled | check that both are enabled in *Settings → Plugins*; switch on "Run on save" once (below) |
| **IntelliJ IDEA Community** | — | no JavaScript/TypeScript support, so no Prettier integration; use `npm run bdd:format` (see [intellij-setup.md](intellij-setup.md#the-ide-edition)) |
| **VS Code** | the **Prettier - Code formatter** (`esbenp.prettier-vscode`) and **EditorConfig for VS Code** (`EditorConfig.EditorConfig`) extensions | VS Code offers both when you open `tests/module-tests/` (`.vscode/extensions.json`); format on save is already switched on |

Prettier itself always comes from the root `node_modules`, so the IDE and the command line use the same version.

## The layout

| Files | Indentation | Line length | Formatted by |
|---|---|---|---|
| `.ts`, `.js` | 4 spaces | 120 | Prettier |
| `.json` (locator files, request templates, configs) | 2 spaces | 120 | Prettier |
| `.yml`, `.yaml` | 2 spaces | 120 | Prettier |
| `.feature` | 2 spaces | — | not formatted; the IDE indents as you type (EditorConfig) |
| `.md` (docs) | 2 spaces | — | not formatted, so hand-made tables and line breaks stay as they are |
| `healing/fingerprints.json` | 2 spaces | — | not formatted: the framework writes it ([healing.md](healing.md)) |

Besides the indentation, Prettier keeps the style the code already had: single quotes, semicolons, trailing commas
where TypeScript allows them, brackets on the same line, and `(x) => ...` with brackets.

## The settings, file by file

All in `tests/module-tests/`, so they travel with the folder when it is copied into an application repository, and
they only apply to the framework's files, not to the application's.

### `.prettierrc.json`: how Prettier formats

| Setting | Value | Meaning |
|---|---|---|
| `printWidth` | `120` | wrap lines longer than 120 characters (the Java code's line length) |
| `tabWidth` | `4` | 4 spaces per indentation level, like Java |
| `useTabs` | `false` | spaces, never tabs |
| `semi` | `true` | semicolons at the end of statements |
| `singleQuote` | `true` | `'text'`, not `"text"` |
| `trailingComma` | `all` | a comma after the last item of multi-line lists, objects and arguments, so adding an item changes one line |
| `bracketSpacing` | `true` | `{ name }`, not `{name}` |
| `arrowParens` | `always` | `(page) => ...`, not `page => ...` |
| `endOfLine` | `auto` | keep each file's line endings (Git on Windows checks files out with CRLF) |
| `overrides` | JSON, YAML: `tabWidth: 2` | 2 spaces in data files, like Java's locator files |

### `.prettierignore`: what Prettier leaves alone

| Entry | Why |
|---|---|
| `node_modules/`, `/.features-gen/`, `/reports/`, `package-lock.json` | generated, never edited |
| `/healing/` | the self-healing baseline, written by the framework in its own format; formatting it would make every run show a diff |
| `*.md` | the docs keep their hand-made tables and line breaks |

The leading `/` matters: `/healing/` is only the top-level `healing/` folder. Without it, `src/healing/` (the
healing engine) would be skipped too.

### `.editorconfig`: indentation while you type

Read by IntelliJ itself and by VS Code with the EditorConfig extension, for every file type, also those Prettier does
not format (`.feature`):

| Section | Settings |
|---|---|
| `[*]` | UTF-8, spaces, `indent_size = 4`, a newline at the end of the file, no trailing spaces, `max_line_length = 120` |
| `[*.{json,yml,yaml,feature}]` | `indent_size = 2` |
| `[*.md]` | `indent_size = 2`, trailing spaces kept (two trailing spaces are a line break in Markdown), no line length |

Prettier also reads `.editorconfig`, but `.prettierrc.json` wins where both set something.

### `.vscode/settings.json` and `.vscode/extensions.json`: VS Code

| Setting | Value | Meaning |
|---|---|---|
| `editor.formatOnSave` | `true` | format when a file is saved |
| `editor.formatOnPaste` | `true` | re-indent pasted code as soon as it is pasted |
| `editor.defaultFormatter` | `esbenp.prettier-vscode` | with Prettier |
| `[typescript]`, `[json]`, `[jsonc]` | `defaultFormatter: esbenp.prettier-vscode` | the same per language, so a formatter set for TypeScript in the User settings does not win |
| `prettier.requireConfig` | `true` | only where a `.prettierrc.json` exists, so other folders are never reformatted by accident |
| `[markdown]` | `formatOnSave: false` | docs are not formatted |
| `[feature]` | `formatOnSave: false`, `tabSize: 2` | Gherkin is not formatted, indented by 2 |

`extensions.json` recommends the Prettier and EditorConfig extensions, next to the Cucumber and Playwright ones.
The other VS Code files (tasks, debugging) are explained in [vscode-setup.md](vscode-setup.md).

These apply when `tests/module-tests/` is opened as the VS Code folder. If you open the repository root instead, copy the
settings into the root's `.vscode/settings.json`, or open `tests/module-tests/`.

### The root `package.json`: the commands

| Command | What it does |
|---|---|
| `npm run bdd:format` | formats every file of `tests/module-tests/` (`prettier --write tests/module-tests`, with its `.prettierignore`) |
| `npm run bdd:format:check` | lists the files that are not formatted and fails if there are any (`prettier --check tests/module-tests`), for a pipeline or before a pull request |

### `.gitignore`: IDE settings stay out of git

`.idea/` and `*.iml` are ignored (in the repository root and in `tests/module-tests/`): they hold personal IDE settings, such as
window layout, run configurations and history. This is why IntelliJ's "Run on save" is switched on per machine,
while the formatting rules themselves are shared through the files above.

## Setting up IntelliJ (once per machine)

1. Run `npm install` in the repository root.
2. **Settings → Languages & Frameworks → JavaScript → Prettier**: choose **Automatic Prettier configuration** and
   tick **Run on save**. IntelliJ finds `node_modules/prettier` (repository root) and `tests/module-tests/.prettierrc.json` by itself.
   Check that the **Run for files** pattern includes `ts`, `js` and `json`, for example
   `**/*.{js,ts,mjs,cjs,json}`.
3. **Settings → Editor → Code Style**: keep **Enable EditorConfig support** ticked (the default).
4. Optional, **Settings → Tools → Actions on Save**: tick **Optimize imports**. Leave **Reformat code** off:
   Prettier already formats, and IntelliJ's own formatter would undo parts of it.

Check it: add a few spaces in front of a line in a `.ts` file and save. The line moves back.

`Ctrl+Alt+Shift+P` (**Reformat with Prettier**) formats the open file by hand.

## Setting up VS Code

Open the `tests/module-tests/` folder and install the recommended extensions when VS Code offers them (or from the
Extensions view: `@recommended`). Nothing else: format on save is already on.

## Before a pull request

Run `npm run bdd:format:check`. If it lists files, run `npm run bdd:format` and commit the result. GitHub Actions runs the
same check on every push to `main` and every pull request ([`.github/workflows/checks.yml`](../../../.github/workflows/checks.yml)),
so unformatted code shows as a failed **Format check**.

## If something does not work

| Symptom | Cause and fix |
|---|---|
| Saving does not format in IntelliJ | "Run on save" is off, or the file type is not in "Run for files" (step 2). Or `npm install` was not run, so there is no `node_modules/prettier`. |
| IntelliJ formats with 2 spaces, then Prettier with 4 (or back and forth) | **Reformat code** is on in *Actions on Save*: switch it off (step 4). |
| VS Code does not format on save | The Prettier extension is missing or disabled, or the open folder is the repository root, not `tests/module-tests/`. |
| Pasted code keeps its indentation, even after saving | The file has a syntax error (a missing or extra `}`, a method pasted outside the class): Prettier changes nothing until it is fixed. *View → Output → Prettier* shows the line. |
| Saving formats only sometimes | `files.autoSave` is `afterDelay` in the User settings: VS Code does not format on an automatic save. Save with Ctrl+S, or set it to `onFocusChange`. |
| A file is never formatted | It is in `.prettierignore`. `npx prettier --file-info <file>`, run in `tests/module-tests/`, shows whether it is ignored. |
| `bdd:format:check` fails in a pipeline but not locally | Someone saved without format on save; run `npm run bdd:format` and commit. |
