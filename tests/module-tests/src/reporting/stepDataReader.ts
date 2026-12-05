import * as fs from 'fs';

/**
 * The data table or doc string of a Gherkin step, read from its feature file, for the reports: playwright-bdd passes
 * it to the step function only, so the BeforeStep hook (src/fixtures/test.ts) reads it here and attaches it to the
 * step. In a Scenario Outline, `<placeholders>` are filled in from the scenario's example row.
 *
 *   When I apply the search on the Price window      ->  { kind: 'table', rows: [['bookings', 'Booking A'], ...] }
 *     | bookings | Booking A |
 */
export type StepData = { kind: 'table'; rows: string[][] } | { kind: 'docString'; text: string };

/** The lines of each feature file read so far. */
const cache = new Map<string, string[]>();

/**
 * @param featureFile - the feature file's full path
 * @param stepLine - the step's line in it, counted from 1
 * @param exampleLine - in a Scenario Outline: the line of the scenario's example row, counted from 1
 * @returns the step's table or doc string, or undefined if it has neither (or the file can't be read)
 */
export function readStepData(featureFile: string, stepLine: number, exampleLine?: number): StepData | undefined {
    const lines = featureLines(featureFile);
    const values = exampleLine ? exampleValues(lines, exampleLine - 1) : {};
    const table = tableAt(lines, stepLine);
    if (table.length) return { kind: 'table', rows: table.map((row) => row.map((cell) => filled(cell, values))) };
    const text = docStringAt(lines, stepLine);
    return text === undefined ? undefined : { kind: 'docString', text: filled(text, values) };
}

/**
 * @param rows - a data table's rows
 * @returns the table as CSV, which Allure shows as a table
 */
export function tableAsCsv(rows: string[][]): string {
    return rows.map((row) => row.map(csvCell).join(',')).join('\n');
}

/** The lines of a feature file, read once; none if it can't be read. */
function featureLines(file: string): string[] {
    if (!cache.has(file)) cache.set(file, fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : []);
    return cache.get(file)!;
}

/** The table rows starting at a line index (the line after the step); comment lines between rows are skipped. */
function tableAt(lines: string[], start: number): string[][] {
    const rows: string[][] = [];
    for (let i = start; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.startsWith('#')) continue;
        if (!line.startsWith('|')) break;
        rows.push(cells(line));
    }
    return rows;
}

/** The doc string starting at a line index (`"""` or ```` ``` ````), without the step's indentation; or undefined. */
function docStringAt(lines: string[], start: number): string | undefined {
    const open = lines[start]?.match(/^(\s*)("""|```)/);
    if (!open) return undefined;
    const [, indent, fence] = open;
    const end = lines.findIndex((line, i) => i > start && line.trim() === fence);
    if (end < 0) return undefined;
    return lines
        .slice(start + 1, end)
        .map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line.trimStart()))
        .join('\n');
}

/** The cells of a table row: split at `|` that are not escaped, `\|`, `\\` and `\n` unescaped. */
function cells(row: string): string[] {
    const parts = row.slice(1, row.endsWith('|') ? -1 : undefined).split(/(?<!\\)\|/);
    return parts.map((cell) => cell.trim().replace(/\\\|/g, '|').replace(/\\n/g, '\n').replace(/\\\\/g, '\\'));
}

/** The values of an outline's example row by their header: the first row of the row's table is the header. */
function exampleValues(lines: string[], rowIndex: number): Record<string, string> {
    if (!lines[rowIndex]?.trim().startsWith('|')) return {};
    let header = rowIndex;
    while (header > 0 && lines[header - 1].trim().startsWith('|')) header--;
    const names = cells(lines[header].trim());
    const values = cells(lines[rowIndex].trim());
    return Object.fromEntries(names.map((name, i) => [name, values[i] ?? '']));
}

/** A cell or doc string with its `<placeholders>` filled in; unknown ones stay as they are. */
function filled(text: string, values: Record<string, string>): string {
    return text.replace(/<([^<>]+)>/g, (all, name: string) => values[name] ?? all);
}

/** A CSV cell, quoted when it holds a comma, a quote or a line break. */
function csvCell(cell: string): string {
    return /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}
