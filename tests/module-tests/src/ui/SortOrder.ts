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
 * Letters mixed into a date or a time are left out: `27/05/2011 x1:06` is 27 May 2011, 1:06, and `K5:22` is 5:22.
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
 * Returns the date and time a cell shows, in ms, else null: `2026-01-31` (with a time, if any), `31/01/2026` (also
 * with `-` or `.`, and a time; `order` says which is the day), `31 Jan 2026`, `Jan 31, 2026`. Letters mixed in are
 * left out.
 *
 * @example
 * For the cell 27/05/2011 x1:06
 *   asDate('27/05/2011 x1:06') returns the time of 27 May 2011, 1:06
 */
export function asDate(value: string, order: DateOrder = 'DMY'): number | null {
    return parseDate(value.trim(), order) ?? parseDate(withoutLetters(value), order);
}

/**
 * Returns the time a cell shows, in seconds, else null: `5:22`, `14:05:30`, `2:30 pm`, also over 24 hours (`27:15`).
 * Letters mixed in are left out, except am and pm.
 *
 * @example
 * For the cell K5:22
 *   asTime('K5:22') returns 19320 (5 hours and 22 minutes)
 */
export function asTime(value: string): number | null {
    const s = value.trim();
    const half = /\s*(?<![a-z])([ap])\.?m\.?$/i.exec(s); // am or pm at the end, not the end of a word
    const m = /^(\d{1,3}):(\d{2})(?::(\d{2}))?$/.exec(withoutLetters(half ? s.slice(0, half.index) : s));
    if (!m) return null;
    const [hours, minutes, secs] = [+m[1], +m[2], +(m[3] ?? 0)];
    if (!half) return seconds(hours, minutes, secs);
    if (hours < 1 || hours > 12) return null;
    return seconds((hours % 12) + (half[1].toLowerCase() === 'p' ? 12 : 0), minutes, secs);
}

/**
 * Returns what a date or time cell was read as, when letters had to be left out to read it, else null: for
 * messages, so a failure shows what was compared.
 *
 * @example
 * For the cell 27/05/2011 x9:15
 *   readAs('date', '27/05/2011 x9:15') returns '2011-05-27 09:15'
 * and for K5:22
 *   readAs('time', 'K5:22') returns '05:22'
 * and for 31/01/2026, read as it is
 *   readAs('date', '31/01/2026') returns null
 */
export function readAs(kind: SortKind, value: string, order: DateOrder = 'DMY'): string | null {
    const pad = (n: number) => String(n).padStart(2, '0');
    const clock = (total: number) =>
        `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}` +
        (total % 60 ? `:${pad(total % 60)}` : '');
    if (kind === 'date' && parseDate(value.trim(), order) === null) {
        const ms = asDate(value, order);
        if (ms === null) return null;
        const d = new Date(ms);
        const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
        const secs = (ms / 1000) % 86400;
        return secs ? `${day} ${clock(secs)}` : day;
    }
    if (kind === 'time' && /[a-z]/i.test(value.replace(/\s*(?<![a-z])[ap]\.?m\.?$/i, ''))) {
        const secs = asTime(value);
        return secs === null ? null : clock(secs);
    }
    return null;
}

/** Seconds since midnight, else null when the minutes or seconds are 60 or more. */
function seconds(hours: number, minutes: number, secs: number): number | null {
    return minutes < 60 && secs < 60 ? hours * 3600 + minutes * 60 + secs : null;
}

/** The value without its letters, its spaces collapsed: `27/05/2011 x1:06` is `27/05/2011 1:06`. */
function withoutLetters(value: string): string {
    return value
        .replace(/[a-z]+/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** A date in one of the formats asDate reads, as it is. */
function parseDate(s: string, order: DateOrder): number | null {
    if (!s) return null;
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
    if (m) return time(+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
    if (m) {
        const [day, month] = order === 'DMY' ? [+m[1], +m[2]] : [+m[2], +m[1]];
        return time(+m[3], month, day, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
    }
    m = /^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/i.exec(s); // 31 Jan 2026
    if (m) return monthName(m[2]) && time(+m[3], monthName(m[2])!, +m[1]);
    m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(s); // Jan 31, 2026
    if (m) return monthName(m[1]) && time(+m[3], monthName(m[1])!, +m[2]);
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
 * letters and digits, else `text`. Empty values are left out; letters mixed into a date or a time are too.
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
