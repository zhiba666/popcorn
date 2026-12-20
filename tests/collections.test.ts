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

test('Pickup unlocks bonuses at grade three, spends one good per shot and keeps guarantees on reload', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = oldShop();
    ok(!g.canCollect && !g.buy(0, 'chance'));
    shoot(g, 0);
    equal(g.souvenirUnits(0), 0);
    ok(g.buy(0, 'rank') && g.canCollect);
    ok(!g.unlocked(1, 'chance'));
    g.coins = 3499;
    ok(!g.buy(0, 'chance'));
    equal(g.factory.info(0).chance, 30);
    g.coins++;
    ok(g.buy(0, 'chance'));
    equal(g.coins, 0);
    equal(g.guaranteedDrops(0), 2);
    const stock = g.factory.info(0).stock, empty = g.board.filter(c => !c).length;
    const goods = g.fire(31);
    equal(g.board[goods]?.kind, 'goods');
    deepStrictEqual(pieces(g), [1]);
    equal(g.board.filter(c => !c).length, empty - 2);
    equal(g.factory.info(0).stock, stock - 1);
    equal(g.coins, fireGold[3]);
    equal(g.guaranteedDrops(0), 1);
    const next = replay(g);
    equal(next.factory.info(0).chance, 45);
    shoot(next, 0);
    equal(next.guaranteedDrops(0), 0);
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
    ok(reward.deliver(orders[0]));
    equal(reward.lastProductionReward?.seconds, 60);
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
    equal(offline.guaranteedDrops(0), 2);
});

test('One slot gives goods only, full board and empty stock consume neither guarantees nor rolls', t => {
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
    equal(g.guaranteedDrops(0), 2);
    equal(g.souvenirUnits(0), 0);
    ok(g.discard(slots[0]) && g.discard(slots[1]));
    equal(g.souvenirUnits(0), 0);
    while (g.factory.info(0).stock > 1) ok(g.factory.take(0));
    const cell = g.fire(31);
    ok(cell >= 0 && !g.board.includes(null));
    equal(g.factory.totalStock, 0);
    equal(g.guaranteedDrops(0), 1);
    deepStrictEqual(pieces(g), [1]);
    ok(g.discard(cell) && g.discard(slots[2]));
    equal(g.fire(31), -1);
    equal(g.guaranteedDrops(0), 1);
    g.advance(86400);
    equal(g.factory.totalStock, 64);
    shoot(g, 0);
    equal(g.guaranteedDrops(0), 0);
    equal(g.board.filter(c => !c).length, 1);
    shoot(g, 0);
    equal(JSON.parse(g.save()).collection.seed, 42);
    equal(combinePair(g, 0), 2);
    shoot(g, 0);
    equal(JSON.parse(g.save()).collection.seed, 1083814273);
    equal(g.souvenirUnits(0), 3);
});

test('Rolled bonuses follow the selected dispenser and paid probability, independently of refills', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = oldShop(3, true);
    shoot(g, 1);
    deepStrictEqual(pieces(g, 1), [1]);
    equal(g.guaranteedDrops(0), 2);
    equal(g.guaranteedDrops(1), 1);
    shoot(g, 0);
    shoot(g, 0);
    const low = replay(g, 400), high = replay(g, 400); // First roll is about 39%.
    ok(high.buy(0, 'chance'));
    shoot(low, 0);
    shoot(high, 0);
    equal(low.souvenirUnits(0), 2);
    equal(high.souvenirUnits(0), 3);
    equal(high.souvenirUnits(1), 1);
    equal(high.factory.info(0).stock, low.factory.info(0).stock);
    deepStrictEqual(JSON.parse(high.save()).collection, JSON.parse(low.save()).collection);
});

test('Promotion never gives a free piece and future shots complete unmatched lower tiers', t => {
    t.mock.method(Date, 'now', () => 100000);
    let g = oldShop(3);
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
    const data = JSON.parse(oldShop(4).save());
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
    equal(next.guaranteedDrops(0), 2);
    shoot(next, 0);
    equal(next.souvenirUnits(0), 6);
    equal(next.guaranteedDrops(0), 1);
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
        equal(next.guaranteedDrops(0), 2);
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
    const play = new Play({ save: s => { saved = s; }, sound(s) { sounds.push(s); }, music() {} }, saved);
    const paint: Paint = {
        art() {}, box() {}, text() {},
        clip(_x, _y, _w, _h, draw) { draw(paint); },
    };
    play.render(paint);
    play.down(cx(31), cy(31));
    for (let i = 0; i < 4; ++i) {
        play.tick(i ? .17 : .37);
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
    equal(loaded.souvenirUnits(0), 4);
});

test('Only manual merges unlock rewards and the finite set stops rolling when complete', t => {
    t.mock.method(Date, 'now', () => 100000);
    let g = replay(oldShop(3), 0);
    ok(g.buy(0, 'chance') && g.buy(0, 'capacity') && g.buy(0, 'capacity'));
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
            equal(g.blocked(0, 'chance'), '材料已备齐');
            ok(!g.buy(0, 'chance'));
            const roll = JSON.parse(g.save()).collection.seed;
            shoot(g, 0);
            equal(JSON.parse(g.save()).collection.seed, roll);
        }
        const coins = g.coins;
        const level = combinePair(g, 0);
        if (level > highest && level >= 5) g = replay(g);
        highest = Math.max(highest, level);
        equal(g.collected, Math.max(0, highest - 4));
        equal(g.factory.bonus(0), [0, 5, 10, 20][g.collected]);
        equal(g.coins, coins);
        if (level !== 6) continue;
        const i = g.board.findIndex(c => c?.kind === 'souvenir' && c.level === 6);
        ok(!g.hasCreated(0, 6) && !g.ready(orders[0]) && !g.deliver(orders[0]));
        equal(planOrder(g, orders[0]).rows[0].have, 0);
        equal(g.previewDrag(i, 0), '');
        ok(!g.discard(i));
        const j = g.board.indexOf(null);
        g.board[j] = { kind: 'goods', product: 0, level: 6 };
        equal(g.previewDrag(i, j), 'swap');
        equal(g.previewDrag(j, i), 'swap');
        g.board[j] = null;
    }
    equal(g.blocked(0, 'chance'), '已集齐');
    for (let i = 0; i < 12; ++i) ok(g.fire(31) >= 0);
    g.advance(86400);
    equal(g.pendingCount(0), 0);
    ok(!g.board.some(c => c?.kind === 'souvenir'));
    g.board[g.board.indexOf(null)] = { kind: 'goods', product: 0, level: 6 };
    const before = g.coins, payout = Math.round(orders[0].gold * 1.2) + starReward('R', 1);
    equal(choiceReward(g, orders[0]).gold, payout);
    ok(g.deliver(orders[0]));
    equal(g.coins - before, payout);
});

test('Album purchase, board inspection, first and last discovery use live touch controls', t => {
    t.mock.method(Date, 'now', () => 100000);
    const fixture = oldShop(6);
    const slots = fixture.board.flatMap((c, i) => c ? [] : [i]);
    const initial = fixture.coins;
    let save = fixture.save();
    const play = new Play({ save: s => { save = s; }, sound() {}, music() {} }, save);
    const labels = new Map<string, [number, number]>();
    const paint: Paint = {
        art() {}, box() {}, text(s, x, y) { labels.set(s, [x, y]); },
        clip(_x, _y, _w, _h, draw) { draw(paint); },
    };
    function draw() {
        labels.clear();
        play.tick(.3);
        play.render(paint);
    }
    function tap(label: string) {
        const xy = labels.get(label);
        ok(xy, label);
        play.down(...xy);
        play.up(...xy);
        draw();
    }
    draw();
    tap('珍藏');
    tap('老街合影册');
    tap('30% → 45%');
    ok(labels.has('45% → 65%'));
    equal(new Game(save).coins, initial - 3500);
    tap('×');
    // One pair of fourth-level parts plus the two earlier discoveries.
    const data = JSON.parse(save);
    data.factory.souvenirs = [2, 0, 0, 0, 0, 0];
    for (const [index, level] of [4, 4, 5, 6].entries())
        data.board[slots[index]] = { kind: 'souvenir', product: 0, level };
    const late = new Play({ save: s => { save = s; }, sound() {}, music() {} }, JSON.stringify(data));
    const cell = (id: number): [number, number] => [cx(slots[id]), cy(slots[id])];
    late.render(paint);
    late.down(...cell(0));
    late.up(...cell(0));
    late.render(paint);
    ok(labels.has('4级 · 装订中的相册') && labels.has('合成与掉落'));
    const more = labels.get('合成与掉落')!;
    late.down(...more); late.up(...more);
    labels.clear(); late.render(paint);
    ok(labels.has('暂停产出'));
    const close = labels.get('×')!;
    late.down(...close); late.up(...close);
    for (let i = 0; i < 3; ++i) {
        late.render(paint);
        late.down(...cell(i));
        late.move(...cell(i + 1));
        late.up(...cell(i + 1));
        late.tick(.3);
    }
    labels.clear();
    late.render(paint);
    ok(labels.has('全套集齐'));
    ok(labels.has('订单基础金币 +20%'));
    // A discovery uses the lower hint line, so tapping a customer is always safe.
    ok(labels.get('全套集齐')![1] > 1150);
    late.down(96, 143);
    late.up(96, 143);
    labels.clear();
    late.render(paint);
    ok(labels.has('东街第一站'));
    const reloaded = new Game(save);
    equal(reloaded.factory.bonus(0), 20);
    equal(reloaded.factory.info(0).chance, 45);
    ok(!reloaded.board.some(c => c?.kind === 'souvenir'));
});

test('All 18 entries can be made from rank-six drops; each merge reward uses only its own bracket', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = replay(oldShop(6, true), 42);
    for (const p of PRODUCTS) {
        ok(g.buy(p, 'chance'));
        for (let i = 0; i < 3; ++i) ok(g.buy(p, 'capacity'));
    }
    g.advance(86400);
    for (const p of PRODUCTS) {
        for (let i = 0; i < 100 && g.souvenirUnits(p) < 64; ++i) shoot(g, p);
        equal(g.souvenirUnits(p), 64);
        for (let i = 0; i < 7; ++i) combinePair(g, p);
        equal(g.mergeReward(8), mergeGold[8] * (p >= 2 ? 1.2 : 1));
        equal(g.mergeReward(9), mergeGold[9] * (p >= 5 ? 1.2 : 1));
    }
    const saved = replay(g);
    equal(saved.collected, 18);
    for (const level of [7, 8, 9, 10, 11]) {
        const before = saved.coins;
        saved.board[0] = saved.board[1] = { kind: 'goods', product: 0, level };
        equal(saved.drag(0, 1), 'merge');
        equal(saved.coins - before, Math.round(mergeGold[level + 1] * 1.2));
    }
});

test('celebration machines never skip a manual discovery or corrupt an unfinished album', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = oldShop(6, true);
    g.done = orders.filter(o => o.stage < 6).map(o => o.id);
    ok(g.buy(0, 'rank'));
    equal(g.factory.info(0).rank, 7);
    g.advance(86400);
    const restored = replay(g);
    equal(restored.factory.stars(0), 0);
    equal(restored.factory.info(0).dropLevel, 4);
    shoot(restored, 0);
    shoot(restored, 0);
    equal(combinePair(restored, 0), 5);
    equal(replay(restored).factory.stars(0), 1);
});
