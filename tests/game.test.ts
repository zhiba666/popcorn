import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Play } from '../assets/scripts/Play';
import { Game, orders } from '../assets/scripts/Game';
import { construction, newSkills, startingCoins, workerPrices } from '../assets/scripts/farm/FarmGrowth';
import { linePrices } from '../assets/scripts/farm/FarmLine';
import { PRODUCTS } from '../assets/scripts/workshop/Factory';
import { customerCodes } from '../assets/scripts/Config';
import { quickPartner } from '../assets/scripts/orders/OrderPlan';
import type { Product } from '../assets/scripts/workshop/Factory';

function source(g: Game, product: Product): number {
    return g.board.findIndex(c => c?.kind === 'source' && c.product === product);
}

// Use actual production, inventory and board operations. Only idle time is skipped.
function make(g: Game, product: Product, level: number): number {
    const info = g.factory.info(product);
    ok(info.open && level >= info.rank);
    if (level === info.rank) {
        // Wait for real harvest, transport and manufacturing when a line runs out.
        for (let i = 0; !g.factory.info(product).stock; ++i) {
            ok(i < 40, 'No replenishment on line ' + product);
            if (g.factory.info(product).rank >= 6 && g.supplies[0] > 64 && g.supplies[product + 1] > 64)
                g.factory.advance(1800);
            else g.advanceTime(120);
        }
        const i = g.fire(source(g, product));
        ok(i >= 0);
        return i;
    }
    const left = make(g, product, level - 1);
    const right = make(g, product, level - 1);
    equal(g.drag(left, right), 'merge');
    return right;
}

function unsealToSix(g: Game, product: Product): void {
    const [one, two, three, otherThree, five] = [
        [15, 22, 29, 36, 14], [9, 10, 3, 8, 7], [19, 12, 11, 4, 13],
        [26, 33, 40, 47, 27], [53, 52, 54, 59, 55], [43, 50, 51, 58, 49],
    ][product];
    const pair = make(g, product, 2);
    equal(g.drag(make(g, product, 1), one), 'unseal');
    equal(g.drag(one, two), 'unseal');
    equal(g.drag(two, three), 'unseal');
    equal(g.drag(make(g, product, 2), pair), 'merge');
    equal(g.drag(pair, otherThree), 'unseal');
    equal(g.drag(otherThree, three), 'merge');
    equal(g.drag(three, five), 'unseal');
    equal(g.count(product, 6), 1);
}

function unsealHigh(g: Game, product: Product): void {
    const [a, b, c] = [
        [0, 1, 2], [5, 6, 20], [34, 41, 48], [60, 61, 62], [42, 57, 56], [21, 28, 35],
    ][product];
    equal(g.drag(make(g, product, 6), a), 'unseal');
    equal(g.drag(make(g, product, 6), b), 'unseal');
    equal(g.drag(b, c), 'unseal');
}

function complete(g: Game, id: string): number {
    const order = g.current().find(o => o.id === id);
    ok(order, 'Available: ' + id);
    for (const n of order.needs) {
        const missing = n.count - g.count(n.product, n.level);
        for (let i = 0; i < missing; i++) make(g, n.product as Product, n.level);
    }
    const before = g.coins;
    ok(g.deliver(order));
    equal(g.deliver(order), false);
    return g.coins - before;
}

test('a fresh shop accepts any available customer and allows immediate board operations', () => {
    const g = new Game();
    deepStrictEqual(g.current().map(o => o.id), ['R1', 'B1', 'D1']);
    ok(g.unlocked(0, 'speed') && g.unlocked(0, 'rank') && g.unlocked(0, 'pack'));
    equal(g.upgradeBlock(1, 'repair')?.code, 'cash');
    equal(g.cash, 0);
    equal(g.coins, 430);
    ok(g.supplies.every(n => n === 0));
    ok(g.farm.fields.every((field, i) => field.open === (i === 0) && !field.line.mill && !field.workers.length));
    equal(g.factory.totalStock, 8);
    equal(g.drag(31, 23), 'move');
    equal(g.drag(g.fire(23), 15), 'unseal');
    ok(g.discard(15));
    for (let i = 0; i < 5; ++i) ok(g.fire(23) >= 0);
    equal(g.count(0, 1), 5);
    const saved = JSON.parse(g.save());
    equal(saved.v, 9);
    ok(!('guide' in saved) && !('freePlay' in saved.factory));
    const other = new Game();
    unsealToSix(other, 0);
    equal(complete(other, 'R1'), 500);
    ok(!other.buy(1, 'repair'));
    other.cash = 1000;
    ok(other.buy(1, 'repair'));
    deepStrictEqual(other.current().map(o => o.id), ['R2', 'B1', 'D1', 'F1', 'L1', 'A1']);
    equal(other.factory.info(0).rank, 1);
});

// Spend real order earnings on a full line. Later fields may require
// extra commissions from the board's independent processing table.
function staff(g: Game, area: number) {
    const cost = construction.unlock[area] + construction.mill + construction.packer +
        construction.worker[0] + construction.belt + linePrices.priceLevel[0] +
        workerPrices.reach[0] + workerPrices.reach[1];
    while (g.coins < cost) {
        ok(g.acceptProcessing());
        while (g.processingProgress < 15) {
            const to = g.processing.cells.findIndex((_, i) => g.processingPartner(i) >= 0);
            equal(g.dragProcessing(g.processingPartner(to), to), 'merge');
        }
        ok(g.deliverProcessing());
    }
    const before = g.coins;
    for (const action of ['unlock', 'mill', 'packer', 'worker', 'belt']) {
        const field = g.farm.fields[area];
        if (action === 'unlock' && field.open) continue;
        const station = field.stations.find(s => s.action === action)!;
        Object.assign(g.farm.player, { x: station.x, y: station.y });
        ok(g.farm.purchase(station), area + ' ' + action);
        if (action === 'mill') ok(g.farm.upgrade(station, 'priceLevel'));
        if (action === 'worker') {
            ok(g.farm.upgrade(station, 'reach'));
            ok(g.farm.upgrade(station, 'reach'));
        }
    }
    equal(before - g.coins, cost);
}

function earn(g: Game, cost: number) {
    for (let n = 0; g.cash < cost; n++) {
        ok(n < 100, 'Insufficient farm revenue ' + g.cash + ' for ' + cost);
        g.advanceTime(cost > 100_000 ? 28800 : 1800);
    }
}

function opening(onReward = (_amount: number) => {}) {
    const g = new Game();
    unsealToSix(g, 0);
    onReward(complete(g, 'R1'));
    staff(g, 0);
    earn(g, 8000);
    ok(g.buy(1, 'repair'));
    unsealToSix(g, 1);
    onReward(complete(g, 'B1'));
    staff(g, 1);
    ok(g.buy(0, 'rank'));
    onReward(complete(g, 'R2'));
    staff(g, 2);
    ok(g.buy(1, 'speed'));
    ok(g.buy(0, 'speed'));
    ok(g.buy(0, 'pack'));
    return new Game(g.save());
}

test('three real deliveries across two lines pay only coins and progress the corresponding customers', () => {
    let gold = 0;
    const g = opening(amount => gold += amount);
    deepStrictEqual(g.current().map(o => o.id), ['R3', 'B2', 'D1', 'F1', 'L1', 'A1']);
    equal(gold, 2000);
    equal(g.done.length, 3);
});

test('two upgraded lines settle at five original and six caramel per minute', () => {
    const f = opening().factory;
    f.deliverSupplies([1000,1000,1000,0,0,0,0]);
    equal(f.rate(0, 'feed'), 24);
    equal(f.rate(0, 'pack'), 15);
    for (const p of [0, 1] as const) {
        equal(f.rate(p, 'speed'), 10);
        equal(f.rate(p, 'merge'), 6);
    }
    // Keep both lines running until throughput stabilizes.
    for (let minute = 0; minute < 20; ++minute) {
        for (const p of [0, 1] as const) while (f.take(p)) {}
        f.advance(60);
    }
    for (const p of [0, 1] as const) while (f.take(p)) {}
    f.advance(300);
    deepStrictEqual([f.info(0).stock, f.info(1).stock], [25, 30]);
});

test('exact grades are reserved first, and substitutes must match the current dispenser grade', () => {
    const g = new Game();
    g.cash = 200_000;
    g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
    while (g.factory.info(0).rank < 7) ok(g.buy(0, 'rank'));
    const pair = [6, 7].map(level => ({ product: 0, level, count: 1 }));
    g.board[16] = { kind: 'goods', product: 0, level: 7 };
    g.board[17] = { kind: 'goods', product: 0, level: 8 };
    deepStrictEqual(g.allocations(pair), [[], [16]]);
    g.board[18] = { ...g.board[16] };
    deepStrictEqual(g.allocations(pair), [[18], [16]]);
    g.board[23] = { kind: 'goods', product: 0, level: 6 };
    const restored = new Game(g.save());
    equal(restored.loadFailed, false);
    deepStrictEqual(restored.allocations(pair), [[23], [16]]);
    const [order] = restored.current();
    equal(order.needs[0].level, 6);
    restored.board[23] = null;
    ok(restored.deliver(order));
    equal(restored.count(0, 7), 1);
    equal(restored.count(0, 8), 1);
    equal(restored.coins, startingCoins + 500);
});

test('a delivery on a full board frees the item slot and cannot pay again on reload', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = new Game();
    unsealToSix(g, 0);
    g.factory.deliverSupplies([100, 100, 0, 0, 0, 0, 0]);
    while (g.board.includes(null)) make(g, 0, 1);
    const n = g.count(0, 1), coins = g.coins;
    const [order] = g.current();
    equal(g.board[14]?.level, 6);
    ok(g.deliver(order));
    equal(g.coins - coins, 500);
    equal(g.count(0, 1), n);
    equal(g.board[14], null);
    const restored = new Game(g.save());
    ok(!restored.loadFailed && !restored.deliver(order));
    equal(restored.count(0, 5), 0);
    equal(restored.coins, g.coins);
    deepStrictEqual(restored.factory.state, g.factory.state);
});

test('a real leftover remains discardable after promotion even if the board never filled', () => {
    const g = new Game();
    unsealToSix(g, 0);
    complete(g, 'R1');
    staff(g, 0);
    earn(g, 1000);
    const orphan = make(g, 0, 1);
    ok(g.board.includes(null));
    ok(g.buy(0, 'rank'));
    const restored = new Game(g.save());
    ok(restored.discard(orphan));
    equal(restored.count(0, 1), 0);
    equal(restored.count(0, 5), 0);
});

test('a promotion cannot spend order rewards or charge an unaffordable upgrade', () => {
    const g = opening(), price = g.quote(0, 'rank').cost;
    const { coins } = g;
    g.cash = price - 1;
    equal(g.upgradeBlock(0, 'rank')?.code, 'cash');
    ok(!g.buy(0, 'rank'));
    equal(g.cash, price - 1);
    g.cash++;
    ok(g.buy(0, 'rank'));
    equal(g.cash, 0);
    equal(g.coins, coins);
});

test('open product lines expose all motors and warehouse upgrades', () => {
    const g = opening();
    complete(g, 'R3');
    earn(g, 1200);
    const initial = g.cash;
    for (const p of [0, 1] as const) {
        for (const k of ['capacity', 'speed', 'merge', 'feed', 'pack'] as const) ok(g.unlocked(p, k));
        ok(!g.unlocked(2, 'capacity'));
    }
    ok(g.buy(0, 'merge'));
    equal(g.cash, initial - 1200);
    const restored = new Game(g.save());
    equal(restored.factory.info(0).mergeSpeed, 1);
    equal(restored.factory.info(1).mergeSpeed, 0);
    equal(restored.factory.info(0).rank, 2);
    equal(restored.factory.info(0).speed, 1);
});

test('all later products can improve their merger and warehouse independently', () => {
    const g = opening();
    g.cash = 2_000_000;
    for (const p of PRODUCTS.slice(2)) {
        ok(!g.unlocked(p, 'merge') && !g.unlocked(p, 'capacity'));
        ok(g.buy(p, 'repair'));
        equal(g.factory.info(p).stock, 8);
        ok(g.buy(p, 'merge') && g.buy(p, 'capacity'));
        equal(g.factory.info(p).capacity, 128);
        equal(g.factory.info(p).mergeSpeed, 1);
        equal(g.factory.info(0).capacity, 64);
        equal(g.factory.info(0).mergeSpeed, 0);
        ok(!new Game(g.save()).loadFailed);
    }
});

test('7 × 9 initial layout, revealed edge, no movement or collection of seals', () => {
    const g = new Game();
    equal(g.board.length, 63);
    equal(g.board.filter(c => !c).length, 12);
    equal(g.board.filter((c, i) => c?.kind === 'seal' && g.visible(i)).length, 16);
    for (let p = 0; p < 6; p++) {
        const levels = g.board.filter(c => c?.kind === 'seal' && c.product === p).map(c => c!.level);
        deepStrictEqual(levels.sort(), [1, 2, 3, 3, 5, 6, 6, 7]);
    }
    equal(source(g, 0), 31);
    equal(g.visible(14), false);
    equal(g.discard(15), false);
    equal(g.discard(31), false);
    equal(g.drag(15, 16), '');
    const one = g.fire(31);
    equal(g.drag(one, 14), '');
    equal(g.drag(one, 22), '');
    equal(g.drag(one, 9), '');
    equal(g.drag(one, 15), 'unseal');
    ok(g.visible(14));
    equal(g.coins, startingCoins);
    equal(g.drag(31, one), 'move');
    equal(g.drag(one, 15), 'swap');
    equal(g.coins, startingCoins);
    equal(source(g, 0), 15);
});

test('hover previews never move items or award coins, and agree with release', () => {
    const g = new Game();
    const first = g.fire(31), second = g.fire(31);
    const check = (from: number, to: number, expected: string) => {
        const before = JSON.stringify(g);
        equal(g.previewDrag(from, to), expected);
        equal(JSON.stringify(g), before);
        equal(g.drag(from, to), expected);
        if (!expected) equal(JSON.stringify(g), before);
    };
    check(first, -1, '');
    check(first, first, '');
    check(first, 22, ''); // revealed but requires level 2
    check(first, 9, '');  // different product
    check(31, 15, '');
    check(first, 16, 'move');
    check(16, 31, 'swap');
    check(31, second, 'merge');
    check(second, 22, 'unseal');
    equal(g.coins, startingCoins);
    equal(g.board[22]?.level, 3);
    equal(source(g, 0), 16);
});

test('stock and board limits never charge for failed shots, full board allows unseal', () => {
    const g = new Game();
    for (let i = 0; i < 8; i++) ok(g.fire(31) >= 0);
    equal(g.fire(31), -1);
    equal(g.coins, startingCoins);
    g.advance(180);
    equal(g.factory.totalStock, 0);
    g.factory.deliverSupplies([10, 10, 0, 0, 0, 0, 0]);
    g.advance(180);
    for (let i = 0; i < 4; i++) ok(g.fire(31) >= 0);
    const stock = g.factory.info(0).stock;
    ok(stock > 0);
    equal(g.fire(31), -1);
    equal(g.factory.info(0).stock, stock);
    equal(g.coins, startingCoins);
    equal(g.drag(16, 15), 'unseal');
    ok(g.discard(15));
    equal(g.coins, startingCoins);
    equal(g.factory.info(0).stock, stock);
});

test('a new game clears every seal, earns six rank-six machines and serves all 180 orders', t => {
    t.mock.method(Date, 'now', () => 100000);
    let fixedGold = 0;
    let g = opening(reward => fixedGold += reward);
    const serve = (id: string) => { fixedGold += complete(g, id); };
    const resume = () => {
        const restored = new Game(g.save());
        equal(restored.loadFailed, false);
        deepStrictEqual(restored.factory.state, g.factory.state);
        deepStrictEqual(restored.board, g.board);
        deepStrictEqual(restored.done, g.done);
        equal(restored.coins, g.coins);
        equal(restored.cash, g.cash);
        g = restored;
    };
    for (const p of PRODUCTS.slice(1)) {
        if (p >= 2) {
            equal(g.nextProduct, p);
            staff(g, p + 1);
            earn(g, g.quote(p, 'repair').cost + 25000);
            ok(g.buy(p, 'repair'));
            equal(g.factory.info(p).stock, 8);
            resume();
            unsealToSix(g, p);
        }
        unsealHigh(g, PRODUCTS[p - 1]);
        if (p === 5) unsealHigh(g, p);
        if (p === 2) serve('D1');
        const available = g.current();
        equal(available.length, 3 * (p + 1));
        ok(available.every(o => o.stage <= p));
        earn(g, 15000);
        ok(g.buy(p, 'rank'));
        if (p >= 2) {
            for (const id of PRODUCTS.slice(0, p + 1)) {
                if (g.factory.info(id).rank !== 2) continue;

                ok(g.buy(id, 'rank'));
            }
        }
        resume();
    }
    equal(g.board.filter(c => c?.kind === 'seal').length, 0);
    equal(g.regularDone, 4);
    equal(g.current().length, 18);
    earn(g, 800000);
    for(let grade=3;grade<=5;grade++)for(const p of PRODUCTS)ok(g.buy(p,'rank'));
    for (const p of PRODUCTS) {
        equal(g.factory.info(p).rank, 6);
        equal(g.board[source(g, p)]?.level, 6);
    }
    // All six factories have real raw inventory accumulated while earning the upgrade fees.
    // Settle just the workshop for the long production waits now that the farm is well stocked.
    for (const code of customerCodes) {
        for (const order of orders.filter(o => o.id[0] === code && !g.done.includes(o.id))) {
            serve(order.id);
            equal(g.regularDone, g.done.length);
        }
        ok(g.current().every(o => o.id[0] !== code));
        resume();
    }
    equal(g.done.length, 180);
    ok(g.farm.fields.every(field=>field.open && field.gathered>0));
    equal(fixedGold, orders.reduce((sum, order) => sum + order.gold, 0));
    deepStrictEqual(g.current(), []);
    equal(g.factory.state.pack, 1);
    for (const p of PRODUCTS) {
        const cash = g.cash;
        ok(g.buy(p, 'rank'));
        equal(g.cash, cash - 64000);
        equal(g.factory.info(p).rank, 7);
        resume();
    }
    make(g, 5, 7);
});

test('old level-ten goods merge to eleven and twelve, preserving coins and grades on reload', () => {
    const old = new Game();
    old.coins = 1234;
    for (const i of [16, 17, 18, 23]) old.board[i] = { kind: 'goods', product: 0, level: 10 };
    const g = new Game(old.save());
    ok(!g.loadFailed);
    equal(g.drag(16, 17), 'merge');
    equal(g.coins, old.coins);
    equal(g.drag(18, 23), 'merge');
    const pair = new Game(g.save());
    ok(!pair.loadFailed);
    equal(pair.count(0, 11), 2);
    equal(pair.drag(17, 23), 'merge');
    const result = new Game(pair.save());
    ok(!result.loadFailed);
    equal(result.count(0, 12), 1);
    equal(result.coins, old.coins);
    const bad = JSON.parse(result.save());
    bad.board[23].level = 13;
    ok(new Game(JSON.stringify(bad)).loadFailed);
});

test('goods stop at the maximum grade', () => {
    const g = new Game();
    g.board[16] = { kind: 'goods', product: 0, level: 12 };
    g.board[17] = { ...g.board[16] };
    equal(quickPartner(g, 16), -1);
    equal(g.drag(16, 17), '');
    equal(g.count(0, 12), 2);
    equal(g.coins, startingCoins);
});

test('offline items finish once, stop when full, and never reward coins', () => {
    const g = new Game();
    g.factory.deliverSupplies([100, 100, 0, 0, 0, 0, 0]);
    g.sound = false;
    g.music = false;
    g.advance(g.factory.nextArrival(0)! - 1);
    const data = JSON.parse(g.save());
    data.at -= 2000;
    const resume = new Game(JSON.stringify(data));
    equal(resume.offline, 1);
    equal(resume.factory.info(0).stock, 9);
    equal(resume.sound || resume.music, false);
    data.at -= 86_400_000;
    const full = new Game(JSON.stringify(data));
    equal(full.offline, 56);
    equal(full.factory.info(0).stock, 64);
    equal(full.coins, startingCoins);
    equal(new Game(full.save()).offline, 0);
    data.at = Date.now() + 60_000;
    equal(new Game(JSON.stringify(data)).offline, 0);
    data.board[31] = null;
    ok(new Game(JSON.stringify(data)).loadFailed);
    ok(new Game('{').loadFailed);
});

test('interrupting multi-frame recovery never saves partial work or pays deliveries twice', t => {
    let now = 100000;
    t.mock.method(Date, 'now', () => now);
    const g = Game.preset('middle');
    g.supplies.fill(0);
    for (const p of PRODUCTS) while (g.factory.take(p)) { /* start without finished goods */ }
    const raw = g.save();
    now += 600000;
    const written: string[] = [];
    const play = new Play({ music() {}, sound() {}, save(data) { written.push(data); } }, raw, undefined, true);
    ok(play.restoring);
    play.continueRestore(0);
    ok(play.restoring);
    play.persist();
    play.hide();
    equal(written.length, 0);
    now += 120000;
    play.show();
    let steps = 0;
    while (play.restoring) {
        ok(++steps < 1000);
        play.continueRestore(0);
    }
    ok(steps > 1);
    const expected = new Game(raw);
    deepStrictEqual(JSON.parse(play.game.save()), JSON.parse(expected.save()));
    ok(play.game.cash > g.cash && play.game.factory.totalStock > 0);
    play.persist();
    equal(written.length, 1);
    equal(new Game(written[0]).offline, 0);
});

test('offline workshop-only production also yields between batches with no workers or shipments', t => {
    let now = 100000;
    t.mock.method(Date, 'now', () => now);
    const g = Game.preset('complete');
    for (const f of g.farm.fields) {
        f.workers.length = 0;
        f.training = newSkills();
    }
    for (const p of PRODUCTS) while (g.factory.take(p)) { /* leave all storage available */ }
    g.supplies.fill(1000000);
    const raw = g.save();
    now += 8 * 3600000;
    const play = new Play({ music() {}, sound() {}, save() {} }, raw, undefined, true);
    ok(play.restoring);
    play.continueRestore(0);
    ok(play.restoring);
    ok(play.game.farm.clock > 0 && play.game.farm.clock < 60);
    while (play.restoring) play.continueRestore(0);
    g.factory.advance(28800);
    deepStrictEqual(play.game.supplies, g.supplies);
    for (const p of PRODUCTS) {
        const info = play.game.factory.info(p);
        equal(info.stock, g.factory.info(p).stock);
        equal(info.stock, info.capacity);
    }
    equal(play.game.farm.clock, 28800);
    ok(!new Game(play.game.save()).loadFailed);
});
