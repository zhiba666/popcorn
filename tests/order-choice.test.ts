import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../assets/scripts/Game';
import type { Product } from '../assets/scripts/workshop/Factory';
import { arrivals, orderWave, orders, thresholdsFor } from '../assets/scripts/Config';
import { machineGoal } from '../assets/scripts/orders/OrderChoice';
import { planOrder } from '../assets/scripts/orders/OrderPlan';

function twoLines() {
    const g = new Game();
    g.done = ['R1', 'B1', 'R2', 'F1', 'B2'];
    g.cash = 1498;
    ok(g.buy(1, 'repair'));
    return g;
}

test('order payment is independent of stars and cannot cover a workshop purchase', () => {
    const g = twoLines();
    deepStrictEqual(g.current().map(o => [o.id, o.gold, o.amount]), [
        ['R3', 1800, 4], ['B3', 2700, 4], ['D1', 1800, 4], ['F2', 1800, 4], ['L1', 900, 4],
    ]);
    g.coins = 12500;
    deepStrictEqual(machineGoal(g), { product: 2, cost: 12000, missingCash: 11502, needsSpace: false });
    ok(!g.buy(2, 'repair'));
    g.done.push('R3', 'R4', 'F2', 'F3');
    equal(machineGoal(g)?.cost, 12000);
    equal(machineGoal(g)?.missingCash, 11502);
    g.cash = 12000;
    ok(g.buy(2, 'repair'));
    equal(g.cash, 0);
    equal(g.coins, 12500);
});

test('all five lines require their previous line, cash and one empty tile, even before the first order', () => {
    const g = new Game();
    const prices = [0, 1000, 12000, 42000, 105000, 220000];
    g.cash = prices[5];
    equal(g.upgradeBlock(2, 'repair')?.code, 'previousLine');
    ok(!g.buy(2, 'repair'));
    for (const p of [1, 2, 3, 4, 5] as const) {
        const cost = prices[p];
        g.cash = cost - 1;
        equal(g.quote(p, 'repair').cost, cost);
        equal(machineGoal(g)?.missingCash, 1);
        ok(!g.buy(p, 'repair'));
        g.cash = cost;
        const board = g.board;
        g.board = board.map(c => c ?? { kind: 'goods', product: 0, level: 6 });
        equal(machineGoal(g)?.needsSpace, true);
        equal(g.upgradeBlock(p, 'repair')?.code, 'boardFull');
        ok(!g.buy(p, 'repair'));
        equal(g.cash, cost);
        g.board = board;
        const slots = g.board.filter(c => !c).length;
        ok(g.buy(p, 'repair'));
        equal(g.cash, 0);
        equal(g.factory.info(p).stock, 8);
        equal(g.board.filter(c => !c).length, slots - 1);
        equal(g.board.filter(c => c?.kind === 'source' && c.product === p).length, 1);
        ok(!g.buy(p, 'repair'));
        const saved = new Game(g.save());
        equal(saved.loadFailed, false);
        deepStrictEqual(saved.done, []);
        deepStrictEqual(saved.board, g.board);
        deepStrictEqual(saved.current(), g.current());
    }
    equal(machineGoal(g), undefined);
});

function through(stage: number) {
    const g = twoLines();
    while (g.nextProduct !== undefined && g.nextProduct <= stage) {
        const p = g.nextProduct;
        g.done = orders.filter(o => o.stage < p).map(o => o.id);
        g.cash = g.quote(p, 'repair').cost;
        ok(g.buy(p, 'repair'));
    }
    return g;
}

test('each customer route can open the next wave without clearing earlier orders', () => {
    for (const stage of [2, 3, 4, 5]) {
        const waves = arrivals.filter(a => a.stage === stage);
        const ids = waves.flatMap(a => a.ids);
        equal(new Set(ids).size, ids.length);
        for (const [index, wave] of waves.entries()) {
            for (const id of wave.ids) {
                equal(orders.find(o => o.id === id)?.stage, stage);
                equal(orderWave(id), index + 1);
            }
            for (const trigger of wave.after) {
                const g = through(stage);
                const code = trigger[0], number = Number(trigger.slice(1));
                const chain = orders.filter(o => o.stage === stage && o.id[0] === code && Number(o.id.slice(1)) < number);
                for (const order of chain) {
                    ok(g.current().includes(order), order.id);
                    g.done.push(order.id);
                }
                equal(g.activeWave.index, index);
                deepStrictEqual(g.activeWave.after, wave.after);
                ok(g.current().some(o => o.id === trigger));
                ok(g.current().every(o => !wave.ids.includes(o.id)));
                const old = g.current().filter(o => o.id !== trigger);
                ok(old.length);
                g.done.push(trigger);
                const next = new Game(g.save());
                equal(next.loadFailed, false);
                equal(next.activeWave.index, index + 1);
                ok(old.every(o => next.current().includes(o)));
                ok(next.current().some(o => wave.ids.includes(o.id)));
                ok(next.current().every(o => orderWave(o.id) <= index + 1));
            }
        }
    }
});

test('customer ordering and active waves survive new saves before and after a construction', () => {
    const g = through(2);
    g.done.push('N1');
    ok(!g.current().some(o => o.id === 'R5'));
    const restored = new Game(g.save());
    equal(restored.loadFailed, false);
    deepStrictEqual(restored.current(), g.current());
    restored.cash = 42000;
    ok(restored.buy(3, 'repair'));
    const next = new Game(restored.save());
    equal(next.loadFailed, false);
    equal(next.activeWave.index, 0);
    deepStrictEqual(next.activeWave.after, ['T2', 'G2']);
    ok(!next.current().some(o => o.id === 'N5'));
    equal(next.orderList.find(o => o.id === 'H1')!.amount, 6);
    deepStrictEqual(next.current(), restored.current());
});

test('feast orders share stock between grades and still allow manual upgrades', () => {
    const g = through(5);
    g.done = orders.filter(o => o.stage < 6 || o.id === 'J1').map(o => o.id);
    g.cash = 180000;
    g.factory.deliverSupplies(Array(7).fill(10000));
    for (const p of [2, 3] as const) {
        for (let i = 0; i < 5; ++i) ok(g.factory.apply(p, 'rank'));
    }
    g.board = g.board.map(c => c?.kind === 'source'
        ? { ...c, level: g.factory.info(c.product as Product).rank } : null);
    g.advance(86400);
    equal(g.current()[0].id, 'J2');
    const status = () => planOrder(g, g.current()[0]).state;
    equal(status(), '可合成');
    // Enough for either the 10 or the 9 separately, but short of the 24 for both.
    while (g.factory.info(3).stock > 20) ok(g.factory.take(3));
    equal(status(), '库存不足');
    g.board[0] = { kind: 'goods', product: 3, level: 9 };
    equal(status(), '可合成');
    equal(g.cash, 180000);
    ok(g.buy(3, 'rank'));
});

test('displayed delivery rewards agree with settlement through the last celebration', () => {
    const g = new Game();
    for (const o of g.orderList) {
        const goal = machineGoal(g);
        if (goal && goal.product === o.stage) {
            g.cash = goal.cost;
            ok(g.buy(goal.product, 'repair'));
        }
        for (const n of o.needs) for (let i = 0; i < n.count; i++)
            g.board[g.board.indexOf(null)] = { kind: 'goods', product: n.product, level: n.level };
        const before = g.coins, cash = g.cash, stored = g.storedMaterials;
        const num = Number(o.id.slice(1));
        ok(g.deliver(o), o.id);
        equal(g.coins - before, o.gold, o.id);
        equal(g.cash, cash);
        equal(g.storedMaterials - stored, o.amount);
        equal(g.stars(o.id[0]), thresholdsFor(o.id[0]).filter(n => n <= num).length, o.id);
    }
    equal(machineGoal(g), undefined);
});

test('each delivery checks the stock still available after earlier deliveries', () => {
    const g = twoLines();
    const [rabbit, bear, dog, tailor] = ['R3', 'B3', 'D1', 'L1'].map(id => g.current().find(o => o.id === id)!);
    g.board[16] = { kind: 'goods', product: 0, level: 7 };
    g.board[17] = { ...g.board[16] };
    g.board[18] = { kind: 'goods', product: 1, level: 6 };
    ok([rabbit, bear, dog, tailor].every(o => g.ready(o)));
    ok(g.deliver(bear));
    equal(g.count(0, 7), 1);
    equal(g.count(1, 6), 0);
    ok(!g.ready(tailor));
    ok(g.ready(rabbit) && g.ready(dog));
    ok(g.deliver(dog));
    equal(g.count(0, 7), 0);
    ok(!g.ready(rabbit));
    const coins = g.coins, materials = g.storedMaterials;
    ok(!g.deliver(rabbit) && !g.deliver(tailor) && !g.deliver(dog));
    equal(g.coins, coins);
    equal(g.storedMaterials, materials);
    deepStrictEqual(g.done.slice(5), ['B3', 'D1']);
});
