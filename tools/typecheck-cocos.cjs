const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '../cocos');
const { version } = require('../cocos/package.json').creator;
const creator = process.env.COCOS_CREATOR || `D:/Cocos/Creator/${version}/CocosCreator.exe`;
const resources = process.platform === 'darwin' ? '../Resources' : 'resources';
const engine = path.resolve(path.dirname(creator), resources, 'resources/3d/engine');
const manifest = path.join(engine, 'package.json');
if (!fs.existsSync(creator) || !fs.existsSync(manifest) || require(manifest).version !== version) {
    throw Error(`请用 COCOS_CREATOR 指定 Cocos Creator ${version} 的可执行文件完整路径`);
}

// Replace only Creator's generated base config. Read project options and sources
// from the checkout, without relying on another machine's absolute paths in temp.
const project = require('../cocos/tsconfig.json');
const config = ts.parseJsonConfigFileContent({
    ...project, extends: undefined, exclude: ['temp'],
    compilerOptions: {
        target: 'ES2015', module: 'ES2015', moduleResolution: 'node', types: [],
        experimentalDecorators: true, isolatedModules: true, forceConsistentCasingInFileNames: true,
        paths: {
            'db://internal/*': [path.join(engine, 'editor/assets/*')],
            'db://assets/*': [path.join(root, 'assets/*')],
        },
        ...project.compilerOptions, noEmit: true,
    },
}, ts.sys, root);

// Use the same cc/env generator as Creator. Keep its output in memory so the
// check can run alongside the editor without writing to its declaration cache.
const { StatsQuery } = require(path.join(engine, 'node_modules/@cocos/ccbuild'));
const env = new StatsQuery.ConstantManager(engine).genCCEnv();
const envFile = path.join(root, 'temp/declarations/cc.env.d.ts');
const host = ts.createCompilerHost(config.options);
const read = host.readFile;
host.readFile = file => path.resolve(file) === envFile ? env : read(file);
const files = [...config.fileNames, path.join(engine, 'bin/.declarations/cc.d.ts'),
    path.join(engine, '@types/jsb.d.ts'), envFile];
const program = ts.createProgram(files, config.options, host);
const diagnostics = [...config.errors, ...ts.getPreEmitDiagnostics(program)];
if (diagnostics.length) {
    console.error(ts.formatDiagnostics(diagnostics, host));
    process.exitCode = 1;
} else {
    console.log(`Cocos Creator ${version} 类型检查通过，${config.fileNames.length} 个脚本`);
}
