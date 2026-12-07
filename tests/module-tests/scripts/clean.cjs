// Deletes the last run's results, so reports show only this run. Run before `npm run bdd:test`.
const fs = require('fs');
const path = require('path');

for (const dir of ['reports', '.features-gen']) {
    fs.rmSync(path.join(__dirname, '..', dir), { recursive: true, force: true });
}
