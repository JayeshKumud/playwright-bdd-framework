import { expect, test } from '@playwright/test';
import { Fingerprint } from './Fingerprint';
import { score, tokens } from './HealingScorer';

// The real elements of the sample app's customers page, the same cases as agentic-qa-java's HealingScorerTest.
const SEARCH_INPUT: Fingerprint = {
    tag: 'input',
    id: 'search-input',
    name: 'q',
    type: 'text',
    placeholder: 'Search by name',
};
const NAME_INPUT: Fingerprint = {
    tag: 'input',
    id: 'new-customer-name',
    name: 'name',
    type: 'text',
    placeholder: 'Name',
};
const ADD_BUTTON: Fingerprint = { tag: 'button', id: 'add-customer-button', type: 'submit', text: 'Add Customer' };
const SEARCH_BUTTON: Fingerprint = { tag: 'button', id: 'search-button', type: 'submit', text: 'Search' };

test.describe('HealingScorer', () => {
    test('an identical element scores 1', () => {
        expect(score(SEARCH_INPUT, SEARCH_INPUT)).toBeCloseTo(1, 9);
    });

    test('a renamed id still scores high', () => {
        const renamed = { ...SEARCH_INPUT, id: 'customer-search' };
        expect(score(SEARCH_INPUT, renamed)).toBeCloseTo(0.8, 2); // docs/healing.md, worked example 1
    });

    test('a similar-looking neighbour scores low', () => {
        expect(score(SEARCH_INPUT, NAME_INPUT)).toBeLessThan(0.4);
    });

    test('a renamed button beats the other button clearly', () => {
        const renamed = { ...ADD_BUTTON, id: 'create-customer' };
        const right = score(ADD_BUTTON, renamed);
        const wrong = score(ADD_BUTTON, SEARCH_BUTTON);
        expect(right).toBeCloseTo(0.68, 2); // worked example 2
        expect(wrong).toBeCloseTo(0.39, 2);
        expect(right - wrong).toBeGreaterThanOrEqual(0.15);
    });

    test('an empty fingerprint scores 0', () => {
        expect(score({}, SEARCH_INPUT)).toBe(0);
    });

    test('only the properties of the baseline count', () => {
        expect(score({ tag: 'input', name: 'q' }, { ...SEARCH_INPUT, id: 'anything-else' })).toBe(1);
    });

    test('classes are compared by overlap', () => {
        expect(score({ classes: ['btn', 'primary'] }, { classes: ['btn', 'secondary'] })).toBeCloseTo(1 / 3, 9);
    });

    test('words are split at anything that is not a letter or digit, in lower case', () => {
        expect([...tokens('Search_by-Name 2')]).toEqual(['search', 'by', 'name', '2']);
        expect(tokens(undefined).size).toBe(0);
    });
});
