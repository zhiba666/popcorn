import { test } from 'node:test';
import { deepStrictEqual } from 'node:assert/strict';
import { buildSync } from 'esbuild';

test('game and save rules load without generated farm and factory artwork', () => {
    const { metafile } = buildSync({
        entryPoints: ['cocos/assets/scripts/Game.ts', 'cocos/assets/scripts/SaveData.ts'],
        bundle: true, write: false, metafile: true, tsconfigRaw: {}, outdir: 'cocos/temp/tests',
    });
    const art = Object.keys(metafile.inputs).filter(file => /(?:Farm|Factory)Renders\.ts$/.test(file));
    deepStrictEqual(art, []);
});
