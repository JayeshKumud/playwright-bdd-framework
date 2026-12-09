import { expect, test } from '@playwright/test';
import {
    asDate,
    asNumber,
    asTime,
    compareAs,
    detectKind,
    firstOutOfOrder,
    quoted,
    readAs,
    sortKind,
} from './SortOrder';

test.describe('SortOrder', () => {
    test('numbers: by value, with commas, signs, currency and percent', () => {
        expect(['7', '1,250.50', '-3', '$20', '15%'].map(asNumber)).toEqual([7, 1250.5, -3, 20, 15]);
        expect(asNumber('12a')).toBeNull();
        expect(firstOutOfOrder(['2', '10', '100'], 'asc', 'number')).toBeNull();
        // as text, "10" would come before "2"
        expect(firstOutOfOrder(['10', '2'], 'asc', 'number')).toEqual({ position: 1, first: '10', second: '2' });
    });

    test('dates: ISO, day-first or month-first, and month names', () => {
        const jan31 = Date.UTC(2026, 0, 31);
        expect(
            ['2026-01-31', '31/01/2026', '31.01.2026', '31 Jan 2026', 'January 31, 2026'].map((d) => asDate(d)),
        ).toEqual([jan31, jan31, jan31, jan31, jan31]);
        expect(asDate('03/04/2026')).toBe(Date.UTC(2026, 3, 3)); // 3 April
        expect(asDate('03/04/2026', 'MDY')).toBe(Date.UTC(2026, 2, 4)); // March 4
        expect(asDate('31/02/2026')).toBeNull(); // no such day
        expect(asDate('soon')).toBeNull();
        expect(firstOutOfOrder(['31/12/2025', '05/01/2026', '20/01/2026'], 'asc', 'date')).toBeNull();
        expect(firstOutOfOrder(['05/01/2026', '31/12/2025'], 'asc', 'date')?.position).toBe(1);
    });

    test('text: alphabetical, ignoring case and accents', () => {
        expect(firstOutOfOrder(['ada', 'Alan', 'Émile', 'grace'], 'asc', 'text')).toBeNull();
        expect(firstOutOfOrder(['grace', 'Émile', 'Alan', 'ada'], 'desc', 'text')).toBeNull();
        expect(firstOutOfOrder(['Alan', 'ada'], 'asc', 'text')).toEqual({
            position: 1,
            first: 'Alan',
            second: 'ada',
        });
    });

    test('dates with letters mixed in: the letters are left out, the time kept', () => {
        expect(asDate('27/05/2011 x1:06')).toBe(Date.UTC(2011, 4, 27, 1, 6));
        expect(asDate('Due 27/05/2011')).toBe(Date.UTC(2011, 4, 27));
        expect(asDate('31 Jan 2026')).toBe(Date.UTC(2026, 0, 31)); // month names still read
        // the same day: the time decides
        expect(firstOutOfOrder(['27/05/2011 x1:06', '27/05/2011 x9:15', '28/05/2011 x0:30'], 'asc', 'date')).toBeNull();
        expect(firstOutOfOrder(['27/05/2011 x9:15', '27/05/2011 x1:06'], 'asc', 'date')?.position).toBe(1);
    });

    test('times: with a letter, seconds, am and pm, over 24 hours', () => {
        expect(['K5:22', '5:22', '14:05:30', '2:30 pm', '2:30pm', 'K2:30 PM', '12:15 am', '27:15'].map(asTime)).toEqual(
            [19320, 19320, 50730, 52200, 52200, 52200, 900, 98100],
        );
        expect(['5:75', '13:00 pm', 'Pam', 'K5'].map(asTime)).toEqual([null, null, null, null]);
        // by time, not as text: K11:40 comes after K5:22
        expect(firstOutOfOrder(['K5:22', 'B9:01', 'K11:40'], 'asc', 'time')).toBeNull();
        expect(firstOutOfOrder(['K11:40', 'K5:22'], 'asc', 'time')).toEqual({
            position: 1,
            first: 'K11:40',
            second: 'K5:22',
        });
        expect(() => firstOutOfOrder(['5:22', 'soon'], 'asc', 'time')).toThrow('"soon" is not a time');
    });

    test('what a date or a time was read as, for messages', () => {
        expect(readAs('date', '27/05/2011 x9:15')).toBe('2011-05-27 09:15');
        expect(readAs('date', 'Due 27/05/2011')).toBe('2011-05-27');
        expect(readAs('date', '31 Jan 2026')).toBe('2026-01-31');
        expect(readAs('time', 'K5:22')).toBe('05:22');
        expect(readAs('time', 'K14:05:30')).toBe('14:05:30');
        expect(readAs('time', '2:30 pm')).toBe('14:30');
        expect([readAs('date', 'soon'), readAs('number', '12')]).toEqual([null, null]);
    });

    test('a date or a time is found whatever is around it: lines, brackets, dashes', () => {
        const may27 = Date.UTC(2011, 4, 27, 1, 6);
        expect(
            [
                '27/05/2011\nx1:06',
                '[27/05/2011] - x1:06 (UTC)',
                '27/05/2011, x1:06:00.000',
                'On 27-May-2011 at 1:06',
            ].map((v) => asDate(v)),
        ).toEqual([may27, may27, may27, may27]);
        expect(['(K5:22)', 'K5:22\nshift', 'G-5:22 pm', '05:22:00.250'].map(asTime)).toEqual([
            19320, 19320, 62520, 19320,
        ]);
        // a date or a time on several lines: the cell is built from several elements
        expect(asDate('22\n/05/2011\nx1:06')).toBe(Date.UTC(2011, 4, 22, 1, 6));
        expect(asDate('22 / 05 / 2011')).toBe(Date.UTC(2011, 4, 22));
        expect(['14\n:05', 'X1\n:06', '02 : 15 pm'].map(asTime)).toEqual([50700, 3960, 51300]);
        expect(detectKind(['22\n/05/2011\nx1:06', '27\n/05/2011\nx9:15'])).toBe('date');
        // as a grid shows them: each part on its own line, no separator in the date
        const shown = ['22\n\n03\n\n2023\n10\n:\n01', '01\n\n04\n\n2023\n02\n:\n00', '27\n\n10\n\n2024\nB1\n:\n10'];
        expect(shown.map((v) => asDate(v))).toEqual([
            Date.UTC(2023, 2, 22, 10, 1),
            Date.UTC(2023, 3, 1, 2, 0),
            Date.UTC(2024, 9, 27, 1, 10),
        ]);
        expect(detectKind(shown)).toBe('date');
        expect(firstOutOfOrder(shown, 'asc', 'date')).toBeNull();
        expect(readAs('date', shown[0])).toBe('2023-03-22 10:01');
        expect(['14\n:\n29', 'B1\n:\n40', '02\n:\n30'].map(asTime)).toEqual([52140, 6000, 9000]);
        expect(detectKind(['14\n:\n29', 'B1\n:\n40', 'G1\n:\n30'])).toBe('time');
        // invisible characters and look-alike colons, as some grids put between a time's parts
        expect(['14\u200b\n:\n29', '14\n\uff1a\n29', '\u200e14\u200f:29'].map(asTime)).toEqual([52140, 52140, 52140]);
        expect(detectKind(['14\u200b\n:\n29', 'B1\n\uff1a\n40'])).toBe('time');
        expect(quoted('14\u200b\n:29')).toBe('"14\\u200b\\n:29"');
        // a time inside a longer number is not one
        expect(asTime('125:221')).toBeNull();
        expect(detectKind(['27/05/2011\nx1:06', '(28/05/2011) x9:15'])).toBe('date');
    });

    test('natural: codes like A1:3 compare their numbers as numbers', () => {
        const codes = ['A1:3', 'A1:21', 'A2:5', 'C3:55', 'C10:1'];
        expect(firstOutOfOrder(codes, 'asc', 'natural')).toBeNull();
        expect(firstOutOfOrder([...codes].reverse(), 'desc', 'natural')).toBeNull();
        // as text, "A1:21" would come before "A1:3", and "C10" before "C3"
        expect(firstOutOfOrder(['A1:21', 'A1:3'], 'asc', 'natural')?.first).toBe('A1:21');
        expect(compareAs('text', 'C10:1', 'C3:55')).toBeLessThan(0);
        expect(compareAs('natural', 'C10:1', 'C3:55')).toBeGreaterThan(0);
    });

    test('works out the kind: numbers, else dates, else natural if letters and digits mix, else text', () => {
        expect(detectKind(['1', '20', '3.5'])).toBe('number');
        expect(detectKind(['2026-01-31', '31/12/2025'])).toBe('date');
        expect(detectKind(['27/05/2011 x1:06', '28/05/2011 x9:15'])).toBe('date');
        expect(detectKind(['K5:22', 'K11:40'])).toBe('time');
        expect(detectKind(['A1:21', 'C3:55'])).toBe('time'); // a letter and a time
        expect(detectKind(['A1:3', 'C10:75'])).toBe('natural'); // not times: one-digit minutes, 75 minutes
        expect(detectKind(['Ada', 'Grace'])).toBe('text');
        expect(detectKind(['1', '', '2'])).toBe('number'); // empty cells left out
    });

    test('equal and empty values: any order; a value of the wrong kind fails', () => {
        expect(firstOutOfOrder(['1', '1', '', '2'], 'asc', 'number')).toBeNull();
        expect(() => firstOutOfOrder(['1', 'n/a'], 'asc', 'number')).toThrow('"n/a" is not a number');
    });

    test('kind names in a table', () => {
        expect([sortKind('Number'), sortKind('Time'), sortKind('auto'), sortKind('')]).toEqual([
            'number',
            'time',
            undefined,
            undefined,
        ]);
        expect(() => sortKind('colour')).toThrow('is not a sort kind');
    });
});
