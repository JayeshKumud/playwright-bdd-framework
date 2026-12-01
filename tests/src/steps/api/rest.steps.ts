import { DataTable } from 'playwright-bdd';
import { HttpMethod, jsonPath } from '../../api/ApiClient';
import { Keys, suffixOf } from '../../core/keys';
import { ScenarioState } from '../../core/ScenarioState';
import { putVariable, resolve } from '../../core/variables';
import { expect, Then, When } from '../../fixtures/test';

// Steps for any REST API, with no code per API: send a request (a template loaded with "I load the ... request
// template", or no body), check the response, keep values of it for the next steps, and delete what was created.
// Paths are relative to BASE_URL, or full URLs; they may hold ${variables} and ${env:SETTING}.
//
//   Given I load the "create-customer" request template
//   When I send the request with POST to "/customers"
//   Then the API responds with status 201
//   And the response field "status" is "active"
//   When I save the response field "id" as "customerId"
//   And "/customers/${customerId}" is deleted after the scenario
//   When I send GET to "/customers/${customerId}"
//   Then the response field "name" is "Ada Lovelace {unique}"
//
// A new API: a request template in testdata/requests/ and a feature; a typed client only if many steps use it.

/** The path of a step: ${variables} and ${env:...} filled in. */
const pathOf = (data: ScenarioState, path: string) => resolve(data, path);

/** A value from a feature: {unique} and ${variables} filled in. */
const valueOf = (data: ScenarioState, value: string) =>
    resolve(
        data,
        value.replace(/\{unique\}/g, () => suffixOf(data)),
    );

const METHODS: readonly HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'];

function method(text: string): HttpMethod {
    const m = text.toUpperCase() as HttpMethod;
    if (!METHODS.includes(m)) throw new Error(`Unknown HTTP method "${text}": use ${METHODS.join(', ')}`);
    return m;
}

async function responseJson(data: ScenarioState): Promise<unknown> {
    const response = data.get(Keys.RESPONSE);
    const text = await response.text();
    try {
        return JSON.parse(text);
    } catch {
        throw new Error(`The response of ${response.url()} is not JSON: ${text.slice(0, 300)}`);
    }
}

async function field(data: ScenarioState, path: string): Promise<string> {
    const value = jsonPath(await responseJson(data), path);
    return typeof value === 'string' ? value : JSON.stringify(value);
}

// ------------------------------------------------------------------ send

When('I send the request with {word} to {string}', async ({ api, data }, verb: string, path: string) => {
    data.put(Keys.RESPONSE, await api.send(method(verb), pathOf(data, path), { body: data.get(Keys.REQUEST).body }));
});

When('I send {word} to {string}', async ({ api, data }, verb: string, path: string) => {
    data.put(Keys.RESPONSE, await api.send(method(verb), pathOf(data, path)));
});

// A two-column table of query parameters: | name | value |
When(
    'I send {word} to {string} with the query',
    async ({ api, data }, verb: string, path: string, table: DataTable) => {
        const query = Object.fromEntries(table.raw().map(([k, v]) => [k, valueOf(data, v)]));
        data.put(Keys.RESPONSE, await api.send(method(verb), pathOf(data, path), { query }));
    },
);

When('{string} is deleted after the scenario', async ({ api, data }, path: string) => {
    api.deleteAfterScenario(pathOf(data, path));
});

// ------------------------------------------------------------------ check and keep

Then('the response field {string} is {string}', async ({ data }, path: string, expected: string) => {
    expect(await field(data, path), `response field "${path}"`).toBe(valueOf(data, expected));
});

Then('the response field {string} matches {string}', async ({ data }, path: string, pattern: string) => {
    expect(await field(data, path), `response field "${path}"`).toMatch(new RegExp(pattern));
});

Then('the response field {string} has {int} item(s)', async ({ data }, path: string, count: number) => {
    const value = jsonPath(await responseJson(data), path);
    expect(Array.isArray(value), `response field "${path}" is a list`).toBe(true);
    expect((value as unknown[]).length, `items in response field "${path}"`).toBe(count);
});

// A two-column table: | field path | value |
Then('the response has', async ({ data }, table: DataTable) => {
    for (const [path, expected] of table.raw()) {
        expect(await field(data, path), `response field "${path}"`).toBe(valueOf(data, expected));
    }
});

When('I save the response field {string} as {string}', async ({ data }, path: string, name: string) => {
    const value = jsonPath(await responseJson(data), path);
    expect(value, `response field "${path}" is there`).toBeDefined();
    putVariable(data, name, typeof value === 'string' ? value : JSON.stringify(value));
});
