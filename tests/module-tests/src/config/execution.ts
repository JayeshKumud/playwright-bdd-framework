import * as fs from 'fs';
import * as path from 'path';
import { Project } from '@playwright/test';
import { env } from './env';

/**
 * How scenarios run side by side.
 *
 * 1. Feature mode (SUITES empty): `@Parallel` runs side by side; `@Sequential:<group>` one at a time within its group;
 *    `@Sequential` alone, after everything else; untagged follows EXECUTION_MODE. `@Sequential` wins, then groups.
 * 2. Suite mode (SUITES set): each suite runs at the same time on SUITE_WORKERS workers; tags are ignored.
 *
 * `--grep` works in both (folded into the @Sequential teardown project's filter); file filters do not narrow it.
 */

/** Every project's browser (BROWSER_CHANNEL). */
const browser = { browserName: 'chromium' as const, ...(env.browserChannel && { channel: env.browserChannel }) };

/** The features folder, for finding sequential groups. */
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
        // the parallel workers, plus one per group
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
        // a scenario runs only in its first suite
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

/** A CLI option's value (`--grep x`, `--grep=x`, `-g x`), if given. */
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
