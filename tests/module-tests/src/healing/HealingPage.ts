import * as path from 'path';
import type { Locator, Page } from '@playwright/test';
import { Healer } from './Healer';
import { codeLocator, plainArgument } from './HealingLocator';

/** Page methods that find elements. */
const FINDERS = new Set([
    'locator',
    'getByRole',
    'getByText',
    'getByLabel',
    'getByPlaceholder',
    'getByAltText',
    'getByTitle',
    'getByTestId',
]);

/** Paths in heal reports are relative to this folder. */
const ROOT = path.resolve(__dirname, '..', '..');

/** Healing files, skipped when finding the page object's line. */
const HEALING_CODE = /[\\/]src[\\/]healing[\\/](HealingPage|HealingLocator)\.[cm]?[jt]s$/i;

/** The Playwright page inside each healing page. */
const plainPages = new WeakMap<object, Page>();

/**
 * The Playwright page a healing page wraps; its locators never heal.
 *
 * @param page - a healing or plain page
 */
export function plainPage(page: Page): Page {
    return plainPages.get(page) ?? page;
}

/**
 * A Page whose `locator()` and `getBy*()` heal, and everything chained on them. Iframes are not healed.
 *
 * @example
 * readonly signIn = this.page.getByRole('button', { name: 'Sign in' });
 *
 * @param page - the window
 * @param owner - the page object's name, the key's first part
 */
export function healingPage(page: Page, owner: string): Page {
    const window = plainPage(page);
    const proxy = new Proxy(window, {
        get(target, property) {
            if (typeof property === 'string' && FINDERS.has(property)) {
                return (...args: unknown[]) => {
                    const locator = (target as unknown as Record<string, (...a: unknown[]) => Locator>)[property](
                        ...args.map(plainArgument),
                    );
                    if (!Healer.of(target).settings.enabled) return locator;
                    return codeLocator(locator, { owner, file: callSite() }, (element, mode) =>
                        Healer.of(target).resolve(target, element, mode),
                    );
                };
            }
            const value = Reflect.get(target, property, target);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
    plainPages.set(proxy, window);
    return proxy;
}

/** The page object line creating a locator, like `src/pages/shared/SharedElements.ts:50`. */
function callSite(): string {
    const frames = (new Error().stack ?? '').split('\n').slice(1);
    for (const frame of frames) {
        const at = frame.trim().replace(/^at\s+/, '');
        const location = /\((.+)\)$/.exec(at)?.[1] ?? at;
        const match = /^(.+?\.[cm]?[jt]s):(\d+):\d+$/.exec(location);
        if (!match) continue;
        const file = match[1];
        if (file.includes('node_modules') || HEALING_CODE.test(file)) continue;
        return `${path.relative(ROOT, file).split(path.sep).join('/')}:${match[2]}`;
    }
    return 'a page object';
}
