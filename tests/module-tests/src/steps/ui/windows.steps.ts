import { DataTable } from 'playwright-bdd';
import { Window, windowOf } from '../../pages/Window';
import { When, Then } from '../../fixtures/test';

// Steps that move between the app's windows (WindowNavigator.switchToWindow), the same as agentic-qa-java's
// WindowSteps. After a switch, the steps of that window act on it. The fixed steps ("I open the Price Booking
// window") pass a Window; "I switch to the ... window" takes the window's text from the feature (windowOf).
//
//   When I open the Price Booking window
//   And I open the filter on the Price window
//   And I apply the search on the Price window
//     | bookings | Booking A | Booking C |
//     | days     | Monday    | Friday    |
//   And I open the Customer window
//   And I go back to the "Price Booking" window
//   Then the Price window is displayed
//   When I open the Unique window
//   And I go back to the "Home" window

When('I switch to the {string} window', async ({ windows }, window: string) => {
    await windows.switchToWindow(windowOf(window));
});

When('I go back to the {string} window', async ({ windows }, window: string) => {
    await windows.switchToWindow(windowOf(window));
});

When('I open the Price Booking window', async ({ windows }) => {
    await windows.switchToWindow(Window.PRICE_BOOKING);
});

// The Customer Window option is in the Price Booking window's dropdown, so open that first.
When('I open the Customer window', async ({ windows }) => {
    await windows.switchToWindow(Window.CUSTOMER_WINDOW);
});

// The same from any window: goes to the Price window first (opened from the current page's dropdown if it is not
// open yet, else brought to the front without a click), checks it, then opens the Customer window from its dropdown.
When('I open the Customer window from the Price window', async ({ windows }) => {
    await windows.switchToWindow(Window.PRICE_BOOKING);
    await windows.switchToWindow(Window.CUSTOMER_WINDOW);
});

// The Unique Window option is in the Price Booking window's dropdown; the app shows Unique in that same window.
When('I open the Unique window', async ({ windows }) => {
    await windows.switchToWindow(Window.UNIQUE_WINDOW);
});

// Opening the window checks its title and that it has loaded; this also checks its own elements (Search Data).
Then('the Price window is displayed', async ({ pages }) => {
    await pages.price().verifyDisplayed();
});

When('I open the filter on the Price window', async ({ pages }) => {
    await pages.price().openFilter();
});

// One row per field with its values across; empty cells are skipped and a missing row selects nothing.
When('I apply the search on the Price window', async ({ pages }, table: DataTable) => {
    const rows = new Map(table.raw().map(([field, ...values]) => [field, values.filter((v) => v.trim() !== '')]));
    await pages.price().applySearchs(rows.get('bookings') ?? [], rows.get('days') ?? []);
});
