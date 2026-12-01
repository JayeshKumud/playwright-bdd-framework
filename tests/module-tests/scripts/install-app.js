// `npm run install:app`: installs the libraries with the .npmrc of the repository this folder sits in (for example the
// application repository's root .npmrc, which points to JFrog), without copying it here. npm itself only reads the
// .npmrc next to package.json, so this script finds the nearest .npmrc in a parent folder and passes it to npm as the
// global config (NPM_CONFIG_GLOBALCONFIG). The user .npmrc (C:\Users\<you>\.npmrc, where `npm login` saves the token)
// is still read. Extra arguments go to npm: `npm run install:app -- ci` runs `npm ci` instead of `npm install`.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');

/** The nearest .npmrc above this folder, or undefined. */
function parentNpmrc() {
    let dir = path.dirname(root);
    for (;;) {
        const file = path.join(dir, '.npmrc');
        if (fs.existsSync(file)) return file;
        const parent = path.dirname(dir);
        if (parent === dir) return undefined;
        dir = parent;
    }
}

const args = process.argv.slice(2);
const command = args.length > 0 ? args : ['install'];
const npmrc = parentNpmrc();
const env = { ...process.env };

if (npmrc) {
    env.NPM_CONFIG_GLOBALCONFIG = npmrc;
    console.log(`install:app: using ${npmrc}`);
} else {
    console.log('install:app: no .npmrc in a parent folder, using the default npm settings');
}

// npm_execpath is npm's own script when run through `npm run`; otherwise start npm through the shell
const npm = process.env.npm_execpath;
const result = npm
    ? spawnSync(process.execPath, [npm, ...command], { cwd: root, env, stdio: 'inherit' })
    : spawnSync('npm', command, { cwd: root, env, stdio: 'inherit', shell: true });

process.exit(result.status ?? 1);
