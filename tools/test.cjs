const { spawnSync } = require('node:child_process');
const { resolve } = require('node:path');
const { buildSync } = require('esbuild');

process.chdir(resolve(__dirname, '..'));
const { metafile } = buildSync({
    entryPoints: ['tests/*.test.ts'], bundle: true, platform: 'node', packages: 'external',
    tsconfigRaw: {}, outdir: 'cocos/temp/tests', metafile: true,
});
// Only run entry points emitted by this build, even when old bundles remain in temp.
const files = Object.keys(metafile.outputs)
    .filter(file => metafile.outputs[file].entryPoint && file.endsWith('.js')).sort();
if (!files.length) throw Error('No tests were built');
const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit', windowsHide: true });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
