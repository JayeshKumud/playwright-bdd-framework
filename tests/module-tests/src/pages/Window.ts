import { HomePage } from './fe-module/HomePage';
import { PricePage } from './fe-module/PricePage';
import { UniquePage } from './fe-module/UniquePage';
import { PageComponent } from './PageComponent';
import { PageType } from './PageComponentFactory';
import { GenericPage } from './shared/GenericPage';

/**
 * The app's windows, the same as agentic-qa-java's Window enum: each is the text of the dropdown option that opens it,
 * which is also its title, and has a page object ({@link pageOf}). `windows.switchToWindow` takes these. Adding a
 * window: one line here with its exact option text, and its page class in {@link WINDOW_PAGES}.
 *
 * @example
 * await windows.switchToWindow(Window.PRICE_BOOKING);     // opens it from the current window's dropdown
 * await windows.switchToWindow(Window.CUSTOMER_WINDOW);   // from the Price Booking window's dropdown
 * await windows.switchToWindow(Window.UNIQUE_WINDOW);     // from Price Booking; replaces it in the same window
 * await windows.switchToWindow(Window.HOME);              // the scenario's first window
 */
export enum Window {
    /** The scenario's first window. Not a dropdown option; it is never opened, only switched to. */
    HOME = 'Home',
    /** Option "Price Booking" of the home page's dropdown (PricePage). */
    PRICE_BOOKING = 'Price Booking',
    /** Option "Customer Window" of the Price Booking window's dropdown. */
    CUSTOMER_WINDOW = 'Customer Window',
    /** Option "Unique Window" of the Price Booking window's dropdown (UniquePage): it replaces Price Booking. */
    UNIQUE_WINDOW = 'Unique Window',
}

/**
 * The page object class of each window, the second value of agentic-qa-java's Window enum (`PRICE_BOOKING("Price
 * Booking", PricePage.class)`): a TypeScript enum holds only its text, so the classes are listed here. A window with
 * no page object of its own uses {@link GenericPage}.
 */
export const WINDOW_PAGES: Readonly<Record<Window, PageType<PageComponent>>> = {
    [Window.HOME]: HomePage,
    [Window.PRICE_BOOKING]: PricePage,
    [Window.CUSTOMER_WINDOW]: GenericPage,
    [Window.UNIQUE_WINDOW]: UniquePage,
};

/**
 * @param window - one of the app's windows
 * @returns its page object class, the same as Java's `window.page()`
 */
export function pageOf(window: Window): PageType<PageComponent> {
    return WINDOW_PAGES[window];
}

/**
 * A window by its text, for steps that get it from a feature file.
 *
 * @param text - the window's dropdown option text, exactly as shown, like `Price Booking`
 * @returns the window
 * @throws Error if no window has that text (the message lists the known ones)
 *
 * @example
 * await windows.switchToWindow(windowOf('Price Booking'));
 */
export function windowOf(text: string): Window {
    const found = Object.values(Window).find((w) => w === text);
    if (!found) {
        const known = JSON.stringify(Object.values(Window));
        throw new Error(`No window "${text}". Known: ${known}. Add it to Window in src/pages/Window.ts.`);
    }
    return found;
}
