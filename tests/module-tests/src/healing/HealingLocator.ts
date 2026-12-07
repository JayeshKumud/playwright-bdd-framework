import type { Locator } from '@playwright/test';
import type { ElementDefinition, LookupMode } from './Healer';

/** Finds the element now: the original or a healed locator. */
export type Resolve = (mode: LookupMode) => Promise<Locator>;

/** Methods that return another locator. */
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

/** Methods that talk to the browser: the element is resolved first. */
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
    // called by expect(locator) assertions
    '_expect',
]);

/** Methods that may rightly find nothing: they never start a heal. */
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

/** Whether a call may heal: actions and positive assertions do; counts and absence checks do not. */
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
 * A self-healing Locator for a locator file entry. Browser calls resolve the element first; chained calls heal the
 * entry, then apply the chain.
 *
 * @param original - the entry's locator
 * @param resolve - finds the element now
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

/** Where a page object's locator comes from. */
export interface CodeOrigin {
    /** The page object class: the key's first part. */
    owner: string;
    /** The line it is written on. */
    file: string;
    /** The name from `.describe()`. */
    description?: string;
}

/** Finds an element now. */
export type ResolveElement = (element: ElementDefinition, mode: LookupMode) => Promise<Locator>;

/** The Playwright locator inside each healing locator. */
const plainLocators = new WeakMap<object, Locator>();

/**
 * The Playwright locator a healing locator wraps, for code that must never heal.
 *
 * @param locator - a healing or plain locator
 */
export function plainLocator(locator: Locator): Locator {
    return plainLocators.get(locator) ?? locator;
}

/** An argument with healing locators unwrapped, for Playwright. */
export function plainArgument(arg: unknown): unknown {
    if (arg && typeof arg === 'object') {
        const plain = plainLocators.get(arg);
        if (plain) return plain;
        const options = arg as { has?: Locator; hasNot?: Locator };
        if (options.has || options.hasNot) {
            return {
                ...options,
                ...(options.has ? { has: plainLocator(options.has) } : {}),
                ...(options.hasNot ? { hasNot: plainLocator(options.hasNot) } : {}),
            };
        }
    }
    return arg;
}

/**
 * A self-healing Locator for a locator written in a page object. Each chained call is a new element, keyed
 * `<page class> > <locator code>`; `.describe()` names it without changing the key.
 *
 * @param original - the Playwright locator
 * @param origin - the page object and line
 * @param resolve - finds the element now
 * @param code - the code for the key
 */
export function codeLocator(
    original: Locator,
    origin: CodeOrigin,
    resolve: ResolveElement,
    code: string = String(original),
): Locator {
    const element: ElementDefinition = {
        key: `${origin.owner} > ${code}`,
        description: origin.description ?? code,
        selector: code,
        file: origin.file,
        heal: true,
        locator: original,
    };
    const proxy = new Proxy(original, {
        get(target, property) {
            if (typeof property === 'string' && CHAINED.has(property)) {
                return (...args: unknown[]) => {
                    const child = (target as unknown as Record<string, (...a: unknown[]) => Locator>)[property](
                        ...args.map(plainArgument),
                    );
                    // describe() keeps the key
                    if (property === 'describe')
                        return codeLocator(child, { ...origin, description: String(args[0]) }, resolve, code);
                    return codeLocator(child, origin, resolve);
                };
            }
            if (typeof property === 'string' && ASYNC.has(property)) {
                return async (...args: unknown[]) => {
                    const locator = (await resolve(element, modeOf(property, args))) as unknown as Record<
                        string,
                        (...a: unknown[]) => unknown
                    >;
                    return locator[property](...args.map(plainArgument));
                };
            }
            const value = Reflect.get(target, property, target);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
    plainLocators.set(proxy, original);
    return proxy;
}
