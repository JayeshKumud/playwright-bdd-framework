import { DataTable } from 'playwright-bdd';
import { env } from '../../config/env';
import { Keys } from '../../core/keys';
import { Given } from '../../fixtures/test';

// Sets the scenario's test data folders, under TEST_DATA_DIR (testdata/ by default):
//
//   Given the test data is
//     | BaseData | xyz         |     -> Keys.BASE_DATA_PATH = testdata/xyz
//     | Scenario | scenario001 |     -> Keys.SCENARIO_PATH  = testdata/scenario001

Given('the test data is', async ({ data }, table: DataTable) => {
    const rows = new Map(table.raw().map(([key, value]) => [key, value]));
    const known = ['BaseData', 'Scenario'];
    const unknown = [...rows.keys()].filter((key) => !known.includes(key));
    if (unknown.length) throw new Error(`Unknown test data ${JSON.stringify(unknown)}: use ${JSON.stringify(known)}`);
    if (rows.has('BaseData')) data.put(Keys.BASE_DATA_PATH, env.testDataDir + rows.get('BaseData'));
    if (rows.has('Scenario')) data.put(Keys.SCENARIO_PATH, env.testDataDir + rows.get('Scenario'));
});
