import { expect, Locator, Page } from '@playwright/test';

/** For tests: checks a locator finds exactly the one element `selector` finds. */
export async function expectSameElement(page: Page, locator: Locator, selector: string): Promise<void> {
    await expect(locator, `${locator} finds one element`).toHaveCount(1);
    const expected = await page.locator(selector).elementHandle();
    expect(await locator.evaluate((el, e) => el === e, expected), `${locator} is ${selector}`).toBe(true);
}
