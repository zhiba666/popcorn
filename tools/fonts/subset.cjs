const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { createFont } = require('fonteditor-core');

const assets = path.resolve(__dirname, '../../cocos/assets');
const output = path.join(assets, 'resources/PopcornUI.ttf');
const figures = '0123456789.,:+-/%×';

function characters() {
    // Follow the game's imports, including debug menus and template strings, but skip comments.
    const js = buildSync({
        entryPoints: [path.join(assets, 'scripts/Popcorn.ts')],
        bundle: true, write: false, external: ['cc', 'cc/env'], charset: 'utf8',
        legalComments: 'none', drop: ['console'], tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
    }).outputFiles[0].text;
    // Keep printable ASCII for formatted amounts, timers and FPS. Decor draws these two icons as sprites.
    const chars = new Set(Array.from({ length: 95 }, (_, i) => String.fromCharCode(i + 32)));
    const visible = js.replace(/\b(?:Range)?Error\("[^"\n]*"/g, '');
    for (const ch of visible) if (ch > '~' && ch !== '✦' && ch !== '✓') chars.add(ch);
    return [...chars].sort();
}

function read(file, chars) {
    const subset = chars.map(ch => ch.codePointAt(0));
    const font = createFont(fs.readFileSync(path.join(__dirname, file)), { type: 'ttf', subset });
    const ttf = font.get();
    if (ttf.head.unitsPerEm !== 1000 || ttf['OS/2'].usWeightClass !== 700) throw Error('字体规格不符 ' + file);
    const byCode = new Map();
    for (const glyph of ttf.glyf) for (const code of glyph.unicode ?? []) byCode.set(code, glyph);
    const missing = chars.filter((_, i) => !byCode.has(subset[i]));
    if (missing.length) throw Error(file + ' 缺字 ' + missing.join(''));
    // The original fonts map some glyphs to additional Unicode aliases. Only keep requested codes.
    ttf.glyf = [ttf.glyf[0], ...subset.map(code => ({ ...byCode.get(code), unicode: [code] }))];
    return font;
}

// TrueType already draws the exact midpoint between successive off-curve controls.
// Retain every explicit point that would require rounding or change the outline.
function compact(contour) {
    return contour.filter((point, i) => {
        const a = contour.at(i - 1), b = contour[(i + 1) % contour.length];
        return !point.onCurve || a.onCurve || b.onCurve ||
            2 * point.x !== a.x + b.x || 2 * point.y !== a.y + b.y;
    });
}

function generate() {
    const chars = characters();
    const base = read('ResourceHanRoundedCN-Bold.ttf', chars.filter(ch => !figures.includes(ch)));
    // Static instance of Google Fonts Baloo2[wght].ttf, version 1.700 at wght=700.
    const digits = read('Baloo2-Bold.ttf', [...figures]).get();
    const ttf = base.get();
    // Match the optical centre of both sets of figures (y=304 and y=370 in a 1000-unit em).
    for (const glyph of digits.glyf.slice(1)) {
        for (const contour of glyph.contours) for (const point of contour) point.y += 66;
        glyph.yMin += 66;
        glyph.yMax += 66;
        ttf.glyf.push(glyph);
    }
    for (const glyph of ttf.glyf) glyph.contours = glyph.contours.map(compact);
    const license = fs.readFileSync(path.join(__dirname, 'ResourceHanRounded-LICENSE.txt'), 'utf8').replace(/\r\n/g, '\n');
    const start = license.indexOf('This Font Software');
    if (start < 0) throw Error('缺少字体许可声明');
    ttf.name = {
        fontFamily: 'Popcorn UI', fontSubFamily: 'Bold', fullName: 'Popcorn UI Bold',
        postScriptName: 'PopcornUI-Bold', version: 'Version 1.0', uniqueSubFamily: 'PopcornUI-Bold-1.0',
        description: 'Subset of Resource Han Rounded CN Bold and Baloo 2 Bold.',
        copyright: license.slice(0, start) + digits.name.copyright,
        licence: license.slice(start), urlOfLicence: 'https://openfontlicense.org/',
    };
    const bytes = base.write({ type: 'ttf' });
    if (!fs.existsSync(output) || !bytes.equals(fs.readFileSync(output))) fs.writeFileSync(output, bytes);
    console.log('Popcorn UI', chars.length, '个字符，', bytes.length, 'bytes');
}

if (require.main === module) generate();
module.exports = { generate, characters };
