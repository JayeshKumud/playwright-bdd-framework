import * as fs from 'fs';
import * as path from 'path';
import { env } from '../config/env';

/**
 * Log lines, the same as agentic-qa-java's SLF4J (`@Slf4j`, `log.info(...)`): one logger per class or file, `{}`
 * placeholders filled in order, an Error as the last argument printed with its stack.
 *
 *   const log = Logger.of(__filename);          // in CustomersApi.ts: the logger "CustomersApi"
 *   log.info('Created customer {} ({})', customer.id, customer.name);
 *   log.error('Could not delete customer {}', id, error);
 *
 * `Logger.of(__filename)` is the line Lombok's `@Slf4j` writes for a Java class: the logger is named after the file,
 * so the name is never mistyped and follows a rename. A name of your own still works (`Logger.of('Scenario')`).
 *
 * A line looks like `19:42:07.318 [worker-2] INFO  CustomersApi - Created customer 17 (Ada Lovelace 3f9c2a1b)`;
 * the worker tells parallel scenarios apart. Every line goes to
 * - reports/logs/run.log (all workers, the same as agentic-qa-java's target/logs/run.log),
 * - the report of the scenario that is running, as its "log" attachment (Allure, HTML, Extent),
 * - the console, unless LOG_TO_CONSOLE=false.
 * Lines below LOG_LEVEL (debug, info, warn, error; info by default) are dropped. How to use it: docs/logging.md.
 */
export class Logger {
    private constructor(private readonly name: string) {}

    /**
     * The logger of a file, a class or a name:
     * - `Logger.of(__filename)`: named after the file, without folder and extension (`.../api/ApiLog.ts` -> `ApiLog`,
     *   `request.steps.ts` -> `request.steps`); the usual way,
     * - `Logger.of(CustomersApi)`: named after the class,
     * - `Logger.of('Scenario')`: a name of your own, for a logger that is not about one file.
     */
    static of(owner: string | { name: string }): Logger {
        if (typeof owner !== 'string') return new Logger(owner.name);
        return new Logger(/[\\/]/.test(owner) ? path.basename(owner).replace(/\.[cm]?[jt]sx?$/, '') : owner);
    }

    debug(message: string, ...args: unknown[]): void {
        write('debug', this.name, message, args);
    }

    info(message: string, ...args: unknown[]): void {
        write('info', this.name, message, args);
    }

    warn(message: string, ...args: unknown[]): void {
        write('warn', this.name, message, args);
    }

    error(message: string, ...args: unknown[]): void {
        write('error', this.name, message, args);
    }
}

type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 };

/** Where run.log is written; Playwright starts workers in tests/module-tests/, the same folder as the config. */
export const RUN_LOG = path.join(__dirname, '..', '..', 'reports', 'logs', 'run.log');

/** The lines of the scenario running in this worker process (one at a time), for its report. */
let scenarioLines: string[] | undefined;

/** Starts collecting the lines of a scenario (the scenarioLog fixture, before the scenario). */
export function startScenarioLog(title: string): void {
    scenarioLines = [];
    write('info', 'Scenario', 'Started: {}', [title]);
}

/** Stops collecting and returns the scenario's lines (the scenarioLog fixture, after the scenario). */
export function endScenarioLog(title: string, status: string): string[] {
    write(status === 'passed' || status === 'skipped' ? 'info' : 'error', 'Scenario', '{}: {}', [
        status.toUpperCase(),
        title,
    ]);
    const lines = scenarioLines ?? [];
    scenarioLines = undefined;
    return lines;
}

function write(level: Level, name: string, message: string, args: unknown[]): void {
    if (ORDER[level] < ORDER[env.logLevel]) return;
    const error = args.length && args[args.length - 1] instanceof Error ? (args.pop() as Error) : undefined;
    let i = 0;
    let text = message.replace(/\{\}/g, () => (i < args.length ? show(args[i++]) : '{}'));
    if (i < args.length) text += ` ${args.slice(i).map(show).join(' ')}`;
    if (error) text += `\n${error.stack ?? error.message}`;
    const line = `${time()} [${worker()}] ${level.toUpperCase().padEnd(5)} ${name} - ${text}`;
    scenarioLines?.push(line);
    toFile(line);
    if (env.logToConsole) (level === 'error' || level === 'warn' ? console.error : console.log)(line);
}

function show(value: unknown): string {
    if (typeof value === 'string') return value;
    if (value instanceof Error) return value.message;
    try {
        return JSON.stringify(value) ?? String(value);
    } catch {
        return String(value);
    }
}

function time(): string {
    const d = new Date();
    const two = (n: number) => String(n).padStart(2, '0');
    return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

function worker(): string {
    const index = process.env.TEST_WORKER_INDEX;
    return index === undefined ? 'main' : `worker-${index}`;
}

let logDirReady = false;

function toFile(line: string): void {
    try {
        if (!logDirReady) {
            fs.mkdirSync(path.dirname(RUN_LOG), { recursive: true });
            logDirReady = true;
        }
        fs.appendFileSync(RUN_LOG, `${line}\n`);
    } catch {
        // a log line must never fail a scenario
    }
}
