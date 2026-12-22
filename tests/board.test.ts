import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { startingCoins } from '../assets/scripts/farm/FarmGrowth';
import { Play } from '../assets/scripts/Play';
import { Game } from '../assets/scripts/Game';
import { center } from '../assets/scripts/Config';
import { cx, cy } from '../assets/scripts/board/BoardMotion';
import { H } from '../assets/scripts/Viewport';
import { index, recorder } from './cocosDrawing';

function board(extra = 0, saved?: string) {
    const art = recorder();
    const play = new Play({ save(data) { saved = data; }, sound() {}, music() {} }, saved);
    play.extraHeight = () => extra;
    let farms = 0;
    play.openFarm = () => { ++farms; };
    const y = (v: number) => v * H / (H + extra);
    function draw() {
        art.clear();
        play.tick(.2);
        play.render(art.p);
    }
    function tap(label: string) {
        const pos = art.labels.get(label);
        ok(pos, label);
        play.down(pos[0], y(pos[1]));
        play.up(pos[0], y(pos[1]));
        draw();
    }
    function drag(from: number, to = from) {
        play.down(cx(from), y(cy(from) + play.boardInset));
        play.up(cx(to), y(cy(to) + play.boardInset));
        draw();
    }
    draw();
    return { play, art, draw, tap, drag, saved: () => saved, farms: () => farms };
}

test('six backgrounds and one shared highlight address the illustrated tile sheet', () => {
    ok(!index.tile7);
    for (let i = 0; i < 7; ++i) {
        deepStrictEqual(index['tile' + i], { page: 'shopTiles', rect: [i % 4 * 184, Math.floor(i / 4) * 184, 184, 184] });
    }
});

test('only order tickets label the requested grade, while the board and dragged items retain their art', () => {
    const { play, art, draw } = board();
    const cells = [16, 17, 18, 23];
    const levels = [1, 9, 10, 12];
    cells.forEach((cell, i) => {
        play.game.board[cell] = { kind: 'goods', product: 0, level: levels[i] };
    });
    draw();
    const check = () => ok(!art.images.some(name => name.startsWith('badges')));
    check();
    ok(art.images.includes('dispensers0') && art.images.includes('stockPlate0'));
    const first = art.sprites.find(s => s.sprite === 'harvest5' && s.y > 86 && s.y < 231);
    ok(first && first.x < 250);
    const grade = art.labels.get('6');
    ok(grade && Math.abs(grade[0] - first.x) < 45 && Math.abs(grade[1] - first.y) < 45);
    ok(art.sprites.some(s => s.sprite === 'shadow' && s.width === 68 && s.x === cx(19) && s.y === cy(19) + 25));
    for (const [from, sprite] of [[23, 'harvest90'], [center, 'dispensers0']] as const) {
        play.down(cx(from), cy(from));
        play.move(cx(17), cy(17));
        draw();
        check();
        ok(art.sprites.some(s => s.sprite === sprite && s.x === cx(17) && s.y < cy(17)));
        play.cancel();
        draw();
    }
});

test('the board uses real factory stock and carries merged goods across pages and reloads', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const extra of [0, 466]) {
        const { play, tap, drag, saved, art, farms } = board(extra);
        const stock = play.game.factory.info(0).stock;
        ok(!art.labels.has('补 货') && !art.labels.has('重 开'));
        equal(art.images.filter(name => name.startsWith('tile')).length, 63);
        drag(center);
        drag(center);
        drag(center - 7, center + 7);
        deepStrictEqual(play.game.board[center + 7], { kind: 'goods', product: 0, level: 2 });
        equal(play.game.factory.info(0).stock, stock - 2);
        equal(play.game.factory.info(1).stock, 0);
        tap('工 坊');
        ok(play.workshopVisible);
        tap('合 成');
        ok(art.images.includes('tray'));
        tap('农 庄');
        equal(farms(), 1);
        const restored = new Game(saved());
        ok(!restored.loadFailed);
        deepStrictEqual(restored.board, play.game.board);
        equal(restored.factory.info(0).stock, stock - 2);
    }
});

test('the order counter stays read-only and the empty ticket strip can still open the dispenser manager', t => {
    const g = new Game();
    g.cash = 5000;
    for (const extra of [0, 305]) {
        const { play, tap, art, draw } = board(extra, g.save());
        tap('0 / ' + g.orderList.length);
        ok(!art.labels.has('街坊图鉴'));
        t.mock.method(play.game, 'current', () => []);
        draw();
        tap('发射器');
        ok(art.labels.has('库存 8 / 64'));
        tap('定位');
        ok(!art.labels.has('库存 8 / 64'));
        ok(!play.workshopVisible);
        tap('发射器');
        tap('工坊升阶');
        ok(play.workshopVisible);
        deepStrictEqual([play.floor.panel?.product, play.floor.panel?.device], [0, 'merger']);
        equal(play.game.factory.info(0).rank, 1);
        tap('合 成');
        tap('发射器');
        tap('工坊建设');
        ok(play.workshopVisible);
        deepStrictEqual([play.floor.panel?.product, play.floor.panel?.device], [1, 'repair']);
        equal(play.game.nextProduct, 1);
        equal(play.game.cash, 5000);
        deepStrictEqual(play.game.board, g.board);
    }
});

test('the warehouse tile stores drags and ejects to a free tile after moving and reloading', () => {
    for (const extra of [0, 466]) {
        const { play, drag, saved } = board(extra);
        const stock = play.game.factory.info(0).stock;
        drag(center);
        const item = play.game.board[center - 7];
        drag(center - 7, center + 1);
        equal(play.game.warehouse[0], item);
        drag(center + 1, 17);
        const next = board(extra, saved());
        next.drag(17);
        ok(next.art.labels.has('棋盘仓库') && next.art.labels.has('1 / 5'));
        next.tap('取出');
        ok(!next.art.labels.has('棋盘仓库'));
        const restored = new Game(next.saved());
        ok(!restored.loadFailed);
        equal(restored.warehouseIndex, 17);
        equal(restored.warehouse.length, 0);
        deepStrictEqual(restored.board[16], item);
        equal(restored.factory.info(0).stock, stock - 1);
    }
});

test('a full board disables warehouse retrieval without consuming or exchanging anything', () => {
    const { play, drag, tap, art } = board();
    drag(center);
    drag(center - 7, center + 1);
    const g = play.game;
    g.board.forEach((item, i) => {
        if (!item) g.board[i] = { kind: 'goods', product: 0, level: 1 };
    });
    const before = g.board.slice();
    drag(center + 1);
    tap('取出');
    ok(art.labels.has('棋盘仓库'));
    equal(g.warehouse.length, 1);
    deepStrictEqual(g.board, before);
});

test('processing uses its own touch coordinates and restores unfinished work on short and tall screens', () => {
    for (const extra of [0, 466]) {
        const { play, art, draw, tap, drag, saved } = board(extra);
        const y = (v: number) => (v + extra / 2) * H / (H + extra);
        const processor = play.game.processorIndex;
        drag(processor);
        ok(art.labels.has('来料加工'));
        tap('接取');
        ok(art.labels.has('0 / 15'));
        const initial = play.game.board.slice();
        play.down(177, y(521));
        play.move(309, y(521));
        draw();
        play.cancel();
        equal(play.game.processingProgress, 0);
        play.down(177, y(521));
        play.up(309, y(521));
        draw();
        for (let i = 0; i < 2; i++) {
            play.down(441, y(521));
            play.up(441, y(521));
            draw();
        }
        ok(art.labels.has('2 / 15'));
        equal(play.game.processing.cells[1]?.level, 2);
        equal(play.game.processing.cells[2]?.level, 2);
        tap('交付');
        equal(play.game.coins, startingCoins);
        tap('×');
        deepStrictEqual(play.game.board, initial);
        const reloaded = board(extra, saved());
        reloaded.drag(processor);
        ok(reloaded.art.labels.has('2 / 15'));
        reloaded.tap('放弃');
        reloaded.tap('继续加工');
        equal(reloaded.play.game.processingProgress, 2);
        reloaded.tap('放弃');
        reloaded.tap('确认放弃');
        ok(reloaded.art.labels.has('接取'));
        const g = new Game(reloaded.saved());
        equal(g.processing.cells.length, 0);
        equal(g.processing.product, 1);
        equal(g.coins, startingCoins);
        deepStrictEqual(g.board, initial);
    }
});

test('the finished commission pays only on tapping delivery and keeps regular tickets intact', () => {
    const { play, drag, draw, tap, art, saved } = board();
    const g = play.game;
    const tickets = g.current();
    drag(g.processorIndex);
    tap('接取');
    for (let step = 1; step < 16; step *= 2) {
        for (let i = 0; i < 16; i += step * 2) {
            const coord = (n: number): [number, number] => [177 + n % 4 * 132, 521 + Math.floor(n / 4) * 132];
            play.down(...coord(i + step));
            play.up(...coord(i));
            draw();
        }
    }
    ok(art.labels.has('15 / 15'));
    equal(g.coins, startingCoins);
    tap('交付');
    ok(art.labels.has('接取'));
    const next = new Game(saved());
    equal(next.coins, startingCoins + 200);
    deepStrictEqual(next.current(), tickets);
    equal(next.processing.cells.length, 0);
    equal(next.processing.product, 1);
});

test('the navigation closes open panels and preserves in-progress processing on return', () => {
    for (const extra of [0, 466]) {
        const { play, art, tap, drag } = board(extra);
        drag(play.game.processorIndex);
        tap('接取');
        ok(art.labels.has('来料加工'));
        tap('工 坊');
        ok(play.workshopVisible);
        ok(!art.labels.has('来料加工'));
        tap('合 成');
        ok(!art.labels.has('来料加工'));
        drag(play.game.processorIndex);
        ok(art.labels.has('0 / 15'));
        tap('农 庄');
        equal(play.currentPage, 'farm');
        equal(play.game.processing.cells.length, 16);
    }
});

test('invalid drops return silently while matching seals keep the unlock label', () => {
    const { play, art, draw, drag } = board();
    const g = play.game;
    const source = g.board[center];
    equal(g.previewDrag(center, 15), '');
    play.down(cx(center), cy(center));
    play.move(cx(15), cy(15));
    draw();
    ok(!art.labels.has('退回'));
    play.up(cx(15), cy(15));
    draw();
    equal(g.board[center], source);
    equal(g.board[15]?.kind, 'seal');
    drag(center);
    const from = center - 7;
    equal(g.previewDrag(from, 15), 'unseal');
    play.down(cx(from), cy(from));
    play.move(cx(15), cy(15));
    draw();
    ok(art.labels.has('解封'));
    play.up(cx(15), cy(15));
    equal(g.board[15]?.kind, 'goods');
});
