import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game, orders } from '../assets/scripts/Game';
import { PRODUCTS } from '../assets/scripts/workshop/Factory';
import { planOrder } from '../assets/scripts/orders/OrderPlan';

function plan(game: Game, id: string) {
    const order = game.current().find(o => o.id === id);
    ok(order, id);
    return planOrder(game, order);
}

// Isolate post-clear materials from the one-time benefits of the seals.
function cleared() {
    const g = new Game();
    g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
    return g;
}

function bothProducts() {
    const g = cleared();
    g.cash = 1000;
    ok(g.buy(1, 'repair'));
    g.factory.deliverSupplies([140,70,70,0,0,0,0]);
    return g;
}

function leaveSlots(g: Game, free: number) {
    for (const [i, cell] of g.board.entries()) {
        if (cell) continue;
        if (free > 0) free--;
        else g.board[i] = { kind: 'goods', product: 0, level: 10 };
    }
}

test('a relocated source can unseal a tile and dispense at the upgraded rank', () => {
    const g = new Game();
    equal(g.drag(31, 23), 'move');
    g.factory.state.products[0].stock = 0;
    g.factory.deliverSupplies([4, 4, 0, 0, 0, 0, 0]);
    g.advance(g.factory.nextArrival(0)!);
    const item = g.fire(23);
    equal(g.drag(item, 15), 'unseal');
    g.board[15] = null;
    g.cash = 1000;
    ok(g.buy(0, 'rank'));
    g.board[16] = { kind: 'goods', product: 0, level: 1 };
    g.board[17] = { ...g.board[16] };
    g.advance(120);
    equal(g.board[g.fire(23)]?.level, 2);
});

test('order planning leaves a reserved bag alone while making the second one', () => {
    const g = bothProducts();
    g.cash = 12000;
    ok(g.buy(2, 'repair'));
    g.done.push('A1');
    g.board[16] = { kind: 'goods', product: 0, level: 6 };
    const order = plan(g, 'A2').order;
    g.factory.deliverSupplies([64, 64, 0, 0, 0, 0, 0]);
    g.advance(1800);
    const row = plan(g, 'A2').rows.find(r => r.level === 6)!;
    deepStrictEqual([row.cells, row.missing], [[16], 0]);
    const make = (level: number): number => {
        if (level === 1) return g.fire(31);
        const a = make(level - 1), b = make(level - 1);
        equal(g.drag(a, b), 'merge');
        return b;
    };
    make(7);
    equal(g.board[16]?.level, 6);
    ok(g.deliver(order));
});

test('only revealed seals reduce the shortfall', () => {
    const g = new Game();
    equal(g.visible(14), false);
    const first = plan(g, 'R1');
    equal(first.state, '库存不足');
    const row = first.rows[0];
    // Visible seals contribute 1 + 2 + 4 + 4. The hidden level 5 contributes nothing.
    deepStrictEqual([g.factory.info(0).stock, row.missing], [8, 13]);
    equal(g.factory.info(0).reserved, 0);
    equal(g.drag(g.fire(31), 15), 'unseal');
    ok(g.visible(14));
    const next = plan(g, 'R1');
    equal(next.state, '可合成');
    const after = next.rows[0];
    deepStrictEqual([g.factory.info(0).stock, after.missing], [7, 0]);
    equal(g.ready(next.order), false);
});

test('a high seal reduces demand but still requires a matching piece', () => {
    const g = cleared();
    g.board[14] = { kind: 'seal', product: 0, level: 5 };
    equal(plan(g, 'R1').rows[0].missing, 8);
    g.factory.deliverSupplies([16, 16, 0, 0, 0, 0, 0]);
    g.advance(180);
    equal(plan(g, 'R1').state, '可合成');
});

test('a pair of sixes can form a seven only after keeping a separate six for the same customer', () => {
    const g = bothProducts();
    g.cash = 12000;
    ok(g.buy(2, 'repair'));
    g.done = ['A1'];
    g.factory.state.products[0].stock = 0;
    const original = { kind: 'goods' as const, product: 0, level: 6 };
    g.board[16] = { ...original };
    g.board[17] = { ...original };
    equal(plan(g, 'A2').state, '库存不足');
    g.board[18] = { ...original };
    equal(plan(g, 'A2').state, '可合成');
    equal(g.drag(17, 18), 'merge');
    const ready = plan(g, 'A2');
    equal(ready.state, '已齐货');
    ok(g.ready(ready.order));
    ok(g.deliver(ready.order));
    equal(g.board[16], null);
    equal(g.board[18], null);
});

test('board stock and warehouse stock combine, including complete pairs left after a rank upgrade', () => {
    const g = cleared();
    g.board[0] = { kind: 'goods', product: 0, level: 5 };
    g.board[1] = { kind: 'goods', product: 0, level: 4 };
    const row = plan(g, 'R1').rows[0];
    equal(row.missing, 0);
    for (let i = 0; i < 3; i++) ok(g.fire(31) >= 0);
    g.cash = 1000;
    ok(g.buy(0, 'rank'));
    const upgraded = plan(g, 'R1').rows[0];
    // Two level 1 pieces make one level 2, the third has no partner.
    deepStrictEqual([g.factory.info(0).stock, upgraded.missing], [3, 0]);
    ok(g.factory.take(0));
    equal(plan(g, 'R1').rows[0].missing, 1);
});

test('an issued level six ticket can still use two fives after promotion to seven', () => {
    const g = cleared();
    g.cash = 200000;
    for (let i = 1; i < 7; i++) ok(g.buy(0, 'rank'));
    while (g.factory.take(0)) {}
    equal(plan(g, 'R1').order.needs[0].level, 6);
    g.board[0] = { kind: 'goods', product: 0, level: 5 };
    equal(plan(g, 'R1').state, '库存不足');
    g.board[1] = { ...g.board[0] };
    equal(plan(g, 'R1').state, '可合成');
    equal(g.drag(0, 1), 'merge');
    equal(plan(g, 'R1').state, '已齐货');
    ok(g.deliver(plan(g, 'R1').order));
});

test('a full board can merge in place and finish a ticket', () => {
    const g = cleared();
    g.board[0] = { kind: 'goods', product: 0, level: 5 };
    g.board[1] = { ...g.board[0] };
    leaveSlots(g, 0);
    equal(plan(g, 'R1').state, '可合成');
    equal(g.drag(0, 1), 'merge');
    equal(plan(g, 'R1').state, '已齐货');
    ok(g.deliver(plan(g, 'R1').order));
});

test('unrelated occupied slots do not affect two-product ingredient counts', () => {
    for (const product of [0, 1]) {
        const g = bothProducts();
        g.advance(3600);
        g.board[0] = { kind: 'goods', product, level: 5 };
        g.board[1] = { ...g.board[0] };
        leaveSlots(g, 5);
        const mixed = plan(g, 'F1');
        equal(mixed.state, '可合成');
        leaveSlots(g, 0);
        deepStrictEqual(plan(g, 'F1'), mixed);
    }
});

test('checking each available recipe leaves stock and other orders untouched', () => {
    const g = bothProducts();
    g.advance(600);
    const before = JSON.stringify(g);
    const dog = plan(g, 'D1');
    const rabbit = plan(g, 'R1');
    const fox = plan(g, 'F1');
    equal(dog.state, '库存不足');
    equal(rabbit.state, '可合成');
    equal(fox.state, '可合成');
    equal(JSON.stringify(g), before);
});

test('one bag counts for multiple customers until someone actually takes delivery', () => {
    const g = bothProducts();
    g.board[16] = { kind: 'goods', product: 0, level: 6 };
    g.factory.state.products[1].stock = 0;
    const fox = plan(g, 'F1');
    const rabbit = plan(g, 'R1');
    equal(fox.state, '库存不足');
    equal(rabbit.state, '已齐货');
    ok(fox.rows.some(r => r.cells.includes(16)));
    ok(rabbit.rows.some(r => r.cells.includes(16)));
    ok(g.deliver(rabbit.order));
    equal(g.board[16], null);
    ok(plan(g, 'F1').rows.every(r => !r.cells.includes(16)));
});

test('all 180 recipes agree with live delivery matching at each step of preparation', () => {
    const g = cleared();
    g.cash = 703000;
    for (const p of PRODUCTS.slice(1)) ok(g.buy(p, 'repair'));
    for (const order of orders) {
        for (const need of order.needs) {
            for (let i = 0; i < need.count; i++) {
                equal(plan(g, order.id).state === '已齐货', g.ready(order));
                g.board[g.board.indexOf(null)] = { kind: 'goods', product: need.product, level: need.level };
            }
        }
        ok(g.ready(order));
        equal(plan(g, order.id).state, '已齐货');
        ok(g.deliver(order));
    }
    equal(g.done.length, 180);
    deepStrictEqual(g.current(), []);
});

function allLines(rank: number) {
    const g = cleared();
    g.cash = 2_000_000;
    for (const p of PRODUCTS) {
        if (p) ok(g.buy(p, 'repair'));
        for (let i = 1; i < rank; i++) ok(g.buy(p, 'rank'));
    }
    return g;
}

test('having enough stock for the next recipe never unlocks it ahead of its predecessor', () => {
    const g = allLines(6);
    g.factory.state.products[0].stock = 2;
    const later = orders.find(o => o.id === 'R2')!;
    equal(planOrder(g, later).state, '可合成');
    g.board[0] = { kind: 'goods', product: 0, level: 7 };
    equal(planOrder(g, later).state, '已齐货');
    ok(!g.ready(later) && !g.deliver(later));
    ok(g.current().some(o => o.id === 'R1'));
    g.board[1] = { kind: 'goods', product: 0, level: 6 };
    ok(g.deliver(plan(g, 'R1').order) && g.deliver(later));
});

test('multi-grade recipes reserve exact matches and share seals and inventory once', () => {
    const g = allLines(6);
    const needs = [10, 9].map(level => ({ product: 0, level, count: 1 }));
    const preview = () => planOrder(g, { ...orders[0], needs });
    g.factory.state.products[0].stock = 20;
    deepStrictEqual(preview().rows.map(r => r.missing), [0, 4]);
    equal(preview().state, '库存不足');
    g.board[0] = { kind: 'seal', product: 0, level: 6 };
    deepStrictEqual(preview().rows.map(r => r.missing), [0, 3]);
    g.board[0] = { kind: 'goods', product: 0, level: 9 };
    deepStrictEqual(preview().rows.map(r => r.have), [0, 1]);
    equal(preview().state, '可合成');
    g.factory.state.products[0].stock = 0;
    equal(preview().rows[0].missing, 16);
    g.board[1] = { ...g.board[0] };
    equal(preview().rows[0].missing, 8);
    g.board[2] = { ...g.board[0] };
    equal(preview().rows[0].missing, 0);
});

test('demand scales with dispenser rank across all 180 recipes and never changes the ordered grades', () => {
    for (const rank of [1, 4, 5, 6, 7]) {
        const g = allLines(rank);
        for (const line of g.factory.state.products) line.stock = 0;
        for (const order of orders) {
            const plan = planOrder(g, order);
            deepStrictEqual(plan.rows.map(r => r.missing),
                order.needs.map(n => 2 ** Math.max(0, n.level - rank)), order.id);
            deepStrictEqual(plan.rows.map(r => r.level), order.needs.map(n => n.level));
        }
    }
});

test('levels eleven and twelve can be planned without spending them on old tickets', () => {
    const g = allLines(7);
    g.board[0] = { kind: 'goods', product: 0, level: 11 };
    g.board[1] = { kind: 'goods', product: 0, level: 12 };
    const needs = [6, 10].map(level => ({ product: 0, level, count: 1 }));
    deepStrictEqual(g.allocations(needs), [[], []]);
    const order = { ...orders[0], needs: [{ product: 0, level: 12, count: 1 }] };
    g.factory.state.products[0].stock = 0;
    equal(planOrder(g, order).state, '已齐货');
    g.board[1] = null;
    const [row] = planOrder(g, order).rows;
    deepStrictEqual([row.have, row.missing], [0, 16]);
    g.board[2] = { kind: 'goods', product: 0, level: 10 };
    deepStrictEqual(g.allocations(needs), [[], [2]]);
    deepStrictEqual(g.allocations(needs.slice(0, 1)), [[]]);
});

test('rank seven is available with cash and cleared seals before any deliveries, even after reload', () => {
    const g = allLines(6);
    g.done = [];
    g.cash = 0;
    equal(g.upgradeBlock(0, 'rank')?.code, 'cash');
    ok(!g.buy(0, 'rank'));
    g.cash = 64000 * 6;
    const before = g.cash;
    g.board[0] = { kind: 'seal', product: 0, level: 6 };
    equal(g.upgradeBlock(0, 'rank')?.code, 'seal');
    ok(!g.buy(0, 'rank'));
    g.board[0] = null;
    for (const p of PRODUCTS) {
        const old = g.factory.info(p).stock;
        equal(g.quote(p, 'rank').cost, 64000);
        ok(g.buy(p, 'rank'));
        equal(g.factory.info(p).stock, Math.ceil(old / 2));
        equal(g.upgradeBlock(p, 'rank')?.code, 'max');
    }
    equal(before - g.cash,64000*6);
    equal(g.cash,0);
    const restored = new Game(g.save());
    ok(!restored.loadFailed);
    for (const p of PRODUCTS) {
        equal(restored.factory.info(p).rank, 7);
        const source = restored.board.findIndex(c => c?.kind === 'source' && c.product === p);
        const cell = restored.fire(source);
        equal(restored.board[cell]?.level, 7);
    }
});
