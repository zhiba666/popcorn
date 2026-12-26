import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../assets/scripts/Game';
import { startingCoins } from '../assets/scripts/farm/FarmGrowth';
import { Play } from '../assets/scripts/Play';
import { DebugPanel } from '../assets/scripts/ui/DebugPanel';
import { H, Viewport, W } from '../assets/scripts/Viewport';
import { recorder } from './cocosDrawing';

function screen(extra: number) {
    const viewport = new Viewport(), r = recorder(), saves: string[] = [];
    if (extra) viewport.fitDouyin(W, H + extra);
    const play = new Play({ save(data) { saves.push(data); }, music() {}, sound() {} }, undefined, viewport);
    const panel = new DebugPanel(play, viewport);
    function draw(visible = true) {
        r.clear();
        panel.render(r.stage, visible);
        equal(r.images.length, 0, 'The farm must not depend on the shop atlas');
    }
    function point(label: string) {
        const pos = r.labels.get(label);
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

test('debug entry respects the header, consumes modal touches and cancels drags on tall screens', () => {
    const { panel, play, draw, tap, point, saves } = screen(466);
    const entry = point('调试');
    draw(false);
    equal(panel.down(...entry), false);
    draw();
    equal(panel.down(150, entry[1]), false, 'tapping the balance still reaches the game');
    tap('调试');
    ok(panel.opened && panel.down(375, 1280));
    panel.up(375, 1280);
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
    tap('×');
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
    tap('×');
    play.startFarm(() => {});
    draw();
    tap('调试');
    tap('补至 512');
    tap('各消耗 64');
    equal(play.game, replacement);
    deepStrictEqual(new Game(saves[saves.length - 1]).supplies, replacement.supplies);
});
