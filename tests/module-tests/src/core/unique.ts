import { randomUUID } from 'crypto';

/** A short random suffix, so parallel scenarios' data never clashes. */
export function uniqueSuffix(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

/** The text with a unique suffix: unique('Ada Lovelace') -> "Ada Lovelace 3f9c2a1b". */
export function unique(text: string): string {
    return `${text} ${uniqueSuffix()}`;
}

/** A unique example.com e-mail address. */
export function uniqueEmail(prefix = 'qa'): string {
    return `${prefix}.${uniqueSuffix()}@example.com`;
}

let numberCounter = 0;

/** A number unique across workers: time, worker and a counter. */
export function uniqueNumber(): number {
    numberCounter = (numberCounter + 1) % 100;
    return Date.now() * 1000 + (process.pid % 10) * 100 + numberCounter;
}
