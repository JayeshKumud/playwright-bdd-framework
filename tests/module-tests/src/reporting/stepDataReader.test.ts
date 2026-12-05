import * as fs from 'fs';
import { expect, test } from '@playwright/test';
import { readStepData, tableAsCsv } from './stepDataReader';

/** A feature file with a table, an escaped pipe, a comment between rows, a doc string and an outline. */
const FEATURE = [
    'Feature: Search', //                                  1
    '  Scenario: Table', //                                2
    '    When I apply the search', //                      3
    '      | bookings | Booking A | a \\| b |', //          4
    '      # a comment between rows', //                   5
    '      | days     | Monday    |        |', //          6
    '    Then the page shows', //                          7
    '      """', //                                        8
    '      {', //                                          9
    '        "name": "Ada"', //                            10
    '      }', //                                          11
    '      """', //                                        12
    '  Scenario Outline: Outline', //                      13
    '    When I search for', //                            14
    '      | name   | <name> |', //                        15
    '    Examples:', //                                    16
    '      | name |', //                                   17
    '      | Ada  |', //                                   18
    '      | Alan |', //                                   19
].join('\n');

test.describe('readStepData', () => {
    let file: string;
    test.beforeEach(async ({}, testInfo) => {
        file = testInfo.outputPath('search.feature');
        fs.writeFileSync(file, FEATURE);
    });

    test("reads a step's data table, unescaping pipes and skipping comments", () => {
        expect(readStepData(file, 3)).toEqual({
            kind: 'table',
            rows: [
                ['bookings', 'Booking A', 'a | b'],
                ['days', 'Monday', ''],
            ],
        });
    });

    test("reads a step's doc string without the step's indentation", () => {
        expect(readStepData(file, 7)).toEqual({ kind: 'docString', text: '{\n  "name": "Ada"\n}' });
    });

    test("fills an outline's placeholders from the scenario's example row", () => {
        expect(readStepData(file, 14, 19)).toEqual({ kind: 'table', rows: [['name', 'Alan']] });
    });

    test('a step without a table or doc string has none', () => {
        expect(readStepData(file, 2)).toBeUndefined();
    });
});

test('tableAsCsv quotes cells with commas, quotes and line breaks', () => {
    expect(
        tableAsCsv([
            ['a', 'b,c'],
            ['say "hi"', 'x\ny'],
        ]),
    ).toBe('a,"b,c"\n"say ""hi""","x\ny"');
});
