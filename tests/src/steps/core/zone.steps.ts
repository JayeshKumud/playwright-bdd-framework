import { Keys } from '../../core/keys';
import { ScenarioState } from '../../core/ScenarioState';
import { uniqueNumber } from '../../core/unique';
import { putVariable, resolve, variable } from '../../core/variables';
import { expect, Given, Then, When } from '../../fixtures/test';

// A zone id set in one step and read in the next ones, the same as agentic-qa-java's ZoneSteps. Steps read it from
// the scenario's data (Keys.ZONE_ID), feature files as ${zoneId}. Parallel scenarios never share one.
//
//   Given a unique zone id is set
//   And I save the zone id as "firstZone"
//   Then the zone id is not "${firstZone}"

const VARIABLE = 'zoneId';

/** The zone id the last "I read the zone id" read, per scenario. */
const READ = new WeakMap<ScenarioState, number>();

function setZoneId(data: ScenarioState, zoneId: number): void {
    data.put(Keys.ZONE_ID, zoneId);
    putVariable(data, VARIABLE, String(zoneId));
}

function number(data: ScenarioState, text: string): number {
    const value = Number(resolve(data, text).trim());
    expect(Number.isFinite(value), `"${text}" is a number`).toBe(true);
    return value;
}

Given('a unique zone id is set', async ({ data }) => {
    setZoneId(data, uniqueNumber());
});

Given('the zone id is {string}', async ({ data }, value: string) => {
    setZoneId(data, number(data, value));
});

When('I read the zone id', async ({ data }) => {
    READ.set(data, data.get(Keys.ZONE_ID)); // fails with a clear message if no earlier step set one
});

Then('the zone id read is the one that was set', async ({ data }) => {
    const read = READ.get(data);
    expect(read, 'a zone id was read: add the step "When I read the zone id"').toBeDefined();
    expect(read, 'zone id in the scenario data').toBe(data.get(Keys.ZONE_ID));
    expect(String(read), `zone id in \${${VARIABLE}}`).toBe(variable(data, VARIABLE));
});

Then('the zone id should be {string}', async ({ data }, expected: string) => {
    expect(data.get(Keys.ZONE_ID), 'zone id').toBe(number(data, expected));
});

Given('I save the zone id as {string}', async ({ data }, name: string) => {
    putVariable(data, name, String(data.get(Keys.ZONE_ID)));
});

Then('the zone id is not {string}', async ({ data }, other: string) => {
    expect(data.get(Keys.ZONE_ID), 'zone id').not.toBe(number(data, other));
});

Given('a unique number is saved as {string}', async ({ data }, name: string) => {
    putVariable(data, name, String(uniqueNumber()));
});
