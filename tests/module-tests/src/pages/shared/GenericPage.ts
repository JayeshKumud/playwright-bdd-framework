import { Page } from '@playwright/test';
import { PageElements } from '../../ui/PageElements';
import { PageComponent } from '../PageComponent';
import { SharedElements } from './SharedElements';

/**
 * The page object of a window that has none of its own: the Customer window, or a window opened with
 * `windows.open(action, 'Report')`. It has everything every page has ({@link PageComponent}: title, shared elements,
 * the grid, the dropdown), with the shared locators (locators/common.json) as its elements, so `windows.current()`
 * is a page object whatever window the scenario is on.
 *
 * agentic-qa-java maps the Customer window to CustomersPage; here CustomersPage is the sample app's page, with its
 * own title, so the Customer window uses this one until it gets a page object.
 *
 * @example
 * await windows.switchToWindow(Window.CUSTOMER_WINDOW);
 * await windows.current().grid().waitUntilLoaded();
 */
export class GenericPage extends PageComponent {
    private readonly el: PageElements;

    /**
     * @param page - the window
     */
    constructor(page: Page) {
        super(page);
        this.el = new PageElements(page, SharedElements.LOCATORS);
    }

    /**
     * @returns the shared elements (locators/common.json)
     */
    elements(): PageElements {
        return this.el;
    }
}
