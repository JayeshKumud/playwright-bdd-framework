/**
 * How values compare when checking a grid column's sorting. No browser: pure functions, used by
 * {@link GridActions.verifySorted}.
 *
 * | Kind      | For                                                   | Compares                                     |
 * |-----------|-------------------------------------------------------|----------------------------------------------|
 * | `number`  | `7`, `1,250.50`, `-3`, `$20`, `15%`                   | by value                                     |
 * | `date`    | `2026-01-31`, `31/01/2026`, `31 Jan 2026`, `27/05/2011 x1:06` | by date and time (day first by default) |
 * | `time`    | `5:22`, `K5:22`, `14:05:30`, `2:30 pm`                | by time                                      |
 * | `text`    | `Ada`, `alan`, `Grace Hopper`                         | alphabetically, ignoring case and accents    |
 * | `natural` | `A1:3`, `C10:75`, `Item 10`                           | text, with the numbers inside as numbers     |
 *
 * A date or a time is found anywhere in a cell, whatever is around it: `27/05/2011 x1:06` is 27 May 2011, 1:06,
 * and `K5:22` is 5:22.
 */

/** How a column's values compare. `auto` works it out from the values. */
export type SortKind = 'number' | 'date' | 'time' | 'text' | 'natural';

/** Which way a column is sorted: asc (1 to 9, A to Z, oldest first) or desc. */
export type SortDirection = 'asc' | 'desc';

/** Both directions, in the order a sorting check goes through them. */
export const SORT_DIRECTIONS: readonly SortDirection[] = ['asc', 'desc'];

/** A direction's full name: in messages, and in a header's aria-sort. */
export const DIRECTION_NAMES: Readonly<Record<SortDirection, 'ascending' | 'descending'>> = {
    asc: 'ascending',
    desc: 'descending',
};

/** In `03/04/2026`: day first (3 April, `DMY`) or month first (March 4, `MDY`). */
export type DateOrder = 'DMY' | 'MDY';

/** Kinds by name, for steps and tables. */
export const SORT_KINDS: readonly SortKind[] = ['number', 'date', 'time', 'text', 'natural'];

/** A kind by name; `auto` (or empty) is undefined. */
export function sortKind(name: string | undefined): SortKind | undefined {
    const n = (name ?? '').trim().toLowerCase();
    if (n === '' || n === 'auto') return undefined;
    if ((SORT_KINDS as readonly string[]).includes(n)) return n as SortKind;
    throw new Error(`"${name}" is not a sort kind: use ${SORT_KINDS.join(', ')} or auto`);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A number shown in a cell (`1,250.50`, `-3`, `$20`, `15%`), else null. */
export function asNumber(value: string): number | null {
    const s = value
        .trim()
        .replace(/^[$€£¥₹]\s*/, '')
        .replace(/\s*%$/, '');
    if (!/^[+-]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(s) || !/\d/.test(s)) return null;
    return Number(s.replace(/,/g, ''));
}

/**
 * Returns the date and time a cell shows, in ms, else null. The date is found anywhere in the cell, whatever is
 * around it: `2026-01-31`, `31/01/2026` (also with `-` or `.`; `order` says which is the day), `31 Jan 2026`,
 * `Jan 31, 2026`; then a time after it, if any.
 *
 * @example
 * For the cell 27/05/2011 x1:06
 *   asDate('27/05/2011 x1:06') returns the time of 27 May 2011, 1:06
 * and for Due: 27/05/2011 (UTC)
 *   asDate returns the time of 27 May 2011
 */
export function asDate(value: string, order: DateOrder = 'DMY'): number | null {
    const text = joinParts(value);
    const found = findDate(text, order);
    if (!found) return null;
    const clock = findTime(text.slice(found.end));
    return clock === null ? found.ms : found.ms + clock * 1000;
}

/**
 * Returns the time a cell shows, in seconds, else null. The time is found anywhere in the cell, whatever is around
 * it: `5:22`, `14:05:30`, `14:05:30.250`, `2:30 pm`, also over 24 hours (`27:15`).
 *
 * @example
 * For the cell K5:22
 *   asTime('K5:22') returns 19320 (5 hours and 22 minutes)
 */
export function asTime(value: string): number | null {
    return findTime(joinParts(value));
}

/**
 * Returns the value with no spaces or line breaks between digits and the `/`, `.`, `:` or `-` joining them: a cell
 * built from several elements shows its date on several lines. Invisible characters (zero-width spaces, direction
 * marks) are left out first, and look-alike colons, slashes and dashes (full-width `：`, `／`, en dash) read as
 * the plain ones.
 *
 * @example
 * For a cell showing 22, then /05/2011 and x1:06 on the lines below
 *   joinParts returns '22/05/2011\nx1:06'
 */
function joinParts(value: string): string {
    return value
        .replace(/[\p{Cf}]/gu, '')
        .replace(/[：﹕∶꞉˸]/g, ':')
        .replace(/[／⁄∕]/g, '/')
        .replace(/[‐‑‒–—−]/g, '-')
        .replace(/(\d)\s*([/.:-])\s*(?=\d)/g, '$1$2');
}

/**
 * Returns the value in quotes for a message, every character outside plain ASCII written as its code, so invisible
 * ones show.
 *
 * @example
 * For a value 14, a zero-width space, a line break, then :29
 *   quoted returns "14\u200b\n:29" in quotes
 */
export function quoted(value: string): string {
    return JSON.stringify(value).replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

/**
 * Returns what a date or time cell was read as, for messages, so a failure shows what was compared; null for other
 * kinds, or a value that could not be read.
 *
 * @example
 * For the cell 27/05/2011 x9:15
 *   readAs('date', '27/05/2011 x9:15') returns '2011-05-27 09:15'
 * and for K5:22
 *   readAs('time', 'K5:22') returns '05:22'
 */
export function readAs(kind: SortKind, value: string, order: DateOrder = 'DMY'): string | null {
    const pad = (n: number) => String(n).padStart(2, '0');
    const clock = (total: number) =>
        `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}` +
        (total % 60 ? `:${pad(total % 60)}` : '');
    if (kind === 'date') {
        const ms = asDate(value, order);
        if (ms === null) return null;
        const d = new Date(ms);
        const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
        const secs = Math.floor(ms / 1000) % 86400;
        return secs ? `${day} ${clock(secs)}` : day;
    }
    if (kind === 'time') {
        const secs = asTime(value);
        return secs === null ? null : clock(secs);
    }
    return null;
}

/** Seconds since midnight, else null when the minutes or seconds are 60 or more. */
function seconds(hours: number, minutes: number, secs: number): number | null {
    return minutes < 60 && secs < 60 ? hours * 3600 + minutes * 60 + secs : null;
}

/** The first time in the text, in seconds, with am or pm right after it if there is one; else null. */
function findTime(text: string): number | null {
    const m = /(?<!\d)(\d{1,3}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?!\d)/.exec(text);
    if (!m) return null;
    const [hours, minutes, secs] = [+m[1], +m[2], +(m[3] ?? 0)];
    const half = /^\s*([ap])\.?m\.?(?![a-z])/i.exec(text.slice(m.index + m[0].length));
    if (!half) return seconds(hours, minutes, secs);
    if (hours < 1 || hours > 12) return null;
    return seconds((hours % 12) + (half[1].toLowerCase() === 'p' ? 12 : 0), minutes, secs);
}

/** The first valid date in the text: its time in ms (midnight) and where it ends; else null. */
function findDate(text: string, order: DateOrder): { ms: number; end: number } | null {
    const patterns: [RegExp, (m: RegExpExecArray) => number | null][] = [
        [/(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g, (m) => time(+m[1], +m[2], +m[3])], // 2026-01-31
        [
            /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/g, // 31/01/2026
            (m) => (order === 'DMY' ? time(+m[3], +m[2], +m[1]) : time(+m[3], +m[1], +m[2])),
        ],
        [
            /(?<![\d:])(\d{1,2})\s+(\d{1,2})\s+(\d{4})(?!\d)/g, // 31 01 2026, its parts on separate lines
            (m) => (order === 'DMY' ? time(+m[3], +m[2], +m[1]) : time(+m[3], +m[1], +m[2])),
        ],
        [
            /(?<!\d)(\d{1,2})[\s-]+([a-z]{3,})\.?,?[\s-]+(\d{4})(?!\d)/gi, // 31 Jan 2026, 31-Jan-2026
            (m) => (monthName(m[2]) ? time(+m[3], monthName(m[2])!, +m[1]) : null),
        ],
        [
            /(?<![a-z])([a-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})(?!\d)/gi, // Jan 31, 2026
            (m) => (monthName(m[1]) ? time(+m[3], monthName(m[1])!, +m[2]) : null),
        ],
    ];
    for (const [pattern, read] of patterns) {
        for (const m of text.matchAll(pattern)) {
            const ms = read(m as RegExpExecArray);
            if (ms !== null) return { ms, end: m.index! + m[0].length };
        }
    }
    return null;
}

function monthName(name: string): number | null {
    const i = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
    return i < 0 ? null : i + 1;
}

/** A valid date as ms, else null (31/02 is not a date). */
function time(year: number, month: number, day: number, h = 0, min = 0, sec = 0): number | null {
    const d = new Date(Date.UTC(year, month - 1, day, h, min, sec));
    return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? d.getTime() : null;
}

const TEXT = new Intl.Collator('en', { sensitivity: 'base' });
const NATURAL = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/**
 * Returns the kind the values look like: all numbers, else all dates, else all times, else `natural` if any mixes
 * letters and digits, else `text`. Empty values are left out; a date or a time is found whatever is around it.
 *
 * @example
 * For the values 27/05/2011 x1:06 and 28/05/2011 x9:15
 *   detectKind returns 'date'
 * and for K5:22 and K11:40
 *   detectKind returns 'time'
 */
export function detectKind(values: readonly string[], order: DateOrder = 'DMY'): SortKind {
    const shown = values.map((v) => v.trim()).filter(Boolean);
    if (shown.length && shown.every((v) => asNumber(v) !== null)) return 'number';
    if (shown.length && shown.every((v) => asDate(v, order) !== null)) return 'date';
    if (shown.length && shown.every((v) => asTime(v) !== null)) return 'time';
    if (shown.some((v) => /\d/.test(v) && /[a-z]/i.test(v))) return 'natural';
    return 'text';
}

/**
 * Compares two values of a kind: negative if `a` comes first in ascending order.
 *
 * @throws Error if one is not of the kind (a date column with "soon")
 */
export function compareAs(kind: SortKind, a: string, b: string, order: DateOrder = 'DMY'): number {
    if (kind === 'number' || kind === 'date' || kind === 'time') {
        const read = (v: string) => (kind === 'number' ? asNumber(v) : kind === 'date' ? asDate(v, order) : asTime(v));
        const [x, y] = [read(a), read(b)];
        for (const [value, parsed] of [
            [a, x],
            [b, y],
        ] as const) {
            if (parsed === null) throw new Error(`"${value}" is not a ${kind}`);
        }
        return x! - y!;
    }
    return (kind === 'text' ? TEXT : NATURAL).compare(a.trim(), b.trim());
}

/** Where a list is out of order: the first pair that is the wrong way round. */
export interface OutOfOrder {
    /** Position of the first of the two, from 1, counting the values checked. */
    position: number;
    first: string;
    second: string;
}

/**
 * The first pair out of order, or null if the values are sorted. Equal values may be in any order; empty values
 * are skipped, as grids put them first or last.
 */
export function firstOutOfOrder(
    values: readonly string[],
    direction: SortDirection,
    kind: SortKind,
    order: DateOrder = 'DMY',
): OutOfOrder | null {
    const shown = values.map((v) => v.trim()).filter(Boolean);
    const sign = direction === 'asc' ? 1 : -1;
    for (let i = 0; i + 1 < shown.length; i++) {
        if (sign * compareAs(kind, shown[i], shown[i + 1], order) > 0) {
            return { position: i + 1, first: shown[i], second: shown[i + 1] };
        }
    }
    return null;
}
