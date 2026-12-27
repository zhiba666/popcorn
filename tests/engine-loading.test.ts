import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { saveKey, saveVersion } from '../cocos/assets/scripts/SaveData';
import { H, Viewport } from '../cocos/assets/scripts/Viewport';

// Exercise the Cocos entry point with controllable download timing and audio devices.
const entry = buildSync({
    stdin: {
        contents: "export { Popcorn } from './Popcorn'; export { SoundStage } from './engine/SoundStage';",
        resolveDir: process.cwd() + '/cocos/assets/scripts', loader: 'ts',
    },
    bundle: true, write: false, platform: 'node', external: ['cc'],
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
}).outputFiles[0].text;

function runtime(devices = {}, now = Date.now) {
    const cc = {
        _decorator: { ccclass: () => () => {} }, Component: class { isValid = true; }, KeyCode: {},
        sys: { localStorage: { getItem() { return null; }, setItem() {} } }, ...devices,
    };
    return runInNewContext(entry + '\nmodule.exports', { module: {}, Date: { now }, require: () => cc });
}

test('the first launch reads only the current key and the next launch resumes the new game', () => {
    const reads: string[] = [], data = new Map<string, string>();
    const { Popcorn } = runtime({ sys: { localStorage: {
        getItem(key: string) {
            reads.push(key);
            return key === saveKey ? data.get(key) : 'incompatible';
        },
        setItem(key: string, value: string) { data.set(key, value); },
    } } });
    function launch() {
        const app = new Popcorn();
        app.stage = { viewport: new Viewport(), fit() {} };
        app.audio = { music() {}, effects() {}, cue() {} };
        app.prepareArt = async () => {};
        app.startGame();
        ok(!app.play.game.loadFailed);
        return app;
    }
    const first = launch();
    equal(first.play.game.day, 1);
    first.play.game.coins = 123;
    first.save(first.play.game.save());
    deepStrictEqual([...data.keys()], [saveKey]);
    equal(JSON.parse(data.get(saveKey)!).v, saveVersion);
    equal(launch().play.game.coins, 123);
    deepStrictEqual(reads, [saveKey, saveKey]);
});

test('late farm textures are released once on trim, unless the player has returned', async () => {
    for (const warning of [false, true]) for (const back of [false, true]) {
        let now = 100000, loads = 0, refs = 0;
        let finish!: () => void;
        const gate = new Promise<void>(resolve => { finish = resolve; });
        const { Popcorn } = runtime({}, () => now);
        const app = new Popcorn();
        app.stage = { viewport: new Viewport(), fit() {}, bank: { index: {}, textures: {} }, releaseArt() {} };
        app.audio = { music() {}, effects() {}, cue() {} };
        app.loadBundle = async (name: string) => ({
            async load(paths: string[], type: unknown, done: Function) {
                const extra = name === 'farm-extra';
                if (extra) { ++loads; await gate; }
                done(null, paths.map(() => ({
                    addRef() { if (extra) ++refs; }, decRef() { if (extra) --refs; },
                })));
            },
        });
        app.startGame();
        app.play.game.farm.fields[0].open = app.play.game.farm.fields[1].open = true;
        app.farm.tick(.01);
        await new Promise(resolve => setImmediate(resolve));
        ok(app.farm.loadingFields);
        app.farm.down(625, H - 60);
        app.farm.up(625, H - 60);
        equal(app.play.currentPage, 'board');
        app.backgroundArt();
        if (warning) app.onMemoryWarning();
        else { now += 91000; app.backgroundArt(); }
        if (back) app.play.selectPage('farm');
        finish();
        await new Promise(resolve => setImmediate(resolve));
        equal(loads, 1);
        equal(app.farm.loadingFields, false);
        equal(app.art.has('farm-extra'), back);
        equal(refs > 0, back);
        app.trimArt();
        if (!back) app.play.selectPage('farm');
        await new Promise(resolve => setImmediate(resolve));
        equal(loads, back ? 1 : 2);
        ok(refs > 0);
        app.farm.down(625, H - 60);
        app.farm.up(625, H - 60);
        app.trimArt();
        app.trimArt();
        equal(refs, 0);
    }
});

function effects(missing: Set<string>) {
    const played: string[] = [];
    class Node {
        addChild() {}
        addComponent() {
            return { clip: { name: '' }, stop() {}, play() { played.push(this.clip.name); } };
        }
    }
    const bundle = {
        load(path: string, type: unknown, done: Function) {
            const name = path.split('/')[1];
            if (missing.has(name)) done(Error(name));
            else done(null, { name, addRef() {}, decRef() {}, getDuration: () => .05 });
        },
    };
    const { SoundStage } = runtime({ Node, assetManager: {
        loadBundle(name: string, done: Function) { done(null, bundle); },
    }});
    const stage = new SoundStage(new Node());
    stage.effects(true);
    const tick = () => stage.update(.1, 'board', false, false);
    tick();
    tick();
    return { stage, played, tick };
}

test('missing takes cannot stall rotation and successful retries restore them', () => {
    const missing = new Set(['key', 'pip']);
    const { stage, played, tick } = effects(missing);
    for (let i = 0; i < 20; ++i) {
        stage.cue('touch');
        stage.cue('touch'); // still limited by the cooldown
        stage.cue('select');
        tick();
    }
    deepStrictEqual(played.splice(0), Array(40).fill('bead'));
    for (let i = 0; i < 4; ++i) { stage.cue('dispense'); tick(); }
    deepStrictEqual(played.splice(0), ['puff', 'pock', 'puff', 'pock']);
    missing.clear();
    for (let i = 0; i < 151; ++i) tick();
    stage.cue('touch');
    tick();
    stage.cue('touch');
    deepStrictEqual(played, ['key', 'bead']);
    stage.destroy();
});

test('combo fallback uses the closest available pitch, and an empty group remains silent', () => {
    const { stage, played, tick } = effects(new Set(['kernel2', 'kernel5', 'bead', 'key']));
    for (const variant of [0, 1, 2, 3, 4, 8]) {
        stage.cue('combine', variant);
        stage.cue('touch');
        tick();
    }
    deepStrictEqual(played, ['kernel1', 'kernel1', 'kernel3', 'kernel4', 'kernel4', 'kernel4']);
    stage.destroy();
});
