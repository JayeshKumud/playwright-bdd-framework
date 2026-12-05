# JSON request templates

A scenario reads a JSON request from a template file, changes it in the next steps, checks it, sends it to the API
and then works on the page with the same data. Code: [`core/RequestTemplate.ts`](../src/core/RequestTemplate.ts),
steps: [`steps/api/request.steps.ts`](../src/steps/api/request.steps.ts), examples:
[`features/e2e/request_templates.feature`](../features/e2e/request_templates.feature).

## Templates

They live in `testdata/requests/<name>.json` (the folder is `TEST_DATA_DIR`, `testdata/` by default):

| Template | For |
|---|---|
| `create-item.json` | POST /items: an item with a unique name and email |
| `update-item.json` | PUT /items/{id}: filled from the item created before (`${itemName}`, `${itemEmail}`) |
| `item-batch.json` | several items in one file (`items[0]`, `items[1]`, ...) |
| `item-search.json` | what to search on the page and what the page should then show |

Two placeholders are filled in when a template is loaded, and in every value a step sets:

| Placeholder | Becomes |
|---|---|
| `{unique}` | the scenario's unique suffix: `"Ada Lovelace {unique}"` is the same name the GUI steps make of "Ada Lovelace", and parallel scenarios never clash |
| `${name}` | a variable saved earlier in the scenario ([unique-data.md](unique-data.md)) |

```json
{
  "name": "Ada Lovelace {unique}",
  "email": "ada.{unique}@example.com",
  "status": "active"
}
```

## Steps

| Step | Does |
|---|---|
| `Given I load the "create-item" request template` | reads the template, fills in the placeholders |
| `When I update the request` + `\| path \| value \|` rows | sets fields; a path is `name`, `expected.rows` or `items[1].status` |
| `When I set the request field "email" to "x.{unique}@example.com"` | sets one field |
| `When I remove the request field "status"` | removes one |
| `Given I save the item's fields as variables` | `itemId`, `itemName`, `itemEmail`, `itemStatus` of "that item", for `${...}` |
| `Then the request field "status" is "inactive"` | checks a value |
| `Then the request has the fields "name, email, status"` | checks they are set |
| `Then the request field "email" matches "^.+@example\.com$"` | checks a value against a regular expression |
| `Then the request field "items" has 3 items` | checks a list |
| `When I send the request to create an item` | POST; keeps the response and "that item" (deleted after the scenario) |
| `When I send the request to update that item` | PUT on "that item" |
| `When I create the items of the request` | one POST per item of `items` |
| `Then the response matches the request` | every field of the request is in the response with the same value |
| `When I search the items page for the request's name` | GUI: searches for `name` |
| `Then the page shows the item as in the request` | GUI: the row shows the request's email and status |
| `Then the items page shows the items of the request` | GUI: one row per item, with its status |
| `When I search the items page with the request` / `Then the page shows what the request expects` | GUI: a search template: `query`, `expected.rows`, `expected.indicator` |

A value from a feature is read as JSON when it is a number, `true`, `false`, `null`, an object or a list (`3` becomes
the number 3); write it in quotes to keep it text (`"3"`).

## Example

```gherkin
Scenario: An item created from a template changed at run time is shown on the page
  Given I load the "create-item" request template
  When I update the request
    | name   | Grace Hopper {unique} |
    | status | inactive              |
  Then the request field "status" is "inactive"
  And the request has the fields "name, email, status"
  When I send the request to create an item
  Then the API responds with status 201
  And the response matches the request
  When I search the items page for the request's name
  Then the page shows the item as in the request
```

## Adding a template

1. Add `testdata/requests/<name>.json`; use `{unique}` in every name or email that must not clash.
2. Load it with `Given I load the "<name>" request template`. A misspelt name fails with the list of templates.
3. Send it to any API with the generic steps, no code: `When I send the request with POST to "/orders"`, then
   check the response with `the response field ... is ...` ([api.md](api.md#any-api-with-no-code-the-api-fixture-and-the-generic-steps)).

In code, the same works without steps:

```ts
const request = RequestTemplate.load(data, 'create-item');
request.set('status', 'inactive');
await itemsApi.createResponse(request.body as ItemInput);
```
