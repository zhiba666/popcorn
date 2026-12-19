const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { creator } = require('./package.json');

const executable = process.env.COCOS_CREATOR || path.join('D:/Cocos/Creator', creator.version, 'CocosCreator.exe');
if (!fs.existsSync(executable)) throw new Error('请用 COCOS_CREATOR 指定 CocosCreator.exe 路径');
const config = path.join(__dirname, 'web-mobile.json');
const result = spawnSync(executable, ['--project', __dirname, '--build', 'platform=web-mobile;configPath=' + config],
    { cwd: __dirname, windowsHide: true, stdio: 'inherit' });
if (result.error) throw result.error;
const dir = path.join(__dirname, 'build/web-mobile');
if (result.status !== 36 || !fs.existsSync(path.join(dir, 'index.html'))) {
    throw new Error('Cocos 网页预览构建失败 (' + result.status + ')');
}
console.log('完成', dir);
require('./standalone.cjs');
