import { Keys, scenarioName, suffixOf } from '../../core/keys';
import { uniqueEmail, uniqueSuffix } from '../../core/unique';
import { expect, Given, Then, When } from '../../fixtures/test';

// Steps of the customers page. Names in the features are made unique per scenario ("Ada Lovelace" becomes
// "Ada Lovelace 3f9c2a1b"), so parallel scenarios never see each other's customers. The page is opened by its URL in
// the first window, so the steps that open it make it the current page (windows.makeCurrent): the grid steps
// (windows.current().grid()) then read its table.

Given('I am on the customers page', async ({ pages, windows }) => {
    await windows.makeCurrent(await pages.customers().open());
});

When('I search the customers page for that customer', async ({ pages, windows, data }) => {
    await windows.makeCurrent(await pages.customers().open());
    await pages.customers().search(data.get(Keys.CUSTOMER).name);
});

When("I search the customers page for this scenario's customers", async ({ pages, windows, data }) => {
    await windows.makeCurrent(await pages.customers().open());
    await pages.customers().search(suffixOf(data));
});

// Customers named "<tag> #1" ... "<tag> #n", created through the API with a tag no other scenario has.
Given('{int} customers share a unique name tag', async ({ customersApi, data }, count: number) => {
    const tag = data.put(Keys.NAME_TAG, `Batch ${uniqueSuffix()}`);
    for (let i = 1; i <= count; i++) await customersApi.create({ name: `${tag} #${i}`, email: uniqueEmail() });
});

When('I search the customers page for that tag', async ({ pages, windows, data }) => {
    await windows.makeCurrent(await pages.customers().open());
    await pages.customers().search(data.get(Keys.NAME_TAG));
});

When('I go to the next page', async ({ pages }) => {
    await pages.customers().nextPage();
});

When('I go to the previous page', async ({ pages }) => {
    await pages.customers().previousPage();
});

Then('the page shows {int} customer(s) and {string}', async ({ pages }, count: number, indicator: string) => {
    await expect(pages.customers().rows()).toHaveCount(count);
    await expect(pages.customers().pageIndicator()).toHaveText(indicator);
});

// The page searched for the customer shows no row for it (the API delete is checked by "that customer no longer exists").
Then('the customer no longer appears in the customer list', async ({ pages, windows, data }) => {
    await windows.makeCurrent(await pages.customers().open());
    await pages.customers().search(data.get(Keys.CUSTOMER).name);
    await expect(pages.customers().noResultsMessage()).toHaveText('No customers found.');
});

When('I search the customers page for a name that matches nobody', async ({ pages, windows, data }) => {
    await windows.makeCurrent(await pages.customers().open());
    await pages.customers().search(`nobody ${suffixOf(data)}`);
});

When(
    'I add a customer named {string} through the form',
    async ({ pages, windows, customersApi, data }, name: string) => {
        const unique = scenarioName(data, name);
        await windows.makeCurrent(await pages.customers().open());
        await pages.customers().addCustomer(unique, uniqueEmail());
        // The form gives no id back: look it up, keep it for later steps, and have it deleted after the scenario.
        const [created] = await customersApi.findByName(unique);
        expect(created, `customer "${unique}" was created`).toBeDefined();
        customersApi.track(created.id);
        data.put(Keys.CUSTOMER, created);
    },
);

Then('the results show only that customer with status {string}', async ({ pages, data }, status: string) => {
    const grid = await pages.customers().grid().waitUntilLoaded();
    const customer = data.get(Keys.CUSTOMER);
    expect(await grid.columnValues('Name')).toEqual([customer.name]);
    await expect(await grid.cells({ Name: customer.name }, 'Status')).toHaveText(status);
});

Then('the customer appears in the customer list', async ({ pages, windows, data }) => {
    const customer = data.get(Keys.CUSTOMER);
    await windows.makeCurrent(await pages.customers().open());
    await pages.customers().search(customer.name);
    const grid = await pages.customers().grid().waitUntilLoaded();
    await expect(await grid.cells({ Name: customer.name }, 'Email')).toHaveText(customer.email);
});

Then('the page says no customers were found', async ({ pages }) => {
    await expect(pages.customers().noResultsMessage()).toHaveText('No customers found.');
});

Then('the page shows {string}', async ({ pages }, text: string) => {
    await expect(pages.customers().pageIndicator()).toHaveText(text);
});
