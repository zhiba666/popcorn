const { buildSync } = require('esbuild');
const { join, resolve } = require('node:path');

process.chdir(resolve(__dirname, '../..'));
require('../fonts/subset.cjs').generate();
const out = resolve('cocos/temp/review');
const outfile = join(out, 'audit.cjs');
buildSync({
    entryPoints: [join(__dirname, 'audit-main.ts')], outfile,
    bundle: true, platform: 'node', packages: 'external', tsconfigRaw: {},
});
require(outfile).run(out).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
