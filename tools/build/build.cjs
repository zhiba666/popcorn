const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const creator = process.env.COCOS_CREATOR || 'D:\\Cocos\\Creator\\' + require('../../package.json').creator.version + '\\CocosCreator.exe';
const platform = 'bytedance-mini-game';
if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== 'douyin')) {
    throw new Error('当前仅支持抖音小游戏，请运行 npm run build');
}
if (!fs.existsSync(creator)) throw new Error('请用 COCOS_CREATOR 指定 CocosCreator.exe 的完整路径');

const config = path.join(__dirname, platform + '.json');
const { platform: target, outputName, packages } = require(config);
if (target !== platform || outputName !== 'cocos-douyin') throw new Error('请检查抖音构建配置 ' + config);

const dir = path.join(root, 'build', outputName);
const projectFile = path.join(dir, 'project.config.json');
// Creator replaces the AppID selected in Douyin DevTools with the template value on each build.
const appid = packages[platform].appid;
const previous = appid === 'testappId' && fs.existsSync(projectFile)
    ? JSON.parse(fs.readFileSync(projectFile, 'utf8')) : null;

const build = spawnSync(creator, ['--project', root, '--build', 'platform=' + platform + ';configPath=' + config], {
    cwd: root, windowsHide: true, stdio: 'inherit',
});
if (build.error) throw build.error;
if (build.status !== 36 || !fs.existsSync(path.join(dir, 'game.js')) || !fs.existsSync(projectFile)) {
    throw new Error('抖音小游戏构建失败 (' + build.status + ')');
}
if (previous?.appid && previous.appid !== appid) {
    const project = JSON.parse(fs.readFileSync(projectFile, 'utf8'));
    if (project.appid === appid && project.projectname === previous.projectname) {
        project.appid = previous.appid;
        fs.writeFileSync(projectFile, JSON.stringify(project));
    }
}

// Creator 3.8.8 writes "subpackages" in both manifests. Only Douyin's game.json uses "subPackages".
const gameFile = path.join(dir, 'game.json');
const game = JSON.parse(fs.readFileSync(gameFile, 'utf8'));
const { assets } = JSON.parse(fs.readFileSync(path.join(dir, 'src/settings.json'), 'utf8'));
const packs = game.subPackages ?? game.subpackages ?? [];
const expected = ['farm', 'farm-extra', 'production', 'board', 'workshop', 'collection'];
function checkNames(file, names) {
    if (!Array.isArray(names) || names.length !== expected.length || expected.some(name => !names.includes(name))) {
        throw new Error(file + ' 分包清单异常，应为 ' + expected.join(', ') + '，实际为 ' + JSON.stringify(names));
    }
}
checkNames('game.json', Array.isArray(packs) && packs.map(pack => pack?.name));
checkNames('src/settings.json', assets.subpackages);
for (const { name, root: packRoot } of packs) {
    const folder = path.join(dir, 'subpackages', name);
    const manifest = path.join(folder, 'config.json');
    if (packRoot !== 'subpackages/' + name + '/' || assets.preloadBundles.some(p => p.bundle === name) ||
        !fs.existsSync(path.join(folder, 'game.js')) || !fs.existsSync(manifest) ||
        JSON.parse(fs.readFileSync(manifest, 'utf8')).name !== name) {
        throw new Error('抖音分包配置或入口异常 ' + name);
    }
}
game.subPackages = packs;
delete game.subpackages;
fs.writeFileSync(gameFile, JSON.stringify(game, null, 4) + '\n');

// Raw file sizes, before the Douyin IDE compiles the project.
const sizes = new Map([['主包', 0], ...packs.map(p => [p.name, 0])]);
let total = 0;
for (const file of fs.readdirSync(dir, { recursive: true })) {
    const stat = fs.statSync(path.join(dir, file));
    if (!stat.isFile()) continue;
    const relative = file.split(path.sep).join('/');
    if (/\.webp$/i.test(relative)) throw new Error('抖音小游戏包内的 WebP 贴图需转为 PNG 或 JPG：' + relative);
    const name = packs.find(p => relative.startsWith(p.root))?.name ?? '主包';
    sizes.set(name, sizes.get(name) + stat.size);
    total += stat.size;
}
const startup = sizes.get('主包') + sizes.get('farm');
for (const [name, bytes] of [...sizes, ['新档首屏（主包 + farm）', startup], ['合计', total]]) {
    console.log(name, (bytes / 1048576).toFixed(2), 'MiB');
}
console.log('完成', dir);
