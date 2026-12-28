import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { Game } from '../cocos/assets/scripts/Game';
import { startingCoins } from '../cocos/assets/scripts/farm/FarmGrowth';
import { Play } from '../cocos/assets/scripts/Play';
import { DebugPanel } from '../cocos/assets/scripts/ui/DebugPanel';
import { H, Viewport, W } from '../cocos/assets/scripts/Viewport';
import { recorder, resourcesArt } from './cocosDrawing';

test('release and development builds expose the three independent game panels and frame rate', () => {
    // Run the real game entry point with just the engine and asset loading stubbed.
    const [entry] = buildSync({
        entryPoints: ['cocos/assets/scripts/Popcorn.ts'], bundle: true, write: false,
        platform: 'node', external: ['cc'], tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
    }).outputFiles;
    const cc = {
        _decorator: { ccclass: () => () => {}, property: () => () => {} }, Component: class {}, KeyCode: {},
        sys: { localStorage: { getItem() { return null; } } },
    };
    function launch(debug: boolean) {
        const app = runInNewContext(entry.text + '\nnew module.exports.Popcorn()', {
            module: {}, require: (name: string) => name === 'cc/env' ? { DEBUG: debug } : cc,
        });
        app.stage = { fit() {}, viewport: new Viewport() };
        app.audio = { music() {}, effects() {}, cue() {} };
        app.prepareArt = async () => {};
        app.startGame();
        return app;
    }
    for (const app of [launch(false), launch(true)]) {
        const panels = new Set<DebugPanel>();
        for (const [page, title] of Object.entries({ farm: '农庄调试', board: '棋盘调试', factory: '工厂调试' })) {
            app.play.selectPage(page);
            const panel: DebugPanel = app.debug;
            ok(panel, page);
            panels.add(panel);
            equal(panel.opened, false);
            const r = recorder();
            panel.render(r.stage, true, app.fps);
            ok(r.labels.has('FPS --'));
            const entryPoint = r.labels.get('调试');
            ok(entryPoint && panel.down(...entryPoint), page);
            panel.up(...entryPoint);
            panel.render(r.stage, true, 'FPS 60');
            ok(r.labels.has(title) && r.labels.has('FPS 60'), page);
        }
        equal(panels.size, 3);
    }
});

function screen(extra: number) {
    const viewport = new Viewport(), r = recorder(), saves: string[] = [];
    if (extra) viewport.fitDouyin(W, H + extra);
    const play = new Play({ save(data) { saves.push(data); }, music() {}, sound() {} }, undefined, viewport);
    const panel = new DebugPanel(play, viewport);
    function draw(visible = true) {
        r.clear();
        panel.render(r.stage, visible);
        for (const key of r.images) ok(resourcesArt[key], 'Unexpected page dependency: ' + key);
        equal(r.images.filter(key => key === 'uiClose').length, panel.opened ? 1 : 0);
        if (!panel.opened) deepStrictEqual(r.images, visible ? ['jade'] : []);
    }
    function point(label: string) {
        const sprite = r.sprites.find(s => s.sprite === label);
        const pos = sprite ? [sprite.x, sprite.y] : r.labels.get(label);
        ok(pos, label);
        return [pos[0], pos[1] * H / (H + extra)] as const;
    }
    function tap(label: string) {
        const [x, y] = point(label);
        ok(panel.down(x, y), label);
        panel.up(x, y);
        draw();
    }
    draw();
    return { panel, play, saves, draw, tap, point, labels: r.labels };
}

test('the frame-rate readout stays in the header without masking a balance or a page tab', () => {
    for (const extra of [0, 466]) {
        const v = new Viewport(), r = recorder();
        if (extra) v.fitDouyin(W, H + extra);
        const play = new Play({ save() {}, music() {}, sound() {} }, undefined, v);
        const panel = new DebugPanel(play, v);
        const norm = (y: number) => y * H / (H + extra);
        panel.render(r.stage, true, 'FPS 60');
        const [x, y] = r.labels.get('FPS 60')!;
        equal(y, r.labels.get('调试')![1]);
        ok(y < 86 && x < 145);
        ok(!panel.down(116, norm(53)) && !panel.down(60, norm(H + extra - 24)));
        ok(panel.down(x, norm(y)));
        panel.up(x, norm(y));
        ok(panel.opened);
        r.clear();
        panel.render(r.stage, true, 'FPS 59');
        ok(r.labels.has('FPS 59'));
    }
});

test('diagnostics clear the balance, platform cutout and first customer even on a short board', () => {
    for (const margin of [24, 31, 37, 41, 45, 54]) {
        const viewport = new Viewport(), canvas = recorder();
        viewport.fitDouyin(W, H, { left: 0, top: 30, right: W, bottom: H },
            { left: 570, top: 30 + margin - 22, right: 730, bottom: 30 + margin + 22 });
        const play = new Play({ save() {}, music() {}, sound() {} }, undefined, viewport);
        play.selectPage('board');
        const panel = new DebugPanel(play, viewport);
        panel.render(canvas.p, true, 'FPS 60');
        const [x, y] = canvas.labels.get('FPS 60')!;
        const safe = viewport.menuRow!.hitTop;
        ok(y - 10 >= safe && (y <= 18 || (y >= 68 && y + 10 < 79)));
        ok(!panel.down(x, 45));
        ok(!panel.down(x, 96));
        ok(!panel.down(x, safe - 1));
        ok(panel.down(x, y));
        panel.up(x, y);
        ok(panel.opened);
    }
});

test('debug entry respects the header, consumes modal touches and cancels drags on tall screens', () => {
    const { panel, play, draw, tap, point, saves } = screen(466);
    const entry = point('调试');
    draw(false);
    equal(panel.down(...entry), false);
    draw();
    equal(panel.down(150, entry[1]), false, 'tapping the balance still reaches the game');
    equal(panel.down(entry[0], 42 * H / (H + 466)), false, 'tapping the coin is not a debug tap');
    tap('调试');
    ok(panel.opened && panel.down(375, 1280));
    panel.up(375, 1280);
    const close = point('uiClose');
    play.dirty = false;
    ok(panel.down(...close) && play.dirty);
    draw();
    ok(point('uiClose')[1] > close[1]);
    play.dirty = false;
    panel.move(0, 0);
    ok(play.dirty);
    panel.up(...close);
    draw();
    deepStrictEqual(point('uiClose'), close);
    const add = point('+1万');
    ok(panel.down(...add));
    panel.move(0, 0);
    panel.up(...add);
    equal(play.game.coins, startingCoins);
    equal(saves.length, 0);
    tap('+1万');
    tap('清零');
    tap('取消');
    equal(play.game.coins, startingCoins + 10000);
    tap('清零');
    tap('确认清零');
    equal(play.game.coins, 0);
    tap('uiClose');
    ok(!panel.capturing);
    equal(saves.length, 2);
});

test('the keypad, supply selector and time buttons affect and persist only the selected changes', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const extra of [0, 466]) {
        const { play, tap, labels, saves } = screen(extra);
        const g = play.game, before = g.factory.state.supplies.slice();
        for (const key of ['调试', '自定义', '确认增加', '3', '重输', '9', '0', '退格', '7', '确认增加']) tap(key);
        equal(g.coins, startingCoins + 97);
        tap('可可');
        tap('+10');
        deepStrictEqual(g.factory.state.supplies, before.map((n, i) => n + (i === 7 ? 10 : 0)));
        tap('全部');
        tap('+100');
        equal(g.factory.state.supplies[7], 110);
        tap('10 分钟');
        ok([...labels.keys()].some(s => s.startsWith('快进 10 分钟，入库')));
        equal(saves.length, 4);
        const restored = new Game(saves[3]);
        ok(!restored.loadFailed);
        equal(restored.farm.clock, 600);
        equal(restored.farm.coins, startingCoins + 97);
        deepStrictEqual(restored.factory.state, g.factory.state);
    }
});

test('each page operates on a single world and presets replace all modules together', t => {
    t.mock.method(Date, 'now', () => 100000);
    const { play, tap, draw, saves } = screen(466);
    const g = play.game;
    tap('调试');
    tap('16×');
    equal(g.speed, 16);
    tap('1 分钟');
    equal(g.farm.clock, 60);
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    tap('备齐订单');
    ok(g.ready(g.current()[0]));
    tap('第 8 天');
    tap('取消');
    equal(play.game, g);
    tap('第 8 天');
    tap('确认切换');
    const replacement = play.game;
    ok(replacement !== g && replacement.day === 8 && replacement.done.length === 0);
    ok(replacement.farm.fields.some(field => field.workers.length > 0));
    equal(replacement.factory.products.filter(p => p.open).length, 4);
    ok(!new Game(saves[saves.length - 1]).loadFailed);
    play.selectPage('factory');
    draw();
    tap('调试');
    tap('全部出库');
    equal(replacement.factory.totalStock, 0);
    tap('成品 +32');
    ok(replacement.factory.totalStock > 0);
    tap('uiClose');
    play.startFarm(() => {});
    draw();
    tap('调试');
    tap('补至 512');
    tap('各消耗 64');
    equal(play.game, replacement);
    deepStrictEqual(new Game(saves[saves.length - 1]).supplies, replacement.supplies);
});
