import * as fs from 'fs';
import * as path from 'path';
import { Project } from '@playwright/test';
import { env } from './env';

/**
 * How scenarios run side by side, the same as agentic-qa-java's TestRunner. Two ways, chosen by the SUITES setting:
 *
 * 1. Feature mode (SUITES empty, the default for local runs). A feature (or a scenario) tagged
 *    - `@Parallel` runs its scenarios side by side, on WORKERS workers;
 *    - `@Sequential:<group>` (for example `@Sequential:Orders`) runs its scenarios one at a time with the other
 *      scenarios of that group, while other groups and the parallel scenarios run at the same time: for scenarios
 *      that share state with each other (one user, one shared record) but not with everything else;
 *    - `@Sequential` runs its scenarios alone, one after the other, after every other scenario has finished (even
 *      when some of them failed): for scenarios that must not run next to anything;
 *    - none of them uses EXECUTION_MODE (`sequential` by default, or `parallel`).
 *    When several apply: `@Sequential` wins, then `@Sequential:<group>`, then `@Parallel`. A scenario in two groups
 *    runs in the first group (by name).
 *
 * 2. Suite mode (SUITES set, for pipelines): `SUITES=@CustomerSuite,@PriceSuite` runs only the scenarios of those
 *    suites, every suite at the same time, each on SUITE_WORKERS workers (1 by default: one scenario at a time per
 *    suite). The suite wins over @Parallel / @Sequential, which are then not used. A scenario in two suites runs in
 *    the first one only.
 *
 * Playwright test filters (`--grep`, `--grep-invert`) work in both. In feature mode the strict @Sequential scenarios
 * run as the teardown project of the others (that is what makes them run after them, whatever their result);
 * Playwright does not apply CLI filters to a teardown project, so they are folded into its own filter here. A file
 * filter (`npx playwright test some.feature.spec.js`) does not narrow them: filter by tag or name.
 */

/** The browser of every project: Playwright's Chromium, or the installed Edge / Chrome (BROWSER_CHANNEL). */
const browser = { browserName: 'chromium' as const, ...(env.browserChannel && { channel: env.browserChannel }) };

/** Where the features are, to find the sequential groups their tags name. */
const FEATURES = path.join(__dirname, '..', '..', 'features');

const SEQUENTIAL = '@Sequential(?![:\\w-])';
const ANY_GROUP = '@Sequential:[\\w-]+';
const group = (name: string) => `@Sequential:${escape(name)}(?![\\w-])`;
const has = (pattern: string) => `(?=.*${pattern})`;
const hasNot = (pattern: string) => `(?!.*${pattern})`;
const tag = (name: string) => `${escape(name)}(?![\\w-])`;

export interface Execution {
    projects: Project[];
    workers: number;
    description: string;
}

/** The projects for playwright.config.ts, and the number of workers they need. */
export function executionProjects(): Execution {
    return env.suites.length ? suiteProjects(env.suites) : featureModeProjects(sequentialGroups());
}

function featureModeProjects(groups: string[]): Execution {
    const parallelByDefault = env.executionMode === 'parallel';
    const parallel = new RegExp(
        `^${hasNot(SEQUENTIAL)}${hasNot(ANY_GROUP)}${parallelByDefault ? '' : has(tag('@Parallel'))}`,
    );
    const groupProjects = groups.map((name, i): Project => ({
        name: `sequential:${name}`,
        grep: new RegExp(
            `^${hasNot(SEQUENTIAL)}${has(group(name))}${groups
                .slice(0, i)
                .map((g) => hasNot(group(g)))
                .join('')}`,
        ),
        fullyParallel: false,
        workers: 1,
        teardown: 'sequential',
        use: browser,
    }));
    const strict = `^(?:${has(SEQUENTIAL)}|${parallelByDefault ? '(?!)' : `${hasNot(tag('@Parallel'))}${hasNot(ANY_GROUP)}`})`;
    const cliGrep = cliOption('--grep', '-g');
    const cliGrepInvert = cliOption('--grep-invert', '-gv');
    const sequentialFilter = new RegExp(
        `(?=${strict})` + (cliGrep ? `(?=.*(?:${cliGrep}))` : '') + (cliGrepInvert ? `(?!.*(?:${cliGrepInvert}))` : ''),
    );
    return {
        // the parallel workers, plus one per group so the groups never wait for a free worker
        workers: env.workers + groups.length,
        description:
            `feature mode: @Parallel on ${env.workers} workers` +
            (groups.length
                ? `, groups ${groups.map((g) => `@Sequential:${g}`).join(', ')} beside them one at a time`
                : '') +
            `, then @Sequential alone; untagged: ${env.executionMode}`,
        projects: [
            {
                name: 'parallel',
                grep: parallel,
                fullyParallel: true,
                workers: env.workers,
                teardown: 'sequential',
                use: browser,
            },
            ...groupProjects,
            { name: 'sequential', grep: sequentialFilter, fullyParallel: false, workers: 1, use: browser },
        ],
    };
}

function suiteProjects(suites: string[]): Execution {
    const projects = suites.map((suite, i): Project => ({
        name: suite.replace(/^@/, ''),
        // the first suite a scenario is in wins, so no scenario runs twice
        grep: new RegExp(
            `^${has(tag(suite))}${suites
                .slice(0, i)
                .map((s) => hasNot(tag(s)))
                .join('')}`,
        ),
        fullyParallel: env.suiteWorkers > 1,
        workers: env.suiteWorkers,
        use: browser,
    }));
    return {
        projects,
        workers: suites.length * env.suiteWorkers,
        description: `suite mode: ${suites.join(', ')} at the same time, ${env.suiteWorkers} worker(s) each`,
    };
}

/** The group names of the `@Sequential:<group>` tags in the feature files, sorted. */
function sequentialGroups(): string[] {
    const found = new Set<string>();
    const walk = (dir: string) => {
        if (!fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.feature')) {
                for (const match of fs.readFileSync(full, 'utf8').matchAll(/@Sequential:([\w-]+)/g))
                    found.add(match[1]);
            }
        }
    };
    walk(FEATURES);
    return [...found].sort();
}

/** The value of a Playwright CLI option of this run (`--grep x`, `--grep=x`, `-g x`), if given. */
function cliOption(...names: string[]): string | undefined {
    const argv = process.argv;
    for (let i = 0; i < argv.length; i++) {
        for (const name of names) {
            if (argv[i] === name) return argv[i + 1];
            if (argv[i].startsWith(`${name}=`)) return argv[i].slice(name.length + 1);
        }
    }
    return undefined;
}

function escape(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
