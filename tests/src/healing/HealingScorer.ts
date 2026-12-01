import { Fingerprint } from './Fingerprint';

/**
 * How similar a page element is to a stored fingerprint, from 0 (nothing alike) to 1 (identical). Pure logic, no
 * browser, so it is unit tested (HealingScorer.test.ts). The same rules as agentic-qa-java's HealingScorer:
 *
 * - Only properties the stored fingerprint has count. Each has a weight: id and name matter most.
 * - `tag` and `type` must be equal (ignoring case); class lists are compared by overlap.
 * - Text-like values are compared word by word, so "search-input" and "customer-search" still share "search":
 *   full weight when equal, otherwise weight x Jaccard index of their words.
 *
 *   score = sum of matched weight / sum of the weights of the properties the baseline has   (0 for an empty baseline)
 */
export const WEIGHTS = { tag: 1, id: 3, name: 3, type: 1, placeholder: 2, ariaLabel: 2, text: 2, classes: 1 } as const;

/**
 * @param expected  the stored fingerprint
 * @param candidate an element on the current page
 * @return a score from 0 to 1
 */
export function score(expected: Fingerprint, candidate: Fingerprint): number {
    const parts = [
        exact(WEIGHTS.tag, expected.tag, candidate.tag),
        words(WEIGHTS.id, expected.id, candidate.id),
        words(WEIGHTS.name, expected.name, candidate.name),
        exact(WEIGHTS.type, expected.type, candidate.type),
        words(WEIGHTS.placeholder, expected.placeholder, candidate.placeholder),
        words(WEIGHTS.ariaLabel, expected.ariaLabel, candidate.ariaLabel),
        words(WEIGHTS.text, expected.text, candidate.text),
        sets(WEIGHTS.classes, expected.classes, candidate.classes),
    ];
    const total = parts.reduce((sum, [counted]) => sum + counted, 0);
    const matched = parts.reduce((sum, [, got]) => sum + got, 0);
    return total === 0 ? 0 : matched / total;
}

/** [weight counted, weight matched]: exact, case-insensitive; [0, 0] when nothing is expected. */
function exact(weight: number, expected?: string, actual?: string): [number, number] {
    if (isEmpty(expected)) return [0, 0];
    return [weight, expected!.toLowerCase() === (actual ?? '').toLowerCase() ? weight : 0];
}

/** [weight counted, weight matched]: equal values get the full weight, otherwise the share of common words. */
function words(weight: number, expected?: string, actual?: string): [number, number] {
    if (isEmpty(expected)) return [0, 0];
    if (expected!.toLowerCase() === (actual ?? '').toLowerCase()) return [weight, weight];
    return [weight, weight * jaccard(tokens(expected), tokens(actual))];
}

/** [weight counted, weight matched]: the overlap of two class lists. */
function sets(weight: number, expected?: string[], actual?: string[]): [number, number] {
    if (!expected?.length) return [0, 0];
    return [weight, weight * jaccard(new Set(expected), new Set(actual ?? []))];
}

/** The lowercase words of a value, split at any character that is not a letter or digit. */
export function tokens(value?: string): Set<string> {
    return new Set(
        (value ?? '')
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter(Boolean),
    );
}

/** Size of the intersection divided by the size of the union; 0 when both are empty. */
function jaccard(a: Set<string>, b: Set<string>): number {
    if (!a.size && !b.size) return 0;
    const union = new Set([...a, ...b]);
    let common = 0;
    for (const x of a) if (b.has(x)) common++;
    return common / union.size;
}

function isEmpty(value?: string): boolean {
    return value === undefined || value === null || !value.trim();
}
