// Serve only the generated preview, never the project tree.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const root = path.join(__dirname, 'build');
if (!fs.existsSync(path.join(root, 'factory.html'))) throw Error('请先运行 npm run build');
const types = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html; charset=utf-8',
    '.css': 'text/css', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png' };
const server = http.createServer((req,res) => {
    const url = new URL(req.url, 'http://localhost').pathname;
    const file = path.resolve(root, '.' + (url === '/' ? '/factory.html' : url === '/web-mobile/' ? '/web-mobile/index.html' : url));
    if (!file.startsWith(root + path.sep) || !fs.statSync(file, {throwIfNoEntry: false})?.isFile()) {
        res.writeHead(404).end();
        return;
    }
    res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control':'no-store'});
    fs.createReadStream(file).pipe(res);
});
server.listen(Number(process.env.PORT || 7458), '127.0.0.1', () => {
    console.log('爆米花工厂 http://127.0.0.1:' + server.address().port + '/');
});
