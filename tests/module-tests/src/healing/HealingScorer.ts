import { Fingerprint } from './Fingerprint';

/**
 * Weights for scoring an element against a fingerprint (0..1). Only the fingerprint's properties count; text values
 * earn partial credit by shared words.
 *
 *   score = matched weight / weight of the fingerprint's properties
 */
export const WEIGHTS = {
    tag: 1,
    id: 3,
    name: 3,
    type: 1,
    placeholder: 2,
    ariaLabel: 2,
    text: 2,
    classes: 1,
    // what getBy* locators find by
    testId: 3,
    label: 2,
    alt: 2,
    title: 2,
    role: 1,
    // what stays when ids and names change: the name a user reads, and where the element is
    accessibleName: 3,
    container: 2,
} as const;

/**
 * @param expected - the stored fingerprint
 * @param candidate - an element on the page
 * @returns 0..1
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
        words(WEIGHTS.testId, expected.testId, candidate.testId),
        words(WEIGHTS.label, expected.label, candidate.label),
        words(WEIGHTS.alt, expected.alt, candidate.alt),
        words(WEIGHTS.title, expected.title, candidate.title),
        exact(WEIGHTS.role, expected.role, candidate.role),
        words(WEIGHTS.accessibleName, expected.accessibleName, candidate.accessibleName),
        words(WEIGHTS.container, expected.container, candidate.container),
    ];
    const total = parts.reduce((sum, [counted]) => sum + counted, 0);
    const matched = parts.reduce((sum, [, got]) => sum + got, 0);
    return total === 0 ? 0 : matched / total;
}

/** [counted, matched]: equal, ignoring case. */
function exact(weight: number, expected?: string, actual?: string): [number, number] {
    if (isEmpty(expected)) return [0, 0];
    return [weight, expected!.toLowerCase() === (actual ?? '').toLowerCase() ? weight : 0];
}

/** [counted, matched]: full if equal, else the share of common words. */
function words(weight: number, expected?: string, actual?: string): [number, number] {
    if (isEmpty(expected)) return [0, 0];
    if (expected!.toLowerCase() === (actual ?? '').toLowerCase()) return [weight, weight];
    return [weight, weight * jaccard(tokens(expected), tokens(actual))];
}

/** [counted, matched]: class list overlap. */
function sets(weight: number, expected?: string[], actual?: string[]): [number, number] {
    if (!expected?.length) return [0, 0];
    return [weight, weight * jaccard(new Set(expected), new Set(actual ?? []))];
}

/** Lowercase words, split at non-alphanumerics. */
export function tokens(value?: string): Set<string> {
    return new Set(
        (value ?? '')
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter(Boolean),
    );
}

/** Intersection over union; 0 when both are empty. */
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
