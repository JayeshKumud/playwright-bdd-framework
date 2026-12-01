import type { Locator } from '@playwright/test';
import type { LookupMode } from './Healer';

/** Finds the element now: the original locator, or a healed one. */
export type Resolve = (mode: LookupMode) => Promise<Locator>;

/** Locator methods that make another locator; on a healing locator they make another healing locator. */
const CHAINED = new Set([
    'locator',
    'within',
    'getByTestId',
    'getByAltText',
    'getByLabel',
    'getByPlaceholder',
    'getByText',
    'getByTitle',
    'getByRole',
    'filter',
    'visible',
    'describe',
    'first',
    'last',
    'nth',
    'and',
    'or',
]);

/** Locator methods that talk to the browser (they return a promise): the element is resolved first. */
const ASYNC = new Set([
    'check',
    'click',
    'dblclick',
    'dispatchEvent',
    'dragTo',
    'drop',
    'evaluateAll',
    'fill',
    'highlight',
    'hideHighlight',
    'elementHandle',
    'elementHandles',
    'focus',
    'blur',
    'count',
    'normalize',
    'getAttribute',
    'hover',
    'innerHTML',
    'innerText',
    'inputValue',
    'isChecked',
    'isDisabled',
    'isEditable',
    'isEnabled',
    'isHidden',
    'isVisible',
    'press',
    'ariaSnapshot',
    'ariaSnapshotJSON',
    'selectOption',
    'setChecked',
    'setInputFiles',
    'tap',
    'textContent',
    'type',
    'pressSequentially',
    'uncheck',
    'all',
    'allInnerTexts',
    'allTextContents',
    'waitFor',
    'waitForFunction',
    'boundingBox',
    'evaluate',
    'evaluateHandle',
    'clear',
    'screenshot',
    'scrollIntoViewIfNeeded',
    'selectText',
    // what expect(locator).toBeVisible(), toHaveText(), ... call: assertions resolve the element too
    '_expect',
]);

/** Methods that may legitimately find nothing: they never start a heal (an earlier heal is still used). */
const CHECKS = new Set([
    'count',
    'isVisible',
    'isHidden',
    'all',
    'elementHandles',
    'allInnerTexts',
    'allTextContents',
    'evaluateAll',
]);

/** Assertions that pass when the element is missing. */
const ABSENCE_EXPECTATIONS = new Set(['to.be.hidden', 'to.be.detached', 'to.have.count']);

/** Whether a call may heal: actions and positive assertions do, counts and "is it gone?" checks do not. */
function modeOf(method: string, args: unknown[]): LookupMode {
    if (CHECKS.has(method)) return 'check';
    if (method === 'waitFor') {
        const state = (args[0] as { state?: string } | undefined)?.state;
        return state === 'hidden' || state === 'detached' ? 'check' : 'heal';
    }
    if (method === '_expect') {
        const options = args[1] as { isNot?: boolean } | undefined;
        return options?.isNot || ABSENCE_EXPECTATIONS.has(String(args[0])) ? 'check' : 'heal';
    }
    return 'heal';
}

/**
 * A Locator that resolves its element through the scenario's Healer each time it is used, so page objects keep
 * returning `Locator` and steps keep writing `await el.get('searchInput').fill(name)` and
 * `await expect(el.get('heading')).toBeVisible()`. The same as Java's `SmartLocator.locator()`, which is called on
 * every use; in TypeScript, where finding an element is asynchronous, the lookup happens inside the call instead:
 *
 * - every method that talks to the browser (click, fill, textContent, the assertions of `expect` ...) first resolves
 *   the element, then runs on the original or the healed locator;
 * - `first()`, `nth()`, `locator()`, `filter()` ... return a healing locator too: the element is healed, then the
 *   same chain is applied to it;
 * - everything else (`page()`, `toString()`, the locator's own selector) is the original locator's.
 *
 * @param original the locator of the selector in the locator file
 * @param resolve  finds the element now (Healer.resolve)
 */
export function healingLocator(original: Locator, resolve: Resolve): Locator {
    return new Proxy(original, {
        get(target, property) {
            if (typeof property === 'string' && CHAINED.has(property)) {
                return (...args: unknown[]) => {
                    const call = (locator: Locator) =>
                        (locator as unknown as Record<string, (...a: unknown[]) => Locator>)[property](...args);
                    return healingLocator(call(target), async (mode) => call(await resolve(mode)));
                };
            }
            if (typeof property === 'string' && ASYNC.has(property)) {
                return async (...args: unknown[]) => {
                    const locator = (await resolve(modeOf(property, args))) as unknown as Record<
                        string,
                        (...a: unknown[]) => unknown
                    >;
                    return locator[property](...args);
                };
            }
            const value = Reflect.get(target, property, target);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
}
