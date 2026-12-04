/**
 * The app's windows, the same as agentic-qa-java's Window enum: each is the text of the dropdown option that opens it,
 * which is also its title. `windows.switchToWindow` takes these. Adding a window: one line, with its exact option text.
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
