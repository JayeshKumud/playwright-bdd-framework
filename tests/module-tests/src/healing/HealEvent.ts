/** One healed locator: it found nothing, so a look-alike was used. Update it to `newSelector`. */
export interface HealEvent {
    /** The element key. */
    key: string;
    /** Readable name. */
    description: string;
    /** What to update: a locator file, or a page object's line. */
    file: string;
    /** The locator that failed. */
    oldSelector: string;
    /** The locator that worked. */
    newSelector: string;
    /** Similarity to the fingerprint, 0..1. */
    score: number;
    /** The second best score. */
    runnerUp: number;
    /** The page's URL. */
    url: string;
    /** When, ISO-8601. */
    at: string;
    /** The scenario. */
    scenario?: string;
    /** true for a page object's locator: the selectors are Playwright code. */
    code?: true;
}

/** One line for logs and reports. */
export function summary(e: HealEvent): string {
    return `${e.description}: '${e.oldSelector}' -> '${e.newSelector}' (score ${e.score.toFixed(2)}, runner-up ${e.runnerUp.toFixed(2)}) on ${e.url}`;
}

/** The attachment the reporters read heals from. */
export const HEALS_ATTACHMENT = 'self-healing.json';
