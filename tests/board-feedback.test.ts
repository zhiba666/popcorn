import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { customerMarks } from '../cocos/assets/scripts/board/BoardFeedback';
import { cx, cy, tileSize, tileTop } from '../cocos/assets/scripts/board/BoardMotion';
import { center, holdDelay } from '../cocos/assets/scripts/Config';
import { Game } from '../cocos/assets/scripts/Game';
import { BoardFeedback } from '../cocos/assets/scripts/board/BoardFeedback';
import { planOrder } from '../cocos/assets/scripts/orders/OrderPlan';
import { boardGoodsSize, fx, goodsScale, type Host, type Paint, type Sheet } from '../cocos/assets/scripts/Paint';
import { Play } from '../cocos/assets/scripts/Play';
import type { GameCue } from '../cocos/assets/scripts/SoundDesign';

const halfTile = tileSize / 2;

// All gestures and feedback go through the public input, rendering and persistence interfaces.
function board(level = 1, ...cells: number[]) {
    const g = new Game();
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    g.supply.seed(8);
    for (const i of cells) {
        equal(g.board[i], null);
        g.board[i] = { kind: 'goods', product: 0, level };
    }
    return g;
}

function count(g: Game, level: number) {
    return g.board.filter(c => c?.kind === 'goods' && c.product === 0 && c.level === level).length;
}

type Point = { x: number; y: number };
class Screen implements Host, Paint {
    play: Play;
    saved: string;
    sounds: [GameCue, number][] = [];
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
    sound(event: GameCue, variant = 0) { this.sounds.push([event, variant]); }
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

test('all six dispenser plates reflect the current flavour and zero to five figure stock', () => {
    const s = new Screen(Game.preset('complete')), g = s.play.game;
    const stock = [8, 36, 579, 1024, 0, 12345];
    g.board.fill(null);
    for (const [product, amount] of stock.entries()) {
        const row = g.factory.state.stock[product + 2];
        row.fill(0);
        row[0] = amount;
        g.board[28 + product] = { kind: 'source', product, level: 1 };
    }
    s.draw();
    equal(s.artAt.filter(a => a.sheet === 'stockPlate' && a.y > tileTop).length, 6);
    for (const [product, amount] of stock.entries()) {
        const x = cx(28 + product), y = cy(28 + product);
        const cell = s.artAt.filter(a => Math.abs(a.x - x) < halfTile && Math.abs(a.y - y) < halfTile);
        const plate = cell.find(a => a.sheet === 'stockPlate')!;
        const digits = cell.filter(a => a.sheet === 'stockDigits');
        ok(cell.some(a => a.sheet === 'dispensers' && a.index === product));
        ok(!cell.some(a => a.sheet === 'harvest')); // Each dispenser now has its own painted hopper.
        ok(plate.x === x && plate.y > y && plate.y + plate.h / 2 <= y + halfTile);
        if (amount >= 10000) {
            ok(s.labels.some(l => l.text === '1.2万' && l.x === x && l.y === plate.y));
            continue;
        }
        equal(digits.map(a => a.index).join(''), String(amount));
        equal((digits[0].x + digits[digits.length - 1].x) / 2, x);
        ok(digits.every(a => a.y === plate.y && Math.abs(a.x - x) + a.w / 2 <= 28));
        ok(digits.every(a => a.opacity === 1));
    }
});

test('a lifted empty dispenser keeps its plate and glints only on the first packed refill', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = board();
    g.supplies[8] = 2;
    g.supply.state.stock[2].fill(0);
    ok(g.supply.fill(2, 2));
    const s = new Screen(g);
    const digit = () => s.artAt.find(a => a.sheet === 'stockDigits' && Math.abs(a.y - cy(31) - 29) < 8 && a.x === cx(31))!;
    const glints = () => s.artAt.filter(a => a.sheet === 'icons' && a.index === 4 && a.y === digit().y);
    equal(digit().index, 0);
    ok(s.colors.includes('#982f20'));
    s.hover(31, 23);
    const moved = s.artAt.find(a => a.sheet === 'stockDigits' && a.x === cx(23) && a.y < cy(23) + 35)!;
    ok(moved);
    ok(s.artAt.some(a => a.sheet === 'stockPlate' && a.x === moved.x && a.y === moved.y));
    s.play.cancel();
    s.draw(.3);
    equal(digit().x, cx(31));
    for (const n of [1, 2]) {
        for (let j = 0; j < 60 && s.play.game.supply.totalStock < n; ++j) s.play.tick(.5);
        s.draw(.2);
        equal(digit().index, n);
        equal(digit().opacity, 1);
        ok(!s.colors.includes('#982f20'));
        equal(glints().length, n === 1 ? 2 : 0);
        s.draw(.4);
        equal(glints().length, 0);
    }
});

test('taps and holds on an empty dispenser stay on the board without changing production or awarding anything', () => {
    const g = board();
    g.supply.state.stock[2].fill(0);
    // Enough ingredients for a new job, so an automatic refill would be observable.
    g.supplies[8] = 5;
    for (const hold of [false, true]) {
        const s = new Screen(g), live = s.play.game;
        const state = () => {
            const { at, farm, ...progress } = JSON.parse(live.save());
            return progress;
        };
        const before = state();
        equal(live.supply.totalStock, 0);
        ok(live.supply.maxFill(2) > 0);
        s.play.down(cx(center), cy(center));
        if (hold) s.draw(holdDelay);
        s.play.up(cx(center), cy(center));
        s.draw(.04);
        equal(s.play.currentPage, 'board');
        equal(s.play.floor.panel, undefined);
        ok(s.play.headerVisible && s.count('库存不足') === 1);
        ok(s.colors.some(color => color.startsWith('#ed4625')));
        equal(s.pulses, 0);
        deepStrictEqual(state(), before);
        s.draw(2.2);
        equal(s.count('库存不足'), 0);
        equal(s.play.currentPage, 'board');
        deepStrictEqual(state(), before);
    }
});

test('a hold emits one dispense cue per successful shot and spends stock without awarding coins', () => {
    const s = new Screen(board());
    const stock = s.game.factory.totalStock;
    s.play.down(cx(31), cy(31));
    s.draw(.249);
    equal(s.sounds.length, 0);
    equal(s.pulses, 0);
    for (let n = 1; n <= stock; n++) {
        s.draw(n === 1 ? .001 : .08);
        equal(s.pulses, n);
        equal(s.sounds.length, n);
        deepStrictEqual(s.sounds[n - 1], ['dispense', 0]);
        const g = s.game;
        equal(g.factory.totalStock, stock - n);
        equal(s.artAt.filter(a => a.sheet === 'stockDigits' && Math.abs(a.x - cx(31)) < 44).map(a => a.index).join(''), String(stock - n));
        equal(count(g, 1), n);
        equal(g.coins, 0);
    }
    s.draw(.2);
    s.play.up(cx(31), cy(31));
    ok(!s.artAt.some(a => a.sheet === 'icons' && a.index === 0 && a.y > tileTop && a.y < cy(62) + halfTile));
    equal(s.pulses, stock); // The empty shot and release cannot pulse again.
    equal(s.sounds.length, stock);
    equal(s.game.coins, 0);
    equal(count(s.game, 1), stock);
});

test('rapid taps and uneven hold frames pulse once per successful shot', () => {
    const s = new Screen(board());
    const source = { x: cx(31), y: cy(31) };
    s.tap(source);
    equal(s.pulses, 1);
    s.tap(source);
    equal(s.pulses, 2);
    s.play.down(source.x, source.y);
    for (const [dt, pulses] of [[.37, 3], [.29, 4], [.17, 5], [.31, 6]]) {
        s.draw(dt);
        equal(s.pulses, pulses);
    }
    s.play.up(source.x, source.y);
    equal(s.game.coins, 0);
    equal(s.pulses, 6);
    ok(s.vibrations.every(duration => duration === 'short'));
});

test('a full board rejects the held shot and next tap without spending stock', t => {
    t.mock.method(Date, 'now', () => 100000);
    let rolls = 0;
    t.mock.method(Math, 'random', () => { ++rolls; return .5; });
    const g = board();
    g.supply.seed(8);
    const slots = g.board.filter(c => c === null).length;
    const stock = g.factory.info(0).stock;
    const s = new Screen(g);
    s.play.down(cx(31), cy(31));
    s.draw(.25);
    for (let i = 1; i < slots; i++) s.draw(.08);
    equal(s.game.board.includes(null), false);
    const pulses = s.pulses;
    equal(pulses, slots);
    s.draw(.08);
    ok(s.labels.some(l => l.text.includes('棋盘已满')));
    s.draw(.5);
    s.play.up(cx(31), cy(31));
    s.tap({ x: cx(31), y: cy(31) });
    equal(s.pulses, pulses);
    equal(s.game.factory.info(0).stock, stock - slots);
    equal(rolls, slots);
    equal(s.game.coins, 0);
    deepStrictEqual(s.sounds, [...Array(slots).fill(['dispense', 0]), ['denied', 0], ['denied', 0]]);
});

test('pickup and merge vibrate with sound off, unlike moving, swapping and cancelling', () => {
    const g = board(1, 16, 17);
    g.sound = false;
    const s = new Screen(g);
    s.tap({ x: cx(31), y: cy(31) });
    equal(s.pulses, 1);
    s.drop(24, 23); // Move the dispensed item.
    s.drop(23, 31); // Swap with the dispenser.
    s.drop(31, 19); // Wrong flavour for this seal.
    s.hover(16, 17);
    s.play.cancel();
    equal(s.pulses, 1);
    s.drop(16, 17);
    equal(s.game.board[17]?.level, 2);
    equal(s.pulses, 2);
    equal(s.sounds.length, 0);
});

test('double taps select without merging, then manual merges can reach the grade cap', () => {
    const s = new Screen(board(10, 16, 17, 18, 23));
    const tap = () => s.tap({ x: cx(16), y: cy(16) });
    tap();
    tap();
    equal(s.pulses, 0);
    equal(count(s.game, 10), 4);
    s.drop(16, 17);
    s.drop(18, 23);
    equal(count(s.game, 11), 2);
    ok(s.artAt.some(a => a.sheet === 'harvest' && a.index === 10));
    s.drop(17, 23);
    equal(count(s.game, 12), 1);
    equal(s.pulses, 3);
    ok(s.artAt.some(a => a.sheet === 'harvest' && a.index === 11));
    const g = s.game;
    g.board[16] = { ...g.board[23]! };
    const restored = new Screen(g);
    restored.drop(16, 23);
    equal(restored.pulses, 0);
    equal(count(restored.game, 12), 2);
    equal(restored.game.coins, 0);
});

test('a visible seal keeps its lock while a dragged product moves and returns on cancellation', () => {
    const s = new Screen(board(12, 16));
    const at = (cell: number) => s.artAt.filter(a => a.sheet === 'harvest' &&
        Math.abs(a.x - cx(cell)) < halfTile && Math.abs(a.y - cy(cell)) < halfTile).map(a => a.index);
    deepStrictEqual(at(16), [11]);
    deepStrictEqual(at(15), [0]);
    const seal = s.artAt.find(a => a.sheet === 'harvest' && a.index === 0 && a.x === cx(15) && a.y === cy(15));
    ok(seal && seal.w === boardGoodsSize(1) * goodsScale(0, 1) && seal.opacity === .85);
    ok(s.artAt.some(a => a.sheet === 'icons' && a.index === 3 && a.x === cx(15) - 33 && a.w === 28));
    deepStrictEqual(at(20), []);   // Hidden seal.
    deepStrictEqual(at(31), []);
    ok(s.artAt.some(a => a.sheet === 'dispensers' && a.index === 0 && a.x === cx(31)));
    s.hover(16, 15);
    deepStrictEqual(at(16), []);
    deepStrictEqual(at(15), [0, 11]);
    s.play.cancel();
    s.draw(.3);
    deepStrictEqual(at(16), [11]);
    deepStrictEqual(at(15), [0]);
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
    equal(count(s.game, 1), 2);
    equal(s.game.coins, 0);
});

test('drag highlights matches and keeps the unlock label exclusive to seals', () => {
    const s = new Screen(board(1, 16, 17, 18));
    const before = s.saved;
    const targets = () => s.artAt.filter(a => a.sheet === 'tiles' && (a.index === 4 || a.index === 5) && a.w < tileSize - 12)
        .map(a => [a.x, a.y]);
    for (const i of [17, 23, 31]) {
        s.hover(16, i);
        deepStrictEqual(targets(), [[cx(15), cy(15)]]);
        ok(!s.labels.some(l => /^(合成|移动|交换)$/.test(l.text)));
        equal(s.colors.filter(c => c === '#ffad12').length, 2);
        equal(s.count('解封'), 0);
        s.play.cancel();
        s.draw(.3);
    }
    s.hover(16, 17);
    s.play.move(cx(15), cy(15));
    s.draw(.1);
    equal(s.count('解封'), 1);
    deepStrictEqual(targets(), [[cx(15), cy(15)]]);
    s.play.cancel();
    s.draw(.3);
    deepStrictEqual(targets(), []);
    ok(!s.colors.includes('#ffad12'));
    equal(s.saved, before);
    equal(s.sounds.length, 0);
});

test('unsealing joins the five-tier combo, exposes locked neighbours and expires after a pause', () => {
    const s = new Screen(board(1, 16, 17, 18, 23, 24, 25, 37, 38, 39));
    s.drop(16, 17);
    equal(s.game.visible(14), false);
    s.drop(18, 15);
    const g = s.game;
    equal(g.visible(14), true);
    equal(g.board[14]?.kind, 'seal');
    equal(g.previewDrag(15, 14), 'unseal');
    equal(g.board[15]?.kind, 'goods');
    s.drop(15, 22);
    s.drop(17, 14);
    s.drop(23, 24);
    s.drop(25, 37);
    s.draw(1.6);
    s.drop(38, 39);
    deepStrictEqual(s.sounds, [
        ['combine', 0], ['seal', 1], ['seal', 2], ['seal', 3],
        ['combine', 4], ['combine', 4], ['combine', 0],
    ]);
    equal(s.game.coins, 0);
});

test('grade six uses the ordinary merge feedback before and after reload', () => {
    const s = new Screen(board(5, 16, 17, 18, 23));
    s.drop(16, 17);
    const title = '首次合成 · 黄油6级';
    equal(s.count(title), 0);
    deepStrictEqual(s.sounds, [['combine', 0]]);
    const g = s.game;
    ok(!('discoveries' in JSON.parse(g.save())));
    equal(g.discard(17), true);
    s.draw(.8);
    equal(s.count(title), 0);
    const restored = new Screen(g);
    restored.drop(18, 23);
    equal(restored.count(title), 0);
    deepStrictEqual(restored.sounds, [['combine', 0]]);
    ok(!restored.artAt.some(a => a.sheet === 'effects' && a.index === fx.mint && a.x === cx(23)));
    equal(count(restored.game, 6), 1);
    equal(restored.game.coins, 0);
});

test('isolated unsealing breaks the lock and reveals neighbours even without a combo', () => {
    const s = new Screen(board(1, 16));
    s.draw(4);
    equal(s.game.visible(14), false);
    s.drop(16, 15);
    equal(s.game.visible(14), true);
    equal(s.clips.filter(w => w > 34 && w < 48).length, 2);
    ok(s.artAt.some(a => a.sheet === 'effects' && a.index === fx.ice));
    deepStrictEqual(s.sounds, [['seal', 0]]);
    s.draw(.24);
    ok(s.artAt.some(a => a.sheet === 'effects' && a.index === fx.star && Math.abs(a.x - cx(14)) < 44));
    s.draw(.4);
    equal(s.clips.length, 0);
    equal(s.game.board[14]?.kind, 'seal');
    equal(s.game.coins, 0);
});

test('ordinary merges scatter crumbs, consecutive merges add glints, a pause resets both cues', () => {
    const s = new Screen(board(1, 16, 17, 18, 23, 24, 25));
    const glints = () => s.artAt.filter(a => a.sheet === 'effects' && a.index === fx.star &&
        a.y > tileTop && a.y < cy(62) + halfTile).length;
    s.drop(16, 17);
    equal(glints(), 0);
    ok(s.artAt.some(a => a.sheet === 'effects' && a.index === fx.crumb));
    s.drop(18, 23);
    ok(glints() > 0);
    s.draw(1.6);
    s.drop(24, 25);
    equal(glints(), 0);
    deepStrictEqual(s.sounds, [['combine', 0], ['combine', 1], ['combine', 0]]);
});

test('rice crumbs, wheat and crown follow the result and vanish when another drag starts', () => {
    for (const [product, level] of [[6, 1], [0, 7], [0, 9], [5, 11], [11, 11]]) {
        const s = new Screen(Game.preset('complete'));
        const b = s.play.game.board;
        for (const i of [16, 17]) b[i] = { kind: 'goods', product, level };
        const images: { key: string; x: number; y: number; w: number; h: number; flip?: boolean }[] = [];
        (s as Paint).image = (key, x, y, w, h, alpha = 1, angle, flip) => {
            if (alpha > 0 && ['cracker', 'ricePuff', 'laurel', 'diadem'].includes(key))
                images.push({ key, x, y, w, h, flip });
        };
        const count = (id: string) => images.filter(a => a.key === id).length;
        s.hover(16, 17);
        equal(images.length, 0);
        s.play.up(cx(17), cy(17));
        s.draw(.05);
        equal(images.length, 0);
        s.draw(.12);
        equal(count('cracker') > 0, product >= 6);
        equal(count('ricePuff') > 0, product >= 6);
        equal(s.artAt.some(a => a.sheet === 'effects' && a.index === fx.crumb), product < 6);
        equal(count('diadem'), 0);
        images.length = 0;
        s.draw(.21);
        equal(count('diadem'), level === 11 ? 1 : 0);
        equal(count('laurel'), level >= 9 ? 2 : 0);
        for (const a of images) {
            if (a.key === 'laurel') equal(a.flip, a.x > cx(17));
            if (a.key === 'diadem') {
                equal(a.x, cx(17));
                ok(a.y < cy(17) && a.y > cy(17) - halfTile);
            }
        }
        images.length = 0;
        s.hover(17, 16);
        equal(images.length, 0);
        s.play.cancel();
        s.draw(.03);
        equal(images.length, 0);
        equal(b[17]?.level, level + 1);
    }
});

test('one useful piece sends one trail to the first matching customer and surplus pieces do not replay it', () => {
    const g = board(2, 16, 17, 18, 23);
    const s = new Screen(g);
    s.drop(16, 17);
    const trails = () => s.artAt.filter(a => a.sheet === 'effects' && a.index === fx.star && a.w === 33);
    equal(trails().length, 1);
    ok(s.artAt.some(a => a.sheet === 'effects' && a.index === fx.mint));
    s.draw(.32);
    const dish = s.artAt.find(a => a.sheet === 'harvest' && a.index === 2 && a.y > 146 && a.y < 230 && a.x === 375);
    ok(dish);
    ok(Math.hypot(trails()[0].x - dish.x, trails()[0].y - dish.y) < dish.w / 2);
    s.draw(1.7);
    s.drop(18, 23);
    equal(s.artAt.some(a => a.sheet === 'effects' && a.index === fx.mint), false);
    equal(trails().length, 0);
    equal(count(s.game, 3), 2);
});

test('muted pickups and high-grade merges remain playable', () => {
    const g = board(5, 16, 17);
    g.sound = false;
    const s = new Screen(g);
    s.drop(16, 17);
    equal(s.count('首次合成 · 黄油6级'), 0);
    s.drop(17, 18);
    equal(s.count('首次合成 · 黄油6级'), 0);
    equal(s.game.board[18]?.level, 6);
    s.tap({ x: cx(31), y: cy(31) });
    equal(count(s.game, 1), 1);
    equal(s.game.coins, 0);
    deepStrictEqual(s.sounds, []);
});

test('only an exact piece gets a shared customer badge when it can pay both orders', () => {
    const g = Game.preset('complete');
    const needs = [{ product: 0, level: 5, count: 1 }];
    const plans = ['R1', 'N1'].map(id => ({ id, needs, gold: 400, stage: 1 }))
        .map(o => planOrder(g, o));
    equal(customerMarks(g.board, plans).size, 0);
    for (const i of [16, 17]) g.board[i] = { kind: 'goods', product: 0, level: 6 };
    equal(customerMarks(g.board, plans.map(p => planOrder(g, p.order))).size, 0);
    for (const i of [16, 17]) g.board[i] = { kind: 'goods', product: 0, level: 5 };
    const active = plans.map(p => planOrder(g, p.order));
    const marks = customerMarks(g.board, active);
    equal(marks.size, 1);
    equal(marks.get(g.board[16]!), '*');
    ok(!marks.has(g.board[17]!));
    ok(g.discard(16));
    equal(customerMarks(g.board, [planOrder(g, active[0].order)]).get(g.board[17]!), 'R1');
});

test('delivering clears the previous pickup trail and resets the merge sound tier', () => {
    const g = board(3, 16);
    const f = new BoardFeedback();
    const item = g.board[16]!;
    equal(f.merge(1, 16, item, false, true), 0);
    equal(f.merge(1.2, 16, item, false, true), 1);
    ok(f.pickup(g, 16, 1.2));
    ok(f.advance(1.21, g.board));
    ok(g.deliver(g.current()[0]));
    f.finishOrder(g.board, 1.22);
    ok(!f.advance(1.22, g.board));
    equal(f.merge(1.22, 16, item, false, true), 0);
});

test('only the delivery button pays the prepared order, then settlement blocks repeated input', () => {
    const s = new Screen(board(3, 16, 17));
    const portrait = s.artAt.find(a => a.sheet === 'customers' && a.y < 220)!;
    s.tap(portrait);
    equal(s.game.done.length, 0);
    equal(s.count('交付'), 1);
    s.tap('交付');
    equal(s.game.coins, 100);
    equal(s.game.done.length, 1);
    equal(count(s.game, 3), 1);
    ok(s.game.settling);
    s.tap(portrait);
    s.tap({ x: cx(31), y: cy(31) });
    equal(s.game.coins, 100);
    equal(count(s.game, 1), 0);
    deepStrictEqual(s.sounds, [['complete', 0]]);
});
