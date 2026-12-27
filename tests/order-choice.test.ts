import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../cocos/assets/scripts/Game';
import { center, machineProducts, productTitles, supplies } from '../cocos/assets/scripts/Config';
import { machineTitles, rawNames } from '../cocos/assets/scripts/BoardSupply';
import { demand } from '../cocos/assets/scripts/orders/OrderHints';
import { planOrder } from '../cocos/assets/scripts/orders/OrderPlan';
import { dayOrders } from '../cocos/assets/scripts/orders/OrderProgress';

function built() {
    const g = new Game();
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    return g;
}

test('a new game needs both free machines before its first delivery', () => {
    const g = new Game(), order = g.current()[0];
    deepStrictEqual(rawNames, supplies);
    deepStrictEqual(machineTitles.slice(0, 14), machineProducts);
    deepStrictEqual(machineProducts.slice(2), productTitles);
    equal(g.board[center], null);
    equal(g.supply.totalStock, 0);
    equal(g.blueprint, 0);
    ok(g.freeBuild);
    ok(!g.canSupply(order) && !g.prepareTicket(order));
    ok(!g.build(0));
    g.farm.fields[0].open = true;
    ok(!g.build(2) && g.build(0));
    equal(g.board[center], null);
    equal(g.blueprint, 2);
    ok(g.freeBuild);
    ok(g.build(2));
    deepStrictEqual(g.board[center], { kind: 'source', product: 0, level: 1 });
    equal(g.blueprint, undefined);
    ok(!g.freeBuild && !g.build(2));
    equal(g.fire(center), -1);
    ok(g.canSupply(order) && !g.ready(order));
    equal(g.reward().blueprint, null);
    ok(!g.build(3));
    deepStrictEqual(g.supplies, [0, 0, 10, 0, 0, 0, 0, 0, 0, 0]);
});

test('blueprints appear after confirmation and wait for one free dispenser slot', () => {
    const g = built(), order = g.current()[0];
    const cash = g.cash;
    ok(g.prepareTicket(order) && g.deliver(order));
    equal(g.cash, cash);
    equal(g.coins, order.gold);
    equal(g.blueprint, undefined);
    ok(!g.build(3));
    ok(g.confirmDay());
    equal(g.day, 2);
    equal(g.blueprint, undefined);
    equal(g.reward().blueprint, 1);
    ok(!g.build(3));
    equal(g.coins, 120);
    equal(g.genes, 10);
    for (const ticket of g.current()) {
        ok(g.canSupply(ticket) && g.prepareTicket(ticket) && g.deliver(ticket));
    }
    ok(g.confirmDay());
    equal(g.day, 3);
    equal(g.blueprint, 3);
    ok(!g.freeBuild);
    const caramel = g.current().find(o => o.needs[0].product === 1)!;
    ok(caramel && !g.canSupply(caramel) && !g.prepareTicket(caramel));
    equal(g.missingField, '甘蔗田');
    ok(!g.buildReady && !g.build(3));
    g.farm.fields[1].open = g.farm.fields[2].open = true;
    ok(g.buildReady);
    g.board = g.board.map(c => c ?? { kind: 'goods', product: 0, level: 1 });
    ok(!g.build(3));
    equal(g.blueprint, 3);
    equal(g.sourceFor(1), -1);
    ok(!g.supply.state.open[3]);
    ok(g.discard(16) && g.build(3));
    equal(g.sourceFor(1), 16);
    equal(g.blueprint, undefined);
    ok(!g.build(3) && !g.build(4));
    ok(g.canSupply(caramel) && !g.ready(caramel));
    equal(g.cash, cash);
    equal(g.coins, 960);
    equal(g.genes, 20);
});

test('the current demand lists only unserved orders without reserving stock', () => {
    const g = Game.preset('complete');
    const first = g.current()[0];
    const before = demand(g);
    const state = JSON.stringify(g.supply.state);
    ok(g.prepareTicket(first));
    deepStrictEqual(demand(g), before);
    ok(g.deliver(first));
    const remaining = g.current().flatMap(o => o.needs);
    const rows = demand(g);
    equal(rows.length, new Set(remaining.map(n => n.product)).size);
    for (const row of rows) {
        deepStrictEqual(row.levels, remaining.filter(n => n.product === row.product).map(n => n.level).sort((a,b)=>a-b));
        equal(row.stock, g.supply.info(row.product).stock);
    }
    equal(JSON.stringify(g.supply.state), state);
});

test('only built products and usable board pieces count toward an order', () => {
    const g = built();
    const order = dayOrders(3).find(o => o.needs[0].product === 1)!;
    g.board[16] = { kind: 'goods', product: 1, level: 12 };
    equal(planOrder(g, order).state, '未完成');
    ok(!g.deliver(order));
    const first = g.current()[0];
    g.warehouse.push({ kind: 'goods', product: 0, level: 3 });
    g.supply.seed(4);
    deepStrictEqual(planOrder(g, first).rows[0].cells, []);
    ok(!g.ready(first));
    const slot = g.takeWarehouse(0);
    equal(planOrder(g, first).state, '已齐货');
    deepStrictEqual(planOrder(g, first).rows[0].cells, [slot]);
});

test('preparing an order never overwrites existing goods or makes a partial change', () => {
    const g = Game.preset('late');
    const first = g.current().find(o => o.needs.length >= 2)!;
    for (let i = 1; i < g.board.length; ++i)
        if (!g.board[i]) g.board[i] = { kind: 'goods', product: 1, level: 1 };
    const before = g.board.slice();
    ok(!g.prepareTicket(first));
    deepStrictEqual(g.board, before);
});

test('a grade five never pays the grade four ticket, even at maximum gene rank', () => {
    const g = built(), first = g.current()[0];
    ok(g.prepareTicket(first) && g.deliver(first) && g.confirmDay());
    const low = g.current().find(o => o.id === 'N2')!;
    const high = g.current().find(o => o.id === 'U2')!;
    g.board[16] = { kind: 'goods', product: 0, level: 5 };
    const balance = g.coins;
    g.farm.fields[1].open = true;
    g.genes = 111110;
    for (let rank = 1; rank <= 6; rank++) {
        equal(g.supply.info(0).rank, rank);
        ok(g.ready(high) && !g.ready(low));
        deepStrictEqual(planOrder(g, low).rows[0].cells, []);
        ok(!g.deliver(low));
        equal(g.board[16]?.level, 5);
        equal(g.coins, balance);
        if (rank < 6) ok(g.modify(0));
    }
    g.board[17] = { kind: 'goods', product: 0, level: 4 };
    deepStrictEqual(planOrder(g, low).rows[0].cells, [17]);
    ok(g.ready(low) && g.deliver({ ...low, gold: 999999 }));
    equal(g.coins, balance + low.gold);
    equal(g.board[17], null);
    equal(g.board[16]?.level, 5);
    ok(!g.deliver(low) && g.deliver(high));
    equal(g.board[16], null);
    equal(g.coins, balance + low.gold + high.gold);
});

test('only the exact rolled grade satisfies a need, even after the dispenser empties', t => {
    const g = Game.preset('complete'), source = g.sourceFor(0);
    const needs = [{ product: 0, level: 4, count: 1 }];
    g.supply.dispatch(2);
    g.supply.seed(2);
    let roll = .3;
    t.mock.method(Math, 'random', () => roll);
    g.board[16] = { kind: 'goods', product: 0, level: 6 };
    deepStrictEqual(g.allocations(needs), [[]]);
    equal(g.board[g.fire(source)]?.level, 2);
    deepStrictEqual(g.allocations(needs), [[]]);
    roll = .95;
    const exact = g.fire(source);
    equal(g.board[exact]?.level, 4);
    equal(g.supply.info(0).stock, 0);
    deepStrictEqual(g.allocations(needs), [[exact]]);
    ok(g.discard(exact));
    deepStrictEqual(g.allocations(needs), [[]]);
});

test('shared genes do not mix food series, grades or double-count an exact match', () => {
    const g = Game.preset('middle');
    g.genes = 11100;
    ok(g.modify(0) && g.modify(0) && g.modify(0));
    equal(g.supply.info(6).rank, 5);
    g.supply.state.stock[8].fill(0);
    g.board[16] = { kind: 'goods', product: 0, level: 3 };
    g.board[17] = { kind: 'goods', product: 6, level: 5 };
    g.board[18] = { kind: 'goods', product: 6, level: 4 };
    g.board[23] = { kind: 'goods', product: 1, level: 5 };
    g.board[25] = { kind: 'goods', product: 6, level: 3 };
    const rows = g.allocations([
        { product: 6, level: 3, count: 2 },
        { product: 6, level: 4, count: 1 },
        { product: 6, level: 3, count: 1 },
        { product: 0, level: 3, count: 1 },
        { product: 1, level: 4, count: 1 },
    ]);
    deepStrictEqual(rows, [[25], [18], [], [16], []]);
});

test('preparing an exact ticket keeps an over-level piece and stale tickets cannot be paid twice', () => {
    const g = built(), order = g.current()[0];
    g.board[16] = { kind: 'goods', product: 0, level: 5 };
    ok(!g.ready(order) && g.prepareTicket(order) && g.deliver(order));
    equal(g.board[16]?.level, 5);
    ok(!g.deliver(order) && g.confirmDay() && !g.deliver(order));
    equal(g.current().length, 3);
});

test('maxed genes turn obsolete drops into a daily gold bonus and orders keep coming',()=>{
    const g=Game.preset('complete');
    for(let day=100;day<=111;day++){
        const gold=g.coins, revenue=g.orderGold, genes=g.genes;
        equal(g.reward().genes,0);
        equal(g.reward().blueprint,null);
        equal(g.reward().gold,revenue);
        for(const order of g.current()){
            if(!g.ready(order)) ok(g.prepareTicket(order));
            ok(g.deliver(order));
        }
        ok(g.confirmDay());
        equal(g.day,day+1);
        equal(g.genes,genes);
        equal(g.coins,gold+2*revenue);
        equal(g.current().length,8);
    }
});

test('selecting a source, changing a recipe and discarding never mint currency',()=>{
    const game=Game.preset('late');
    const start=game.coins;
    for(const [i,c] of game.board.entries()){
        if(c?.kind!=='source')continue;
        ok(game.switchSource(i));
        const index=game.fire(i);
        ok(index>=0);
        ok(game.discard(index));
        equal(game.coins,start);
    }
    equal(game.board.filter(c=>c?.kind==='source').length,6);
    ok(!new Game(game.save()).loadFailed);
});
