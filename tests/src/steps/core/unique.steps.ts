import { Keys } from '../../core/keys';
import { ScenarioState } from '../../core/ScenarioState';
import { expect, Given, Then, When } from '../../fixtures/test';
import { BackUniqueTransit, Unique } from '../../helpers/BackUniqueTransit';

// Uniques stored by their base name and a back unique transit built from them, the same as agentic-qa-java's
// UniqueSteps. BackUniqueTransit reads the uniques from the scenario's data, so parallel scenarios never see each
// other's.
//
//   Given the unique "U1" has registration id "REG-1001"
//   When I build a back unique transit at "10:00" for "U1, REG-77"
//   Then the transit registration ids are "REG-1001, REG-77"

/** The transit the last "I build a back unique transit" built, per scenario. */
const TRANSITS = new WeakMap<ScenarioState, BackUniqueTransit>();

Given('the unique {string} has registration id {string}', async ({ data }, baseUnique: string, uniqRegId: string) => {
  const uniques = data.find(Keys.BASE_UNIQUES) ?? data.put(Keys.BASE_UNIQUES, new Map<string, Unique>());
  uniques.set(baseUnique, { uniqRegId });
});

When('I build a back unique transit at {string} for {string}', async ({ data }, time: string, uniqueIds: string) => {
  TRANSITS.set(data, new BackUniqueTransit(data, time, uniqueIds));
});

Then('the transit registration ids are {string}', async ({ data }, expected: string) => {
  const transit = TRANSITS.get(data);
  expect(transit, 'a transit was built: add the step "When I build a back unique transit at ... for ..."').toBeDefined();
  expect(transit!.uniqueRegIds).toEqual(expected.split(',').map((id) => id.trim()));
});
