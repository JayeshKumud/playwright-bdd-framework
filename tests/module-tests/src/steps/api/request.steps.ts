import { DataTable } from 'playwright-bdd';
import { Customer, CustomerInput, customerStatus } from '../../api/model/Customer';
import { Keys, suffixOf } from '../../core/keys';
import { Logger } from '../../core/log';
import { RequestTemplate } from '../../core/RequestTemplate';
import { putVariable, resolve } from '../../core/variables';
import { expect, Given, Then, When } from '../../fixtures/test';

// JSON requests read from a template (testdata/requests/<name>.json), changed at run time by the next steps,
// checked, sent to the API, and then used on the page. Templates may hold {unique} (the scenario's suffix, so
// "Ada Lovelace {unique}" is the name the GUI steps look for) and ${variables} saved by an earlier step.
//
//   Given I load the "create-customer" request template
//   When I update the request
//     | name   | Grace Hopper {unique} |
//     | status | inactive              |
//   Then the request field "status" is "inactive"
//   When I send the request to create a customer
//   And I search the customers page for the request's name
//   Then the page shows the customer as in the request

const log = Logger.of(__filename);

// ------------------------------------------------------------------ load and change

Given('I load the {string} request template', async ({ data }, name: string) => {
    const request = data.put(Keys.REQUEST, RequestTemplate.load(data, name));
    log.info('Loaded request template {}: {}', name, request.toString());
});

// A two-column table: | field path | value |
When('I update the request', async ({ data }, table: DataTable) => {
    const request = data.get(Keys.REQUEST);
    for (const [fieldPath, value] of table.raw()) request.set(fieldPath, value);
    log.info('Request {} is now: {}', request.name, request.toString());
});

When('I set the request field {string} to {string}', async ({ data }, fieldPath: string, value: string) => {
    data.get(Keys.REQUEST).set(fieldPath, value);
});

When('I remove the request field {string}', async ({ data }, fieldPath: string) => {
    data.get(Keys.REQUEST).remove(fieldPath);
});

// Saves customerId, customerName, customerEmail and customerStatus of "that customer", for ${...} in templates.
Given("I save the customer's fields as variables", async ({ data }) => {
    const { id, name, email, status } = data.get(Keys.CUSTOMER);
    putVariable(data, 'customerId', String(id));
    putVariable(data, 'customerName', name);
    putVariable(data, 'customerEmail', email);
    putVariable(data, 'customerStatus', status);
});

// ------------------------------------------------------------------ check the request

Then('the request field {string} is {string}', async ({ data }, fieldPath: string, expected: string) => {
    const request = data.get(Keys.REQUEST);
    const want = resolve(
        data,
        expected.replace(/\{unique\}/g, () => suffixOf(data)),
    );
    expect(request.text(fieldPath), `request field "${fieldPath}" of ${request.toString()}`).toBe(want);
});

Then('the request has the fields {string}', async ({ data }, fields: string) => {
    const request = data.get(Keys.REQUEST);
    for (const field of fields.split(',').map((f) => f.trim())) {
        const value = request.get(field);
        expect(
            value === undefined || value === null || value === '',
            `request field "${field}" is set in ${request.toString()}`,
        ).toBe(false);
    }
});

Then('the request field {string} matches {string}', async ({ data }, fieldPath: string, pattern: string) => {
    const request = data.get(Keys.REQUEST);
    expect(request.text(fieldPath), `request field "${fieldPath}"`).toMatch(new RegExp(pattern));
});

Then('the request field {string} has {int} item(s)', async ({ data }, fieldPath: string, count: number) => {
    const value = data.get(Keys.REQUEST).get(fieldPath);
    expect(Array.isArray(value), `request field "${fieldPath}" is a list`).toBe(true);
    expect((value as unknown[]).length, `items in request field "${fieldPath}"`).toBe(count);
});

// ------------------------------------------------------------------ send it

When('I send the request to create a customer', async ({ customersApi, data }) => {
    const response = await customersApi.createResponse(customerInput(data.get(Keys.REQUEST).body));
    data.put(Keys.RESPONSE, response);
    if (response.ok()) {
        const customer = (await response.json()) as Customer;
        customersApi.track(customer.id);
        data.put(Keys.CUSTOMER, customer);
        log.info('Created customer {} from the request', customer.id);
    }
});

When('I send the request to update that customer', async ({ customersApi, data }) => {
    const id = data.get(Keys.CUSTOMER).id;
    const response = await customersApi.updateResponse(id, customerInput(data.get(Keys.REQUEST).body));
    data.put(Keys.RESPONSE, response);
    if (response.ok()) data.put(Keys.CUSTOMER, (await response.json()) as Customer);
});

// The request's "customers" list, one POST each; every one is deleted after the scenario.
When('I create the customers of the request', async ({ customersApi, data }) => {
    const list = data.get(Keys.REQUEST).get('customers');
    expect(Array.isArray(list), 'the request has a "customers" list').toBe(true);
    const created: Customer[] = [];
    for (const item of list as Record<string, unknown>[]) created.push(await customersApi.create(customerInput(item)));
    data.put(Keys.CUSTOMERS, created);
    log.info(
        'Created {} customers from the request: {}',
        created.length,
        created.map((c) => c.id),
    );
});

Then('the response matches the request', async ({ data }) => {
    const request = data.get(Keys.REQUEST);
    const body = (await data.get(Keys.RESPONSE).json()) as Record<string, unknown>;
    expect(body, `the response has the fields of the request ${request.toString()}`).toMatchObject(request.body);
});

// ------------------------------------------------------------------ use it on the page

When("I search the customers page for the request's name", async ({ pages, data }) => {
    await pages.customers().open();
    await pages.customers().search(String(data.get(Keys.REQUEST).get('name')));
});

Then('the page shows the customer as in the request', async ({ pages, data }) => {
    const request = data.get(Keys.REQUEST);
    const name = String(request.get('name'));
    const grid = await pages.customers().grid().waitUntilLoaded();
    await expect(await grid.cells({ Name: name }, 'Email')).toHaveText(String(request.get('email')));
    await expect(await grid.cells({ Name: name }, 'Status')).toHaveText(String(request.get('status')));
});

Then('the customers page shows the customers of the request', async ({ pages, data }) => {
    const list = data.get(Keys.REQUEST).get('customers') as Record<string, unknown>[];
    await pages.customers().open();
    await pages.customers().search(suffixOf(data));
    const grid = await pages.customers().grid().waitUntilLoaded();
    await expect(pages.customers().rows()).toHaveCount(list.length);
    for (const customer of list) {
        await expect(await grid.cells({ Name: String(customer.name) }, 'Status')).toHaveText(String(customer.status));
    }
});

// A search template: | query | expected.rows | expected.indicator |
When('I search the customers page with the request', async ({ pages, data }) => {
    await pages.customers().open();
    await pages.customers().search(String(data.get(Keys.REQUEST).get('query')));
});

Then('the page shows what the request expects', async ({ pages, data }) => {
    const request = data.get(Keys.REQUEST);
    await expect(pages.customers().rows()).toHaveCount(Number(request.get('expected.rows')));
    await expect(pages.customers().pageIndicator()).toHaveText(String(request.get('expected.indicator')));
});

/** The customer fields of a request: name, email and status. */
function customerInput(body: Record<string, unknown>): CustomerInput {
    return {
        name: String(body.name),
        email: String(body.email),
        status: customerStatus(String(body.status ?? 'active')),
    };
}
