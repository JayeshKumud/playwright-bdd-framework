import { Page } from '@playwright/test';
import { CustomersAppPage } from './CustomersAppPage';
import { CustomersPage } from './CustomersPage';
import { GsnPage } from './GsnPage';
import { HomePage } from './HomePage';
import { KlmPage } from './KlmPage';
import { LoginPage } from './LoginPage';
import { PricePage } from './PricePage';
import { UniquePage } from './UniquePage';
import { WindowNavigator } from './WindowNavigator';

/** A page object class: anything built from the window it works on. */
export type PageType<T> = new (page: Page) => T;

/**
 * The page objects of one scenario, the same as agentic-qa-java's `Pages`. Steps ask for the `pages` fixture:
 *
 *   When('I search the customers page for that customer', async ({ pages, data }) => {
 *     await pages.customers().open();
 *     await pages.customers().search(data.get(Keys.CUSTOMER).name);
 *   });
 *
 *   await (await pages.price()).openFilter();
 *
 * Playwright creates one `Pages` per scenario (a fixture), so parallel scenarios never share page objects. A page
 * object is created on first use and the same instance is returned after that, as long as it is asked for on the
 * same window. A page is only created when a step asks for it, so API-only scenarios never open a browser.
 *
 * Moving between windows is {@link WindowNavigator}'s job (`windows.switchToWindow(Window.PRICE_BOOKING)`); after
 * that the method here for that window (`price()`, `unique()`) returns the page object of that window. Those
 * methods are async because they look the window up by its title; they do not switch to it.
 *
 * Adding a page: give it a method here that calls {@link get}, for example
 * `orders(): OrdersPage { return this.get(OrdersPage, this.windows.first); }`.
 */
export class Pages {
  /** Per window, the page objects created on it; a closed window and its page objects are garbage collected. */
  private readonly created = new WeakMap<Page, Map<PageType<unknown>, unknown>>();

  /** @param windows the scenario's windows */
  constructor(private readonly windows: WindowNavigator) {}

  /** @return the real application's home page, on the scenario's first window */
  home(): HomePage {
    return this.get(HomePage, this.windows.first);
  }

  /** @return the real application's login page, on the scenario's first window (before sign in, after log out) */
  login(): LoginPage {
    return this.get(LoginPage, this.windows.first);
  }

  /** @return the customers page, on the scenario's first window */
  customers(): CustomersPage {
    return this.get(CustomersPage, this.windows.first);
  }

  /** @return the customers app (the demo frontend), on the scenario's first window */
  customersApp(): CustomersAppPage {
    return this.get(CustomersAppPage, this.windows.first);
  }

  /**
   * The Price window. Open it first with `windows.switchToWindow(Window.PRICE_BOOKING)`.
   *
   * @return the Price window's page object, without switching to it
   * @throws Error if no open window shows Price Booking (for example after the Unique window replaced it)
   */
  async price(): Promise<PricePage> {
    return this.get(PricePage, await this.windows.window(PricePage.TITLE));
  }

  /**
   * The Unique window. Open it first with `windows.switchToWindow(Window.UNIQUE_WINDOW)`; it then shows in the
   * window that showed Price Booking, so use this, not `price()`, from then on.
   *
   * @return the Unique window's page object, without switching to it
   * @throws Error if no open window shows the Unique window
   */
  async unique(): Promise<UniquePage> {
    return this.get(UniquePage, await this.windows.window(UniquePage.TITLE));
  }

  /** @return the KLM GUI, on the scenario's first window */
  klm(): KlmPage {
    return this.get(KlmPage, this.windows.first);
  }

  /** @return the GSN GUI, on the scenario's first window */
  gsn(): GsnPage {
    return this.get(GsnPage, this.windows.first);
  }

  /**
   * Any page object of this scenario, for pages that have no named method yet.
   *
   * @param type   the page class, for example CustomersPage
   * @param window the window it works on (default: the window the scenario is on)
   * @return the scenario's instance of that page on that window, created on first use
   */
  get<T>(type: PageType<T>, window: Page = this.windows.current): T {
    let onWindow = this.created.get(window);
    if (!onWindow) this.created.set(window, (onWindow = new Map()));
    let pageObject = onWindow.get(type) as T | undefined;
    if (!pageObject) onWindow.set(type, (pageObject = new type(window)));
    return pageObject;
  }
}
