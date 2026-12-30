import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bundleArt, recorder } from './cocosDrawing';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { decodeMiB, type ArtName } from '../cocos/assets/scripts/ArtBundles';
import { Game } from '../cocos/assets/scripts/Game';
import { currentCalendar } from '../cocos/assets/scripts/Config';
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

test('a failed storage read immediately protects the original record across restart and resume', () => {
    let writes = 0;
    const { Popcorn } = runtime({ sys: { localStorage: {
        getItem() { throw Error('unavailable'); },
        setItem() { ++writes; },
    } } });
    const app = new Popcorn();
    app.stage = { viewport: new Viewport(), fit() {} };
    app.audio = { music() {}, effects() {}, cue() {} };
    app.prepareArt = async () => {};
    app.startGame();
    const play = app.play, canvas = recorder();
    ok(play.game.loadFailed);
    play.drawToast(canvas.p);
    ok(canvas.labels.has('存档异常，本次进度暂不写入'));
    play.persist();
    play.hide();
    play.show();
    play.restart();
    equal(writes, 0);
});

test('a press between foregrounding and the first redraw cannot trigger an old settings callback', async () => {
    let now = 100000;
    const writes: string[] = [], music: boolean[] = [];
    const { Popcorn } = runtime({
        game: { frameStartTime: now },
        sys: { localStorage: { getItem() { return null; }, setItem(_key: string, data: string) { writes.push(data); } } },
    }, () => now);
    const app = new Popcorn(), canvas = recorder();
    app.stage = {
        ...canvas.stage, paint: canvas.p, counter: canvas.p, viewport: new Viewport(),
        point: (event: { x: number; y: number }) => event, fit() {}, finish() {},
    };
    app.audio = {
        music(on: boolean) { music.push(on); }, effects() {}, cue() {}, update() {}, suspend() {}, resume() {},
    };
    app.prepareArt = async () => {};
    const touch = (x: number, y: number) => ({ x, y: H - y, getID: () => 1 });
    app.startGame();
    app.play.selectPage('board');
    app.update(.016);
    await new Promise(resolve => setImmediate(resolve));
    app.update(.016);
    const settings = touch(687, 45);
    app.press(settings);
    app.release(settings);
    app.update(.3);
    const toggle = touch(...canvas.labels.get('开启')!);
    const old = app.play.game;
    app.hide();
    now += 5000;
    app.show();
    const saved = writes.length;
    ok(old !== app.play.game);
    app.press(toggle);
    app.update(.016);
    app.release(toggle);
    ok(old.music && app.play.game.music && music[music.length - 1]);
    equal(writes.length, saved);
    app.press(toggle);
    app.release(toggle);
    ok(old.music && !app.play.game.music && !music[music.length - 1]);
    equal(writes.length, saved + 1);
    equal(JSON.parse(writes[saved]).music, false);
});

test('direct navigation leaves the farm once and moves input, resource and page ownership together', async () => {
    let writes = 0;
    const { Popcorn } = runtime({ sys: { localStorage: {
        getItem() { return null; }, setItem() { ++writes; },
    } } });
    const app = new Popcorn();
    app.stage = { viewport: new Viewport(), fit() {} };
    app.audio = { music() {}, effects() {}, cue() {} };
    app.prepareArt = async () => {};
    app.startGame();
    for (const destination of ['board', 'factory']) {
        await new Promise(resolve => setImmediate(resolve));
        const farm = app.farm, play = app.play;
        ok(farm.active && app.controls === farm);
        farm.down(300, 600);
        farm.move(380, 600);
        const before = writes;
        play.selectPage(destination);
        play.selectPage(destination);
        equal(play.currentPage, destination);
        ok(!farm.active && app.controls === play);
        equal(writes, before + 1);
        app.backgroundArt();
        ok(app.inactive.has('farm'));
        play.selectPage('farm');
        app.backgroundArt();
        ok(farm.active && !app.inactive.has('farm'));
    }
});

test('farm scenery loads before optional work art, swaps atomically, and falls back after a memory warning', async () => {
    let now = 100000, sceneRefs = 0;
    const { Popcorn } = runtime({ game: { frameStartTime: now } }, () => now);
    const app = new Popcorn(), bank = {index:{}, textures:{}}, canvas = recorder(bank.index);
    const requests: string[] = [];
    const pending: ((complete: boolean) => void)[] = [];
    const flush = () => new Promise(resolve => setImmediate(resolve));
    app.stage = {
        ...canvas.stage, paint: canvas.p, viewport: new Viewport(), fit() {}, finish() {}, bank,
        releaseArt(_sheets: string[], entries: Record<string,{page:string}>) {
            for (const [id, entry] of Object.entries(entries)) {
                Reflect.deleteProperty(bank.index,id);
                Reflect.deleteProperty(bank.textures,entry.page);
            }
        },
    };
    app.audio = { music() {}, effects() {}, cue() {}, update() {} };
    app.loadBundle = async (name: string) => ({
        load(paths: string[], _type: unknown, done: Function) {
            requests.push(name);
            const scenery = name === 'farm-scene';
            const textures = paths.map(() => ({
                width: 1, height: 1,
                addRef() { if (scenery) ++sceneRefs; }, decRef() { if (scenery) --sceneRefs; },
            }));
            if (!scenery) return done(null, textures);
            pending.push(complete => done(null, complete ? textures : textures.slice(1)));
        },
    });
    const frame = () => {
        canvas.clear();
        app.update(.016);
        ok(app.farm.ready);
        return canvas.images.filter(id => id.startsWith('rgLand'));
    };
    const preview = ['rgLandPreview'], detail = ['rgLandNW', 'rgLandSW'];
    app.startGame();
    app.panels = undefined;
    await flush();
    deepStrictEqual(frame(), preview);
    deepStrictEqual(requests, ['farm']);
    deepStrictEqual(frame(), preview);
    await flush();
    deepStrictEqual(requests, ['farm','farm-scene']);
    deepStrictEqual(frame(), preview);
    pending.shift()!(false);
    await flush();
    equal(sceneRefs, 0);
    deepStrictEqual(frame(), preview);
    await flush();
    deepStrictEqual(requests, ['farm','farm-scene','farm-work']);
    now += 3000;
    deepStrictEqual(frame(), preview);
    await flush();
    pending.shift()!(true);
    await flush();
    deepStrictEqual(frame(), detail);
    equal(sceneRefs, 5);
    app.onMemoryWarning();
    equal(sceneRefs, 0);
    now += 29999;
    deepStrictEqual(frame(), preview);
    await flush();
    equal(pending.length, 0);
    ++now;
    deepStrictEqual(frame(), preview);
    await flush();
    pending.shift()!(true);
    await flush();
    deepStrictEqual(frame(), detail);
    equal(sceneRefs, 5);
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

test('factory expansions retain only active floors, delay later equipment and balance Cocos references', async () => {
    const { Popcorn } = runtime();
    const app = new Popcorn(), bank = { index: {}, textures: {} };
    const bundles: string[] = [], atlases: string[] = [];
    const refs = new Map<object, number>();
    function asset() {
        return {
            width: 1, height: 1,
            addRef() { refs.set(this, (refs.get(this) ?? 0) + 1); },
            decRef() { refs.set(this, (refs.get(this) ?? 0) - 1); },
        };
    }
    app.stage = {
        bank, slice() {}, limitedDevice: true,
        releaseArt(_sheets: string[], index: Record<string, {page: string}>) {
            for (const [id, entry] of Object.entries(index)) {
                Reflect.deleteProperty(bank.index, id);
                Reflect.deleteProperty(bank.textures, entry.page);
            }
        },
    };
    app.loadBundle = async (name: string) => {
        bundles.push(name);
        return { load(paths: string | string[], _type: unknown, done: Function) {
            if (typeof paths !== 'string') return done(null, paths.map(asset));
            atlases.push(name);
            done(null, { ...asset(), json: JSON.parse(readFileSync('cocos/assets/' + name + '/' + paths + '.json', 'utf8')) });
        } };
    };
    const art = app.pageArt;
    for (let hall = 0; hall <= 3; ++hall) {
        const previous = hall ? hall - 1 : undefined;
        ok(art.waitFor(true, hall, previous));
        await new Promise(resolve => setImmediate(resolve));
        equal(art.waitFor(true, hall, previous), undefined);
        art.releaseInactive('factory');
        for (const page of ['ground', 'tracks']) {
            ok(page + hall in bank.textures);
            if (previous !== undefined) ok(page + previous in bank.textures);
        }
        equal('moving1' in bank.textures, hall > 0);
        equal('moving2' in bank.textures, hall > 1);
        equal('works/clock_0' in bank.index, hall === 3);
        if (!hall) deepStrictEqual(atlases.slice().sort(), ['production', 'workshop', 'workshop-0']);
        equal(bundles.includes('workshop-extra'), hall > 0);
        equal(bundles.includes('workshop-late'), hall > 1);
        equal(bundles.filter(n => /^workshop-\d$/.test(n)).length, hall + 1);
        equal(art.waitFor(true, hall), undefined);
        if (previous !== undefined) {
            ok(!('ground' + previous in bank.textures));
            ok(!('tracks' + previous in bank.textures));
        }
    }
    deepStrictEqual(bundles.sort(), ['production', 'workshop', 'workshop-0', 'workshop-1', 'workshop-2', 'workshop-3', 'workshop-extra', 'workshop-late']);
    ok(refs.size > 0);
    art.releaseInactive('farm');
    art.releaseProduction();
    deepStrictEqual(bank, { index: {}, textures: {} });
    for (const count of refs.values()) equal(count, 0);
});

test('farm prefetch downloads only the saved hall and its equipment without decoding textures', async () => {
    for (const stage of [0, 1, 2, 3]) {
        const { Popcorn } = runtime();
        const app = new Popcorn(), downloads: string[] = [];
        const farm = { fields: [{line: {mill: false}}], shipped: [0] };
        app.play = { currentPage: 'farm', game: { farm, calendar: currentCalendar, day: [1, 5, 15, 30][stage], factory: {state: {stage}} } };
        app.farm = { active: true, ready: true };
        app.loadBundle = async (name: string) => { downloads.push(name); return {}; };
        app.warmAhead();
        deepStrictEqual(downloads, []);
        farm.fields[0].line.mill = true;
        farm.shipped[0] = 1;
        for (let i=0; i<8; ++i) {
            const before = downloads.length;
            app.warmAhead();
            ok(downloads.length <= before + 1);
            await new Promise(resolve => setImmediate(resolve));
        }
        const expected = ['production', 'workshop', 'workshop-' + stage];
        if (stage > 0) expected.push('workshop-extra');
        if (stage > 1) expected.push('workshop-late', 'board-rice');
        deepStrictEqual(downloads, expected);
        equal(app.art.size, 0);
    }
});

test('day one loads rice only for finished stock and keeps it through the closing animation', async () => {
    const { Popcorn } = runtime();
    const app = new Popcorn(), canvas = recorder(), loaded = new Set<string>();
    const flush = () => new Promise(resolve => setImmediate(resolve));
    app.stage = { viewport: new Viewport(), fit() {} };
    app.audio = { music() {}, effects() {}, cue() {} };
    app.prepareArt = async (name: string) => { loaded.add(name); };
    app.releaseArt = (name: string) => { loaded.delete(name); };
    app.startGame();
    await flush();
    app.farm.down(375, H - 60);
    app.farm.up(375, H - 60);
    const play = app.play;
    ok(app.waitForPage());
    await flush();
    equal(app.waitForPage(), undefined);
    ok(loaded.has('workshop-0') && !loaded.has('board-rice') && !loaded.has('workshop-extra'));
    play.floor.panel = { id: 18 };
    equal(app.waitForPage(), undefined);
    play.floor.panel = { id: 19, product: 13 };
    ok(app.waitForPage());
    await flush();
    equal(app.waitForPage(), undefined);
    ok(loaded.has('board-rice') && !loaded.has('board') && !loaded.has('collection'));
    play.tick(.45);
    play.render(canvas.p);
    ok(canvas.images.includes('riceCakes60'));
    const close = canvas.sprites.find(s => s.sprite === 'uiClose')!;
    ok(close);
    play.down(close.x, close.y);
    play.up(close.x, close.y);
    ok(play.floor.dismissing && play.floor.showingStock);
    app.onMemoryWarning();
    ok(loaded.has('board-rice'));
    play.tick(.5);
    equal(app.waitForPage(), undefined);
    ok(!play.floor.showingStock);
    app.onMemoryWarning();
    ok(!loaded.has('board-rice') && loaded.has('workshop-0'));
});

test('a settlement hall expires, yields to farm textures, or becomes the active hall without a second decode', async () => {
    const g = new Game();
    g.farm.applyPreset(1);
    for (let day = 1; day <= 4; ++day) {
        while (g.blueprint !== undefined) ok(g.build(g.blueprint));
        g.done = g.orderList.map(o => o.id);
        if (day < 4) ok(g.confirmDay());
    }
    const saved = g.save();
    for (const route of ['expire', 'farm', 'factory']) {
        let now = Date.now(), decodes = 0;
        const { Popcorn } = runtime({
            game: { frameStartTime: now },
            sys: { localStorage: { getItem: () => saved, setItem() {} } },
        }, () => now);
        const app = new Popcorn(), bank = { index: {}, textures: {} }, canvas = recorder(bank.index);
        app.stage = {
            ...canvas.stage, bank, viewport: new Viewport(), paint: canvas.p, counter: canvas.p,
            limitedDevice: true, fit() {}, finish() {}, slice() {}, releaseArt() {},
        };
        app.audio = { music() {}, effects() {}, cue() {}, update() {} };
        // Split each atlas's tested decode reservation evenly across its textures.
        const texture = (mib: number) => ({ width: 1024, height: Math.round(mib * 256), addRef() {}, decRef() {} });
        app.art.set('resources', { index: {}, textures: [texture(decodeMiB.resources)] });
        app.loadBundle = async (name: ArtName) => ({
            load(paths: string | string[], type: unknown, done: Function) {
                if (typeof paths === 'string') return done(null, { json: bundleArt[name], addRef() {}, decRef() {} });
                if (name === 'workshop-1') ++decodes;
                done(null, paths.map(() => texture(decodeMiB[name] / paths.length)));
            },
        });
        const frame = async (ms = 16) => {
            now += ms;
            app.update(.016);
            await new Promise(resolve => setImmediate(resolve));
        };
        app.startGame();
        equal(app.play.currentPage, 'board');
        for (let i = 0; i < 6; ++i) await frame();
        ok(app.art.has('workshop-1') && !app.art.has('workshop'));
        if (route === 'expire') {
            await frame(15000);
            await frame();
            ok(!app.art.has('workshop-1'));
            equal(decodes, 1);
        }
        ok(app.play.game.confirmDay());
        app.play.selectPage(route === 'farm' ? 'farm' : 'factory');
        for (let i = 0; i < 8; ++i) await frame();
        if (route === 'farm') {
            ok(app.art.has('farm-scene') && app.art.has('farm-extra') && !app.art.has('workshop-1'));
            ok(app.textureMiB() <= 96);
        } else {
            await frame(60000);
            ok(app.art.has('workshop-1') && app.art.has('workshop'));
        }
        equal(decodes, route === 'expire' ? 2 : 1);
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
        ok(!app.art.has('workshop') && !app.art.has('workshop-0') && app.art.has('production'));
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
