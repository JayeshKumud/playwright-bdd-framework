import { DataTable } from 'playwright-bdd';
import { env } from '../../config/env';
import { Keys } from '../../core/keys';
import { Given } from '../../fixtures/test';

// The folders of a scenario's test data files, the same as agentic-qa-java's TestDataSteps / TestDataSetup. The
// folder is TEST_DATA_DIR (testdata/ by default), relative to tests/module-tests/:
//
//   Given the test data is
//     | BaseData | xyz         |     -> Keys.BASE_DATA_PATH = testdata/xyz
//     | Scenario | scenario001 |     -> Keys.SCENARIO_PATH  = testdata/scenario001
//
// A step then reads a file with `path.join(data.get(Keys.BASE_DATA_PATH), 'customers.json')`.

Given('the test data is', async ({ data }, table: DataTable) => {
    const rows = new Map(table.raw().map(([key, value]) => [key, value]));
    const known = ['BaseData', 'Scenario'];
    const unknown = [...rows.keys()].filter((key) => !known.includes(key));
    if (unknown.length) throw new Error(`Unknown test data ${JSON.stringify(unknown)}: use ${JSON.stringify(known)}`);
    if (rows.has('BaseData')) data.put(Keys.BASE_DATA_PATH, env.testDataDir + rows.get('BaseData'));
    if (rows.has('Scenario')) data.put(Keys.SCENARIO_PATH, env.testDataDir + rows.get('Scenario'));
});
