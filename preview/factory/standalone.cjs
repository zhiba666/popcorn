// Package the Creator web-mobile export as one portable page. Named SystemJS
// modules and Cocos download handlers keep local previews independent of HTTP.
const path = require('node:path');
const fs = require('node:fs');
const dir = path.join(__dirname, 'build/web-mobile');
const read = file => fs.readFileSync(path.join(dir, file), 'utf8');
const data = (file, type) => 'data:' + type + ';base64,' + fs.readFileSync(path.join(dir, file)).toString('base64');

function moduleSource(file, name) {
    const source = read(file);
    if (!source.startsWith('System.register([')) throw Error('无法打包模块 ' + file);
    return source.replace('System.register(', 'System.register(' + JSON.stringify(name) + ',');
}

async function start(settings, files) {
    const cc = await System.import('cc');
    const canvas = document.getElementById('GameCanvas');
    canvas.width = canvas.clientWidth;
    canvas.height = canvas.clientHeight;

    function json(url, options, done) {
        if (!files[url]) return done(Error('找不到资源 ' + url));
        done(null, JSON.parse(files[url]));
    }
    function image(url, options, done) {
        if (!files[url]) return done(Error('找不到贴图 ' + url));
        const img = new Image();
        img.onload = () => done(null, img);
        img.onerror = () => done(Error('贴图解码失败 ' + url));
        img.src = files[url];
    }
    cc.assetManager.downloader.register({
        bundle(name, options, done) {
            const base = 'assets/' + name + '/';
            json(base + 'config.json', options, (err, config) => {
                if (config) config.base = base;
                done(err, config);
            });
        },
        '.json': json, '.webp': image, '.jpg': image, '.png': image,
    });
    await cc.game.init({debugMode: cc.DebugMode.ERROR, overrideSettings: settings});
    cc.game.run();
}

const settings = JSON.parse(read('src/settings.json'));
if (settings.launch.launchScene !== 'db://assets/scenes/Factory.scene') throw Error('预览场景不正确');
const sources = [read('src/polyfills.bundle.js'), read('src/system.bundle.js'), moduleSource('cocos-js/cc.js', 'cc')];
settings.scripting.scriptPackages = settings.scripting.scriptPackages.map((file, i) => {
    const name = 'preview-chunk-' + i;
    sources.push(moduleSource(path.join('cocos-js', file), name));
    return name;
});
settings.rendering.effectSettingsPath = data(settings.rendering.effectSettingsPath, 'application/octet-stream');
const files = {};
for (const relative of fs.readdirSync(path.join(dir, 'assets'), {recursive: true})) {
    const file = 'assets/' + relative.split(path.sep).join('/');
    if (!fs.statSync(path.join(dir, file)).isFile()) continue;
    if (file.endsWith('.js')) sources.push(read(file));
    else if (file.endsWith('.json')) files[file] = read(file);
    else if (/\.(webp|jpg|png)$/.test(file)) files[file] = data(file, 'image/' + path.extname(file).slice(1).replace('jpg','jpeg'));
    else throw Error('未知资源格式 ' + file);
}
sources.push('(' + start.toString() + ')(' + JSON.stringify(settings) + ',' + JSON.stringify(files) + ').catch(error => { console.error(error); document.body.textContent = "工厂加载失败 · " + error.message; });');

const css = fs.readFileSync(path.join(__dirname, 'factory.css'), 'utf8');
const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
  <title>爆米花工厂 · 建设体验</title>
  <link rel="icon" href="data:,">
  <style>${css}</style>
</head>
<body>
  <div id="GameDiv" cc_exact_fit_screen="true">
    <div id="Cocos3dGameContainer">
      <canvas id="GameCanvas" tabindex="0" aria-label="爆米花工厂，可拖动、缩放或选择设备升级"></canvas>
    </div>
  </div>
  <noscript>请启用 JavaScript 体验工厂建设。</noscript>
  <script>${sources.join('\n;\n').replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>`;
const file = path.join(__dirname, 'build/factory.html');
fs.writeFileSync(file, html);
console.log('独立网页', file, (Buffer.byteLength(html) / 1048576).toFixed(1), 'MiB');
