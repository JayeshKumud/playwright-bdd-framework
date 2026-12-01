// Deletes the results of the previous run (everything is under reports/), so reports only show this run. Run by `npm run bdd:test` before every run.
const fs = require('fs');
const path = require('path');

for (const dir of ['reports', '.features-gen']) {
    fs.rmSync(path.join(__dirname, '..', dir), { recursive: true, force: true });
}
