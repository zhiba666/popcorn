import { test } from 'node:test';
import { deepStrictEqual, equal, match, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFont } from 'fonteditor-core';

const file = 'cocos/assets/resources/PopcornUI.ttf';
const bytes = readFileSync(file);
const font = createFont(bytes, { type: 'ttf' }).get();

// Reconstruct implicit quadratic midpoints so both encodings can be compared point for point.
function outline(contour: { x: number; y: number; onCurve?: boolean }[]) {
    return contour.flatMap((p, i) => {
        const prev = contour.at(i - 1)!;
        return prev.onCurve || p.onCurve ? [p] : [
            { x: (p.x + prev.x) / 2, y: (p.y + prev.y) / 2, onCurve: true }, p,
        ];
    });
}

test('the startup scene references the current single, licensed UI subset', () => {
    const scene = JSON.parse(readFileSync('cocos/assets/scenes/Main.scene', 'utf8'));
    const startup = scene.find((item: { dawn?: unknown }) => item.dawn);
    const meta = JSON.parse(readFileSync(file + '.meta', 'utf8'));
    deepStrictEqual(startup.uiFont, { __uuid__: meta.uuid, __expectedType__: 'cc.TTFFont' });
    equal(meta.importer, 'ttf-font');
    // Load from the project, since test bundles run from cocos/temp/tests.
    const { characters } = require(process.cwd() + '/tools/fonts/subset.cjs');
    const actual = Object.keys(font.cmap).map(code => String.fromCodePoint(Number(code))).sort();
    deepStrictEqual(actual, characters(), 'Refresh PopcornUI.ttf with npm run fonts');
    equal(font['OS/2'].usWeightClass, 700);
    match(font.name.copyright, /Cyano Hao/);
    match(font.name.copyright, /Baloo 2 Project Authors/);
    match(font.name.licence, /SIL OPEN FONT LICENSE Version 1.1/);
    ok(bytes.length < 128 * 1024, 'Keep the font within the startup budget');
});

test('mixed labels use the original Chinese outlines and vertically aligned Baloo 2 figures', () => {
    for (const [source, text, rise] of [
        ['ResourceHanRoundedCN-Bold', '库存黄油爆米花天万亿→', 0],
        ['Baloo2-Bold', '0123456789.,:+-/%×', 66],
    ] as const) {
        const subset = Array.from(text, ch => ch.codePointAt(0)!);
        const original = createFont(readFileSync('tools/fonts/' + source + '.ttf'), { type: 'ttf', subset }).get();
        for (const code of subset) {
            const before = original.glyf.find(g => g.unicode?.includes(code))!;
            const after = font.glyf[font.cmap[code]];
            equal(after.advanceWidth, before.advanceWidth);
            for (const path of before.contours) for (const point of path) point.y += rise;
            deepStrictEqual(after.contours.map(outline), before.contours.map(outline), String.fromCodePoint(code));
        }
    }
});
