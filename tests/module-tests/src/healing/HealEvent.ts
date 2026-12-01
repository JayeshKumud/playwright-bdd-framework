/**
 * One healed locator: the selector in the locator file found nothing and another element was used instead. The
 * locator file should be updated to the new selector. The same fields as agentic-qa-java's HealEvent, plus the
 * locator file and the scenario, so the healing report can say exactly what to change where.
 */
export interface HealEvent {
    /** The element key, for example "customers.searchInput". */
    key: string;
    /** The readable name from the locator file, for example "search by name input". */
    description: string;
    /** The locator file to update, for example "locators/customers.json". */
    file: string;
    /** The selector in the locator file. */
    oldSelector: string;
    /** The selector that was used instead. */
    newSelector: string;
    /** Similarity of the chosen element to the stored fingerprint (0..1). */
    score: number;
    /** Score of the second best element, 0 if there was none. */
    runnerUp: number;
    /** The page's URL when it happened. */
    url: string;
    /** ISO-8601 timestamp. */
    at: string;
    /** The scenario it happened in. */
    scenario?: string;
}

/** One line for logs and reports: search input: '#search-input' -> '#customer-search' (score 0.80, runner-up 0.27) on ... */
export function summary(e: HealEvent): string {
    return `${e.description}: '${e.oldSelector}' -> '${e.newSelector}' (score ${e.score.toFixed(2)}, runner-up ${e.runnerUp.toFixed(2)}) on ${e.url}`;
}

/** The name of the scenario attachment the reporters read the heals from. */
export const HEALS_ATTACHMENT = 'self-healing.json';
