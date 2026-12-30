const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../cocos');
const creator = process.env.COCOS_CREATOR || 'D:\\Cocos\\Creator\\' + require('../../cocos/package.json').creator.version + '\\CocosCreator.exe';
const platform = 'bytedance-mini-game';
if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== 'douyin')) {
    throw new Error('当前仅支持抖音小游戏，请运行 npm run build');
}
if (!fs.existsSync(creator)) throw new Error('请用 COCOS_CREATOR 指定 CocosCreator.exe 的完整路径');

const config = path.join(__dirname, platform + '.json');
const { platform: target, outputName, packages, debug } = require(config);
if (debug !== false) throw new Error('抖音正式包必须关闭调试模式');
if (target !== platform || outputName !== 'cocos-douyin') throw new Error('请检查抖音构建配置 ' + config);

const dir = path.join(root, 'build', outputName);
const projectFile = path.join(dir, 'project.config.json');
// The tracked config must also work when Creator starts with an empty output directory.
const appid = packages?.[platform]?.appid;
if (typeof appid !== 'string' || !/^tt[a-z0-9]+$/i.test(appid)) {
    throw new Error('请在抖音构建配置中填写正式小游戏 AppID');
}

require('../fonts/subset.cjs').generate();
const build = spawnSync(creator, ['--project', root, '--build', 'platform=' + platform + ';configPath=' + config], {
    cwd: root, windowsHide: true, stdio: 'inherit',
});
if (build.error) throw build.error;
if (build.status !== 36 || !fs.existsSync(path.join(dir, 'game.js')) || !fs.existsSync(projectFile)) {
    throw new Error('抖音小游戏构建失败 (' + build.status + ')');
}
const project = JSON.parse(fs.readFileSync(projectFile, 'utf8'));
if (project.appid !== appid) throw new Error('抖音发布包 AppID 与构建配置不一致，请检查 ' + projectFile);

// Creator 3.8.8 writes "subpackages" in both manifests. Only Douyin's game.json uses "subPackages".
const gameFile = path.join(dir, 'game.json');
const game = JSON.parse(fs.readFileSync(gameFile, 'utf8'));
const { assets, engine } = JSON.parse(fs.readFileSync(path.join(dir, 'src/settings.json'), 'utf8'));
if (engine.debug !== false || engine.platform !== platform || !project.setting?.minified) {
    throw new Error('请检查正式包平台、调试模式和脚本压缩设置');
}
const packs = game.subPackages ?? game.subpackages ?? [];
const budgets = {
    '主包': 3.0, farm: 1.15, 'farm-work': .45, 'farm-scene': 1.60, 'farm-extra': 1.40,
    production: 1.20, board: 1.75, 'board-rice': .60,
    workshop: .68, 'workshop-extra': .81, 'workshop-late': .36,
    'workshop-0': .75, 'workshop-1': .43, 'workshop-2': .40, 'workshop-3': .41,
    collection: 1.00, audio: .80, 'audio-indoor': .85,
};
const expected = Object.keys(budgets).filter(name => name !== '主包');
function checkNames(file, names) {
    if (!Array.isArray(names) || names.length !== expected.length || expected.some(name => !names.includes(name))) {
        throw new Error(file + ' 分包清单异常，应为 ' + expected.join(', ') + '，实际为 ' + JSON.stringify(names));
    }
}
checkNames('game.json', Array.isArray(packs) && packs.map(pack => pack?.name));
checkNames('src/settings.json', assets.subpackages);
if (assets.server || assets.remoteBundles?.length ||
    assets.preloadBundles.map(p => p.bundle).sort().join(',') !== 'main,resources') {
    throw new Error('启动时只应加载本地主包和公共资源');
}
for (const { name, root: packRoot } of packs) {
    const folder = path.join(dir, 'subpackages', name);
    const manifest = path.join(folder, 'config.json');
    const bundle = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    if (packRoot !== 'subpackages/' + name + '/' || !fs.existsSync(path.join(folder, 'game.js')) ||
        bundle.name !== name || bundle.debug !== false || bundle.deps?.length) {
        throw new Error('抖音分包配置或入口异常 ' + name);
    }
    if (name.startsWith('workshop')) {
        const atlas = JSON.parse(fs.readFileSync(path.join(root, 'assets', name, 'atlas.json'), 'utf8'));
        const paths = Object.values(bundle.paths).map(([p]) => p);
        const pages = new Set(Object.values(atlas).map(frame => frame.page + '/texture'));
        if (!paths.includes('atlas') || paths.filter(p => p.endsWith('/texture')).length !== pages.size ||
            [...pages].some(page => !paths.includes(page))) throw new Error('工厂分包贴图和图集不一致 ' + name);
    }
}
game.subPackages = packs;
delete game.subpackages;
fs.writeFileSync(gameFile, JSON.stringify(game, null, 4) + '\n');

// Raw file sizes, before the Douyin IDE compiles the project.
const sizes = new Map([['主包', 0], ...packs.map(p => [p.name, 0])]);
// Compare actual native media, not just the folder names. This also catches
// stale copies left behind by an incremental Creator build.
const media = /\.(?:png|jpe?g|mp3|ttf)$/i;
const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const pending = new Map();
for (const bundle of ['resources', ...expected]) {
    const folder = path.join(root, 'assets', bundle);
    for (const file of fs.readdirSync(folder, { recursive: true })) {
        if (!media.test(file)) continue;
        const hash = digest(path.join(folder, file));
        if (pending.has(hash)) throw new Error('重复的资源 ' + file);
        pending.set(hash, { file, name: bundle === 'resources' ? '主包' : bundle });
    }
}
const mediaCount = pending.size;
let total = 0;
for (const file of fs.readdirSync(dir, { recursive: true })) {
    const stat = fs.statSync(path.join(dir, file));
    if (!stat.isFile()) continue;
    const relative = file.split(path.sep).join('/');
    if (/\.webp$/i.test(relative)) throw new Error('抖音小游戏包内的 WebP 贴图需转为 PNG 或 JPG：' + relative);
    const name = packs.find(p => relative.startsWith(p.root))?.name ?? '主包';
    if (media.test(file)) {
        const hash = digest(path.join(dir, file)), source = pending.get(hash);
        if (source?.name !== name) throw new Error('构建资源缺失、重复或分包错误 ' + relative);
        pending.delete(hash);
    }
    sizes.set(name, sizes.get(name) + stat.size);
    total += stat.size;
}
if (pending.size) throw new Error('发布包缺少 ' + Array.from(pending.values(), v => v.file).join(', '));
console.log('正式构建资源校验通过', mediaCount, '个文件');
const sum = (...names) => names.reduce((bytes, name) => bytes + sizes.get(name), 0);
const startup = sum('主包', 'farm');
const factory = sum('production', 'workshop');
const board = sum('production', 'board', 'collection');
function report(name, bytes, budget) {
    const mib = bytes / 1048576;
    console.log(name, mib.toFixed(3), 'MiB', bytes, 'bytes');
    if (mib > budget) console.warn(name + ' 超出项目预算 ' + budget + ' MiB');
}
for (const [name, bytes] of sizes) report(name, bytes, budgets[name]);
report('新档首次可操作（主包 + farm）', startup, budgets['主包'] + budgets.farm);
report('已开地存档（含作业包）', startup + sum('farm-work'));
report('农庄四个分包', sum('farm', 'farm-work', 'farm-scene', 'farm-extra'));
report('新档含后台环境及音乐', startup + sum('farm-work', 'farm-scene', 'audio'));
report('待结算存档直接启动', sum('主包') + board);
report('米饼解锁后待结算存档直接启动', sum('主包', 'board-rice') + board);
report('合成首次进入（含共享生产包）', board);
report('初始工厂首次进入（含共享生产包）', factory + sum('workshop-0'), 2.60);
report('首次扩建（解锁米饼前）', factory + sum('workshop-extra', 'workshop-1'));
for (const stage of [1, 2, 3]) {
    report('扩建 ' + stage + ' 次后冷进入工厂（含共享生产包和米饼）',
        factory + sum('workshop-extra', 'workshop-' + stage, 'board-rice') +
        (stage > 1 ? sum('workshop-late') : 0), stage > 1 ? 3.95 : 3.60);
}
report('工厂各阶段独有资源合计', sum(...expected.filter(name => name.startsWith('workshop'))), 3.65);
report('合计', total, 18.75);
console.log('完成', dir);
