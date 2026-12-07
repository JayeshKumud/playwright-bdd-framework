import * as fs from 'fs';
import * as path from 'path';
import { env } from '../config/env';

/**
 * Loggers: `{}` placeholders filled in order; a last Error argument prints its stack. Lines go to
 * reports/logs/run.log, the running scenario's report and the console (unless LOG_TO_CONSOLE=false), from LOG_LEVEL up.
 *
 *   const log = Logger.of(__filename);
 *   log.info('Created {} ({})', item.id, item.name);
 */
export class Logger {
    private constructor(private readonly name: string) {}

    /** A logger named after a file (`__filename`, the usual way), a class, or a name. */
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

/** Where run.log is written. */
export const RUN_LOG = path.join(__dirname, '..', '..', 'reports', 'logs', 'run.log');

/** The running scenario's lines, for its report. */
let scenarioLines: string[] | undefined;

/** Starts collecting a scenario's lines. */
export function startScenarioLog(title: string): void {
    scenarioLines = [];
    write('info', 'Scenario', 'Started: {}', [title]);
}

/** Stops collecting and returns the lines. */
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
