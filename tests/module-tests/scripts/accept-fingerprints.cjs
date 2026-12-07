// Accepts a run's new fingerprints: copies reports/healing/fingerprints.<env>.updated.json (written when the run did
// not update the baseline, as in a pipeline) to healing/fingerprints.<env>.json. Review the git diff, then commit.
//
//   npm run bdd:healing:accept                                         every updated copy in reports/healing/
//   npm run bdd:healing:accept -- <path>/fingerprints.kt-1.updated.json   one file, like a pipeline's artifact
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const reportDir = path.join(root, 'reports', 'healing');
const given = process.argv.slice(2).map((f) => path.resolve(f));
const files = given.length
    ? given
    : fs.existsSync(reportDir)
      ? fs
            .readdirSync(reportDir)
            .filter((f) => /^fingerprints\..+\.updated\.json$/.test(f))
            .map((f) => path.join(reportDir, f))
      : [];

if (!files.length) {
    console.log(
        `No fingerprints.<env>.updated.json in ${reportDir}: the last run changed no fingerprint, or wrote them`,
    );
    console.log('to the baseline itself. A pipeline keeps it in its reports artifact: pass that file as an argument.');
    process.exit(given.length ? 1 : 0);
}

for (const file of files) {
    const match = /^fingerprints\.(.+)\.updated\.json$/.exec(path.basename(file));
    if (!match || !fs.existsSync(file)) {
        console.error(`Not an updated baseline (fingerprints.<env>.updated.json): ${file}`);
        process.exit(1);
    }
    JSON.parse(fs.readFileSync(file, 'utf8')); // refuses a broken file before it replaces the baseline
    const target = path.join(root, 'healing', `fingerprints.${match[1]}.json`);
    fs.copyFileSync(file, target);
    console.log(`${path.relative(root, file)} -> ${path.relative(root, target)}`);
}
console.log('Review the git diff of healing/, then commit it.');
