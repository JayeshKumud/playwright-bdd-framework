import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import type { FullConfig, Suite, TestCase, TestResult, TestStep } from '@playwright/test/reporter';
import { env } from '../config/env';
import { baseUrl } from '../config/urls';
import { HealEvent, HEALS_ATTACHMENT } from '../healing/HealEvent';

/** A run's results for the framework's reports: each scenario's last attempt, steps, screenshots, log and error. */

export type Status = 'passed' | 'failed' | 'skipped' | 'flaky';

export interface Image {
    name: string;
    /** A path relative to the report, or a data: URL once inlined. */
    src: string;
}

/** A report's screenshots, written once each by content; {@link inline} embeds them while they stay small. */
export class ImageStore {
    private bytes = 0;
    private readonly written = new Set<string>();

    /**
     * @param reportDir - the report's folder
     * @param folder - the screenshots' folder in it
     */
    constructor(
        private readonly reportDir: string,
        private readonly folder = 'screenshots',
    ) {}

    /** Saves a screenshot and returns how the report refers to it. */
    add(name: string, contentType: string, data: Buffer): Image {
        const file = `${createHash('sha1').update(data).digest('hex').slice(0, 16)}.${contentType.split('/')[1] ?? 'png'}`;
        if (!this.written.has(file)) {
            fs.mkdirSync(path.join(this.reportDir, this.folder), { recursive: true });
            fs.writeFileSync(path.join(this.reportDir, this.folder, file), data);
            this.written.add(file);
            this.bytes += data.length;
        }
        return { name, src: `${this.folder}/${file}` };
    }

    /** All screenshots' size, in bytes. */
    get size(): number {
        return this.bytes;
    }

    /** Embeds the screenshots if they total at most `maxBytes`, and removes the folder. Returns whether it did. */
    inline(images: Image[], maxBytes: number): boolean {
        if (this.bytes > maxBytes) return false;
        const cache = new Map<string, string>();
        for (const image of images) {
            if (image.src.startsWith('data:')) continue;
            if (!cache.has(image.src)) {
                const ext = path.extname(image.src).slice(1);
                const data = fs.readFileSync(path.join(this.reportDir, image.src));
                cache.set(image.src, `data:image/${ext};base64,${data.toString('base64')}`);
            }
            image.src = cache.get(image.src)!;
        }
        fs.rmSync(path.join(this.reportDir, this.folder), { recursive: true, force: true });
        return true;
    }

    /** Removes an earlier run's screenshots. */
    clear(): void {
        fs.rmSync(path.join(this.reportDir, this.folder), { recursive: true, force: true });
    }
}

/** A step's text attachment: a request, response, data table or doc string. */
export interface TextAttachment {
    name: string;
    contentType: string;
    text: string;
}

export interface StepResult {
    title: string;
    status: 'passed' | 'failed' | 'skipped';
    /** When the step started, ISO 8601. */
    startTime: string;
    durationMs: number;
    error?: string;
    /** The error's stack trace, when the step failed. */
    stack?: string;
    images: Image[];
    /** Its text attachments, in the order they were made. */
    attachments: TextAttachment[];
}

export interface ScenarioResult {
    /** The first @PRGBATR- (Jira) tag, else the scenario title. */
    testId: string;
    feature: string;
    /** The feature file. */
    file: string;
    line: number;
    title: string;
    project: string;
    tags: string[];
    status: Status;
    durationMs: number;
    retries: number;
    startTime: string;
    error?: string;
    /** The stack trace of the scenario's first error. */
    stack?: string;
    steps: StepResult[];
    /** Screenshots outside the steps: the failure screenshot. */
    images: Image[];
    log?: string;
    /** Locators healed in the scenario (src/healing/), oldest first. */
    heals: HealEvent[];
}

export interface RunResult {
    startTime: Date;
    durationMs: number;
    status: string;
    scenarios: ScenarioResult[];
    totals: Record<Status | 'total', number>;
    environment: Record<string, string>;
}

/** Collects a run's scenarios from a reporter's calls. */
export class ResultCollector {
    private startTime = new Date();
    private readonly byTest = new Map<TestCase, ScenarioResult>();
    private workers = 0;

    /**
     * @param store - where the screenshots go
     * @param stepImages - false keeps only the failure screenshot
     */
    constructor(
        private readonly store: ImageStore,
        private readonly stepImages = true,
    ) {}

    begin(config: FullConfig, _suite: Suite): void {
        this.startTime = new Date();
        this.workers = config.workers;
    }

    testEnd(test: TestCase, result: TestResult): void {
        // the last attempt wins; a scenario that failed and then passed is flaky
        const status: Status =
            result.status === 'skipped'
                ? 'skipped'
                : result.status === 'passed'
                  ? result.retry > 0
                      ? 'flaky'
                      : 'passed'
                  : 'failed';
        const [, project = '', , ...rest] = test.titlePath();
        const feature = rest.length > 1 ? rest[0] : test.parent.title;
        const attachments = result.attachments;
        // older Playwright lists step screenshots on the result, by step name, so hand them out in order
        const unclaimed = attachments.filter((a) => a.contentType.startsWith('image/'));
        const steps = gherkinSteps(result.steps).map((step): StepResult => {
            const mine = stepAttachments(step);
            let own = mine.filter((a) => a.contentType.startsWith('image/'));
            if (!own.length) {
                const i = unclaimed.findIndex((a) => step.title.endsWith(a.name));
                own = i >= 0 ? [unclaimed[i]] : [];
            }
            for (const a of own) {
                const i = unclaimed.findIndex(
                    (u) => u === a || (u.name === a.name && u.path === a.path && u.body === a.body),
                );
                if (i >= 0) unclaimed.splice(i, 1);
            }
            return {
                title: step.title,
                status: step.error ? 'failed' : 'passed',
                startTime: step.startTime.toISOString(),
                durationMs: step.duration,
                error: step.error ? clean(step.error.message ?? String(step.error.value)) : undefined,
                stack: stackOf(step.error),
                images: this.stepImages ? this.images(own) : [],
                attachments: textAttachments(mine),
            };
        });
        markNotRun(steps);
        const log = attachments.find((a) => a.name === 'log');
        const { file, line } = scenarioLocation(test);
        this.byTest.set(test, {
            testId: test.tags.find((t) => /^@PRGBATR-\d+/i.test(t))?.slice(1) ?? test.title,
            feature,
            file,
            line,
            title: test.title,
            project,
            tags: [...test.tags],
            status,
            durationMs: result.duration,
            retries: result.retry,
            startTime: result.startTime.toISOString(),
            error: result.errors.length
                ? clean(result.errors.map((e) => e.message ?? String(e.value)).join('\n\n'))
                : undefined,
            stack: stackOf(result.errors[0]),
            steps,
            images: this.images(unclaimed),
            log: log ? text(log) : undefined,
            heals: heals(result),
        });
    }

    /** Saves attachment screenshots and returns their links. */
    private images(attachments: Attachment[]): Image[] {
        const out: Image[] = [];
        for (const a of attachments) {
            if (!a.contentType.startsWith('image/')) continue;
            const data = a.body ?? (a.path && fs.existsSync(a.path) ? fs.readFileSync(a.path) : undefined);
            if (!data) continue;
            const image = this.store.add(a.name, a.contentType, data);
            if (!out.some((o) => o.src === image.src)) out.push(image);
        }
        return out;
    }

    end(status: string): RunResult {
        const scenarios = [...this.byTest.values()].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
        const totals = { total: scenarios.length, passed: 0, failed: 0, skipped: 0, flaky: 0 };
        for (const s of scenarios) totals[s.status]++;
        return {
            startTime: this.startTime,
            durationMs: Date.now() - this.startTime.getTime(),
            status,
            scenarios,
            totals,
            environment: {
                Environment: env.name,
                'Base URL': baseUrl,
                Browser: `${env.browserChannel || 'chromium'}${env.headless ? ' (headless)' : ''}`,
                Workers: String(this.workers),
                Execution: env.suites.length
                    ? `suites ${env.suites.join(', ')} (${env.suiteWorkers} worker(s) each)`
                    : `${env.executionMode} by default (@Parallel / @Sequential / @Sequential:<group> tags win)`,
                Retries: env.retries ? String(env.retries) : 'off',
                Node: process.version,
                Platform: `${process.platform} ${process.arch}`,
            },
        };
    }
}

/** A scenario's Gherkin steps (test.steps titled with a keyword). */
function gherkinSteps(steps: TestStep[]): TestStep[] {
    const found: TestStep[] = [];
    for (const step of steps) {
        if (step.category === 'test.step' && /^(Given|When|Then|And|But|\*)\s/.test(step.title)) found.push(step);
        else found.push(...gherkinSteps(step.steps.filter((s) => s.category === 'test.step' || s.category === 'hook')));
    }
    return found;
}

const featureLines = new Map<string, string[]>();

/** The scenario's line in its feature file. */
function scenarioLine(file: string, title: string): number | undefined {
    if (!featureLines.has(file)) {
        const full = path.join(__dirname, '..', '..', file);
        featureLines.set(file, fs.existsSync(full) ? fs.readFileSync(full, 'utf8').split(/\r?\n/) : []);
    }
    const index = featureLines
        .get(file)!
        .findIndex(
            (l) => /^\s*Scenario( Outline| Template)?:/.test(l) && l.split(':').slice(1).join(':').trim() === title,
        );
    return index >= 0 ? index + 1 : undefined;
}

/** Steps after a failed step did not run. */
function markNotRun(steps: StepResult[]): void {
    const failed = steps.findIndex((s) => s.status === 'failed');
    if (failed >= 0) for (const s of steps.slice(failed + 1)) s.status = 'skipped';
}

type Attachment = TestResult['attachments'][number];

/** A step's attachments, its hooks' and inner steps' included. */
function stepAttachments(step: TestStep): Attachment[] {
    return [...(step.attachments ?? []), ...step.steps.flatMap(stepAttachments)];
}

/** The text attachments among them. */
function textAttachments(attachments: Attachment[]): TextAttachment[] {
    return attachments
        .filter((a) => a.contentType.startsWith('text/') || a.contentType === 'application/json')
        .map((a) => ({ name: a.name, contentType: a.contentType, text: text(a) }));
}

/** An error's stack trace without terminal colours; undefined when it has none. */
function stackOf(error: { stack?: string } | undefined): string | undefined {
    return error?.stack ? clean(error.stack) : undefined;
}

/** A test result's heals; [] when nothing healed. */
export function heals(result: TestResult): HealEvent[] {
    const attachment = result.attachments.find((a) => a.name === HEALS_ATTACHMENT);
    if (!attachment) return [];
    try {
        return JSON.parse(text(attachment)) as HealEvent[];
    } catch {
        return [];
    }
}

/** A scenario's feature file and line. */
export function scenarioLocation(test: TestCase): { file: string; line: number } {
    const file = test.location.file
        .replace(/\\/g, '/')
        .replace(/^.*\/\.features-gen\//, '')
        .replace(/\.spec\.js$/, '');
    return { file, line: scenarioLine(file, test.title) ?? test.location.line };
}

/** Every image of a run, for {@link ImageStore.inline}. */
export function allImages(run: RunResult): Image[] {
    return run.scenarios.flatMap((s) => [...s.images, ...s.steps.flatMap((st) => st.images)]);
}

function text(a: Attachment): string {
    if (a.body) return a.body.toString('utf8');
    return a.path && fs.existsSync(a.path) ? fs.readFileSync(a.path, 'utf8') : '';
}

/** An error message without the terminal colours Playwright adds. */
function clean(message: string): string {
    // eslint-disable-next-line no-control-regex
    return message.replace(/\u001b\[[0-9;]*m/g, '');
}

/** "1m 05s", "4.2s", "350ms". */
export function duration(ms: number): string {
    if (ms < 1000) return `${Math.round(ms)}ms`;
    if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
    const m = Math.floor(ms / 60_000);
    return `${m}m ${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')}s`;
}

/** Text escaped for HTML; undefined or null becomes "". */
export function html(text: string | number | undefined | null): string {
    return String(text ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );
}
