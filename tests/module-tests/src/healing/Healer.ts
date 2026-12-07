import * as fs from 'fs';
import * as path from 'path';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { env } from '../config/env';
import { Logger } from '../core/log';
import { candidates, capture, Fingerprint, locatorHints, normalize } from './Fingerprint';
import { FingerprintStore } from './FingerprintStore';
import { HealEvent, summary } from './HealEvent';
import { score } from './HealingScorer';

const log = Logger.of(__filename);

/** An element as the healer sees it: a locator file entry, or a locator written in a page object. */
export interface ElementDefinition {
    /** Names the stored fingerprint: `<file>.<name>[.<value>]`, or `<page class> > <locator code>`. */
    key: string;
    /** Readable name for logs and reports. */
    description: string;
    /** The selector to try first; for a page object's locator, its code. */
    selector: string;
    /** Where to fix it: a locator file, or a page object's line (`src/pages/shared/SharedElements.ts:50`). */
    file: string;
    /** false for elements that may be missing. */
    heal: boolean;
    /** The page object's own locator; heals are then reported as Playwright code. */
    locator?: Locator;
}

/**
 * - `heal`: an action or a positive check; may heal.
 * - `check`: may rightly find nothing (count, `not.`, hidden); never starts a heal.
 */
export type LookupMode = 'heal' | 'check';

/** One lookup, kept to explain a failed step. */
export interface ElementLookup {
    key: string;
    description: string;
    selector: string;
    outcome: string;
    /** The page, to count matches again on failure. */
    page?: Page;
    /** The locator to count, for locator code. */
    locator?: Locator;
}

/** Healing settings (env.healing); tests pass their own. */
export interface HealingSettings {
    enabled: boolean;
    probeTimeoutMs: number;
    minScore: number;
    minMargin: number;
    /** Where heals.jsonl is written. */
    reportDir: string;
}

/**
 * Finds a scenario's elements, healing broken ones:
 *
 * 1. One match: its fingerprint becomes the baseline, and it is used.
 * 2. No match within HEALING_PROBE_TIMEOUT_MS: the page's elements are scored against the baseline; the best is used
 *    if it reaches HEALING_MIN_SCORE and beats the runner-up by HEALING_MIN_MARGIN.
 * 3. Otherwise the original fails as usual.
 *
 * One per scenario (the `healer` fixture); {@link Healer.of} finds it from any window.
 */
export class Healer {
    /** Lookups kept for a failed step. */
    static readonly MAX_LOOKUPS = 20;

    private static readonly byContext = new WeakMap<BrowserContext, Healer>();

    private readonly healed = new Map<string, string>();
    private readonly captured = new Set<string>();
    private readonly heals: HealEvent[] = [];
    private readonly recent: ElementLookup[] = [];
    /** Lookups run one at a time, so an element never heals twice at once. */
    private queue: Promise<unknown> = Promise.resolve();

    /** The scenario's title, for heal events. */
    scenario?: string;

    /**
     * @param store - the baseline (this worker's by default)
     * @param settings - healing settings (env.healing by default)
     */
    constructor(
        private readonly store: FingerprintStore = FingerprintStore.shared(),
        readonly settings: HealingSettings = env.healing,
    ) {}

    /** The healer of the page's scenario; created if none was attached. */
    static of(page: Page): Healer {
        const context = page.context();
        let healer = Healer.byContext.get(context);
        if (!healer) Healer.byContext.set(context, (healer = new Healer()));
        return healer;
    }

    /** Makes this the healer of every page of the context. */
    attachTo(context: BrowserContext): this {
        Healer.byContext.set(context, this);
        return this;
    }

    /** This scenario's heals, oldest first. */
    events(): HealEvent[] {
        return [...this.heals];
    }

    /** The last lookups, oldest first. */
    lookups(): ElementLookup[] {
        return [...this.recent];
    }

    /** Records a lookup, healed or not. */
    record(
        page: Page | undefined,
        element: Pick<ElementDefinition, 'key' | 'description' | 'locator' | 'selector'>,
        selector: string,
        outcome: string,
    ): void {
        if (this.recent.length === Healer.MAX_LOOKUPS) this.recent.shift();
        // count a page object's locator with itself, unless a healed selector was used
        const locator = selector === element.selector ? element.locator : undefined;
        this.recent.push({ key: element.key, description: element.description, selector, outcome, page, locator });
    }

    /**
     * Finds an element, healing it if needed.
     *
     * @param page - the window
     * @param element - the element
     * @param mode - whether it may heal
     * @returns the original locator, or the healed one
     */
    resolve(page: Page, element: ElementDefinition, mode: LookupMode = 'heal'): Promise<Locator> {
        const run = this.queue.then(() => this.lookUp(page, element, mode));
        this.queue = run.catch(() => undefined);
        return run;
    }

    private async lookUp(page: Page, element: ElementDefinition, mode: LookupMode): Promise<Locator> {
        const original = element.locator ?? page.locator(element.selector);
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

    /** Whether the locator matches anything within the probe timeout. */
    private async appears(locator: Locator): Promise<boolean> {
        try {
            await locator.first().waitFor({ state: 'attached', timeout: this.settings.probeTimeoutMs });
            return true;
        } catch {
            return false;
        }
    }

    /** Saves a working element's fingerprint. */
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
            // the page navigated during the scan: wait, look again, else scan once more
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

        // a page object's locator is fixed with Playwright code
        const replacement = element.locator ? await this.suggest(page, best.selector) : best.selector;
        const event: HealEvent = {
            key: element.key,
            description: element.description,
            file: element.file,
            oldSelector: element.selector,
            newSelector: replacement,
            score: round(best.score),
            runnerUp: round(runnerUp),
            url: page.url(),
            at: new Date().toISOString(),
            scenario: this.scenario,
            ...(element.locator ? { code: true as const } : {}),
        };
        this.heals.push(event);
        this.healed.set(element.key, best.selector);
        log.warn('[HEAL] HEALED {} - update {}', summary(event), element.file);
        this.record(page, element, best.selector, `HEALED from '${element.selector}' (score ${f(best.score)})`);
        this.appendToReport(event);
        return page.locator(best.selector);
    }

    /**
     * Playwright code for a healed element: the first hint that finds exactly it, else `locator(selector)`.
     *
     * @param page - the window
     * @param selector - the element's unique selector
     */
    private async suggest(page: Page, selector: string): Promise<string> {
        const found = page.locator(selector);
        try {
            const hints = await found.evaluate(locatorHints);
            for (const [method, ...args] of hints) {
                const finder = (page as unknown as Record<string, (...a: unknown[]) => Locator>)[method];
                if (typeof finder !== 'function') continue;
                const candidate = finder.apply(page, args);
                if ((await candidate.count()) !== 1) continue;
                const same = await candidate.evaluate((el, s) => el === document.querySelector(s), selector);
                if (same) return String(candidate);
            }
        } catch {
            // the page changed: fall back to the selector
        }
        return String(found);
    }

    /** The page's elements with their scores, best first. */
    private async rank(page: Page, expected: Fingerprint): Promise<{ selector: string; score: number }[]> {
        const found = await page.evaluate(candidates);
        return found
            .map((c) => ({ selector: c.selector, score: score(expected, normalize(c.fingerprint)) }))
            .sort((a, b) => b.score - a.score);
    }

    /** Logs why it cannot heal and returns the original. */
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

    /** Appends the heal to heals.jsonl, shared by all workers. */
    private appendToReport(event: HealEvent): void {
        try {
            fs.mkdirSync(this.settings.reportDir, { recursive: true });
            fs.appendFileSync(path.join(this.settings.reportDir, 'heals.jsonl'), `${JSON.stringify(event)}\n`);
        } catch (e) {
            log.warn('[HEAL] could not write heals.jsonl: {}', (e as Error).message);
        }
    }

    /** The last lookups, newest first, with how many elements match now. Call it while the page is open. */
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

/** How many elements a lookup matches now, and where. */
async function matchesNow(lookup: ElementLookup): Promise<string> {
    const { page } = lookup;
    if (!page) return 'not checked';
    if (page.isClosed()) return 'the page is closed';
    try {
        const count = await (lookup.locator ?? page.locator(lookup.selector)).count();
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
