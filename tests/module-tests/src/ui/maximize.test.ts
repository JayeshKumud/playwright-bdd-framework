import { expect, Page, test } from '@playwright/test';
import { maximizeWindows } from './maximize';

/** maximizeWindows fills the screen with every window, popups sized by the app included. Runs headless. */
test.use({ viewport: null });

/** The window's outer size and the screen's available size. */
const sizes = (page: Page) =>
    page.evaluate(() => ({
        window: [window.outerWidth, window.outerHeight],
        screen: [screen.availWidth, screen.availHeight],
    }));

test.describe('maximizeWindows', () => {
    test('maximizes the first window and every popup opened after it', async ({ page }) => {
        await page.goto('about:blank');
        await maximizeWindows(page.context());
        const first = await sizes(page);
        expect(first.window, 'the first window').toEqual(first.screen);

        const [popup] = await Promise.all([
            page.waitForEvent('popup'),
            page.evaluate(() => {
                window.open('about:blank', '_blank', 'width=400,height=300');
            }),
        ]);
        await expect
            .poll(async () => (await sizes(popup)).window, { message: 'the popup, opened at 400 x 300' })
            .toEqual(first.screen);
    });
});
