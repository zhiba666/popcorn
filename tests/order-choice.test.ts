import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../assets/scripts/Game';
import { customerCodes, orders } from '../assets/scripts/Config';
import { machineGoal } from '../assets/scripts/orders/OrderChoice';
import { planOrder } from '../assets/scripts/orders/OrderPlan';

function twoLines() {
    const g = new Game();
    g.cash = 1498;
    ok(g.buy(1, 'repair'));
    return g;
}

test('order payment is independent of cash and cannot cover a workshop purchase', () => {
    const g = twoLines();
    deepStrictEqual(g.current().map(o => [o.id, o.gold]), [
        ['R1', 500], ['B1', 500], ['D1', 500], ['F1', 1000], ['L1', 1000], ['A1', 1000],
    ]);
    g.coins = 12000;
    const first = g.current()[0];
    ok(g.prepareTicket(first) && g.deliver(first));
    equal(g.coins, 12500);
    equal(g.storedMaterials, 0);
    deepStrictEqual(machineGoal(g), { product: 2, cost: 12000, missingCash: 11502, needsSpace: false });
    ok(!g.buy(2, 'repair'));
    g.done.push('R2', 'R3', 'R4', 'F1');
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
        g.cash = g.quote(p, 'repair').cost;
        ok(g.buy(p, 'repair'));
    }
    return g;
}

test('each construction adds three customers and preserves every existing chain on reload', () => {
    const g = through(2);
    g.done.push('R1', 'B1', 'N1', 'R2');
    const restored = new Game(g.save());
    equal(restored.loadFailed, false);
    deepStrictEqual(restored.current(), g.current());
    deepStrictEqual(restored.current().map(o => o.id), ['R3', 'B2', 'D1', 'F1', 'L1', 'A1', 'N2', 'H1', 'C1']);
    restored.cash = 42000;
    ok(restored.buy(3, 'repair'));
    const next = new Game(restored.save());
    equal(next.loadFailed, false);
    deepStrictEqual(next.current(), restored.current());
    deepStrictEqual(next.current().slice(0, 9), g.current());
    deepStrictEqual(next.current().slice(9).map(o => o.id), ['T1', 'G1', 'E1']);
});

test('multi-grade orders share stock and allow a manual dispenser upgrade', () => {
    const g = through(5);
    g.done.push('A1');
    g.cash = 180000;
    g.factory.deliverSupplies(Array(7).fill(10000));
    g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
    for (let i = 0; i < 5; ++i) ok(g.buy(0, 'rank'));
    g.advance(86400);
    const order = g.current().find(o => o.id === 'A2')!;
    const status = () => planOrder(g, order).state;
    equal(status(), '可合成');
    // Two sixes could make a seven but both goods are needed.
    while (g.factory.info(0).stock > 2) ok(g.factory.take(0));
    equal(status(), '库存不足');
    g.board[0] = { kind: 'goods', product: 0, level: 6 };
    equal(status(), '可合成');
    ok(g.buy(0, 'rank'));
    deepStrictEqual(g.current().find(o => o.id === 'A2'), order);
    g.board[0] = { kind: 'goods', product: 0, level: 7 };
    g.board[1] = { kind: 'goods', product: 0, level: 8 };
    ok(!g.ready(order) && !g.deliver(order));
    ok(g.prepareTicket(order));
    equal(g.count(0, 7), 2);
    const restored = new Game(g.save());
    ok(!restored.loadFailed && restored.ready(order));
    deepStrictEqual(restored.current().find(o => o.id === 'A2')!.needs.map(n => n.level), [6, 7]);
    ok(restored.deliver(order));
    equal(restored.coins, 1500);
    equal(restored.count(0, 7), 0);
    equal(restored.count(0, 8), 1);
});

test('a blocked recipe stays visible, and preparing or paying for it cannot bypass construction', () => {
    const g = new Game();
    const blocked = g.current().find(o => o.id === 'B1')!;
    equal(g.canSupply(blocked), false);
    const before = g.board.slice();
    ok(!g.prepareTicket(blocked) && !g.deliver(blocked));
    deepStrictEqual(g.board, before);
    equal(g.coins, 0);
    g.cash = 1000;
    ok(g.buy(1, 'repair'));
    ok(g.canSupply(blocked) && g.prepareTicket(blocked));
    g.coins = Number.MAX_SAFE_INTEGER;
    ok(!g.deliver(blocked));
    ok(g.ready(blocked));
    g.coins = 0;
    ok(g.deliver({...blocked, gold: 1_000_000}));
    equal(g.coins, 500);
    deepStrictEqual(g.done, ['B1']);
});

test('displayed gold agrees with settlement through the final delivery, with no completion bonus', () => {
    const g = through(5);
    equal(machineGoal(g), undefined);
    g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
    for (const code of customerCodes) {
        for (const o of orders.filter(order => order.id[0] === code)) {
            const before = g.coins, cash = g.cash, stored = g.storedMaterials;
            ok(g.prepareTicket(o), o.id);
            ok(g.deliver(o), o.id);
            equal(g.coins - before, o.gold, o.id);
            equal(g.cash, cash);
            equal(g.storedMaterials, stored);
            ok(!g.deliver(o));
        }
        ok(!g.current().some(o => o.id[0] === code));
    }
    equal(g.done.length, 180);
    equal(g.storedMaterials, 0);
});

test('each delivery checks remaining unreserved stock and stale tickets cannot pay twice', () => {
    const g = twoLines();
    const [rabbit, bear, fox] = ['R1', 'B1', 'F1'].map(id => g.current().find(o => o.id === id)!);
    g.board[16] = { kind: 'goods', product: 0, level: 6 };
    g.board[17] = { ...g.board[16] };
    g.board[18] = { kind: 'goods', product: 1, level: 6 };
    ok([rabbit, bear, fox].every(o => g.ready(o)));
    ok(g.deliver(fox));
    equal(g.count(0, 6), 1);
    equal(g.count(1, 6), 0);
    ok(!g.ready(bear) && g.ready(rabbit));
    ok(g.deliver(rabbit));
    equal(g.count(0, 6), 0);
    const coins = g.coins, materials = g.storedMaterials;
    ok(!g.deliver(rabbit) && !g.deliver(bear) && !g.deliver(fox));
    equal(g.coins, coins);
    equal(g.storedMaterials, materials);
    deepStrictEqual(g.done, ['F1', 'R1']);
});
