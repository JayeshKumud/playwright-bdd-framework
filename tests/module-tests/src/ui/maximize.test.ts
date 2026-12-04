import { expect, Page, test } from '@playwright/test';
import { maximizeWindows } from './maximize';

/**
 * maximizeWindows on a real browser: every window of the context fills the screen, also a popup the app opened with
 * a size of its own (Chromium would keep that size). Headless Chromium has a screen too (800 x 600), so this runs
 * without showing a window. No viewport, as with MAXIMIZE=true: pages use the real window size.
 */
test.use({ viewport: null });

/** @returns the window's outer size and the screen's available size */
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
