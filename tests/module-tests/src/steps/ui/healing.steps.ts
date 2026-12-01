import { expect, Given, Then } from '../../fixtures/test';
import { HealEvent, summary } from '../../healing/HealEvent';

/**
 * Steps of the self-healing feature (features/ui/self_healing.feature), the same wording as agentic-qa-java's.
 *
 * `the app's HTML renames the id ...` simulates a release that renamed an element: every HTML page the scenario's
 * browser loads from then on (any window) has the id replaced. The app itself is not changed, and API calls
 * (`context.request`) are not routed.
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

/** The element is named by its description in the locator file, or by its key ("customers.searchInput"). */
Then('the {string} locator was healed to {string}', async ({ healer }, element: string, selector: string) => {
    const heals = healer.events();
    const named = (h: HealEvent) => h.description === element || h.key === element;
    expect(
        heals.some((h) => named(h) && h.newSelector === selector),
        `"${element}" healed to "${selector}"; heals were:\n${heals.map(summary).join('\n') || '(none)'}`,
    ).toBe(true);
});
