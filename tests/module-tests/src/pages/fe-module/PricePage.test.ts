import { test } from '@playwright/test';
import { env } from '../../config/env';
import { FingerprintStore } from '../../healing/FingerprintStore';
import { Healer } from '../../healing/Healer';
import { expectSameElement } from '../expectSameElement';
import { PricePage } from './PricePage';

/** Each locator finds the element its old CSS selector found, and not the look-alikes next to it. */
const PRICE = `
  <title>Price Booking</title>
  <button type="button" data-testid="search"><div>Search Data</div></button>
  <button type="button" data-testid="search"><div>Search Data again</div></button>
  <button data-testid="filter">Filter</button>
  <div class="dropdownk2-container"><p>TEST1</p><input data-testid="dropdownk2-input"></div>
  <div class="dropdownk2-container"><p>TEST2</p><input data-testid="dropdownk2-input"></div>
  <div class="dropdownk2-container"><p>TEST10</p><input data-testid="dropdownk2-input"></div>
  <ul class="dropdownK5"><li><p>Option A</p></li><li><p>Option AB</p></li></ul>`;

test.describe('PricePage locators', () => {
    test.beforeEach(async ({ page }) => {
        new Healer(FingerprintStore.inMemory(), { ...env.healing, enabled: true }).attachTo(page.context());
        await page.setContent(PRICE);
    });

    test('find the same elements as the old selectors', async ({ page }) => {
        const price = new PricePage(page);
        await expectSameElement(
            page,
            price.searchDataButton,
            "button[type='button'][data-testid='search']:has(div:text-is('Search Data'))",
        );
        await expectSameElement(page, price.filterButton, "[data-testid='filter']");
        for (const label of ['TEST1', 'TEST2']) {
            await expectSameElement(
                page,
                price.dropdownInput(label),
                `div.dropdownk2-container:has(p:text-is('${label}')) input[data-testid='dropdownk2-input']`,
            );
        }
        await expectSameElement(page, price.dropdownList, 'ul.dropdownK5');
        await expectSameElement(page, price.dropdownOption('Option A'), "ul.dropdownK5 li p:text-is('Option A')");
    });
});
