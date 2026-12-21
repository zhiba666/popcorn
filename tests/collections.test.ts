import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { fireGold, mergeGold, starReward } from '../assets/scripts/Config';
import { Factory, PRODUCTS } from '../assets/scripts/workshop/Factory';
import type { Product } from '../assets/scripts/workshop/Factory';
import { Game, orders } from '../assets/scripts/Game';
import { choiceReward } from '../assets/scripts/orders/OrderChoice';
import { planOrder } from '../assets/scripts/orders/OrderPlan';
import { Play } from '../assets/scripts/Play';
import { cx, cy } from '../assets/scripts/board/BoardMotion';
import { recorder } from './cocosDrawing';
import type { Paint } from '../assets/scripts/Paint';

// A pre-collection free-play save, with the low seals already cleared.
function oldShop(rank = 2, all = false) {
    const save = JSON.parse(new Game().save());
    delete save.collection;
    save.coins = 2_000_000;
    const f = new Factory();
    f.deliverSupplies(Array(7).fill(100000));
    if (all) {
        save.done = orders.filter(o => o.stage < 5).map(o => o.id);
        save.board.fill(null);
    }
    for (const p of PRODUCTS) {
        if (p && !all) break;
        if (p) ok(f.apply(p, 'repair'));
        for (let i = 1; i < rank; ++i) ok(f.apply(p, 'rank'));
        save.board[31 + p] = { kind: 'source', product: p, level: rank };
    }
    if (!all) for (const i of [15, 22, 29, 36, 14]) save.board[i] = null;
    f.advance(86400);
    save.factory = f.state;
    const g = new Game(JSON.stringify(save));
    ok(!g.loadFailed);
    return g;
}

function replay(g: Game, seed?: number) {
    const data = JSON.parse(g.save());
    if (seed !== undefined) data.collection.seed = seed;
    const loaded = new Game(JSON.stringify(data));
    ok(!loaded.loadFailed);
    return loaded;
}

function combinePair(g: Game, p: Product) {
    const from = g.board.findIndex((c, i) => c?.kind === 'souvenir' && c.product === p
        && g.board.some((_, j) => g.previewDrag(i, j) === 'merge'));
    ok(from >= 0, 'A manual merge must remain available');
    const to = g.board.findIndex((_, j) => g.previewDrag(from, j) === 'merge');
    const level = g.board[from]!.level + 1;
    equal(g.drag(from, to), 'merge');
    return level;
}

// Shoot, then remove only the goods so real drops can be inspected in isolation.
function shoot(g: Game, p: Product) {
    if (!g.factory.info(p).stock) g.advance(g.factory.nextArrival(p)! + .001);
    const source = g.board.findIndex(c => c?.kind === 'source' && c.product === p);
    const before = g.factory.totalStock, gold = g.coins;
    const cell = g.fire(source);
    const item = g.board[cell];
    ok(item?.kind === 'goods' && item.product === p);
    equal(g.factory.totalStock, before - 1);
    equal(g.coins - gold, fireGold[item.level]);
    ok(g.discard(cell));
}

function pieces(g: Game, p: Product = 0) {
    return g.board.flatMap(c => c?.kind === 'souvenir' && c.product === p ? [c.level] : []);
}

test('Pickup unlocks bonuses at grade three, spends one good per shot and preserves the next random roll on reload', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = replay(oldShop(), 42);
    equal(g.nextDropLevel(0), 0);
    shoot(g, 0);
    equal(g.souvenirUnits(0), 0);
    ok(g.buy(0, 'rank'));
    equal(g.nextDropLevel(0), 1);
    g.coins = 0;
    const stock = g.factory.info(0).stock, empty = g.board.filter(c => !c).length;
    const goods = g.fire(31);
    equal(g.board[goods]?.kind, 'goods');
    deepStrictEqual(pieces(g), [1]);
    equal(g.board.filter(c => !c).length, empty - 2);
    equal(g.factory.info(0).stock, stock - 1);
    equal(g.coins, fireGold[3]);
    equal(JSON.parse(g.save()).collection.seed, 1083814273);
    const next = replay(g);
    shoot(next, 0);
    equal(next.souvenirUnits(0), 2);
    equal(combinePair(next, 0), 2);
    equal(next.collected, 0);
    equal(next.pendingCount(0), 0);
});

test('Packing, delivery time skips, forecasts and offline production never roll or place pieces', t => {
    let now = 100000;
    t.mock.method(Date, 'now', () => now);
    const g = replay(oldShop(), 42);
    ok(g.buy(0, 'rank'));
    g.advance(g.factory.nextArrival(0)! - 1); // Ensure the reward actually finishes a pack.
    const before = g.save(), reward = new Game(before);
    reward.board[15] = { kind: 'goods', product: 0, level: 6 };
    equal(reward.productionBonusSeconds(orders[0]), 60);
    ok(reward.deliver(orders[0]));
    ok(g.factory.nextArrival(0));
    for (let i = 0; i < 60; ++i) g.advance(1);
    now += 60000;
    const offline = new Game(before);
    ok(offline.offline > 0);
    for (const run of [offline, reward, g]) {
        deepStrictEqual(run.board, JSON.parse(before).board);
        deepStrictEqual(JSON.parse(run.save()).collection, JSON.parse(before).collection);
        equal(run.factory.totalStock, g.factory.totalStock);
    }
    offline.advance(86400);
    equal(offline.factory.info(0).stock, 64);
    equal(offline.souvenirUnits(0), 0);
});

test('One slot gives goods only, full board and empty stock do not consume rolls', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = replay(oldShop(3), 42);
    const slots = g.board.flatMap((c, i) => c ? [] : [i]);
    for (const i of slots.slice(1)) g.board[i] = { kind: 'goods', product: 0, level: 3 };
    const stock = g.factory.totalStock, gold = g.coins;
    equal(g.fire(31), slots[0]);
    equal(g.board[slots[0]]?.kind, 'goods');
    equal(g.fire(31), -1);
    equal(g.coins, gold + fireGold[3]);
    equal(g.factory.totalStock, stock - 1);
    equal(JSON.parse(g.save()).collection.seed, 42);
    equal(g.souvenirUnits(0), 0);
    ok(g.discard(slots[0]) && g.discard(slots[1]));
    equal(g.souvenirUnits(0), 0);
    while (g.factory.info(0).stock > 1) ok(g.factory.take(0));
    const cell = g.fire(31);
    ok(cell >= 0 && !g.board.includes(null));
    equal(g.factory.totalStock, 0);
    equal(JSON.parse(g.save()).collection.seed, 1083814273);
    deepStrictEqual(pieces(g), [1]);
    ok(g.discard(cell) && g.discard(slots[2]));
    equal(g.fire(31), -1);
    equal(JSON.parse(g.save()).collection.seed, 1083814273);
    g.advance(86400);
    equal(g.factory.totalStock, 64);
    shoot(g, 0);
    equal(g.board.filter(c => !c).length, 1);
    shoot(g, 0);
    equal(JSON.parse(g.save()).collection.seed, 378494188);
    equal(combinePair(g, 0), 2);
    shoot(g, 0);
    equal(JSON.parse(g.save()).collection.seed, 2479403867);
    equal(g.souvenirUnits(0), 2);
});

test('Souvenir rolls use 30% per eligible shot even after loading an upgraded dispenser', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = oldShop(3, true);
    // Seed 400 misses twice, including after reload, for every dispenser.
    for (const p of PRODUCTS) {
        const first = replay(g, 400);
        shoot(first, p);
        const second = replay(first);
        shoot(second, p);
        equal(second.souvenirUnits(p), 0);
    }
    // The first rolls for these seeds are 29.963% and 30.001%.
    for (const [seed, units] of [[164, 1], [165, 0]]) {
        const data = JSON.parse(g.save());
        data.collection.seed = seed;
        data.collection.guaranteed = PRODUCTS.map(() => 2);
        data.factory.products[0].chanceLevel = 3;
        const restored = new Game(JSON.stringify(data));
        ok(!restored.loadFailed);
        equal(restored.coins, g.coins);
        deepStrictEqual(JSON.parse(restored.save()).collection, { seed });
        ok(!('chanceLevel' in JSON.parse(restored.save()).factory.products[0]));
        for (const game of [replay(g, seed), restored]) {
            shoot(game, 0);
            equal(game.souvenirUnits(0), units);
            equal(game.souvenirUnits(1), 0);
        }
    }
});

test('Promotion never gives a free piece and future shots complete unmatched lower tiers', t => {
    t.mock.method(Date, 'now', () => 100000);
    let g = replay(oldShop(3), 42);
    shoot(g, 0);
    ok(g.buy(0, 'rank') && g.buy(0, 'rank'));
    g.advance(86400);
    deepStrictEqual(pieces(g), [1]);
    equal(g.nextDropLevel(0), 1);
    shoot(g, 0);
    equal(combinePair(g, 0), 2);
    g = replay(g, 0);
    equal(g.nextDropLevel(0), 2);
    shoot(g, 0);
    equal(combinePair(g, 0), 3);
    equal(g.nextDropLevel(0), 3);
    equal(g.pendingCount(0), 0);
});

test('The previous warehouse returns to normal and earned materials follow the next eligible pickups', t => {
    t.mock.method(Date, 'now', () => 100000);
    const data = JSON.parse(replay(oldShop(4), 42).save());
    const w = data.factory.products[0];
    w.stock = 61;
    w.materials = [1, 2, 1];
    const g = new Game(JSON.stringify(data));
    ok(!g.loadFailed);
    ok(g.factory.nextArrival(0));
    equal(g.factory.info(0).stock, 61);
    equal(g.souvenirUnits(0), 4);
    equal(g.pendingCount(0), 3);
    ok(!('materials' in g.factory.state.products[0]));
    g.advance(86400);
    equal(g.factory.info(0).stock, 64);
    deepStrictEqual(pieces(g), []);
    shoot(g, 0);
    const next = replay(g);
    equal(next.pendingCount(0), 2);
    shoot(next, 0);
    shoot(next, 0);
    deepStrictEqual(pieces(next).sort(), [1, 1, 2]);
    equal(next.souvenirUnits(0), 4);
    equal(next.pendingCount(0), 0);
    equal(JSON.parse(next.save()).collection.seed, 42);
    shoot(next, 0);
    equal(next.souvenirUnits(0), 6);
});

test('Both old queues and overfull warehouses preserve earned drops when only one cell is free', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const shared of [true, false]) {
        const save = JSON.parse(oldShop(3).save());
        if (shared) {
            save.factory.products[0].materials = [1];
            save.factory.products[0].legacyOverflow = true;
        } else save.collection.waiting = [{ product: 0, level: 1 }];
        const g = new Game(JSON.stringify(save));
        ok(!g.loadFailed);
        const slots = g.board.flatMap((c, i) => c ? [] : [i]);
        for (const i of slots.slice(1)) g.board[i] = { kind: 'goods', product: 0, level: 3 };
        shoot(g, 0);
        equal(g.pendingCount(0), 1);
        ok(g.discard(slots[1]));
        const next = replay(g);
        deepStrictEqual(pieces(next), []);
        shoot(next, 0);
        equal(JSON.parse(next.save()).collection.seed, save.collection.seed);
        equal(next.pendingCount(0), 0);
        deepStrictEqual(pieces(next), [1]);
    }
});

test('Reject incompatible, fabricated or overflowing collection saves', () => {
    const save = JSON.parse(oldShop(3).save());
    const loadFailed = () => new Game(JSON.stringify(save)).loadFailed;
    save.factory.products[0].materials = [1];
    ok(loadFailed());
    save.factory.products[0].materials = [0];
    ok(loadFailed());
    delete save.factory.products[0].materials;
    save.collection.waiting = [{ product: 0, level: 2 }];
    ok(loadFailed());
    save.collection.waiting = Array(65).fill({ product: 0, level: 1 });
    ok(loadFailed());
    save.collection.waiting = [];
    save.board[15] = { kind: 'souvenir', product: 0, level: 5 };
    ok(loadFailed());
    save.factory.souvenirs = [3, 0, 0, 0, 0, 0];
    ok(loadFailed());
});

test('Hold rolls once per shot and plays both flights without double counting goods', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = replay(oldShop(3), 42);
    const reference = new Game(g.save());
    let saved = g.save();
    const sounds: string[] = [];
    let pulses = 0;
    const play = new Play({ save: s => { saved = s; }, sound(s) { sounds.push(s); },
        music() {}, vibrate() { pulses++; } }, saved);
    const paint: Paint = {
        art() {}, box() {}, text() {},
        clip(_x, _y, _w, _h, draw) { draw(paint); },
    };
    play.render(paint);
    play.down(cx(31), cy(31));
    for (let i = 0; i < 4; ++i) {
        play.tick(i ? .08 : .25);
        equal(pulses, i + 1);
        ok(reference.fire(31) >= 0);
        const current = new Game(saved);
        ok(!current.loadFailed);
        deepStrictEqual(current.board, reference.board);
        deepStrictEqual(JSON.parse(saved).collection, JSON.parse(reference.save()).collection);
        equal(current.coins, reference.coins);
        if (!i) {
            const live = play['g'];
            const fired = live.board.filter(c => c?.kind === 'goods' || c?.kind === 'souvenir');
            equal(fired.length, 2);
            for (const item of fired) ok(play['motion'].sample(item!, play['time']));
        }
    }
    play.up(cx(31), cy(31));
    play.tick(.5);
    const loaded = new Game(saved);
    equal(loaded.factory.info(0).stock, 60);
    equal(loaded.coins - g.coins, fireGold[3] * 4);
    equal(sounds.filter(s => s === 'pop').length, 4);
    equal(loaded.souvenirUnits(0), 3);
});

test('Manual merges record stars without bonuses and the set stops rolling when complete', t => {
    t.mock.method(Date, 'now', () => 100000);
    let g = replay(oldShop(3), 0);
    ok(g.buy(0, 'capacity') && g.buy(0, 'capacity'));
    g.advance(86400);
    equal(g.souvenirUnits(0), 0);
    equal(g.collected, 0);
    let highest = 0, shots = 0;
    for (let n = 0; n < 63; n++) {
        while (!g.board.some((c, i) => c?.kind === 'souvenir' &&
            g.board.some((_, j) => g.previewDrag(i, j) === 'merge'))) {
            ok(++shots <= 255);
            shoot(g, 0);
        }
        if (n === 62) {
            equal(g.souvenirUnits(0), 64);
            equal(g.nextDropLevel(0), 0);
            const roll = JSON.parse(g.save()).collection.seed;
            shoot(g, 0);
            equal(JSON.parse(g.save()).collection.seed, roll);
        }
        const coins = g.coins;
        const level = combinePair(g, 0);
        if (level > highest && level >= 5) g = replay(g);
        highest = Math.max(highest, level);
        equal(g.collected, Math.max(0, highest - 4));
        equal(g.coins, coins);
        if (level !== 6) continue;
        const i = g.board.findIndex(c => c?.kind === 'souvenir' && c.level === 6);
        ok(!g.ready(orders[0]) && !g.deliver(orders[0]));
        equal(planOrder(g, orders[0]).rows[0].have, 0);
        equal(g.previewDrag(i, 0), '');
        ok(!g.discard(i));
        const j = g.board.indexOf(null);
        g.board[j] = { kind: 'goods', product: 0, level: 6 };
        equal(g.previewDrag(i, j), 'swap');
        equal(g.previewDrag(j, i), 'swap');
        g.board[j] = null;
    }
    equal(g.nextDropLevel(0), 0);
    for (let i = 0; i < 12; ++i) ok(g.fire(31) >= 0);
    g.advance(86400);
    equal(g.pendingCount(0), 0);
    ok(!g.board.some(c => c?.kind === 'souvenir'));
    g.board[g.board.indexOf(null)] = { kind: 'goods', product: 0, level: 6 };
    const before = g.coins, payout = orders[0].gold + starReward('R', 1);
    equal(choiceReward(g, orders[0]).gold, payout);
    ok(g.deliver(orders[0]));
    equal(g.coins - before, payout);
});

test('souvenir taps stay silent and a double tap merges only the closest matching piece', () => {
    const fixture = oldShop(6, true);
    const pieces = fixture.board;
    for (const cell of [16, 18, 26]) pieces[cell] = { kind: 'souvenir', product: 0, level: 1 };
    pieces[17] = { kind: 'souvenir', product: 1, level: 1 };
    pieces[23] = { kind: 'souvenir', product: 0, level: 3 };
    const sounds: string[] = [];
    let saved = '';
    const play = new Play({ save(s) { saved = s; }, sound(s) { sounds.push(s); }, music() {} }, fixture.save());
    const art = recorder();
    function draw() {
        art.clear();
        play.render(art.p);
        ok(![...art.labels.keys()].some(s => /珍藏|合成与掉落|丢弃/.test(s)));
    }
    function tap(cell: number) {
        play.down(cx(cell), cy(cell));
        play.up(cx(cell), cy(cell));
        play.tick(.08);
        draw();
    }
    draw();
    tap(16);
    play.tick(.5);
    tap(16);
    tap(17);
    tap(17);
    tap(16);
    equal(saved, '');
    deepStrictEqual(sounds, []);
    deepStrictEqual(play.game.board, pieces);
    tap(16);
    deepStrictEqual(sounds, ['merge']);
    const restored = new Game(saved);
    ok(!restored.loadFailed);
    deepStrictEqual(restored.board[16], { kind: 'souvenir', product: 0, level: 2 });
    equal(restored.board[18], null);
    for (const cell of [17, 23, 26]) deepStrictEqual(restored.board[cell], pieces[cell]);
    equal(restored.coins, fixture.coins);
});

test('double tapping through grades five to seven saves the collection without a bonus', () => {
    const fixture = oldShop(6, true);
    for (let i = 16; i < 24; ++i) fixture.board[i] = { kind: 'souvenir', product: 0, level: 4 };
    let saved = '';
    const play = new Play({ save(s) { saved = s; }, sound() {}, music() {} }, fixture.save());
    for (const cell of [16, 18, 20, 22, 16, 20, 16]) {
        for (let n = 0; n < 2; ++n) {
            play.down(cx(cell), cy(cell));
            play.up(cx(cell), cy(cell));
            play.tick(.05);
        }
    }
    const restored = new Game(saved);
    ok(!restored.loadFailed);
    equal(restored.factory.stars(0), 3);
    equal(restored.nextDropLevel(0), 0);
    ok(!restored.board.some(c => c?.kind === 'souvenir'));
});

test('All 18 entries can be made from rank-six drops; all goods merges still pay the base amount', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = replay(oldShop(6, true), 42);
    for (const p of PRODUCTS) {
        for (let i = 0; i < 3; ++i) ok(g.buy(p, 'capacity'));
    }
    g.advance(86400);
    for (const p of PRODUCTS) {
        for (let i = 0; i < 100 && g.souvenirUnits(p) < 64; ++i) shoot(g, p);
        equal(g.souvenirUnits(p), 64);
        for (let i = 0; i < 7; ++i) combinePair(g, p);
    }
    const saved = replay(g);
    equal(saved.collected, 18);
    for (const level of [7, 8, 9, 10, 11]) {
        const before = saved.coins;
        saved.board[0] = saved.board[1] = { kind: 'goods', product: 0, level };
        equal(saved.drag(0, 1), 'merge');
        equal(saved.coins - before, mergeGold[level + 1]);
    }
});

test('celebration machines never skip a manual discovery or corrupt an unfinished album', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = oldShop(6, true);
    g.done = orders.filter(o => o.stage < 6).map(o => o.id);
    ok(g.buy(0, 'rank'));
    equal(g.factory.info(0).rank, 7);
    g.advance(86400);
    const restored = replay(g, 42);
    equal(restored.factory.stars(0), 0);
    equal(restored.factory.info(0).dropLevel, 4);
    shoot(restored, 0);
    shoot(restored, 0);
    equal(combinePair(restored, 0), 5);
    equal(replay(restored).factory.stars(0), 1);
});
