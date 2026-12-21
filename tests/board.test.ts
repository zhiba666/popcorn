import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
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

test('goods, dispensers and order tickets render without grade badges, even while dragging', () => {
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
    ok(art.sprites.some(s => s.sprite === 'harvest5' && s.x === 131 && s.y === 215));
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
        drag(center - 7, center - 1);
        deepStrictEqual(play.game.board[center - 1], { kind: 'goods', product: 0, level: 2 });
        equal(play.game.factory.info(0).stock, stock - 2);
        equal(play.game.factory.info(1).stock, 0);
        tap('工 厂');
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

test('the customer book returns to the order strip or opens the factory when a repair is unlocked', () => {
    const locked = board();
    locked.tap('0 / ' + locked.play.game.orderList.length);
    ok(locked.art.labels.has('交付任意一单'));
    locked.tap('看订单');
    ok(!locked.art.labels.has('订单总览') && !locked.art.labels.has('×'));
    equal(locked.art.images.filter(id => id === 'shop7').length, 3);
    equal(locked.play.game.nextProduct, 1);

    const g = new Game();
    g.done = ['R1'];
    g.coins = 5000;
    const { play, tap } = board(305, g.save());
    tap('1 / ' + g.orderList.length);
    tap('去工厂');
    ok(play.workshopVisible);
    equal(play.game.nextProduct, 1);
    equal(play.game.coins, 5000);
});
