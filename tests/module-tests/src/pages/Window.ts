import { HomePage } from './fe-module/HomePage';
import { PricePage } from './fe-module/PricePage';
import { UniquePage } from './fe-module/UniquePage';
import { PageComponent } from './PageComponent';
import { PageType } from './PageComponentFactory';
import { GenericPage } from './shared/GenericPage';

/**
 * The app's windows: each value is the dropdown option that opens it, and its title. Add a window here and its page
 * class in {@link WINDOW_PAGES}.
 *
 * @example
 * await windows.switchToWindow(Window.PRICE_BOOKING);
 */
export enum Window {
    /** The scenario's first window; only switched to. */
    HOME = 'Home',
    /** From the home page's dropdown (PricePage). */
    PRICE_BOOKING = 'Price Booking',
    /** A window without its own page object. */
    CUSTOMER_WINDOW = 'Customer Window',
    /** Replaces the Price window (UniquePage). */
    UNIQUE_WINDOW = 'Unique Window',
}

/** Each window's page object class; {@link GenericPage} if it has none. */
export const WINDOW_PAGES: Readonly<Record<Window, PageType<PageComponent>>> = {
    [Window.HOME]: HomePage,
    [Window.PRICE_BOOKING]: PricePage,
    [Window.CUSTOMER_WINDOW]: GenericPage,
    [Window.UNIQUE_WINDOW]: UniquePage,
};

/** A window's page object class. */
export function pageOf(window: Window): PageType<PageComponent> {
    return WINDOW_PAGES[window];
}

/**
 * A window by its text, for steps.
 *
 * @throws Error if no window has that text
 */
export function windowOf(text: string): Window {
    const found = Object.values(Window).find((w) => w === text);
    if (!found) {
        const known = JSON.stringify(Object.values(Window));
        throw new Error(`No window "${text}". Known: ${known}. Add it to Window in src/pages/Window.ts.`);
    }
    return found;
}
