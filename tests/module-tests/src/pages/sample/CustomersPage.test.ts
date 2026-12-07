import { expect, test } from '@playwright/test';
import { Healer } from '../../healing/Healer';
import { CustomersPage } from './CustomersPage';

// the sample app's forms after a release renamed two ids (the self-healing scenarios)
const RENAMED =
    '<form><input id="customer-search" name="q" type="text" placeholder="Search by name">' +
    '<button id="search-button" type="submit">Search</button></form>' +
    '<form><input id="new-customer-name" name="name" type="text" placeholder="Name">' +
    '<input id="new-customer-email" name="email" type="email" placeholder="Email">' +
    '<button id="create-customer" type="submit">Add Customer</button></form>';

test('CustomersPage heals renamed ids from the baseline (healing/fingerprints.dev-z.json)', async ({ page }) => {
    await page.setContent(RENAMED);
    const customers = new CustomersPage(page);
    await customers.searchInput.fill('Ada');
    await expect(page.locator('#customer-search')).toHaveValue('Ada');
    await customers.addButton.waitFor();
    expect(
        Healer.of(page)
            .events()
            .map((h) => [h.key, h.newSelector]),
    ).toEqual([
        ["CustomersPage > locator('#search-input')", "getByPlaceholder('Search by name', { exact: true })"],
        [
            "CustomersPage > locator('#add-customer-button')",
            "getByRole('button', { name: 'Add Customer', exact: true })",
        ],
    ]);
});
