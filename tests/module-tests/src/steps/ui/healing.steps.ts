import { expect, Given, Then } from '../../fixtures/test';
import { HealEvent, summary } from '../../healing/HealEvent';

/**
 * Self-healing steps. `the app's HTML renames the id ...` rewrites every HTML page loaded from then on, to simulate a
 * release; API calls are not routed.
 */
Given("the app's HTML renames the id {string} to {string}", async ({ context }, from: string, to: string) => {
    await context.route('**/*', async (route) => {
        const request = route.request();
        if (request.resourceType() !== 'document' || request.method() !== 'GET') return route.fallback();
        const response = await route.fetch();
        const html = (await response.text()).split(`id="${from}"`).join(`id="${to}"`);
        await route.fulfill({ response, body: html });
    });
});

Then('no locator was healed', async ({ healer }) => {
    expect(healer.events().map(summary), 'heals in this scenario').toEqual([]);
});

/** An element by its description, or by its key. */
Then('the {string} locator was healed to {string}', async ({ healer }, element: string, selector: string) => {
    const heals = healer.events();
    const named = (h: HealEvent) => h.description === element || h.key === element;
    expect(
        heals.some((h) => named(h) && h.newSelector === selector),
        `"${element}" healed to "${selector}"; heals were:\n${heals.map(summary).join('\n') || '(none)'}`,
    ).toBe(true);
});
