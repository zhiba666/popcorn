import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { customerMarks } from '../assets/scripts/BoardFeedback';
import { cx, cy } from '../assets/scripts/BoardMotion';
import { Game } from '../assets/scripts/Game';
import { PRODUCTS } from '../assets/scripts/Factory';
import { planOrder } from '../assets/scripts/OrderPlan';
import { customerFrames } from '../assets/scripts/Paint';
import type { Effect, Host, Paint, Sheet } from '../assets/scripts/Paint';
import { Play } from '../assets/scripts/Play';

// Short board fixtures use the free-play save format. All gestures and feedback
// below go through the public Play input, rendering and persistence interfaces.
function board(level = 1, ...cells: number[]) {
    const { progress, ...data } = JSON.parse(new Game().save());
    const g = new Game(JSON.stringify({ ...data, v: 1, parts:[0,0,0,0,0] }));
    for (const i of cells) {
        equal(g.board[i], null);
        g.board[i] = { kind: 'goods', product: 0, level };
    }
    return g;
}

type Point = { x: number; y: number };
class Screen implements Host, Paint {
    play: Play;
    saved: string;
    sounds: [Effect, number][] = [];
    labels: (Point & { text: string; size: number; bold: boolean })[] = [];
    artAt: (Point & { sheet: Sheet; index: number; w: number; h: number; opacity: number })[] = [];
    colors: string[] = [];
    clips: number[] = [];
    constructor(game: Game) {
        this.saved = game.save();
        this.play = new Play(this, this.saved);
        this.draw();
    }
    get game() {
        const game = new Game(this.saved);
        equal(game.loadFailed, false);
        return game;
    }
    save(data: string) { this.saved = data; }
    music() {}
    sound(effect: Effect, variation = 0) { this.sounds.push([effect, variation]); }
    box(x: number, y: number, w: number, h: number, r: number, color: string) {
        this.colors.push(color);
    }
    art(sheet: Sheet, index: number, x: number, y: number, w: number, h = w, opacity = 1) {
        this.artAt.push({ sheet, index, x, y, w, h, opacity });
    }
    text(text: string, x: number, y: number, size: number, color: string, bold = true) {
        this.labels.push({ text, x, y, size, bold });
    }
    clip(x: number, y: number, w: number, h: number, draw: (p: Paint) => void) {
        this.clips.push(w);
        draw(this);
    }
    draw(dt = 0) {
        if (dt) this.play.tick(dt);
        this.labels = [];
        this.artAt = [];
        this.colors = [];
        this.clips = [];
        this.play.render(this);
    }
    count(text: string) { return this.labels.filter(label => label.text === text).length; }
    face(index: number) {
        const face = this.artAt.find(a => a.sheet === 'customers' &&
            a.index === customerFrames[index] && a.y > 115 && a.y < 200);
        ok(face);
        return face;
    }
    tap(target: string | Point) {
        const p = typeof target === 'string' ? this.labels.slice().reverse().find(a => a.text === target) : target;
        ok(p, 'Missing button ' + target);
        this.play.down(p.x, p.y);
        this.play.up(p.x, p.y);
        this.draw(.04);
    }
    hover(from: number, to: number) {
        this.play.down(cx(from), cy(from));
        this.play.move(cx(to), cy(to));
        this.draw(.1);
    }
    drop(from: number, to: number) {
        this.hover(from, to);
        this.play.up(cx(to), cy(to));
        this.draw(.15);
    }
}

test('six dispensers show their output badge and center up to four stock digits between the rivets', () => {
    const s = new Screen(board()), g = s.play.game;
    const stock = [8, 36, 579, 1024, 0, 61], ranks = [1, 2, 3, 4, 6, 7];
    g.board.fill(null);
    for (const product of PRODUCTS) {
        const rank = ranks[product];
        Object.assign(g.factory.state.products[product], { open: true, rank, capacityLevel: 4, stock: stock[product] });
        g.board[28 + product] = { kind: 'source', product, level: rank };
    }
    s.draw();
    equal(s.artAt.filter(a => a.sheet === 'stockPlate').length, 6);
    for (const product of PRODUCTS) {
        const x = cx(28 + product), y = cy(28 + product);
        const cell = s.artAt.filter(a => Math.abs(a.x - x) < 46 && Math.abs(a.y - y) < 46);
        const plate = cell.find(a => a.sheet === 'stockPlate')!;
        const digits = cell.filter(a => a.sheet === 'stockDigits');
        const badge = cell.find(a => a.sheet === 'badges')!;
        const bolt = cell.find(a => a.sheet === 'icons' && a.index === 9)!;
        equal(badge.index, product * 12 + ranks[product] - 1);
        ok(badge.x > x && badge.y < y && bolt.x < x && bolt.y < y);
        ok(plate.x === x && plate.y > y && plate.y + plate.h / 2 <= y + 46);
        equal(digits.map(a => a.index).join(''), String(stock[product]));
        equal((digits[0].x + digits[digits.length - 1].x) / 2, x);
        ok(digits.every(a => a.y === plate.y && Math.abs(a.x - x) + a.w / 2 <= 28));
        equal(bolt.opacity === 1, stock[product] > 0);
        ok(digits.every(a => (a.opacity === 1) === (stock[product] > 0)));
        ok(!cell.some(a => a.sheet === 'harvest'));
        ok(!s.labels.some(a => Math.abs(a.x - x) < 46 && Math.abs(a.y - y) < 46));
    }
});

test('a dispenser keeps its plate during a drag and lights up once on the first delivery to empty stock', () => {
    const g = board();
    while (g.factory.take(0)) { /* exhaust the starting stock */ }
    const s = new Screen(g);
    const digit = () => s.artAt.find(a => a.sheet === 'stockDigits')!;
    const glints = () => s.artAt.filter(a => a.sheet === 'icons' && a.index === 10 && a.y === digit().y);
    equal(digit().index, 0);
    ok(digit().opacity < 1);
    s.hover(31, 23);
    equal(digit().x, cx(23));
    ok(s.artAt.some(a => a.sheet === 'stockPlate' && a.x === digit().x && a.y === digit().y));
    s.play.cancel();
    s.draw(.3);
    equal(digit().x, cx(31));
    const arrival = s.play.game.factory.nextArrival(0);
    ok(arrival !== null);
    s.draw(arrival + .2);
    equal(digit().index, 1);
    equal(digit().opacity, 1);
    equal(glints().length, 2);
    s.draw(.3);
    equal(glints().length, 0);
    const next = s.play.game.factory.nextArrival(0);
    ok(next !== null);
    s.draw(next + .2);
    equal(digit().index, 2);
    equal(glints().length, 0);
});

test('holds cycle through four beats and only successful shots cost stock or earn coins', () => {
    const s = new Screen(board());
    const stock = s.game.factory.totalStock;
    s.play.down(cx(31), cy(31));
    s.draw(.35);
    equal(s.sounds.length, 0);
    for (let n = 1; n <= stock; n++) {
        s.draw(n === 1 ? .02 : .17);
        const g = s.game;
        equal(g.factory.totalStock, stock - n);
        equal(s.artAt.filter(a => a.sheet === 'stockDigits').map(a => a.index).join(''), String(stock - n));
        equal(g.count(0, 1), n);
        equal(g.coins, n);
    }
    s.draw(.2);
    s.play.up(cx(31), cy(31));
    deepStrictEqual(s.sounds, [0, 1, 2, 3, 0, 1, 2, 3].map(n => ['pop', n]));
    equal(s.game.coins, stock);
    equal(s.game.count(0, 1), stock);
});

test('a pinned order shows when there is enough without interrupting a hold', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const fps of [30, 60, 120]) {
        const g = board();
        g.tracked = 'R1';
        g.advance(3600);
        g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
        [5, 4, 3].forEach((level, i) => { g.board[i] = { kind: 'goods', product: 0, level }; });
        const s = new Screen(g);
        s.play.down(cx(31), cy(31));
        for (let i = 0; i < fps; ++i) s.play.tick(1 / fps);
        s.draw();
        equal(s.count('已取 4 件 · 这单的黄油已够'), 1);
        s.draw(.17);
        equal(s.count('已取 5 件 · 这单的黄油已够'), 1);
        s.play.up(cx(31), cy(31));
        s.draw(.4);
        equal(s.game.coins, 5);
        equal(s.game.count(0, 1), 5);
        equal(s.game.factory.info(0).stock, 59);
        s.tap({ x: cx(31), y: cy(31) });
        equal(s.game.count(0, 1), 6);
    }
});

test('a hold fills the last two slots and stops spending stock when the board is full', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = board();
    g.done = ['R1'];
    g.tracked = 'R2';
    g.advance(3600);
    const slots = g.board.filter(c => c === null).length;
    const stock = g.factory.info(0).stock;
    const s = new Screen(g);
    s.play.down(cx(31), cy(31));
    s.draw(.37);
    for (let i = 1; i < slots; i++) s.draw(.17);
    equal(s.game.board.includes(null), false);
    s.draw(.17);
    equal(s.count('棋盘已满，试试合成、交付或丢弃'), 1);
    s.draw(.5);
    s.play.up(cx(31), cy(31));
    equal(s.game.factory.info(0).stock, stock - slots);
    equal(s.game.coins, slots);
    equal(s.sounds.length, slots);
});

test('an empty dispenser first points out a useful pair, then previews a rank without spending', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = board(1, 17, 18);
    g.done = ['R1'];
    g.coins = 1000;
    ok(g.factory.apply(0, 'speed'));
    g.tracked = 'R2';
    g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
    while (g.factory.take(0)) { /* empty the only warehouse */ }
    const s = new Screen(g);
    equal(s.count('黄油还缺 62 件 · 先合成亮起的两份商品'), 1);
    equal(s.count('查看合成升阶效果  ›'), 0);
    s.drop(17, 18);
    s.draw(2);
    s.tap({ x: cx(31), y: cy(31) });
    s.tap('查看合成升阶效果  ›');
    equal(s.game.coins, 1002);
    equal(s.game.factory.info(0).rank, 1);
    s.tap('升阶');
    s.draw(.35);
    s.tap('1,000  确认升阶');
    equal(s.game.coins, 2);
    equal(s.game.factory.info(0).rank, 2);
    equal(s.game.tracked, 'R2');
    s.tap('合 成');
    const grade = s.artAt.find(a => a.sheet === 'badges' &&
        Math.abs(a.x - cx(31)) < 46 && Math.abs(a.y - cy(31)) < 46);
    equal(grade?.index, 1);
});

test('switching to a stocked order updates the hint without limiting pickups or replacing the target', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = board();
    g.done = ['R1', 'B1', 'R2', 'F1', 'B2', 'L1', 'L2'];
    g.coins = 1000;
    g.tracked = 'R3';
    ok(g.buy(1, 'repair'));
    g.advance(600);
    while (g.factory.take(0)) { /* Keep only the caramel warehouse stocked. */ }
    g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
    for (const level of [2, 3, 4, 5, 6]) g.board[level] = { kind: 'goods', product: 1, level };
    const source = g.board.findIndex(c => c?.kind === 'source' && c.product === 1);
    const s = new Screen(g);
    s.tap({ x: cx(31), y: cy(31) });
    s.tap('先做「寄回家的伴手礼」  ›');
    s.tap('先做这单');
    s.play.down(cx(source), cy(source));
    s.draw(.37);
    equal(s.count('已取 1 件 · 预计还需 1 件'), 1);
    s.draw(.17);
    s.draw(.17);
    s.play.up(cx(source), cy(source));
    s.draw();
    equal(s.game.count(1, 1), 3);
    equal(s.game.tracked, 'R3');
    equal(new Screen(s.game).count('目标'), 1);
    s.play.down(205, 165);
    s.play.move(562, 165);
    s.play.up(562, 165);
    s.draw(.3);
    s.tap(s.face(0));
    s.tap('继续备货');
    equal(s.count('先做「寄回家的伴手礼」  ›'), 1);
});

test('double taps prefer visible seals, keep the tapped cell for pairs, and never consume a promised good', () => {
    const twice = (s: Screen, i: number) => {
        for (let j = 0; j < 2; j++) s.tap({ x: cx(i), y: cy(i) });
    };
    const s = new Screen(board(1, 16, 17, 18));
    twice(s, 18);
    equal(s.game.board[15]?.level, 2);
    equal(s.game.board[18], null);
    twice(s, 16);
    equal(s.game.board[16]?.level, 2);
    equal(s.game.board[17], null);
    equal(s.game.coins, 4);
    equal(s.count('2 连合  +4'), 1);
    s.draw(1.51);
    equal(s.count('2 连合  +4'), 0);
    const g = board(6, 16, 17);
    g.done = ['R1'];
    g.tracked = 'R2';
    const pair = new Screen(g);
    twice(pair, 16);
    equal(pair.game.count(0, 6), 2);
    equal(pair.game.coins, 0);
    equal(pair.count('仍要合成'), 1);
    pair.tap('保留商品');
    pair.drop(16, 17);
    pair.tap('仍要合成');
    equal(pair.game.count(0, 7), 1);
});

test('goods and visible seals keep their own grade badges during a drag and after cancellation', () => {
    const s = new Screen(board(12, 16));
    const badges = () => s.artAt.filter(a => a.sheet === 'badges' && a.y > 300);
    const at = (cell: number) => badges().filter(a =>
        Math.abs(a.x - cx(cell)) < 46 && Math.abs(a.y - cy(cell)) < 46).map(a => a.index);
    deepStrictEqual(at(16), [11]);
    deepStrictEqual(at(19), [24]); // Visible strawberry seal.
    deepStrictEqual(at(20), []);   // Hidden seal.
    deepStrictEqual(at(31), [0]);  // Level-one butter dispenser.
    s.hover(16, 19);
    deepStrictEqual(at(16), []);
    deepStrictEqual(at(19), [24, 11]);
    s.play.cancel();
    s.draw(.3);
    deepStrictEqual(at(16), [11]);
    deepStrictEqual(at(19), [24]);
});

test('double tap, drag and reload use the new grades and only twelve gives the cap hint', () => {
    const s = new Screen(board(10, 16, 17, 18, 23));
    const twice = (i: number) => {
        s.tap({ x: cx(i), y: cy(i) });
        s.tap({ x: cx(i), y: cy(i) });
    };
    twice(16);
    s.draw(.2);
    equal(s.count('首次合成 · 黄油11级'), 1);
    ok(s.artAt.some(a => a.sheet === 'harvest' && a.index === 100));
    ok(s.artAt.some(a => a.sheet === 'badges' && a.index === 10));
    twice(16);
    equal(s.count('还没有能配对的同级商品'), 1);
    s.drop(18, 23);
    equal(s.count('首次合成 · 黄油11级'), 0);
    twice(16);
    s.draw(.2);
    equal(s.count('首次合成 · 黄油12级'), 1);
    ok(s.game.hasCreated(0, 12));
    s.draw(1);
    ok(s.artAt.some(a => a.sheet === 'harvest' && a.index === 110));
    ok(s.artAt.some(a => a.sheet === 'badges' && a.index === 11));
    twice(16);
    equal(s.count('商品已经满级，无法继续合成'), 1);
    equal(s.game.coins, 67500);
});

test('separated taps, a cancelled touch and a background cycle cannot trigger a quick merge', () => {
    const s = new Screen(board(1, 16, 17));
    const tap = () => s.tap({ x: cx(16), y: cy(16) });
    tap();
    s.draw(.5);
    tap();
    s.play.down(cx(16), cy(16));
    s.play.cancel();
    tap();
    s.play.hide();
    s.play.show();
    s.draw();
    tap();
    equal(s.game.count(0, 1), 2);
    equal(s.game.coins, 0);
});

test('drag highlights all legal merges and seals, then clears them on cancellation', () => {
    const s = new Screen(board(3, 16, 17, 18));
    const before = s.saved;
    const targets = () => s.artAt.filter(a => a.sheet === 'tiles').flatMap((a, i) => a.index === 7 ? [i] : []);
    s.hover(16, 17);
    deepStrictEqual(targets(), [17, 18, 29, 36]);
    equal(s.count('合成'), 1);
    s.play.move(cx(29), cy(29));
    s.draw(.1);
    equal(s.count('解封'), 1);
    deepStrictEqual(targets(), [17, 18, 29, 36]);
    s.play.cancel();
    s.draw(.3);
    deepStrictEqual(targets(), []);
    equal(s.saved, before);
    equal(s.sounds.length, 0);
});

test('only lost credit for a pinned order warns before a merge or unseal', () => {
    const ordinary = new Screen(board(6, 16, 17));
    ordinary.hover(16, 17);
    equal(ordinary.count('会减少备货'), 0);
    ordinary.play.up(cx(17), cy(17));
    equal(ordinary.game.count(0, 7), 1);
    const pinned = board(6, 16, 17);
    pinned.tracked = 'R1';
    const pair = new Screen(pinned);
    pair.hover(16, 17);
    equal(pair.count('会减少备货'), 1);
    const surplus = board(6, 16, 17, 18);
    surplus.tracked = 'R1';
    const extra = new Screen(surplus);
    extra.hover(16, 17);
    equal(extra.count('会减少备货'), 0);
    equal(extra.count('合成'), 1);

    const g = new Game();
    g.tracked = 'R1';
    g.board[7] = null; // Expose the level-six seal at the corner.
    g.board[16] = { kind: 'goods', product: 0, level: 6 };
    const s = new Screen(g);
    const before = s.saved;
    s.hover(16, 0);
    equal(s.count('会减少备货'), 1);
    s.play.up(cx(0), cy(0));
    s.draw();
    s.tap('保留商品');
    equal(s.saved, before);
    s.drop(16, 0);
    s.tap('仍要解封');
    equal(s.game.board[0]?.level, 7);
    equal(s.game.count(0, 6), 0);
});

test('unsealing joins the five-tier combo, exposes locked neighbours and expires after a pause', () => {
    const s = new Screen(board(1, 16, 17, 18, 23, 24, 25, 37, 30, 32));
    s.drop(16, 17);
    equal(s.game.visible(14), false);
    s.drop(18, 15);
    const g = s.game;
    equal(g.visible(14), true);
    equal(g.board[14]?.kind, 'seal');
    equal(g.previewDrag(15, 14), '');
    equal(g.board[15]?.kind, 'goods');
    s.drop(15, 22);
    s.drop(22, 29);
    s.drop(23, 24);
    s.drop(25, 37);
    s.draw(1.6);
    s.drop(30, 32);
    deepStrictEqual(s.sounds, [
        ['merge', 0], ['unlock', 1], ['unlock', 2], ['unlock', 3],
        ['merge', 4], ['merge', 4], ['merge', 0],
    ]);
    equal(s.game.coins, 34);
});

test('a level-six debut is saved immediately and never repeats after removal and reload', () => {
    const s = new Screen(board(5, 16, 17, 18, 23));
    s.drop(16, 17);
    const title = '首次合成 · 黄油6级';
    equal(s.count(title), 1);
    deepStrictEqual(s.sounds, [['debut', 0]]);
    ok(s.artAt.filter(a => a.index === 10 && a.sheet === 'icons' && a.y > 300 && a.y < 1211).length >= 10);
    const g = s.game;
    ok(g.hasCreated(0, 6));
    equal(g.hasCreated(1, 6), false);
    equal(g.discard(17), true);
    s.draw(.8);
    equal(s.count(title), 0);
    const restored = new Screen(g);
    restored.drop(18, 23);
    equal(restored.count(title), 0);
    deepStrictEqual(restored.sounds, [['merge', 0]]);
    ok(restored.colors.includes('#35c795b3'));
    equal(restored.game.count(0, 6), 1);
    equal(restored.game.coins, 324);
});

test('isolated unsealing breaks the lock and reveals neighbours even without a combo', () => {
    const s = new Screen(board(1, 16));
    s.draw(4);
    equal(s.game.visible(14), false);
    s.drop(16, 15);
    equal(s.game.visible(14), true);
    equal(s.clips.filter(w => w < 32).length, 4);
    deepStrictEqual(s.sounds, [['unlock', 0]]);
    s.draw(.24);
    ok(s.artAt.some(a => a.sheet === 'icons' && a.index === 10 && Math.abs(a.x - cx(14)) < 44));
    s.draw(.4);
    equal(s.clips.length, 0);
    equal(s.game.board[14]?.kind, 'seal');
    equal(s.game.coins, 2);
});

test('the first rabbit order can unseal, debut and react together without covering the new level', () => {
    const g = new Game();
    g.tracked = 'R1';
    g.board[15] = null; // Expose the original level-five seal on the left edge.
    g.board[29] = { kind: 'goods', product: 0, level: 5 };
    const s = new Screen(g);
    let titleLayer = -1;
    const text = s.text.bind(s);
    s.text = (...args) => {
        if (args[0] === '首次合成 · 黄油6级') titleLayer = s.artAt.length;
        text(...args);
    };
    s.hover(29, 14);
    s.play.up(cx(14), cy(14));
    s.draw(.11);
    deepStrictEqual(s.sounds, [['unlock', 0], ['debut', 0]]);
    equal(s.clips.filter(w => w < 32).length, 4);
    const star = s.artAt.findIndex(a => a.sheet === 'icons' && a.index === 10 && a.w === 31);
    ok(star >= 0 && star < titleLayer);
    equal(s.count('交付'), 2);
    equal(s.game.count(0, 6), 1);
    equal(s.game.coins, 162);
    s.draw(.42);
    ok(s.face(0).y < 176);
    s.tap(s.labels.find(l => l.text === '交付')!);
    equal(s.count('订单完成'), 1);
    equal(s.game.coins, 1212);
});

test('ordinary merges scatter crumbs, consecutive merges add glints, a pause resets both cues', () => {
    const s = new Screen(board(1, 16, 17, 18, 23, 24, 25));
    const glints = () => s.artAt.filter(a => a.sheet === 'icons' && a.index === 10 && a.y > 300 && a.y < 1211).length;
    s.drop(16, 17);
    equal(glints(), 0);
    ok(s.colors.includes('#fff7ce'));
    s.drop(18, 23);
    ok(glints() > 0);
    s.draw(1.6);
    s.drop(24, 25);
    equal(glints(), 0);
    deepStrictEqual(s.sounds, [['merge', 0], ['merge', 1], ['merge', 0]]);
});

test('one useful piece sends one trail to the preferred customer and surplus pieces do not replay it', () => {
    const g = board(5, 16, 17, 18, 23);
    g['discoveries'].add('0:6');
    const s = new Screen(g);
    s.tap(s.face(1));
    s.tap('按此单备货');
    s.drop(16, 17);
    const trails = () => s.artAt.filter(a => a.sheet === 'icons' && a.index === 10 && a.w === 31);
    equal(trails().length, 1);
    ok(s.colors.includes('#35c795b3'));
    s.draw(.24);
    ok(Math.abs(trails()[0].x - s.face(1).x) < 45);
    s.draw(1.7);
    s.drop(18, 23);
    equal(s.colors.includes('#35c795b3'), false);
    equal(trails().length, 0);
    equal(s.game.count(0, 6), 2);
});

test('a target can be ready and advance a repair together, with exact secondary rewards and a next recipe only in details', () => {
    const g = board(6, 16, 17);
    g.coins = 1000;
    g.done = ['R1', 'B1', 'R2'];
    ok(g.buy(1, 'repair'));
    g.done.push('F1', 'B2');
    const s = new Screen(g);
    equal(s.count('下次需要'), 0);
    const before = s.saved;
    s.tap(s.face(1));
    equal(s.count('下次需要'), 0);
    s.tap('查看明细');
    equal(s.count('下次需要'), 1);
    equal(s.count('草莓球 7级'), 1);
    s.tap('×');
    s.tap(s.face(0));
    s.tap('查看明细');
    equal(s.count('黄油 8级'), 1);
    s.tap('按此单备货');
    const saved = JSON.parse(s.saved), prior = JSON.parse(before);
    equal(saved.tracked, 'R3');
    for (const field of ['coins', 'depot', 'board', 'done', 'progress'])
        deepStrictEqual(saved[field], prior[field]);
    deepStrictEqual(saved.factory.products, prior.factory.products);
    equal(new Screen(s.game).count('目标'), 1);
    s.drop(16, 17);
    equal(s.game.tracked, 'R3');
    equal(s.count('交付'), 2);
    equal(s.count('2,100'), 0);
    equal(s.count('下次需要'), 0);
    ok(s.colors.includes('#ffb51e'));
    s.tap('订单总览');
    equal(s.count('目标'), 1);
    equal(s.count('2,100'), 1);
    equal(s.count('铁片 ×4') > 0, true);
    ok(s.artAt.some(a => a.sheet === 'harvest' && a.index === 68));
    for (const name of ['兔快递员', '熊邻居', '狗修车匠', '狐狸旅行者', '松鼠裁缝']) equal(s.count(name), 1);
    s.tap('×');
    s.tap(s.face(0));
    equal(s.count('交付订单'), 1);
    equal(s.game.done.length, 5);
});

test('a first bucket credits half of a two-bucket order before its coin flies', () => {
    const g = board(5, 16, 17, 18, 23);
    g.done = ['R1', 'B1'];
    const s = new Screen(g);
    s.drop(16, 17);
    s.draw(.17);
    equal(s.game.coins, 162);
    equal(s.count('1 / 2'), 1);
    ok(s.artAt.some(a => a.sheet === 'badges' && a.index === 5 && a.y < 277));
    equal(s.count('首次合成 · 黄油6级'), 1);
    const coins = () => s.artAt.filter(a => a.sheet === 'icons' && a.index === 0 && a.y > 300 && a.y < 1211);
    equal(coins().length, 0);
    s.draw(.43);
    equal(s.count('首次合成 · 黄油6级'), 0);
    equal(coins().length, 1);
    s.drop(18, 23);
    equal(s.count('1 / 2'), 0);
    equal(s.count('交付'), 1);
});

test('older saves infer discoveries from deliveries and movable goods, never from seals', () => {
    const g = board(7, 16);
    g.done.push('R1');
    const data = JSON.parse(g.save());
    for (const discoveries of [undefined, [{}]]) {
        const restored = new Game(JSON.stringify({ ...data, discoveries }));
        equal(restored.loadFailed, false);
        ok(restored.hasCreated(0, 6));
        ok(restored.hasCreated(0, 7));
        equal(restored.hasCreated(1, 6), false);
        deepStrictEqual(JSON.parse(restored.save()).discoveries.sort(), ['0:6', '0:7']);
    }
});

test('muting leaves pickups and merges playable, even when a gesture interrupts a debut', () => {
    const g = board(5, 16, 17);
    g.sound = false;
    const s = new Screen(g);
    s.drop(16, 17);
    equal(s.count('首次合成 · 黄油6级'), 1);
    s.drop(17, 18);
    equal(s.count('首次合成 · 黄油6级'), 0);
    equal(s.game.board[18]?.level, 6);
    s.tap({ x: cx(31), y: cy(31) });
    equal(s.game.count(0, 1), 1);
    equal(s.game.coins, 163);
    deepStrictEqual(s.sounds, []);
});

test('shared customer pins prefer the selected ticket, skip surplus goods and follow delivery', () => {
    const g = board(6, 16, 17);
    const plans = g.current().map(order => planOrder(g, order));
    const bear = plans.find(p => p.order.id === 'B1')!.order;
    const marks = customerMarks(g.board, plans);
    equal(marks.size, 1);
    equal(marks.get(g.board[16]!), '*');
    equal(customerMarks(g.board, plans, bear).get(g.board[16]!), 'B1');
    ok(g.deliver(bear));
    equal(g.board[16], null);
    const remaining = customerMarks(g.board, g.current().map(order => planOrder(g, order)));
    equal(remaining.get(g.board[17]!), 'R1');
});

test('a partial mixed order marks its ready row, and delivery elsewhere immediately clears the shared credit', () => {
    const g = board(5, 16, 17);
    g.done.push('B1');
    g.coins = 1000;
    ok(g.buy(1, 'repair'));
    const s = new Screen(g);
    s.tap(s.face(1));
    s.tap('按此单备货');
    const bear = s.face(1), rabbit = s.face(0);
    s.drop(16, 17);
    equal(s.count('✓'), 1); // Only the finished row on the incomplete order needs a check.
    equal(s.count('交付'), 1);
    s.draw(.4);
    ok(s.face(1).y < bear.y && s.face(0).y < rabbit.y);
    ok(s.artAt.some(a => a.sheet === 'customers' && a.index === customerFrames[1] && a.y > 300));
    s.tap('交付');
    ok(s.labels.some(l => l.text.includes('目标单 · 熊邻居') && l.text.includes('黄油6级')));
    equal(s.game.count(0, 6), 1);
    s.tap('交付订单');
    s.tap('继续');
    equal(s.game.count(0, 6), 0);
    equal(s.count('✓'), 0);
    equal(s.count('交付'), 0);
    equal(s.count('目标'), 1);
});

test('a regular delivery pays once and accepts input throughout the brief reward banner', () => {
    for (const interact of [false, true]) {
        const g = board(6, 16, 17);
        g.done = ['R1', 'B1'];
        const reward = g.orderGold(g.current().find(o => o.id === 'R2')!);
        const s = new Screen(g);
        s.tap('交付');
        equal(s.count('订单送达'), 1);
        equal(s.count('继续'), 0);
        equal(s.game.coins, reward);
        equal(s.game.count(0, 6), 0);
        if (interact) s.tap({ x: cx(31), y: cy(31) });
        else s.draw(2);
        equal(s.count('订单送达'), 0);
        equal(s.game.coins, reward + Number(interact));
        equal(s.game.count(0, 1), Number(interact));
        deepStrictEqual(s.game.done, [...g.done, 'R2']);
        equal(s.sounds.filter(([fx]) => fx === 'order').length, 1);
    }
});

test('a spare lets delivery start immediately and a production bonus keeps its celebration', () => {
    const g = board(6, 16, 17);
    g.done = ['B1'];
    g.coins = 1000;
    ok(g.buy(1, 'repair'));
    g.tracked = 'B2';
    const s = new Screen(g);
    s.tap('交付');
    s.draw(4);
    equal(s.count('订单完成'), 1);
    equal(s.game.coins, 1050);
    equal(s.game.tracked, 'B2');
    equal(s.game.count(0, 6), 1);
    s.tap('继续');
    equal(s.count('目标'), 1);
});

function sharedStock(target?: string) {
    const g = board(7, 16);
    g.done = ['R1', 'B1', 'R2'];
    g.coins = 1000;
    ok(g.buy(1, 'repair'));
    g.done.push('F1', 'B2');
    g.tracked = target;
    return g;
}

test('a quick pair can finish the selected caramel order despite a lower unselected request', () => {
    for (const single of [false, true]) {
        const g = sharedStock('F2');
        g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
        g.board[16] = { kind: 'goods', product: 1, level: 6 };
        if (!single) g.board[17] = { ...g.board[16] };
        ok(g.ready(g.current().find(o => o.id === 'L1')!));
        const s = new Screen(g);
        for (let i = 0; i < 2; i++) s.tap({ x: cx(16), y: cy(16) });
        equal(s.game.count(1, 7), single ? 0 : 1);
        equal(s.game.tracked, 'F2');
        equal(s.count('还没有能配对的同级商品'), Number(single));
        equal(s.count('保留商品'), 0);
    }
});

test('an empty order strip sends the player to the next machine without spending anything', () => {
    const g = board();
    g.done = g.orderList.filter(o => o.stage === 0).map(o => o.id);
    g.coins = 1000;
    const s = new Screen(g);
    equal(s.count('订单总览'), 0);
    equal(s.count('下一台 · 焦糖机'), 1);
    s.tap('去工厂');
    equal(s.count('公共包装'), 1);
    equal(s.game.coins, g.coins);
    deepStrictEqual(s.game.done, g.done);
});

test('each ready card serves that customer directly, even with an unfinished third ticket', () => {
    for (const [index, id, stars, gold] of [[0, 'R3', 2, 2100], [1, 'D1', 1, 1950]] as const) {
        const g = sharedStock();
        const s = new Screen(g);
        const buttons = s.labels.filter(l => l.text === '交付').sort((a, b) => a.x - b.x);
        equal(buttons.length, 2);
        s.tap(buttons[index]);
        equal(s.count('选择交付对象'), 0);
        equal(s.count('继续'), 0);
        equal(s.count('升至 ' + stars + ' 星'), 1);
        equal(s.game.coins, g.coins + gold);
        deepStrictEqual(s.game.done, [...g.done, id]);
        equal(s.game.count(0, 7), 0);
        equal(s.count('交付'), 0);
    }
});

test('a competing delivery only warns about the unfinished target and offers optional comparison', () => {
    const g = sharedStock('B3');
    const s = new Screen(g);
    s.tap('交付');
    equal(s.count('选择交付对象'), 0);
    equal(s.count('目标单 · 熊邻居会少 1 份黄油7级'), 1);
    s.tap('查看明细');
    equal(s.count('−1'), 1);
    s.tap('比较  ›');
    equal(s.count('选择交付对象'), 1);
    equal(s.count('会用到目标单的备货'), 2);
    ok(!s.labels.some(l => l.text.includes('需重做')));
    equal(s.game.tracked, 'B3');
    equal(s.game.count(0, 7), 1);
    equal(s.game.coins, 0);
    deepStrictEqual(s.game.done, g.done);
});

test('when two customers can be served back to back the target is kept for the second tap', () => {
    const g = sharedStock('R3');
    g.board[17] = { kind: 'goods', product: 0, level: 7 };
    const s = new Screen(g);
    s.tap('交付');
    equal(s.count('+1,950'), 1);
    equal(s.game.tracked, 'R3');
    equal(s.game.count(0, 7), 1);
    s.tap('交付');
    equal(s.count('+2,100'), 1);
    equal(s.game.tracked, undefined);
    equal(s.game.count(0, 7), 0);
    equal(s.game.coins, g.coins + 1950 + 2100);
    deepStrictEqual(s.game.done, [...g.done, 'D1', 'R3']);
});

test('completing the last repair prerequisite celebrates and leaves the repair to the player', () => {
    const g = sharedStock();
    g.done.push('R3', 'R4', 'F2');
    g.board[16] = { kind: 'goods', product: 1, level: 7 };
    g.board[17] = { kind: 'goods', product: 0, level: 6 };
    const s = new Screen(g);
    s.play.down(550, 188);
    s.play.move(50, 188);
    s.play.up(50, 188);
    s.draw(.3);
    s.tap('交付');
    s.draw(3);
    equal(s.count('已完成修复草莓球机所需的订单'), 1);
    s.tap('继续');
    equal(s.count('订单完成'), 0);
    equal(s.game.factory.info(2).open, false);
});

test('both ready and unfinished targets can be cancelled without spending stock, including after reload', () => {
    for (const [id, face] of [['R3', 0], ['B3', 1]] as const) {
        const g = sharedStock(id);
        const s = new Screen(g);
        s.tap(s.face(face));
        s.tap('取消目标');
        equal(s.game.tracked, undefined);
        deepStrictEqual(s.game.board, g.board);
        const reload = new Screen(s.game);
        equal(reload.count('目标'), 0);
        reload.tap('交付');
        equal(reload.game.count(0, 7), 0);
    }
});

test('a ticket selected from the book scrolls into view despite a redraw during the tap', () => {
    const g = board();
    g.done.push('R1', 'R2', 'R3', 'R4');
    g.coins = 13000;
    ok(g.buy(1, 'repair'));
    g.done.push('F1', 'F2', 'F3');
    ok(g.buy(2, 'repair'));
    const s = new Screen(g);
    equal(s.count('订单总览'), 1);
    ok(!s.artAt.some(a => a.sheet === 'customers' && a.index === customerFrames[6] && a.y > 115 && a.y < 200));
    s.tap(g.done.length + ' / 96');
    equal(s.count('街坊图鉴'), 1);
    ok(s.labels.some(l => l.text.includes('猫老师') && l.text.includes('或') && l.text.includes('刺猬花店主')));
    equal(s.count('R'), 0);
    s.tap('刺猬花店主');
    s.tap('窗边试一口');
    const button = s.labels.find(l => l.text === '按此单备货');
    ok(button);
    s.play.down(button.x, button.y);
    s.draw(.08);
    s.play.up(button.x, button.y);
    s.draw(.04);
    ok(s.face(6).x < 750);
    equal(s.count('目标'), 1);
    s.tap(s.face(6));
    equal(s.count('继续备货'), 1);
});

function celebrationBoard(completed: number, prepared: number) {
    const g = board();
    g.coins = 800000;
    for (const p of PRODUCTS.slice(1)) {
        g.done = g.orderList.filter(o => o.stage < p).map(o => o.id);
        ok(g.buy(p, 'repair'));
    }
    g.done = g.orderList.slice(0, completed).map(o => o.id);
    const order = g.orderList[Math.max(90, completed)];
    for (const { product, level } of order.needs.slice(0, prepared)) {
        const cell = g.board.indexOf(null);
        ok(cell >= 0);
        g.board[cell] = { kind: 'goods', product, level };
    }
    return new Screen(g);
}

test('celebration recipes can be previewed before order 90 but cannot be delivered early', () => {
    const s = celebrationBoard(89, 4);
    s.tap('89 / 96');
    equal(s.count('再送 1 单开启庆典'), 1);
    s.tap('备货清单');
    equal(s.count('庆典备货清单'), 1);
    equal(s.count('查看制作明细'), 1);
    equal(s.labels.filter(l => l.text.includes('级出厂')).length, 0);
    s.tap('查看制作明细');
    equal(s.labels.filter(l => l.text.includes('级出厂')).length, 6);
    ok(s.labels.some(l => l.text.includes('下一单 4  ·  其余 0')));
    s.tap('×');
    s.tap('×');
    s.tap('庆典订单');
    const j1 = s.labels.find(l => l.text === '老街邻里的开席礼')!;
    ok(s.labels.some(l => l.text === '奖励 96,000 金币' && Math.abs(l.y - j1.y) < 2));
    s.tap('老街邻里的开席礼');
    equal(s.count('交付订单'), 0);
    equal(s.game.done.length, 89);

    const unlocked = celebrationBoard(90, 4);
    unlocked.tap('老街邻里的开席礼');
    unlocked.tap('交付订单');
    equal(unlocked.count('订单完成'), 1);
    unlocked.tap('继续');
    equal(unlocked.count('学校与渡口的分享桌'), 1);
    equal(unlocked.game.done.length, 91);
});

test('a partially stocked feast ticket reports the shortage without pointing to cleared seals or future orders', () => {
    const g = celebrationBoard(90, 0).game;
    g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
    g.advance(3600);
    const s = new Screen(g);
    s.tap('老街邻里的开席礼');
    equal(s.count('黄油还缺 704 件'), 1);
    ok(!s.labels.some(l => /解封|学校与渡口/.test(l.text)));
});

test('a pinned celebration ticket totals the shortage across both grades of one product', () => {
    const g = celebrationBoard(90, 0).game;
    g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
    g.advance(600);
    while (g.factory.take(0)) { /* empty the original flavour only */ }
    const s = new Screen(g);
    s.tap('老街邻里的开席礼');
    s.tap('按此单备货');
    ok(s.labels.some(l => l.text.includes('黄油还缺 768 件')));
    ok(s.labels.some(l => l.text.includes('先取焦糖')));
});

test('feast grade badges keep their flavour and level before and after completing every item', () => {
    for (const prepared of [0, 3, 6]) {
        const s = celebrationBoard(95, prepared);
        const badges = s.artAt.filter(a => a.sheet === 'badges' && a.y < 277);
        deepStrictEqual(badges.map(a => a.index), [9, 21, 33, 45, 57, 69]);
    }
});

test('promoting two tens still protects a tracked celebration order', () => {
    const g = celebrationBoard(95, 0).game;
    g.tracked = 'J6';
    for (const i of [16, 17]) g.board[i] = { kind: 'goods', product: 0, level: 10 };
    const s = new Screen(g);
    s.drop(16, 17);
    equal(s.count('仍要合成'), 1);
    s.tap('保留商品');
    equal(s.game.count(0, 10), 2);
    s.drop(16, 17);
    s.tap('仍要合成');
    equal(s.game.count(0, 11), 1);
    equal(s.game.count(0, 10), 0);
});

test('J6 requires six goods, pays once, and leaves the unfinished factory playable after reload', () => {
    const short = celebrationBoard(95, 5);
    equal(short.count('全街同桌的压轴宴'), 1);
    short.tap({ x: 687, y: 207 });
    equal(short.count('交付订单'), 0);
    equal(short.count('按此单备货'), 1);
    const s = celebrationBoard(95, 6);
    const coins = s.game.coins;
    s.tap('全街同桌的压轴宴');
    s.tap('交付订单');
    equal(s.game.coins, coins + 192000 + 8000);
    equal(s.game.board.filter(c => c?.kind === 'goods').length, 0);
    s.tap('看看成果');
    equal(s.count('96 张订单全部送达！'), 1);
    for (const p of PRODUCTS) ok(s.artAt.some(a => a.sheet === 'harvest' && a.index === 110 + p));
    equal(s.count('出厂满阶  0 / 6  ·  还可以继续经营'), 1);
    const faces = s.artAt.filter(a => a.sheet === 'customers');
    deepStrictEqual(new Set(faces.map(a => a.index)), new Set(customerFrames));
    const restored = new Screen(s.game);
    equal(restored.count('订单全部送达'), 1);
    equal(restored.count('订单总览'), 0);
    restored.tap('回顾庆典');
    equal(restored.count('96 张订单全部送达！'), 1);
    restored.tap('×');
    restored.tap('96 / 96');
    restored.tap('回顾庆典');
    restored.tap('回到工厂');
    equal(restored.count('巧克力方'), 1);
    equal(restored.game.coins, coins + 200000);
});
