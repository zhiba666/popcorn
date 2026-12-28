import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recorder } from './cocosDrawing';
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
        _decorator: { ccclass: () => () => {}, property: () => () => {} }, Component: class { isValid = true; }, KeyCode: {},
        sys: { localStorage: { getItem() { return null; }, setItem() {} } }, ...devices,
    };
    return runInNewContext(entry + '\nmodule.exports', { module: {}, Date: { now }, require: () => cc });
}

test('first load and retry can paint the valley before the shared atlas is ready', () => {
    const read = (filename: string) => JSON.parse(readFileSync('cocos/assets/' + filename, 'utf8'));
    const scene = read('scenes/Main.scene');
    const texture = read('resources/sunrise.jpg.meta').subMetas['6c48a'];
    const startup = scene.find((item: {dawn?: unknown}) => item.dawn);
    equal(startup.dawn.__uuid__, texture.uuid);
    equal(startup.dawn.__expectedType__, 'cc.Texture2D');
    const { Popcorn } = runtime();
    const app = new Popcorn(), viewport = new Viewport(), canvas = recorder();
    let frames = 0;
    app.stage = { ...canvas.stage, paint: canvas.p, viewport, finish() { ++frames; } };
    const retry = '画面加载失败，轻触重试';
    app.loadingText(retry);
    ok(canvas.labels.has(retry));
    equal(canvas.images.length, 0);
    app.dawn = {};
    for (const label of ['正在打开农庄…', retry]) {
        canvas.clear();
        app.loadingText(label);
        deepStrictEqual(canvas.images, ['sunrise', 'sunrise', 'sunrise']);
        deepStrictEqual(canvas.labels.get(label), [375, H / 2 - 50]);
    }
    canvas.clear();
    app.art.set('resources', {});
    app.loadingText('正在恢复进度…');
    ok(canvas.labels.has('正在恢复进度…'));
    ok(canvas.images.includes('welcomeWheat'));
    ok(canvas.images.includes('uiKernel'));
    equal(frames, 4);
});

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
        else { now += 60000; app.backgroundArt(); }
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
        if (warning && !back) {
            // The player is still on the first field. The second field must
            // respect the 30 s cooldown until it enters the active view.
            equal(loads, 1);
            equal(refs, 0);
            ok(app.farm.ready);
            const farm = app.play.game.farm;
            Object.assign(farm.player, farm.fields[1].gate);
            app.farm.tick(.01);
            ok(!app.farm.ready);
            await new Promise(resolve => setImmediate(resolve));
            ok(app.farm.ready);
        }
        equal(loads, back ? 1 : 2);
        ok(refs > 0);
        app.farm.down(625, H - 60);
        app.farm.up(625, H - 60);
        app.trimArt();
        app.trimArt();
        equal(refs, 0);
    }
});

test('an inactive page expires even if other tabs keep changing, with shorter retention on limited devices', async () => {
    for (const limitedDevice of [false, true]) {
        let now = 100000;
        const lifetime = limitedDevice ? 15000 : 60000;
        const { Popcorn } = runtime({}, () => now);
        const app = new Popcorn();
        app.stage = { viewport: new Viewport(), fit() {}, limitedDevice, releaseArt() {} };
        app.audio = { music() {}, effects() {}, cue() {} };
        app.prepareArt = async (group: string) => app.art.set(group, {index: {}, textures: []});
        app.startGame();
        await new Promise(resolve => setImmediate(resolve));
        ok(app.farm.ready);
        app.farm.down(375, H - 60);
        app.farm.up(375, H - 60);
        app.backgroundArt();
        app.waitForPage();
        await new Promise(resolve => setImmediate(resolve));
        now += 5000;
        app.play.selectPage('board');
        app.backgroundArt();
        app.waitForPage();
        await new Promise(resolve => setImmediate(resolve));
        now += lifetime - 5001;
        app.backgroundArt();
        ok(app.art.has('farm') && app.art.has('workshop') && app.art.has('board'));
        ++now;
        app.backgroundArt();
        ok(!app.art.has('farm') && app.art.has('workshop'));
        now += 5000;
        app.backgroundArt();
        ok(!app.art.has('workshop') && !app.art.has('ground0') && app.art.has('production'));
        app.play.selectPage('farm');
        app.backgroundArt();
        await new Promise(resolve => setImmediate(resolve));
        ok(app.farm.ready && app.art.has('farm') && app.art.has('board'));
        now += lifetime;
        app.backgroundArt();
        deepStrictEqual([...app.art.keys()], ['farm']);
    }
});

test('overlapping decodes free inactive textures before allocation and return the budget on error', async () => {
    const { Popcorn } = runtime();
    const app = new Popcorn();
    const before: boolean[] = [];
    const pending: (() => void)[] = [];
    app.stage = { viewport: new Viewport(), fit() {}, limitedDevice: true, slice() {},
        bank: {index: {}, textures: {}}, releaseArt() {} };
    app.audio = { music() {}, effects() {}, cue() {} };
    app.loadBundle = async (name: string) => ({
        load(paths: string[], type: unknown, done: Function) {
            const textures = paths.map((_, i) => ({
                width: !i && name === 'farm' ? 4096 : 1,
                height: !i && name === 'farm' ? 4864 : 1,
                addRef() {}, decRef() {},
            }));
            if (name === 'farm') return done(null, textures);
            before.push(app.art.has('farm'));
            pending.push(() => done(name === 'collection' ? Error('bad atlas') : null, textures));
        },
    });
    app.startGame();
    await new Promise(resolve => setImmediate(resolve));
    ok(app.farm.ready);
    app.farm.down(625, H - 60);
    app.farm.up(625, H - 60);
    // Either new group fits alongside the old 76 MiB. Both together exceed 96.
    const jobs = Promise.allSettled([app.prepareArt('collection'), app.prepareArt('board-rice')]);
    await new Promise(resolve => setImmediate(resolve));
    deepStrictEqual(before, [true, false]);
    ok(!app.art.has('farm'));
    pending.forEach(done => done());
    const results = await jobs;
    deepStrictEqual(results.map(r => r.status), ['rejected', 'fulfilled']);
    ok(Math.abs(app.decoding) < .001 && app.art.has('board-rice'));
});

test('music, effects and active machines request only the matching audio packages', () => {
    class Node {
        addChild() {}
        addComponent() { return {stop() {}, play() {}}; }
    }
    const { SoundStage } = runtime({ Node });
    function requests(music: boolean, sound: boolean, page: string, running = false) {
        const names = new Set<string>();
        const audio = new SoundStage(new Node(), (name: string) => { names.add(name); });
        audio.music(music);
        audio.effects(sound);
        audio.update(.1, page, false, running);
        audio.destroy();
        return [...names];
    }
    for (const page of ['farm', 'factory', 'board']) {
        deepStrictEqual(requests(false, false, page, true), []);
        deepStrictEqual(requests(true, false, page), [page === 'farm' ? 'audio' : 'audio-indoor']);
        deepStrictEqual(requests(false, true, page), ['audio']);
    }
    deepStrictEqual(requests(false, true, 'factory', true), ['audio', 'audio-indoor']);
    deepStrictEqual(requests(true, true, 'board'), ['audio', 'audio-indoor']);
    deepStrictEqual(requests(true, true, 'farm'), ['audio']);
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
    const { SoundStage } = runtime({ Node });
    const stage = new SoundStage(new Node(), () => bundle);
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
