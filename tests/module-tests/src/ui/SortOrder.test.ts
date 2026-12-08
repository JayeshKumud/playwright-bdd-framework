import { expect, test } from '@playwright/test';
import { asDate, asNumber, compareAs, detectKind, firstOutOfOrder, sortDirection, sortKind } from './SortOrder';

test.describe('SortOrder', () => {
    test('numbers: by value, with commas, signs, currency and percent', () => {
        expect(['7', '1,250.50', '-3', '$20', '15%'].map(asNumber)).toEqual([7, 1250.5, -3, 20, 15]);
        expect(asNumber('12a')).toBeNull();
        expect(firstOutOfOrder(['2', '10', '100'], 'ascending', 'number')).toBeNull();
        // as text, "10" would come before "2"
        expect(firstOutOfOrder(['10', '2'], 'ascending', 'number')).toEqual({ position: 1, first: '10', second: '2' });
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
        expect(firstOutOfOrder(['31/12/2025', '05/01/2026', '20/01/2026'], 'ascending', 'date')).toBeNull();
        expect(firstOutOfOrder(['05/01/2026', '31/12/2025'], 'ascending', 'date')?.position).toBe(1);
    });

    test('text: alphabetical, ignoring case and accents', () => {
        expect(firstOutOfOrder(['ada', 'Alan', 'Émile', 'grace'], 'ascending', 'text')).toBeNull();
        expect(firstOutOfOrder(['grace', 'Émile', 'Alan', 'ada'], 'descending', 'text')).toBeNull();
        expect(firstOutOfOrder(['Alan', 'ada'], 'ascending', 'text')).toEqual({
            position: 1,
            first: 'Alan',
            second: 'ada',
        });
    });

    test('natural: codes like A1:21 compare their numbers as numbers', () => {
        const codes = ['A1:3', 'A1:21', 'A2:5', 'C3:55', 'C10:1'];
        expect(firstOutOfOrder(codes, 'ascending', 'natural')).toBeNull();
        expect(firstOutOfOrder([...codes].reverse(), 'descending', 'natural')).toBeNull();
        // as text, "A1:21" would come before "A1:3", and "C10" before "C3"
        expect(firstOutOfOrder(['A1:21', 'A1:3'], 'ascending', 'natural')?.first).toBe('A1:21');
        expect(compareAs('text', 'C10:1', 'C3:55')).toBeLessThan(0);
        expect(compareAs('natural', 'C10:1', 'C3:55')).toBeGreaterThan(0);
    });

    test('works out the kind: numbers, else dates, else natural if letters and digits mix, else text', () => {
        expect(detectKind(['1', '20', '3.5'])).toBe('number');
        expect(detectKind(['2026-01-31', '31/12/2025'])).toBe('date');
        expect(detectKind(['A1:21', 'C3:55'])).toBe('natural');
        expect(detectKind(['Ada', 'Grace'])).toBe('text');
        expect(detectKind(['1', '', '2'])).toBe('number'); // empty cells left out
    });

    test('equal and empty values: any order; a value of the wrong kind fails', () => {
        expect(firstOutOfOrder(['1', '1', '', '2'], 'ascending', 'number')).toBeNull();
        expect(() => firstOutOfOrder(['1', 'n/a'], 'ascending', 'number')).toThrow('"n/a" is not a number');
    });

    test('step words', () => {
        expect(['ascending', 'ASC', 'descending', 'desc'].map(sortDirection)).toEqual([
            'ascending',
            'ascending',
            'descending',
            'descending',
        ]);
        expect(() => sortDirection('sideways')).toThrow('use ascending or descending');
        expect([sortKind('Number'), sortKind('auto'), sortKind('')]).toEqual(['number', undefined, undefined]);
        expect(() => sortKind('colour')).toThrow('is not a sort kind');
    });
});
