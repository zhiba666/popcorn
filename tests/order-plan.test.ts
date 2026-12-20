import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game, orders } from '../assets/scripts/Game';
import { PRODUCTS } from '../assets/scripts/workshop/Factory';
import { celebrationPlan, nextBoardMove, planOrder } from '../assets/scripts/orders/OrderPlan';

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
    g.done = ['B1'];
    g.coins = 1000;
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

test('order planning considers a relocated source and available seals before ordinary merges', () => {
    const g = new Game();
    equal(g.drag(31, 23), 'move');
    g.factory.state.products[0].stock = 0;
    const next = () => nextBoardMove(g, plan(g, 'R1'));
    equal(next(), undefined);
    g.advance(g.factory.nextArrival(0)!);
    deepStrictEqual(next(), { from: 23, to: -1, product: 0, action: 'take' });
    const item = g.fire(23);
    deepStrictEqual(next(), { from: item, to: 15, product: 0, action: 'unseal' });
    equal(g.drag(item, 15), 'unseal');
    equal(next()?.action, 'unseal');
    g.board[15] = null;
    g.coins = 1000;
    ok(g.buy(0, 'rank'));
    g.board[16] = { kind: 'goods', product: 0, level: 1 };
    g.board[17] = { ...g.board[16] };
    g.advance(120);
    equal(next()?.action, 'merge');
    equal(g.board[g.fire(23)]?.level, 2);
    equal(next()?.action, 'unseal');
});

test('order planning leaves a reserved bag alone while making the second one', () => {
    const g = cleared();
    g.done.push('R1');
    g.board[16] = { kind: 'goods', product: 0, level: 6 };
    const order = plan(g, 'R2').order;
    // Making one level-six bag uses 32 pickups and 31 merges.
    g.advance(900);
    for (let i = 0; i < 63; i++) {
        const move = nextBoardMove(g, plan(g, 'R2'));
        ok(move);
        if (move.action === 'take') ok(g.fire(move.from) >= 0);
        else equal(g.drag(move.from, move.to), move.action);
    }
    equal(g.board[16]?.level, 6);
    ok(g.deliver(order));
});

test('only revealed seals reduce the shortfall and unsealing is a step, not an order state', () => {
    const g = new Game();
    equal(g.visible(14), false);
    const first = plan(g, 'R1');
    equal(first.state, '缺少原料');
    const row = first.rows[0];
    // Visible seals contribute 1 + 2 + 4 + 4. The hidden level 5 contributes nothing.
    deepStrictEqual([row.stock, row.shots, row.missing, row.seal], [8, 21, 13, 1]);
    ok(g.factory.info(0).reserved > 0);
    equal(g.drag(g.fire(31), 15), 'unseal');
    ok(g.visible(14));
    const next = plan(g, 'R1');
    equal(next.state, '可合成');
    const after = next.rows[0];
    deepStrictEqual([after.stock, after.shots, after.steps, after.seal], [7, 4, 8, 2]);
    equal(g.ready(next.order), false);
});

test('a visible seal requiring more material than is on hand does not suggest an impossible move', () => {
    const g = cleared();
    g.board[14] = { kind: 'seal', product: 0, level: 5 };
    equal(plan(g, 'R1').rows[0].seal, 0);
    g.advance(180);
    equal(plan(g, 'R1').rows[0].seal, 5);
});

test('two requested items share visible seals, inventory and board goods only once', () => {
    const g = new Game();
    g.done = ['R1'];
    equal(g.drag(g.fire(31), 15), 'unseal');
    const row = plan(g, 'R2').rows[0];
    deepStrictEqual([row.count, row.shots, row.missing], [2, 4 + 32, 29]);
    g.board[16] = { kind: 'goods', product: 0, level: 6 };
    equal(plan(g, 'R2').rows[0].shots, 4);
    g.board[17] = { ...g.board[16] };
    const ready = plan(g, 'R2');
    equal(ready.state, '已齐货');
    equal(ready.rows[0].shots, 0);
    ok(g.ready(ready.order));
    equal(g.drag(16, 17), 'merge');
    equal(plan(g, 'R2').state, '缺少原料');
    equal(plan(g, 'D1').state, '已齐货');
});

test('board stock and warehouse stock combine, including complete pairs left after a rank upgrade', () => {
    const g = cleared();
    g.board[0] = { kind: 'goods', product: 0, level: 5 };
    g.board[1] = { kind: 'goods', product: 0, level: 4 };
    const row = plan(g, 'B1').rows[0];
    deepStrictEqual([row.shots, row.steps, row.missing], [8, 9, 0]);
    for (let i = 0; i < 3; i++) ok(g.fire(31) >= 0);
    g.coins = 2000;
    g.coins = 1000;
    ok(g.buy(0, 'rank'));
    const upgraded = plan(g, 'B1').rows[0];
    // Two level 1 pieces make one level 2, the third has no partner.
    deepStrictEqual([upgraded.stock, upgraded.shots, upgraded.steps, upgraded.missing], [3, 3, 6, 0]);
});

test('a full board can merge in place, but sufficient ingredients alone do not ensure space', () => {
    const g = cleared();
    g.board[0] = { kind: 'goods', product: 0, level: 5 };
    g.board[1] = { ...g.board[0] };
    leaveSlots(g, 0);
    ok(plan(g, 'R1').space);
    equal(g.drag(0, 1), 'merge');
    equal(plan(g, 'R1').state, '已齐货');
    g.advance(3600);
    const dog = plan(g, 'D1');
    equal(dog.state, '可合成');
    equal(dog.space, false);
});

test('a two-product plan can first free a slot by merging the other product', () => {
    for (const product of [0, 1]) {
        const g = bothProducts();
        g.advance(3600);
        g.board[0] = { kind: 'goods', product, level: 5 };
        g.board[1] = { ...g.board[0] };
        leaveSlots(g, 5);
        const mixed = plan(g, 'B2');
        equal(mixed.state, '可合成');
        ok(mixed.space);
        leaveSlots(g, 4);
        equal(plan(g, 'B2').space, false);
    }
});

test('checking each available recipe leaves stock and other orders untouched', () => {
    const g = bothProducts();
    g.advance(600);
    const before = JSON.stringify(g);
    const dog = plan(g, 'D1');
    const rabbit = plan(g, 'R1');
    const fox = plan(g, 'F1');
    equal(dog.state, '缺少原料');
    equal(rabbit.state, '可合成');
    equal(fox.state, '可合成');
    equal(JSON.stringify(g), before);
    leaveSlots(g, 1);
    equal(plan(g, 'F1').space, false);
});

test('one bag counts for multiple customers until someone actually takes delivery', () => {
    const g = bothProducts();
    g.done = ['R1', 'B1', 'R2', 'F1', 'B2'];
    g.board[16] = { kind: 'goods', product: 0, level: 7 };
    g.factory.state.products[1].stock = 0;
    const bear = plan(g, 'B3');
    const rabbit = plan(g, 'R3');
    equal(bear.state, '缺少原料');
    equal(rabbit.state, '已齐货');
    ok(bear.rows.some(r => r.cells.includes(16)));
    ok(rabbit.rows.some(r => r.cells.includes(16)));
    ok(g.deliver(rabbit.order));
    equal(g.board[16], null);
    ok(plan(g, 'B3').rows.every(r => !r.cells.includes(16)));
});

test('all 96 recipes agree with live delivery matching at each step of preparation', () => {
    const g = cleared();
    g.coins = 703000;
    for (const order of orders) {
        for (const p of PRODUCTS)
            if (p <= order.stage && !g.factory.info(p).open) ok(g.buy(p, 'repair'));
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
    equal(g.done.length, 96);
    ok(celebrationPlan(g).rows.every(r => !r.nine.count && !r.ten.count));
});

function celebration(rank: number) {
    const g = cleared();
    g.done = orders.filter(o => o.stage < PRODUCTS.length).map(o => o.id);
    g.coins = 4000000;
    g.coins=2_000_000;
    for (const p of PRODUCTS) {
        if (p) ok(g.buy(p, 'repair'));
        for (let i = 1; i < rank; i++) ok(g.buy(p, 'rank'));
    }
    return g;
}

test('a later feast recipe with enough ingredients stays unavailable until the first delivery', () => {
    const g = celebration(6);
    const stock = g.factory.state.products;
    stock[0].stock = stock[1].stock = 0;
    stock[2].stock = stock[3].stock = 32;
    const active = () => g.current().map(o => o.id);
    equal(planOrder(g, orders.find(o => o.id === 'J2')!).state, '可合成');
    deepStrictEqual(active(), ['J1']);
    stock[1].stock = 24;
    equal(plan(g, 'J1').state, '缺少原料');
    deepStrictEqual(active(), ['J1']);
});

test('J1 keeps exact nines, consumes surplus only once and shares seals and stock across levels', () => {
    const g = celebration(6);
    g.factory.state.products[0].stock = 20;
    g.factory.state.products[1].stock = 24;
    const first = plan(g, 'J1');
    deepStrictEqual(first.rows.map(r => [r.shots, r.missing]), [[16, 0], [8, 4], [16, 0], [8, 0]]);
    equal(first.state, '缺少原料');
    g.board[0] = { kind: 'seal', product: 0, level: 6 };
    const sealed = plan(g, 'J1');
    deepStrictEqual(sealed.rows.slice(0, 2).map(r => [r.shots, r.missing]), [[15, 0], [8, 3]]);
    g.board[0] = { kind: 'goods', product: 0, level: 9 };
    const kept = plan(g, 'J1');
    deepStrictEqual(kept.rows.slice(0, 2).map(r => [r.have, r.shots]), [[0, 16], [1, 0]]);
    equal(kept.state, '可合成');
    g.board[1] = { ...g.board[0] };
    equal(plan(g, 'J1').rows[0].shots, 8);
    equal(nextBoardMove(g, plan(g, 'J1'))?.action, 'take');
    g.board[2] = { ...g.board[0] };
    equal(nextBoardMove(g, plan(g, 'J1'))?.action, 'merge');
    equal(plan(g, 'J1').rows[0].shots, 0);
});

test('J1–J6 match documented workspace boundaries including all six products', () => {
    for (const rank of [1, 4, 5, 6, 7]) {
        const g = celebration(rank);
        const sources = g.board.filter(c => c?.kind === 'source');
        equal(sources.length, 6);
        for (const order of orders.filter(o => o.id.startsWith('J'))) {
            const spaces = (order.id === 'J6' ? 16 : 13) - rank;
            // Model only the available slots, with no goods or seals to assist.
            g.board = sources.concat(Array(spaces).fill(null));
            ok(planOrder(g, order).space, order.id);
            g.board.pop();
            equal(planOrder(g, order).space, false, order.id);
        }
    }
});

test('celebration supplies count finished goods once and cap each grade at remaining demand', () => {
    equal(celebrationPlan(bothProducts()).rows.length, 0);
    const g = celebration(6);
    for (const [product, level] of [[0, 10], [0, 10], [0, 9], [0, 9], [1, 10], [1, 10], [1, 10], [2, 10]])
        g.board[g.board.indexOf(null)] = { kind: 'goods', product, level };
    const before = JSON.stringify(g);
    const prep = celebrationPlan(g);
    equal(JSON.stringify(g), before);
    equal(prep.rows.length, PRODUCTS.length);
    const [original, caramel] = prep.rows;
    deepStrictEqual(original.nine, { count: 1, have: 1, missing: 0 });
    deepStrictEqual(original.ten, { count: 3, have: 2, missing: 1 });
    deepStrictEqual(caramel.nine, { count: 1, have: 0, missing: 1 });
    deepStrictEqual(caramel.ten, { count: 3, have: 3, missing: 0 });
    g.board[g.board.indexOf(null)] = { kind: 'goods', product: 1, level: 9 };
    ok(g.deliver(plan(g, 'J1').order));
    const after = celebrationPlan(g);
    deepStrictEqual(after.rows[0].nine, { count: 0, have: 0, missing: 0 });
    deepStrictEqual(after.rows[0].ten, { count: 2, have: 1, missing: 1 });
    deepStrictEqual(after.rows[1].nine, { count: 0, have: 0, missing: 0 });
    deepStrictEqual(after.rows[2].ten, prep.rows[2].ten);
});

test('levels eleven and twelve can be planned without spending them on old tickets', () => {
    const g = celebration(7);
    g.board[0] = { kind: 'goods', product: 0, level: 11 };
    g.board[1] = { kind: 'goods', product: 0, level: 12 };
    const needs = [6, 10].map(level => ({ product: 0, level, count: 1 }));
    deepStrictEqual(g.allocations(needs), [[], []]);
    const order = { ...orders[0], needs: [{ product: 0, level: 12, count: 2 }] };
    const [row] = planOrder(g, order).rows;
    deepStrictEqual([row.have, row.shots, row.steps], [1, 16, 16]);
    g.board[2] = { kind: 'goods', product: 0, level: 10 };
    deepStrictEqual(g.allocations(needs), [[], [2]]);
    deepStrictEqual(g.allocations(needs.slice(0, 1)), [[2]]);
});

test('gold rank seven is optional, requires the whole neighbourhood and halves the final preparation', () => {
    const g = celebration(6);
    const last = g.done.pop()!;
    g.coins=0;
    equal(g.blocked(0, 'rank'), '庆典开席后可升阶');
    ok(!g.buy(0, 'rank'));
    g.done.push(last);
    equal(g.blocked(0, 'rank'), '金币不足');
    g.coins=64000*6;
    const before = g.coins;
    g.board[0] = { kind: 'seal', product: 0, level: 6 };
    ok(g.blocked(0, 'rank').includes('解封'));
    ok(!g.buy(0, 'rank'));
    g.board[0] = null;
    const final = orders[orders.length - 1];
    const merges = () => planOrder(g, final).rows.reduce((n, r) => n + r.steps, 0);
    equal(merges(), 90);
    for (const p of PRODUCTS) {
        const old = g.factory.info(p).stock;
        equal(g.quote(p, 'rank').cost, 64000);
        ok(g.buy(p, 'rank'));
        equal(g.factory.info(p).stock, Math.ceil(old / 2));
        equal(g.blocked(p, 'rank'), '已满级');
    }
    equal(before - g.coins,64000*6);
    equal(merges(), 42);
    equal(g.coins,0);
    const saved = JSON.parse(g.save());
    saved.done.pop();
    ok(new Game(JSON.stringify(saved)).loadFailed);
    const restored = new Game(g.save());
    ok(!restored.loadFailed);
    for (const p of PRODUCTS) {
        equal(restored.factory.info(p).rank, 7);
        const source = restored.board.findIndex(c => c?.kind === 'source' && c.product === p);
        const cell = restored.fire(source);
        equal(restored.board[cell]?.level, 7);
    }
});
