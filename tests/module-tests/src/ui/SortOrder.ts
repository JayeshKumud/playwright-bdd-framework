/**
 * How values compare when checking a grid column's sorting. No browser: pure functions, used by
 * {@link GridActions.verifySorted}.
 *
 * | Kind      | For                                  | Compares                                              |
 * |-----------|--------------------------------------|-------------------------------------------------------|
 * | `number`  | `7`, `1,250.50`, `-3`, `$20`, `15%`  | by value                                              |
 * | `date`    | `2026-01-31`, `31/01/2026`, `31 Jan 2026` | by date (day before month in `31/01/2026`, by default) |
 * | `text`    | `Ada`, `alan`, `Grace Hopper`        | alphabetically, ignoring case and accents             |
 * | `natural` | `A1:21`, `C3:55`, `Item 10`          | text, with the numbers inside compared as numbers     |
 */

/** How a column's values compare. `auto` works it out from the values. */
export type SortKind = 'number' | 'date' | 'text' | 'natural';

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
export const SORT_KINDS: readonly SortKind[] = ['number', 'date', 'text', 'natural'];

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
 * A date shown in a cell, as a time in ms, else null: `2026-01-31` (with a time, if any), `31/01/2026` (also with
 * `-` or `.`; `order` says which is the day), `31 Jan 2026`, `Jan 31, 2026`.
 */
export function asDate(value: string, order: DateOrder = 'DMY'): number | null {
    const s = value.trim();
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
 * The kind the values look like: all numbers, else all dates, else `natural` if any mixes letters and digits
 * (`A1:21`), else `text`. Empty values are left out.
 */
export function detectKind(values: readonly string[], order: DateOrder = 'DMY'): SortKind {
    const shown = values.map((v) => v.trim()).filter(Boolean);
    if (shown.length && shown.every((v) => asNumber(v) !== null)) return 'number';
    if (shown.length && shown.every((v) => asDate(v, order) !== null)) return 'date';
    if (shown.some((v) => /\d/.test(v) && /[a-z]/i.test(v))) return 'natural';
    return 'text';
}

/**
 * Compares two values of a kind: negative if `a` comes first in ascending order.
 *
 * @throws Error if one is not of the kind (a date column with "soon")
 */
export function compareAs(kind: SortKind, a: string, b: string, order: DateOrder = 'DMY'): number {
    if (kind === 'number' || kind === 'date') {
        const read = (v: string) => (kind === 'number' ? asNumber(v) : asDate(v, order));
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
