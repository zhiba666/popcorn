import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../assets/scripts/Game';
import type { Product } from '../assets/scripts/workshop/Factory';
import { arrivals, orderWave, orders } from '../assets/scripts/Config';
import { advancesGoal, choiceReward, machineGoal } from '../assets/scripts/orders/OrderChoice';
import { planOrder } from '../assets/scripts/orders/OrderPlan';

function twoLines() {
    const g = new Game();
    g.done = ['R1', 'B1', 'R2', 'F1', 'B2'];
    g.coins = 1498;
    ok(g.buy(1, 'repair'));
    return g;
}

function marked(g: Game) {
    const goal = machineGoal(g);
    return g.current().filter(o => advancesGoal(goal, o)).map(o => o.id);
}

test('the opening choices include the current star gift and both repair paths', () => {
    const g = twoLines();
    deepStrictEqual(g.current().map(o => [o.id, choiceReward(g, o).gold, o.amount]), [
        ['R3', 2100, 4], ['B3', 3000, 4], ['D1', 1950, 4], ['F2', 1800, 4], ['L1', 1050, 4],
    ]);
    deepStrictEqual(machineGoal(g), {
        product: 2, cost: 3000, any: false, missingGold: 2502, needsSpace: false,
        routes: [{ code: 'R', left: 2 }, { code: 'F', left: 2 }],
    });
    deepStrictEqual(marked(g), ['R3', 'F2']);
    g.done.push('R3');
    deepStrictEqual(marked(g), ['R4', 'F2']);
    g.done.push('R4', 'F2');
    deepStrictEqual(machineGoal(g)?.routes, [{ code: 'R', left: 0 }, { code: 'F', left: 1 }]);
    deepStrictEqual(marked(g), ['F3']);
    g.done.push('F3');
    deepStrictEqual(marked(g), []);
    g.coins = 12500;
    equal(machineGoal(g)?.missingGold, 0);
    g.board = g.board.map(c => c ?? { kind: 'goods', product: 0, level: 1 });
    equal(machineGoal(g)?.needsSpace, true);
});

test('early repair grants retain a cheaper last-order subsidy, gates and space checks', () => {
    const g = twoLines();
    const prices = [0, 1000, 12000, 42000, 105000, 220000];
    for (const p of [2, 3, 4, 5] as const) {
        const local = g.orderList.filter(o => o.stage < p).map(o => o.id);
        g.coins = 0;
        for (let remaining = 5; remaining >= 0; remaining--) {
            g.done = local.slice(0, local.length - remaining);
            const ready = g.repairRequirements(p).every(gate => gate.met);
            const cost = prices[p] * Math.min(ready ? (p === 2 ? 1 : 2) : 4, remaining) / 4;
            equal(g.quote(p, 'repair').cost, cost);
            equal(g.quote(p, 'repair').funded, prices[p] - cost);
            const goal = machineGoal(g)!;
            const counts = goal.routes.map(r => r.left);
            const required = goal.any && counts.length ? Math.min(...counts) : counts.reduce((n, v) => n + v, 0);
            const cap = prices[p] * Math.min(p === 2 ? 1 : 2, remaining - required) / 4;
            equal(goal.missingGold, cap);
            if (ready) equal(cap, cost);
            if (cost) {
                ok(!g.buy(p, 'repair'));
                equal(g.coins, 0);
            }
        }
        equal(g.current().length, 0);
        const savedBoard = g.board;
        g.board = g.board.map(c => c ?? { kind: 'goods', product: 0, level: 6 });
        equal(g.blocked(p, 'repair'), '请为发射器留出一格');
        ok(!g.buy(p, 'repair'));
        g.board = savedBoard;
        ok(g.buy(p, 'repair'));
        equal(g.coins, 0);
        equal(g.factory.info(p).stock, 8);
        ok(!g.buy(p, 'repair') && g.current().length > 0);
        equal(new Game(g.save()).loadFailed, false);
    }
});

test('the early repair discount is charged exactly once and the quote respects unmet order requirements', () => {
    const g = twoLines();
    g.done.push('R3', 'R4', 'F2', 'D1', 'D2', 'L1', 'L2', 'B3');
    equal(g.quote(2, 'repair').cost, 3000);
    equal(g.quote(2, 'repair').budget, 0); // The last required order pays the remaining quarter.
    g.coins = 3000;
    equal(g.blocked(2, 'repair'), '先完成 F3');
    ok(!g.buy(2, 'repair'));
    g.done[g.done.indexOf('B3')] = 'F3';
    equal(machineGoal(g)?.cost, 3000);
    ok(g.buy(2, 'repair'));
    equal(g.coins, 0);
    equal(g.quote(3, 'repair').funded, 0);
});

test('either stick-machine path clears the badge on the other path', () => {
    for (const code of ['H', 'N']) {
        const g = twoLines();
        g.done.push('R3', 'R4', 'F2', 'F3');
        g.coins = 12000;
        ok(g.buy(2, 'repair'));
        equal(machineGoal(g)?.any, true);
        deepStrictEqual(marked(g), ['N1', 'H1']);
        g.done.push('N1', 'H1', 'H2', 'N2', 'N3', 'H3');
        deepStrictEqual(marked(g), ['N4', 'H4']);
        g.done.push(code + '4');
        deepStrictEqual(marked(g), []);
        deepStrictEqual(machineGoal(g)?.routes, []);
    }
});

function through(stage: number) {
    const g = twoLines();
    while (g.nextProduct !== undefined && g.nextProduct <= stage) {
        const p = g.nextProduct;
        g.done = orders.filter(o => o.stage < p).map(o => o.id);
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

test('a v4 order book upgraded before the first new delivery keeps its visible customers', () => {
    const data = JSON.parse(through(2).save());
    data.v = 4;
    data.parts = [0,0,0,0,0];
    data.progress.orderBook = 2;
    data.progress.graduated = true;
    data.tracked = 'R5';
    const g = new Game(JSON.stringify(data));
    equal(g.loadFailed, false);
    equal(g.activeWave.index, 1);
    ok(g.current().some(o => o.id === 'R5'));
    deepStrictEqual(new Game(g.save()).current(), g.current());
    ok(!('tracked' in JSON.parse(g.save())));
});

test('upgrading an existing order book keeps every visible customer but batches later machines', () => {
    const g = through(2);
    g.done.push('N1');
    const data = JSON.parse(g.save());
    data.v = 4;
    data.parts = [0,0,0,0,0];
    data.progress.graduated = true;
    data.progress.orderBook = 2;
    ok(!g.current().some(o => o.id === 'R5'));
    const old = new Game(JSON.stringify(data));
    ok(old.current().some(o => o.id === 'R5'));
    equal(old.activeWave.index, 1);
    equal(old.orderList.find(o => o.id === 'H1')!.amount, 6);
    old.done.push('N2', 'N3', 'N4');
    old.coins = 42000;
    ok(old.buy(3, 'repair'));
    const restored = new Game(old.save());
    ok(restored.current().some(o => o.id === 'R5'));
    equal(restored.activeWave.index, 0);
    deepStrictEqual(restored.activeWave.after, ['T2', 'G2']);
    ok(!restored.current().some(o => o.id === 'N5'));
});

test('feast orders share stock between grades and still allow manual upgrades', () => {
    const g = through(5);
    g.done = orders.filter(o => o.stage < 6 || o.id === 'J1').map(o => o.id);
    g.coins = 180000;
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
    equal(status(), '缺少原料');
    g.board[0] = { kind: 'goods', product: 3, level: 9 };
    equal(status(), '可合成');
    equal(g.coins, 180000);
    ok(g.buy(3, 'rank'));
});

test('any first delivery satisfies the caramel requirement on a legacy free-play save', () => {
    const g = new Game(JSON.stringify({ ...JSON.parse(new Game().save()), v: 1 }));
    deepStrictEqual(marked(g), ['R1', 'B1', 'D1']);
    g.done.push('D1');
    deepStrictEqual(machineGoal(g)?.routes, []);
    deepStrictEqual(marked(g), []);
});

test('displayed delivery rewards agree with settlement through the last celebration', () => {
    const g = new Game();
    for (const o of g.orderList) {
        const goal = machineGoal(g);
        if (goal && goal.product === o.stage) {
            g.coins = goal.cost;
            ok(g.buy(goal.product, 'repair'));
        }
        for (const n of o.needs) for (let i = 0; i < n.count; i++)
            g.board[g.board.indexOf(null)] = { kind: 'goods', product: n.product, level: n.level };
        const { gold, star } = choiceReward(g, o);
        const before = g.coins, stars = g.stars(o.id[0]);
        ok(g.deliver(o), o.id);
        equal(g.coins - before, gold, o.id);
        equal(g.stars(o.id[0]), star || stars, o.id);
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
