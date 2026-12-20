import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { customerMarks } from '../assets/scripts/board/BoardFeedback';
import { cx, cy } from '../assets/scripts/board/BoardMotion';
import { Game } from '../assets/scripts/Game';
import { PRODUCTS } from '../assets/scripts/workshop/Factory';
import { planOrder } from '../assets/scripts/orders/OrderPlan';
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
    vibrations: ('short' | 'long')[] = [];
    get pulses() { return this.vibrations.length; }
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
    vibrate(duration: 'short' | 'long' = 'short') { this.vibrations.push(duration); }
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

test('six dispensers show only the bolt and up to four centered stock digits over their artwork', () => {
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
        const bolt = cell.find(a => a.sheet === 'icons' && a.index === 9)!;
        ok(cell.some(a => a.sheet === 'dispensers' && a.index === product));
        ok(cell.every(a => ['tiles', 'dispensers', 'icons', 'stockPlate', 'stockDigits'].includes(a.sheet)));
        ok(bolt.x < x && bolt.y < y);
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
    equal(s.pulses, 0);
    for (let n = 1; n <= stock; n++) {
        s.draw(n === 1 ? .02 : .17);
        equal(s.pulses, Math.ceil(n / 2));
        const g = s.game;
        equal(g.factory.totalStock, stock - n);
        equal(s.artAt.filter(a => a.sheet === 'stockDigits').map(a => a.index).join(''), String(stock - n));
        equal(g.count(0, 1), n);
        equal(g.coins, n);
    }
    s.draw(.2);
    s.play.up(cx(31), cy(31));
    equal(s.pulses, 4); // The empty shot and release cannot pulse again.
    deepStrictEqual(s.sounds, [0, 1, 2, 3, 0, 1, 2, 3].map(n => ['pop', n]));
    equal(s.game.coins, stock);
    equal(s.game.count(0, 1), stock);
});

test('rapid taps pulse individually and a hold throttles successful shots by elapsed time', () => {
    const s = new Screen(board());
    const source = { x: cx(31), y: cy(31) };
    s.tap(source);
    equal(s.pulses, 1);
    s.tap(source);
    equal(s.pulses, 2);
    s.play.down(source.x, source.y);
    for (const [dt, pulses] of [[.37, 3], [.29, 3], [.17, 4], [.31, 5]]) {
        s.draw(dt);
        equal(s.pulses, pulses);
    }
    s.play.up(source.x, source.y);
    equal(s.game.coins, 6);
    equal(s.pulses, 5);
    ok(s.vibrations.every(duration => duration === 'short'));
});

test('a single remaining order shows when there is enough without interrupting a hold', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const fps of [30, 60, 120]) {
        const g = board();
        g.done = ['B1', 'D1', 'D2'];
        deepStrictEqual(g.current().map(o => o.id), ['R1']);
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
    g.advance(3600);
    const slots = g.board.filter(c => c === null).length;
    const stock = g.factory.info(0).stock;
    const s = new Screen(g);
    s.play.down(cx(31), cy(31));
    s.draw(.37);
    for (let i = 1; i < slots; i++) s.draw(.17);
    equal(s.game.board.includes(null), false);
    const pulses = s.pulses;
    s.draw(.17);
    equal(s.count('棋盘已满，试试合成、交付或丢弃'), 1);
    s.draw(.5);
    s.play.up(cx(31), cy(31));
    s.tap({ x: cx(31), y: cy(31) });
    equal(s.pulses, pulses);
    equal(s.game.factory.info(0).stock, stock - slots);
    equal(s.game.coins, slots);
    equal(s.sounds.length, slots);
});

test('an empty dispenser for the only active order highlights a pair before offering a rank preview', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = board(1, 17, 18);
    g.done = ['R1', 'B1', 'D1', 'D2'];
    deepStrictEqual(g.current().map(o => o.id), ['R2']);
    g.coins = 1000;
    ok(g.factory.apply(0, 'speed'));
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
    equal(s.pulses, 1); // Only the initial merge, not the stockout or rank preview.
    s.tap('1,000  确认升阶');
    deepStrictEqual(s.vibrations, ['short', 'short']);
    equal(s.game.coins, 2);
    equal(s.game.factory.info(0).rank, 2);
    deepStrictEqual(s.game.done, g.done);
    s.tap('合 成');
    equal(s.game.board[31]?.level, 2);
    ok(s.artAt.some(a => a.sheet === 'stockPlate' && a.x === cx(31)));
});

test('repair pulses once, while speed upgrades and unaffordable repairs stay quiet', () => {
    for (const affordable of [false, true]) {
        const g = board();
        g.done = ['R1'];
        g.coins = affordable ? 2000 : 1000;
        const s = new Screen(g);
        s.tap('工 厂');
        s.tap('黄油');
        s.tap('提速');
        equal(s.game.coins, g.coins - 1000);
        s.tap(affordable ? '修复焦糖' : '焦糖待修复');
        equal(s.pulses, 0);
        s.tap('修复');
        s.draw(2);
        equal(s.game.factory.info(1).open, affordable);
        deepStrictEqual(s.vibrations, affordable ? ['long'] : []);
    }
});

test('with several orders, a stockout does not suggest switching orders or limit other pickups', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = board();
    g.done = ['R1', 'B1', 'R2', 'F1', 'B2', 'L1', 'L2'];
    g.coins = 1000;
    ok(g.buy(1, 'repair'));
    g.advance(600);
    while (g.factory.take(0)) { /* Keep only the caramel warehouse stocked. */ }
    g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
    for (const level of [2, 3, 4, 5, 6]) g.board[level] = { kind: 'goods', product: 1, level };
    const source = g.board.findIndex(c => c?.kind === 'source' && c.product === 1);
    const s = new Screen(g);
    s.tap(s.face(0));
    equal(s.count('河边慢慢吃'), 1);
    ok(!s.labels.some(l => /先做|可先为|按此单备货/.test(l.text)));
    s.tap('×');
    s.tap({ x: cx(31), y: cy(31) });
    ok(!s.labels.some(l => l.text.includes('先做')));
    s.play.down(cx(source), cy(source));
    s.draw(.37);
    equal(s.game.count(1, 1), 1);
    s.draw(.17);
    s.draw(.17);
    s.play.up(cx(source), cy(source));
    s.draw();
    equal(s.game.count(1, 1), 3);
    deepStrictEqual(s.game.done, g.done);
    equal(new Screen(s.game).count('目标'), 0);
});

test('pickup and merge vibrate with sound off, unlike moving, swapping and cancelling', () => {
    const g = board(1, 16, 17);
    g.sound = false;
    const s = new Screen(g);
    s.tap({ x: cx(31), y: cy(31) });
    equal(s.pulses, 1);
    s.drop(23, 24); // Move the dispensed item.
    s.drop(24, 31); // Swap with the dispenser.
    s.drop(31, 19); // Wrong flavour for this seal.
    s.hover(16, 17);
    s.play.cancel();
    equal(s.pulses, 1);
    s.drop(16, 17);
    equal(s.game.board[17]?.level, 2);
    equal(s.pulses, 2);
    equal(s.sounds.length, 0);
});

test('souvenir materials and keepsakes keep their star without level numbers through a merge', () => {
    const g = board();
    g.factory.apply(0, 'rank');
    g.factory.apply(0, 'rank');
    g.board[31]!.level = 3;
    for (const i of [16, 17]) g.board[i] = { kind: 'souvenir', product: 0, level: 4 };
    const s = new Screen(g);
    const check = (sheet: Sheet, frame: number) => {
        const x = cx(17), y = cy(17);
        ok(s.artAt.some(a => a.sheet === sheet && a.index === frame && a.x === x));
        ok(s.artAt.some(a => a.sheet === 'icons' && a.index === 10 && a.x === x - 27 && a.y === y - 27));
        ok(!s.labels.some(l => Math.abs(l.x - x) < 46 && Math.abs(l.y - y) < 46 && /^\d+$/.test(l.text)));
    };
    check('materials', 3);
    s.drop(16, 17);
    check('keepsakes', 0);
    s.draw(.3);
    check('keepsakes', 0);
});

test('materials and the last souvenir pair each vibrate once', () => {
    const g = board();
    g.factory.apply(0, 'rank');
    g.factory.apply(0, 'rank');
    g.board[31]!.level = 3;
    g.factory.collect(0, 2);
    for (const i of [16, 17]) {
        g.board[i] = { kind: 'building', product: 0, level: 1 };
        g.board[i + 7] = { kind: 'souvenir', product: 0, level: 6 };
    }
    const s = new Screen(g);
    s.drop(16, 17);
    equal(s.pulses, 1);
    s.drop(23, 24);
    equal(s.game.factory.stars(0), 3);
    deepStrictEqual(s.vibrations, ['short', 'long']);
});

test('double taps prefer visible seals and can merge goods already matching an order', () => {
    const twice = (s: Screen, i: number) => {
        for (let j = 0; j < 2; j++) s.tap({ x: cx(i), y: cy(i) });
    };
    const s = new Screen(board(1, 16, 17, 18));
    twice(s, 18);
    equal(s.pulses, 1);
    equal(s.game.board[15]?.level, 2);
    equal(s.game.board[18], null);
    twice(s, 16);
    equal(s.pulses, 2);
    equal(s.game.board[16]?.level, 2);
    equal(s.game.board[17], null);
    equal(s.game.coins, 4);
    equal(s.count('2 连合  +4'), 1);
    s.draw(1.51);
    equal(s.count('2 连合  +4'), 0);
    const g = board(6, 16, 17);
    g.done = ['R1'];
    const pair = new Screen(g);
    ok(g.ready(g.current().find(o => o.id === 'R2')!));
    twice(pair, 16);
    equal(pair.count('仍要合成'), 0);
    equal(pair.game.board[16]?.level, 7);
    equal(pair.game.count(0, 6), 0);
    equal(pair.game.count(0, 7), 1);
});

test('a visible seal keeps its lock while a dragged product moves and returns on cancellation', () => {
    const s = new Screen(board(12, 16));
    const at = (cell: number) => s.artAt.filter(a => a.sheet === 'harvest' &&
        Math.abs(a.x - cx(cell)) < 46 && Math.abs(a.y - cy(cell)) < 46).map(a => a.index);
    deepStrictEqual(at(16), [110]);
    deepStrictEqual(at(19), [20]);
    const seal = s.artAt.find(a => a.sheet === 'harvest' && a.index === 20 && a.x === cx(19) && a.y === cy(19) - 6);
    ok(seal && seal.w === 72 && seal.opacity === .85);
    ok(s.artAt.some(a => a.sheet === 'icons' && a.index === 8 && a.x === cx(19) - 27 && a.w === 28));
    deepStrictEqual(at(20), []);   // Hidden seal.
    deepStrictEqual(at(31), []);
    s.hover(16, 19);
    deepStrictEqual(at(16), []);
    deepStrictEqual(at(19), [20, 110]);
    s.play.cancel();
    s.draw(.3);
    deepStrictEqual(at(16), [110]);
    deepStrictEqual(at(19), [20]);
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
    twice(16);
    equal(s.count('商品已经满级，无法继续合成'), 1);
    equal(s.pulses, 3);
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

test('merging and unsealing matching goods proceed directly with or without a spare', () => {
    for (const spare of [false, true]) {
        const pair = new Screen(spare ? board(6, 16, 17, 18) : board(6, 16, 17));
        pair.hover(16, 17);
        equal(pair.count('合成'), 1);
        equal(pair.count('会减少备货'), 0);
        pair.play.up(cx(17), cy(17));
        equal(pair.game.count(0, 7), 1);
        equal(pair.game.count(0, 6), Number(spare));
    }

    const g = new Game();
    g.board[7] = null; // Expose the level-six seal at the corner.
    g.board[16] = { kind: 'goods', product: 0, level: 6 };
    const s = new Screen(g);
    s.hover(16, 0);
    equal(s.count('解封'), 1);
    s.play.up(cx(0), cy(0));
    s.draw();
    equal(s.count('仍要解封'), 0);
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
    equal(s.pulses, 1);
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

test('one useful piece sends one trail to the first matching customer and surplus pieces do not replay it', () => {
    const g = board(5, 16, 17, 18, 23);
    g['discoveries'].add('0:6');
    const s = new Screen(g);
    s.drop(16, 17);
    const trails = () => s.artAt.filter(a => a.sheet === 'icons' && a.index === 10 && a.w === 31);
    equal(trails().length, 1);
    ok(s.colors.includes('#35c795b3'));
    s.draw(.24);
    const dish = s.artAt.find(a => a.sheet === 'harvest' && a.index === 5 && a.y === 215 && a.x < 250);
    ok(dish);
    ok(Math.hypot(trails()[0].x - dish.x, trails()[0].y - dish.y) < dish.w / 2);
    s.draw(1.7);
    s.drop(18, 23);
    equal(s.colors.includes('#35c795b3'), false);
    equal(trails().length, 0);
    equal(s.game.count(0, 6), 2);
});

function checkReceipt(s: Screen, ready: boolean) {
    equal(s.count('×'), 1);
    ok(!s.labels.some(({ text }) =>
        /查看明细|收起明细|下次需要|星奖励含在总额内|全厂生产 \+|^(共享)?库存 |^缺 \d+ 件$/.test(text)));
    equal(s.count('交付订单'), Number(ready));
    if (ready) equal(s.labels.find(l => l.text === '交付订单')?.x, 375);
}

test('receipts show only the current recipe and full reward, with a centered action once ready', () => {
    const g = board(6, 16, 17);
    g.coins = 1000;
    g.done = ['R1', 'B1', 'R2'];
    ok(g.buy(1, 'repair'));
    g.done.push('F1', 'B2');
    const s = new Screen(g);
    const before = s.saved;
    s.tap(s.face(1));
    checkReceipt(s, false);
    equal(s.count('照片里的老街'), 1);
    equal(s.count('黄油  7 级'), 1);
    equal(s.count('焦糖  6 级'), 1);
    equal(s.count('草莓球 7级'), 0);
    equal(s.count('+3,000'), 1);
    s.tap('×');
    s.tap(s.face(0));
    checkReceipt(s, false);
    equal(s.count('黄油 8级'), 0);
    const clicks = s.sounds.length;
    s.tap({ x: 375, y: 895 }); // Former details button on an unfinished one-item order.
    equal(s.sounds.length, clicks);
    checkReceipt(s, false);
    s.tap('×');
    equal(s.saved, before);
    s.drop(16, 17);
    equal(s.count('交付'), 2);
    equal(s.count('+2,100'), 0);
    equal(s.count('下次需要'), 0);
    ok(s.colors.includes('#188261'));
    equal(s.count('订单总览'), 0);
    const ready = s.saved;
    for (const [face, title, reward] of [[0, '河边慢慢吃', '+2,100'], [2, '修车间午休', '+1,950']] as const) {
        s.tap(s.face(face));
        equal(s.count(title), 1);
        equal(s.count(reward), 1);
        equal(s.count('铁片 ×4'), 1);
        ok(s.artAt.some(a => a.sheet === 'harvest' && a.index === 68));
        checkReceipt(s, true);
        const clicks = s.sounds.length;
        s.tap({ x: 124, y: 880 }); // Former left-hand action on a ready order.
        equal(s.sounds.length, clicks);
        checkReceipt(s, true);
        const close = s.labels.find(l => l.text === '×');
        ok(close && close.x > 600 && close.y < 667);
        s.tap(close);
        equal(s.count('×'), 0);
        equal(s.count('交付'), 2);
        equal(s.saved, ready);
    }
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
    const count = s.labels.find(l => l.text === '1 / 2')!;
    ok(s.artAt.some(a => a.sheet === 'harvest' && a.index === 5 && a.y === count.y && a.x < count.x));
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

test('shared customer badges skip surplus goods and update after delivery', () => {
    const g = board(6, 16, 17);
    const plans = g.current().map(order => planOrder(g, order));
    const bear = plans.find(p => p.order.id === 'B1')!.order;
    const marks = customerMarks(g.board, plans);
    equal(marks.size, 1);
    equal(marks.get(g.board[16]!), '*');
    ok(!marks.has(g.board[17]!));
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
    const bear = s.face(1), rabbit = s.face(0);
    s.drop(16, 17);
    equal(s.count('✓'), 1); // Only the finished row on the incomplete order needs a check.
    equal(s.count('交付'), 1);
    s.draw(.4);
    ok(s.face(1).y < bear.y && s.face(0).y < rabbit.y);
    ok(s.artAt.some(a => a.sheet === 'icons' && a.index === 2 && Math.abs(a.y - cy(17)) < 46));
    s.tap('交付');
    equal(s.count('订单完成'), 1);
    deepStrictEqual(s.game.done, ['B1', 'R1']);
    s.tap('继续');
    equal(s.game.count(0, 6), 0);
    equal(s.count('✓'), 0);
    equal(s.count('交付'), 0);
    equal(s.count('目标'), 0);
});

test('a regular delivery pays once and accepts input throughout the brief reward banner', () => {
    for (const interact of [false, true]) {
        const g = board(6, 16, 17);
        g.done = ['R1', 'B1'];
        const reward = g.orderGold(g.current().find(o => o.id === 'R2')!);
        const s = new Screen(g);
        s.tap('交付');
        equal(s.count('订单送达'), 1);
        equal(s.pulses, 1);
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
    const s = new Screen(g);
    s.tap('交付');
    s.draw(4);
    equal(s.count('订单完成'), 1);
    equal(s.game.coins, 1050);
    equal(s.game.count(0, 6), 1);
    s.tap('继续');
    equal(s.count('✓'), 1);
});

function sharedStock() {
    const g = board(7, 16);
    g.done = ['R1', 'B1', 'R2'];
    g.coins = 1000;
    ok(g.buy(1, 'repair'));
    g.done.push('F1', 'B2');
    return g;
}

test('a quick pair can finish a caramel order despite a lower-level request', () => {
    for (const single of [false, true]) {
        const g = sharedStock();
        g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
        g.board[16] = { kind: 'goods', product: 1, level: 6 };
        if (!single) g.board[17] = { ...g.board[16] };
        ok(g.ready(g.current().find(o => o.id === 'L1')!));
        const s = new Screen(g);
        for (let i = 0; i < 2; i++) s.tap({ x: cx(16), y: cy(16) });
        equal(s.game.count(1, 7), single ? 0 : 1);
        ok(s.play.game.ready(s.play.game.current().find(o => o.id === (single ? 'L1' : 'F2'))!));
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
        deepStrictEqual(s.vibrations, ['short']);
        equal(s.game.coins, g.coins + gold);
        deepStrictEqual(s.game.done, [...g.done, id]);
        equal(s.game.count(0, 7), 0);
        equal(s.count('交付'), 0);
    }
});

test('shared stock leaves the former choice and comparison areas inactive and serves only the opened order', () => {
    const g = sharedStock();
    const s = new Screen(g);
    equal(s.count('交付'), 2);
    ok(!s.labels.some(l => l.text.includes('选择交付对象')));
    s.tap({ x: 375, y: 1182 }); // Former choice prompt on the board.
    equal(s.count('×'), 0);
    equal(s.sounds.length, 0);
    s.tap(s.face(2));
    equal(s.count('修车间午休'), 1);
    ok(!s.labels.some(l => /比较|其他顾客也需要|选择交付对象/.test(l.text)));
    const clicks = s.sounds.length;
    s.tap({ x: 594, y: 819 }); // Former comparison link on a one-item receipt.
    equal(s.sounds.length, clicks);
    equal(s.count('修车间午休'), 1);
    checkReceipt(s, true);
    equal(s.game.count(0, 7), 1);
    deepStrictEqual(s.game.done, g.done);
    equal(s.pulses, 0);
    s.tap('交付订单');
    equal(s.pulses, 1);
    deepStrictEqual(s.game.done, [...g.done, 'D1']);
    equal(s.game.coins, g.coins + 1950);
    equal(s.game.count(0, 7), 0);
    equal(s.count('交付'), 0);
    s.tap(s.face(0));
    equal(s.count('河边慢慢吃'), 1);
    equal(s.count('交付订单'), 0);
    s.tap('×');
    equal(s.count('×'), 0);
});

test('two customers can be served back to back with two matching items', () => {
    const g = sharedStock();
    g.board[17] = { kind: 'goods', product: 0, level: 7 };
    const s = new Screen(g);
    s.tap('交付');
    equal(s.count('+1,950'), 1);
    equal(s.count('交付'), 1);
    equal(s.game.count(0, 7), 1);
    s.tap('交付');
    equal(s.count('+2,100'), 1);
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

test('old saves with and without a tracked order keep stock and allow direct delivery', () => {
    const g = sharedStock();
    for (const tracked of [undefined, 'R3', 'B3']) {
        const loaded = new Game(JSON.stringify({ ...JSON.parse(g.save()), tracked }));
        equal(loaded.loadFailed, false);
        deepStrictEqual(loaded.board, g.board);
        deepStrictEqual(loaded.done, g.done);
        const s = new Screen(loaded);
        ok(!('tracked' in JSON.parse(s.saved)));
        equal(s.count('目标'), 0);
        for (const face of [0, 1]) {
            s.tap(s.face(face));
            ok(!s.labels.some(l => /取消目标|按此单备货|继续备货/.test(l.text)));
            equal(s.count('交付订单'), Number(face === 0));
            s.tap('×');
        }
        s.tap('交付');
        equal(s.game.count(0, 7), 0);
        deepStrictEqual(s.game.done, [...g.done, 'D1']);
    }
});

test('an offscreen customer receipt survives a redraw and closes back to the book without moving the strip', () => {
    const g = board();
    g.done.push('R1', 'R2', 'R3', 'R4');
    g.coins = 13000;
    ok(g.buy(1, 'repair'));
    g.done.push('F1', 'F2', 'F3');
    ok(g.buy(2, 'repair'));
    const s = new Screen(g);
    equal(s.count('订单总览'), 0);
    ok(!s.artAt.some(a => a.sheet === 'customers' && a.index === customerFrames[6] && a.y > 115 && a.y < 200));
    s.tap(g.done.length + ' / 96');
    equal(s.count('街坊图鉴'), 1);
    ok(s.labels.some(l => l.text.includes('猫老师') && l.text.includes('或') && l.text.includes('刺猬花店主')));
    equal(s.count('R'), 0);
    s.tap('刺猬花店主');
    s.tap('窗边试一口');
    checkReceipt(s, false);
    const close = s.labels.find(l => l.text === '×');
    ok(close && close.x > 600 && close.y < 667);
    s.play.down(close.x, close.y);
    s.draw(.08);
    equal(s.count('窗边试一口'), 1);
    s.play.up(close.x, close.y);
    s.draw(.04);
    equal(s.count('刺猬花店主'), 1);
    s.tap('×');
    equal(s.count('街坊图鉴'), 1);
    s.tap('×');
    equal(s.count('目标'), 0);
    ok(!s.artAt.some(a => a.sheet === 'customers' && a.index === customerFrames[6] && a.y > 115 && a.y < 200));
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
    equal(s.count('查看制作明细'), 0);
    ok(!s.labels.some(l => /级出厂|已备成品占格|预计取货/.test(l.text)));
    equal(s.count('1/3'), 2);
    equal(s.count('0/3'), 4);
    s.tap('×');
    equal(s.count('街坊图鉴'), 1);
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

test('the sole celebration ticket totals the shortage across both grades of one product', () => {
    const g = celebrationBoard(90, 0).game;
    g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
    g.advance(600);
    while (g.factory.take(0)) { /* empty the original flavour only */ }
    const s = new Screen(g);
    ok(s.labels.some(l => l.text.includes('黄油还缺 768 件')));
    ok(s.labels.some(l => l.text.includes('先取焦糖')));
});

test('feast tickets keep the six level-ten illustrations as the order fills', () => {
    for (const prepared of [0, 3, 6]) {
        const s = celebrationBoard(95, prepared);
        const goods = s.artAt.filter(a => a.sheet === 'harvest' && a.y < 277 && a.index < 60);
        deepStrictEqual(goods.map(a => a.index), [9, 19, 29, 39, 49, 59]);
    }
});

test('merging two tens immediately updates a celebration order', () => {
    const g = celebrationBoard(95, 0).game;
    for (const i of [16, 17]) g.board[i] = { kind: 'goods', product: 0, level: 10 };
    const s = new Screen(g);
    equal(s.count('✓'), 1);
    s.drop(16, 17);
    equal(s.count('✓'), 0);
    equal(s.count('仍要合成'), 0);
    equal(s.game.count(0, 11), 1);
    equal(s.game.count(0, 10), 0);
});

test('J6 requires six goods, pays once, and leaves the unfinished factory playable after reload', () => {
    const short = celebrationBoard(95, 5);
    equal(short.count('全街同桌的压轴宴'), 1);
    short.tap({ x: 687, y: 207 });
    checkReceipt(short, false);
    equal(short.count('1 / 1'), 5);
    equal(short.count('0 / 1'), 1);
    equal(short.count('按此单备货'), 0);
    const s = celebrationBoard(95, 6);
    const coins = s.game.coins;
    s.tap('全街同桌的压轴宴');
    checkReceipt(s, true);
    equal(s.count('1 / 1'), 6);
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
