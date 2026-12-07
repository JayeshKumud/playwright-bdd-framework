import { expect, Locator } from '@playwright/test';
import { PageComponent } from '../PageComponent';

/**
 * The Unique window, opened from the Price window's dropdown. The app loads it into the Price window itself, so no
 * new browser window appears.
 *
 * The elements below are a reference: examples of each way Playwright finds an element, chains and `describe()`
 * included. Other page objects keep to one call, two at most. Replace them with the window's real ones.
 *
 * @example
 * const unique = await windows.switchToWindow<UniquePage>(Window.UNIQUE_WINDOW);
 * await unique.saveButton.click();
 */
export class UniquePage extends PageComponent {
    /** The window's title. */
    static readonly TITLE = 'Unique Window';

    // --- By role: buttons, links, headings, fields, checkboxes, rows ... (the first choice)

    /** A button by its name. */
    readonly saveButton = this.page.getByRole('button', { name: 'Save' });

    /** A button by its exact name ("Save" and not "Save as"). */
    readonly exactSaveButton = this.page.getByRole('button', { name: 'Save', exact: true });

    /** A link. */
    readonly helpLink = this.page.getByRole('link', { name: 'Help' });

    /** A heading of a given level. */
    readonly heading = this.page.getByRole('heading', { name: 'Unique Window', level: 1 });

    /** A text field by its label or name. */
    readonly nameField = this.page.getByRole('textbox', { name: 'Name', exact: true });

    /** A ticked checkbox. */
    readonly checkedBox = this.page.getByRole('checkbox', { checked: true });

    /** A tab that is selected. */
    readonly selectedTab = this.page.getByRole('tab', { selected: true });

    // --- By what the user reads

    /** Text anywhere in an element: "Welcome back, Ada" matches. */
    readonly welcomeText = this.page.getByText('Welcome back');

    /** Exactly this text, whole and case-sensitive ("Ready" and not "Ready soon"). */
    readonly readyStatus = this.page.getByText('Ready', { exact: true });

    /** A field by its label. */
    readonly emailField = this.page.getByLabel('Email');

    /** A field by its placeholder. */
    readonly searchField = this.page.getByPlaceholder('Search by name');

    /** An image by its alt text. */
    readonly logo = this.page.getByAltText('Company logo');

    /** An element by its title (its tooltip). */
    readonly infoIcon = this.page.getByTitle('More information');

    // --- By test id (data-testid)

    /** An element by its test id. */
    readonly submitButton = this.page.getByTestId('submit');

    // --- By selector: CSS or XPath

    /** CSS: by id. */
    readonly panel = this.page.locator('#unique-panel');

    /** CSS: by class and attribute. */
    readonly primaryButton = this.page.locator("button.primary[type='submit']");

    /** XPath. */
    readonly footer = this.page.locator("//div[@class='unique-footer']");

    // --- Narrowing down

    /** The first of several. */
    readonly firstRow = this.page.getByRole('row').first();

    /** The last of several. */
    readonly lastRow = this.page.getByRole('row').last();

    /** The third of several (counted from 0). */
    readonly thirdRow = this.page.getByRole('row').nth(2);

    /** Rows that contain a text. */
    readonly activeRows = this.page.getByRole('row').filter({ hasText: 'Active' });

    /** Rows that do not contain a text. */
    readonly rowsWithoutDraft = this.page.getByRole('row').filter({ hasNotText: 'Draft' });

    /** Rows that contain an element. */
    readonly rowsWithCheckbox = this.page.getByRole('row').filter({ has: this.page.getByRole('checkbox') });

    /** Rows that do not contain an element. */
    readonly rowsWithoutButton = this.page.getByRole('row').filter({ hasNot: this.page.getByRole('button') });

    /** Only the visible ones. */
    readonly visibleMessages = this.page.locator('.message').filter({ visible: true });

    /** An element inside another. */
    readonly panelApply = this.panel.getByRole('button', { name: 'Apply' });

    // --- Combining

    /** Both at once: a Save button that is also enabled. */
    readonly enabledSave = this.saveButton.and(this.page.locator(':enabled'));

    /** Either one: whichever of the two the page shows. */
    readonly saveOrSubmit = this.saveButton.or(this.submitButton).first();

    // --- Special cases

    /** May legitimately be missing: on plainPage, never healed. */
    readonly noDataMessage = this.plainPage.getByText('No data found');

    /** Inside an iframe: works, but is not healed. */
    readonly editorBody = this.page.frameLocator('#editor').locator('body');

    /** Named for reports and traces with describe(). */
    readonly closeButton = this.page.getByRole('button', { name: 'Close' }).describe('close button');

    /**
     * A value from the caller: each value is its own element for healing.
     *
     * @param name - text the row shows
     */
    row(name: string): Locator {
        return this.page.getByRole('row').filter({ hasText: name });
    }

    /**
     * A button inside a row.
     *
     * @param name - text the row shows
     * @param button - the button's name
     */
    rowButton(name: string, button: string): Locator {
        return this.row(name).getByRole('button', { name: button });
    }

    /** Checks the title. Add a check of an element only this window has. */
    async verifyDisplayed(): Promise<this> {
        await expect(this.page).toHaveTitle(UniquePage.TITLE);
        await this.shared().waitUntilReady();
        return this;
    }
}
