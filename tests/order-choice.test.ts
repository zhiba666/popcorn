import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../assets/scripts/Game';
import { center, machineProducts, productTitles, supplies } from '../assets/scripts/Config';
import { machineTitles, rawNames } from '../assets/scripts/BoardSupply';
import { demand } from '../assets/scripts/orders/OrderHints';
import { planOrder } from '../assets/scripts/orders/OrderPlan';
import { dayOrders } from '../assets/scripts/orders/OrderProgress';

function built() {
    const g = new Game();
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
    equal(g.reward().blueprint, 1);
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
    equal(g.blueprint, 3);
    ok(!g.freeBuild);
    const caramel = g.current().find(o => o.needs[0].product === 1)!;
    ok(caramel && !g.canSupply(caramel) && !g.prepareTicket(caramel));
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
    equal(g.coins, 120);
    equal(g.genes, 10);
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
    const order = dayOrders(2).find(o => o.needs[0].product === 1)!;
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

test('delivery accepts a single higher item, preserves exact matches and rejects stale tickets',()=>{
    const g=built();
    const o=g.current()[0];
    for(const [j,level] of [5,7,3,4].entries())g.board[16+j+(j===3?4:0)]={kind:'goods',product:0,level};
    deepStrictEqual(g.allocations([{product:0,level:2,count:1},...o.needs]),[[23],[18]]);
    ok(g.discard(18));
    ok(g.deliver({...o,gold:999999}));
    equal(g.coins,o.gold);
    equal(g.board[23],null);
    equal(g.board[16]?.level,5);
    ok(!g.deliver(o));
    ok(g.confirmDay());
    ok(!g.deliver(o));
    equal(g.current().length,2);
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
        equal(g.current().length,6);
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
