import * as fs from 'fs';
import * as path from 'path';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { env } from '../config/env';
import { Logger } from '../core/log';
import { candidates, capture, Fingerprint, normalize } from './Fingerprint';
import { FingerprintStore } from './FingerprintStore';
import { HealEvent, summary } from './HealEvent';
import { score } from './HealingScorer';

const log = Logger.of(__filename);

/** One element of a locator file, as the healer sees it. */
export interface ElementDefinition {
    /** Stable key, `<locator file>.<name>` (plus `.<value>` per placeholder): it names the stored fingerprint. */
    key: string;
    /** The readable name used in logs and reports. */
    description: string;
    /** The selector to try first, placeholders already replaced. */
    selector: string;
    /** The locator file it comes from, for example "locators/customers.json". */
    file: string;
    /** false for elements that may legitimately be missing ("heal": false in the locator file). */
    heal: boolean;
}

/**
 * How a lookup may resolve:
 * - `heal`: an action or a positive check (click, fill, toBeVisible, toHaveText ...); heals if the selector is broken.
 * - `check`: something that is allowed to find nothing (count, isVisible, `not.` checks, toBeHidden, toHaveCount):
 *   it uses an earlier heal of the scenario, but never starts one, so a missing element is never replaced by a
 *   look-alike just to satisfy a check.
 */
export type LookupMode = 'heal' | 'check';

/** One element lookup, kept so a failed step can show which elements it looked for and what they found. */
export interface ElementLookup {
    key: string;
    description: string;
    selector: string;
    outcome: string;
    /** The page it ran on, to count the matches again when the step fails. */
    page?: Page;
}

/** The healing settings (env.healing), passed in so unit tests can use their own. */
export interface HealingSettings {
    enabled: boolean;
    probeTimeoutMs: number;
    minScore: number;
    minMargin: number;
    /** heals.jsonl is appended here. */
    reportDir: string;
}

/**
 * Resolves the elements of one scenario, healing them when needed: the same steps as agentic-qa-java's Healer.
 *
 * 1. If the locator file's selector matches exactly one element, its fingerprint becomes the new baseline (once per
 *    element per scenario) and the normal locator is used.
 * 2. If it matches nothing within HEALING_PROBE_TIMEOUT_MS, every element of the page is scored against the
 *    baseline. The best one is used only if it reaches HEALING_MIN_SCORE and beats the runner-up by
 *    HEALING_MIN_MARGIN; the heal is logged, kept for the scenario's reports and appended to heals.jsonl.
 * 3. Otherwise the original locator is used, so the step fails with Playwright's normal error.
 *
 * A healed selector is reused for the rest of the scenario, so the probe wait is paid once per element. There is
 * one Healer per scenario: the `healer` fixture creates it and registers it for the scenario's browser context, and
 * every PageElements on any window of that context finds it with {@link Healer.of}.
 */
export class Healer {
    /** How many lookups are kept; a failed step needs only the last few. */
    static readonly MAX_LOOKUPS = 20;

    private static readonly byContext = new WeakMap<BrowserContext, Healer>();

    private readonly healed = new Map<string, string>();
    private readonly captured = new Set<string>();
    private readonly heals: HealEvent[] = [];
    private readonly recent: ElementLookup[] = [];
    /** Lookups run one at a time, like Java's synchronized resolve, so one element is never healed twice at once. */
    private queue: Promise<unknown> = Promise.resolve();

    /** The scenario's title, written into its heal events. */
    scenario?: string;

    /**
     * @param store    the baseline (default: this worker's, from HEALING_FINGERPRINTS_FILE)
     * @param settings the healing settings (default: env.healing)
     */
    constructor(
        private readonly store: FingerprintStore = FingerprintStore.shared(),
        readonly settings: HealingSettings = env.healing,
    ) {}

    /**
     * The healer of the scenario a page belongs to (all windows of a scenario share its browser context). Created on
     * first use if no fixture registered one, for example for a page object built outside a scenario.
     */
    static of(page: Page): Healer {
        const context = page.context();
        let healer = Healer.byContext.get(context);
        if (!healer) Healer.byContext.set(context, (healer = new Healer()));
        return healer;
    }

    /** Makes this the healer of every page of the context (the `healer` fixture does this). */
    attachTo(context: BrowserContext): this {
        Healer.byContext.set(context, this);
        return this;
    }

    /** Heals of this scenario so far, oldest first. */
    events(): HealEvent[] {
        return [...this.heals];
    }

    /** The last element lookups of this scenario, oldest first, at most {@link MAX_LOOKUPS}. */
    lookups(): ElementLookup[] {
        return [...this.recent];
    }

    /** Records a lookup, also of elements that are not healed, so a failed step can show what it looked for. */
    record(
        page: Page | undefined,
        element: Pick<ElementDefinition, 'key' | 'description'>,
        selector: string,
        outcome: string,
    ): void {
        if (this.recent.length === Healer.MAX_LOOKUPS) this.recent.shift();
        this.recent.push({ key: element.key, description: element.description, selector, outcome, page });
    }

    /**
     * Finds an element, healing its selector when needed.
     *
     * @param page    the window to search
     * @param element the element from the locator file
     * @param mode    whether this lookup may heal (see {@link LookupMode})
     * @return a locator for the element: the original one if healing is off, not needed or not possible
     */
    resolve(page: Page, element: ElementDefinition, mode: LookupMode = 'heal'): Promise<Locator> {
        const run = this.queue.then(() => this.lookUp(page, element, mode));
        this.queue = run.catch(() => undefined);
        return run;
    }

    private async lookUp(page: Page, element: ElementDefinition, mode: LookupMode): Promise<Locator> {
        const original = page.locator(element.selector);
        if (!this.settings.enabled) {
            this.record(page, element, element.selector, 'healing is off (HEALING_ENABLED=false)');
            return original;
        }
        const healed = this.healed.get(element.key);
        if (healed) {
            this.record(page, element, healed, `healed earlier in this scenario from '${element.selector}'`);
            return page.locator(healed);
        }
        if (mode === 'check') {
            this.record(
                page,
                element,
                element.selector,
                'checked as it is: a count, a "not" or a "hidden" check never starts a heal',
            );
            return original;
        }
        if (await this.appears(original)) {
            const count = await original.count().catch(() => 0);
            if (count === 1 && !this.captured.has(element.key)) await this.capture(page, element.key, original);
            this.record(
                page,
                element,
                element.selector,
                count === 1
                    ? 'found 1 element'
                    : `found ${count} elements (an action needs exactly 1, make the selector more specific)`,
            );
            return original;
        }
        return this.heal(page, element, original);
    }

    /** Waits up to the probe timeout for the selector to match anything. */
    private async appears(locator: Locator): Promise<boolean> {
        try {
            await locator.first().waitFor({ state: 'attached', timeout: this.settings.probeTimeoutMs });
            return true;
        } catch {
            return false;
        }
    }

    /** Saves the fingerprint of an element whose selector works. */
    private async capture(page: Page, key: string, locator: Locator): Promise<void> {
        try {
            const fingerprint = normalize(await locator.evaluate(capture));
            if (this.store.put(key, fingerprint, page.url())) log.debug('[HEAL] baseline of {} updated', key);
            this.captured.add(key);
        } catch {
            // the page navigated in between; the next lookup captures it
        }
    }

    private async heal(page: Page, element: ElementDefinition, original: Locator): Promise<Locator> {
        const expected = this.store.get(element.key);
        if (!expected) {
            return this.cannotHeal(
                page,
                element,
                original,
                `'${element.selector}' found nothing and there is no baseline fingerprint yet`,
            );
        }
        await page.waitForLoadState('domcontentloaded').catch(() => undefined);

        let ranked = await this.rank(page, expected).catch((e: Error) => e);
        if (ranked instanceof Error) {
            // "Execution context was destroyed": the page navigated during the scan (a redirect, a form post). Wait for
            // the new page; the element may be there now, otherwise scan the new page once.
            const loaded = await page.waitForLoadState().then(
                () => !page.isClosed(),
                () => false,
            );
            if (!loaded)
                return this.cannotHeal(page, element, original, `the page kept navigating: ${firstLine(ranked)}`);
            if (await this.appears(original)) {
                this.record(page, element, element.selector, 'found after the page finished navigating');
                return original;
            }
            ranked = await this.rank(page, expected).catch((e: Error) => e);
            if (ranked instanceof Error)
                return this.cannotHeal(page, element, original, `the page kept navigating: ${firstLine(ranked)}`);
        }
        if (!ranked.length) return this.cannotHeal(page, element, original, 'the page has no elements');

        const [best, second] = ranked;
        const runnerUp = second?.score ?? 0;
        const { minScore, minMargin } = this.settings;
        if (best.score < minScore) {
            return this.cannotHeal(
                page,
                element,
                original,
                `best match '${best.selector}' scores ${f(best.score)}, below the minimum ${f(minScore)}`,
            );
        }
        if (best.score - runnerUp < minMargin) {
            return this.cannotHeal(
                page,
                element,
                original,
                `'${best.selector}' (${f(best.score)}) and '${second.selector}' (${f(runnerUp)}) are too similar to choose safely`,
            );
        }

        const event: HealEvent = {
            key: element.key,
            description: element.description,
            file: element.file,
            oldSelector: element.selector,
            newSelector: best.selector,
            score: round(best.score),
            runnerUp: round(runnerUp),
            url: page.url(),
            at: new Date().toISOString(),
            scenario: this.scenario,
        };
        this.heals.push(event);
        this.healed.set(element.key, best.selector);
        log.warn('[HEAL] HEALED {} - update {}', summary(event), element.file);
        this.record(page, element, best.selector, `HEALED from '${element.selector}' (score ${f(best.score)})`);
        this.appendToReport(event);
        return page.locator(best.selector);
    }

    /** Every element of the page with its score, best first. */
    private async rank(page: Page, expected: Fingerprint): Promise<{ selector: string; score: number }[]> {
        const found = await page.evaluate(candidates);
        return found
            .map((c) => ({ selector: c.selector, score: score(expected, normalize(c.fingerprint)) }))
            .sort((a, b) => b.score - a.score);
    }

    /** Logs why healing failed, records the lookup and returns the original locator. */
    private cannotHeal(page: Page, element: ElementDefinition, original: Locator, reason: string): Locator {
        log.warn('[HEAL] cannot heal {}: {}', element.description, reason);
        this.record(
            page,
            element,
            element.selector,
            `found nothing within ${this.settings.probeTimeoutMs} ms; cannot heal: ${reason}`,
        );
        return original;
    }

    /** One JSON line per heal, for the whole run; appends are atomic for lines this short, so workers can share it. */
    private appendToReport(event: HealEvent): void {
        try {
            fs.mkdirSync(this.settings.reportDir, { recursive: true });
            fs.appendFileSync(path.join(this.settings.reportDir, 'heals.jsonl'), `${JSON.stringify(event)}\n`);
        } catch (e) {
            log.warn('[HEAL] could not write heals.jsonl: {}', (e as Error).message);
        }
    }

    /**
     * The last lookups, newest first, each with how many elements its selector matches now: what a failed step was
     * looking for. Call it while the page is still open.
     */
    async describeLookups(): Promise<string> {
        const lines: string[] = [];
        for (const lookup of [...this.recent].reverse()) {
            lines.push(
                `${lookup.key} (${lookup.description})`,
                `    selector: ${lookup.selector}`,
                `    lookup:   ${lookup.outcome}`,
                `    now:      ${await matchesNow(lookup)}`,
            );
        }
        return lines.join('\n');
    }
}

/** How many elements the lookup's selector matches at this moment, without waiting, and on which URL. */
async function matchesNow(lookup: ElementLookup): Promise<string> {
    const { page } = lookup;
    if (!page) return 'not checked';
    if (page.isClosed()) return 'the page is closed';
    try {
        const count = await page.locator(lookup.selector).count();
        return `${count} ${count === 1 ? 'element matches' : 'elements match'} on ${page.url()}`;
    } catch (e) {
        return `could not check: ${firstLine(e as Error)}`;
    }
}

function firstLine(e: Error): string {
    return (e.message ?? '').split('\n')[0];
}

function round(value: number): number {
    return Math.round(value * 100) / 100;
}

function f(value: number): string {
    return value.toFixed(2);
}
