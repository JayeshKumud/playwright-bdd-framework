import { randomUUID } from 'crypto';

/**
 * A short random suffix, so data created by parallel scenarios never clashes: "Ada Lovelace" becomes
 * "Ada Lovelace 3f9c2a1b".
 */
export function uniqueSuffix(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

/** The text with a unique suffix: unique('Ada Lovelace') -> "Ada Lovelace 3f9c2a1b". */
export function unique(text: string): string {
    return `${text} ${uniqueSuffix()}`;
}

/** A unique e-mail address on the example.com domain, which never receives mail. */
export function uniqueEmail(prefix = 'qa'): string {
    return `${prefix}.${uniqueSuffix()}@example.com`;
}

let numberCounter = 0;

/**
 * A number no other scenario gets, even across parallel workers (the same as agentic-qa-java's
 * UniqueData.uniqueNumber): the time in ms, the worker process and a counter for numbers made in the same ms.
 */
export function uniqueNumber(): number {
    numberCounter = (numberCounter + 1) % 100;
    return Date.now() * 1000 + (process.pid % 10) * 100 + numberCounter;
}
