import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { center, unlockDay, warehouseCapacity } from '../cocos/assets/scripts/Config';
import type { Item } from '../cocos/assets/scripts/Config';
import { Game } from '../cocos/assets/scripts/Game';
import { shotOdds } from '../cocos/assets/scripts/BoardSupply';

const home = center + 1;
const goods = (level = 1): Item => ({ kind: 'goods', product: 0, level });
const warehouse: Item = { kind: 'warehouse', product: 0, level: 1 };

function reload(g: Game) {
    const restored = new Game(g.save());
    ok(!restored.loadFailed);
    return restored;
}

function built() {
    const g = new Game();
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    return g;
}

test('first construction leaves the warehouse movable alongside the new dispenser', () => {
    const g = Game.preset('start');
    g.farm.fields[0].open = true;
    equal(g.warehouseIndex, home);
    equal(g.board[center], null);
    ok(g.build(0));
    equal(g.board[center], null);
    ok(g.build(2));
    equal(g.warehouseIndex, home);
    equal(g.board.at(center)?.kind, 'source');
    equal(g.board.filter(c => !c).length, 13);
    equal(g.drag(center, home), 'swap');
    equal(g.warehouseIndex, center);
    equal(g.board[home]?.kind, 'source');
    equal(g.drag(center, home), 'swap');
    equal(g.drag(home, 17), 'move');
    equal(g.drag(17, 17), '');
    ok(!g.discard(17));
    const restored = reload(g);
    equal(restored.warehouseIndex, 17);
    equal(restored.board[home], null);
    equal(restored.board[center]?.kind, 'source');
});

test('warehouse capacity follows the day in every preset and survives a save', () => {
    for (const [mode, day, capacity] of [
        ['start', 1, 5], ['middle', 8, 6], ['late', 30, 8], ['complete', 100, 10],
    ] as const) {
        const g = mode === 'start' ? built() : Game.preset(mode);
        equal(g.day, day);
        equal(g.capacity, capacity);
        equal(g.board.filter(c => c?.kind === 'warehouse').length, 1);
        equal(g.warehouse.length, 0);
        const tile = g.board.indexOf(null);
        ok(tile >= 0);
        for (let i = 0; i < capacity; i++) {
            g.board[tile] = goods(i + 1);
            equal(g.drag(tile, g.warehouseIndex), 'store');
        }
        g.board[tile] = goods();
        equal(g.drag(tile, g.warehouseIndex), '');
        deepStrictEqual(reload(g).warehouse, g.warehouse);
        const save = JSON.parse(g.save());
        save.warehouse.push(goods());
        ok(new Game(JSON.stringify(save)).loadFailed);
    }
});

test('a warehouse exchanges positions when dragged, but accepts at most five individual items', () => {
    const g = built();
    equal(warehouseCapacity, 5);
    equal(g.drag(15, home), '');
    equal(g.drag(home, 15), '');
    g.board[16] = goods();
    equal(g.drag(home, 16), 'swap');
    for (let i = 0; i < warehouseCapacity; i++) {
        g.board[home] = goods();
        equal(g.previewDrag(home, 16), 'store');
        equal(g.warehouse.length, i);
        equal(g.drag(home, 16), 'store');
        equal(g.board[home], null);
        deepStrictEqual(g.board[16], warehouse);
    }
    g.board[home] = goods(3);
    equal(g.previewDrag(home, 16), '');
    equal(g.drag(home, 16), '');
    deepStrictEqual(g.board[home], goods(3));
    equal(g.drag(center, 16), 'swap');
    const restored = reload(g);
    equal(restored.warehouseIndex, center);
    equal(restored.board[16]?.kind, 'source');
    deepStrictEqual(restored.warehouse, Array.from({ length: 5 }, () => goods()));
});

test('retrieval compacts slots and finds a nearest empty tile from the new warehouse location', () => {
    const g = built();
    for (const level of [3, 4, 5]) {
        g.board[18] = goods(level);
        equal(g.drag(18, home), 'store');
    }
    equal(g.drag(home, 17), 'move');
    for (const slot of [-1, .5, 3, NaN]) equal(g.takeWarehouse(slot), -1);
    equal(g.takeWarehouse(1), 16);
    deepStrictEqual(g.board[16], goods(4));
    deepStrictEqual(g.warehouse, [goods(3), goods(5)]);
    g.board = g.board.map(c => c ?? goods(9));
    const before = g.board.slice();
    equal(g.takeWarehouse(0), -1);
    deepStrictEqual(g.board, before);
    deepStrictEqual(reload(g).warehouse, [goods(3), goods(5)]);
    ok(g.discard(18));
    equal(g.takeWarehouse(1), 18);
    deepStrictEqual(g.board[18], goods(5));
});

test('a retrieved piece can fulfill a ticket only at the exact requested grade', () => {
    for (const level of [4, 6]) {
        const g = dayTwo(), ticket = g.current().find(o => o.needs[0].level === 4)!;
        deepStrictEqual(ticket.needs, [{ product: 0, level: 4, count: 1 }]);
        g.farm.fields[1].open = true;
        g.genes = 11110;
        for (let i = 0; i < 4; i++) ok(g.modify(0));
        const balance = g.coins;
        g.board[16] = goods(level);
        equal(g.ready(ticket), level === 4);
        equal(g.drag(16, home), 'store');
        ok(!g.ready(ticket) && !g.deliver(ticket));
        equal(g.coins, balance);
        deepStrictEqual(g.allocations(ticket.needs), [[]]);
        const restored = reload(g);
        const tile = restored.takeWarehouse(0);
        ok(tile >= 0);
        equal(restored.deliver(ticket), level === 4);
        equal(restored.coins, balance + (level === 4 ? ticket.gold : 0));
        deepStrictEqual(restored.board[tile], level === 4 ? null : goods(level));
        equal(reload(restored).warehouse.length, 0);
    }
});

test('every gene rank rolls its exact percentages on both outlets using previously stocked goods', t => {
    const g = Game.preset('middle'), source = g.sourceFor(0);
    const expected = [
        [100, 0, 0, 0], [90, 10, 0, 0], [75, 25, 0, 0],
        [60, 30, 10, 0], [40, 35, 25, 0], [20, 40, 25, 15],
    ];
    g.supply.state.genes[0] = 1;
    g.genes = 111110;
    g.supply.dispatch();
    g.supply.seed(600);
    let calls = 0;
    t.mock.method(Math, 'random', () => (calls++ % 100) / 100);
    for (const [i, odds] of expected.entries()) {
        if (i) ok(g.modify(0));
        deepStrictEqual(shotOdds(i + 1), odds);
        for (const product of [0, 6]) {
            const counts = [0, 0, 0, 0];
            for (let j = 0; j < 100; j++) {
                const tile = g.fire(source), item = g.board[tile]!;
                equal(item.product, product);
                ++counts[item.level - 1];
                ok(g.discard(tile));
            }
            deepStrictEqual(counts, odds);
            equal(g.supply.info(product).stock, 500 - i * 100);
            ok(g.switchSource(source));
        }
    }
    equal(g.genes, 0);
    equal(g.fire(source), -1);
    equal(calls, 1200);
});

test('each successful shot rolls once, and blocked shots never roll or consume stock', t => {
    let rolls = 0;
    t.mock.method(Math, 'random', () => { ++rolls; return .999999; });
    for (const mode of ['middle', 'late', 'complete'] as const) {
        const g = reload(Game.preset(mode));
        const dispenser = g.sourceFor(0);
        const free = g.board.filter(item => !item).length;
        g.supply.seed(free);
        const { stock } = g.supply.info(0), before = rolls;
        for (let i = 0; i < free; i++) {
            const tile = g.fire(dispenser);
            deepStrictEqual(g.board[tile], goods(mode === 'middle' ? 2 : mode === 'late' ? 3 : 4));
        }
        equal(g.fire(dispenser), -1);
        equal(g.supply.info(0).stock, stock - free);
        deepStrictEqual(reload(g).board, g.board);
        equal(rolls - before, free);
    }
});

function dayTwo() {
    const g = built();
    g.supply.seed(3);
    const ticket = g.current()[0];
    ok(g.prepareTicket(ticket) && g.deliver(ticket) && g.confirmDay());
    equal(g.day, 2);
    return g;
}

test('a full board defers a new dispenser until the player stores a piece', () => {
    const g = dayTwo();
    g.farm.fields[1].open = g.farm.fields[2].open = true;
    equal(g.blueprint, undefined);
    for (const ticket of g.current()) ok(g.prepareTicket(ticket) && g.deliver(ticket));
    ok(g.confirmDay());
    equal(g.day, 3);
    g.board = g.board.map(c => c ?? goods());
    const before = g.board.slice();
    equal(g.blueprint, 3);
    ok(!g.build(3));
    deepStrictEqual(g.board, before);
    ok(!g.supply.info(1).open);
    equal(g.drag(16, home), 'store');
    ok(g.build(3));
    const restored = reload(g);
    equal(restored.sourceFor(1), 16);
    deepStrictEqual(restored.warehouse, [goods()]);
    equal(restored.warehouseIndex, home);
});

test('genes affect pending stock but preserve seals and previously fired goods', t => {
    t.mock.method(Math, 'random', () => .95);
    const g = dayTwo();
    equal(g.drag(g.fire(center), home), 'store');
    const first = g.fire(center);
    const before = g.board.slice();
    g.genes = 110;
    ok(!g.modify(0)); // Day two alone cannot unlock the dairy.
    g.farm.fields[1].open = true;
    ok(g.modify(0) && g.modify(0));
    const milk = 19;
    equal(unlockDay(milk), 8);
    deepStrictEqual(g.board, before);
    equal(g.board[milk]?.kind, 'seal');
    ok(!g.visible(milk) && !g.visible(12));
    equal(g.drag(home, milk), '');
    const restored = reload(g);
    deepStrictEqual(restored.board, before);
    deepStrictEqual(restored.board[first], goods());
    deepStrictEqual(restored.warehouse, [goods()]);
    deepStrictEqual(restored.board[restored.fire(center)], goods(2));
    deepStrictEqual(restored.board[restored.takeWarehouse(0)], goods());
    equal(restored.drag(first, 15), 'unseal');
});

test('a gene upgrade cannot clear future seals or authorize a warehouse on their cells in a save', () => {
    const g = dayTwo();
    g.farm.fields[1].open = true;
    g.genes = 110;
    ok(g.modify(0) && g.modify(0));
    equal(reload(g).warehouseIndex, home);
    for (const cell of [19, 12]) {
        const copy = reload(g);
        ok(unlockDay(cell) > copy.day);
        copy.board[cell] = null;
        ok(new Game(copy.save()).loadFailed);
        equal(copy.drag(home, cell), 'move');
        ok(new Game(copy.save()).loadFailed);
    }
});

test('legacy level five and six stock follows current odds while placed pieces retain their levels', t => {
    const g = Game.preset('complete'), source = g.sourceFor(0);
    g.board[16] = goods(6);
    g.warehouse.push(goods(5));
    g.supply.state.stock[2] = [0, 0, 0, 0, 1, 1];
    let rolls = 0;
    t.mock.method(Math, 'random', () => rolls++ ? .99 : .01);
    const restored = reload(g);
    equal(restored.supply.info(0).stock, 2);
    equal(rolls, 0);
    deepStrictEqual(restored.board[restored.fire(source)], goods(1));
    deepStrictEqual(restored.board[restored.fire(source)], goods(4));
    const final = reload(restored);
    equal(final.supply.info(0).stock, 0);
    deepStrictEqual(final.board[16], goods(6));
    deepStrictEqual(final.warehouse, [goods(5)]);
    equal(rolls, 2);
});

test('an invalid warehouse cannot import balances or items', () => {
    const data = JSON.parse(built().save());
    data.coins = 83;
    data.genes = 702;
    data.board[center - 1] = goods(7);
    for (const warehouse of [undefined, null, [null], [data.board[home]]]) {
        const g = new Game(JSON.stringify({ ...data, warehouse }));
        ok(g.loadFailed);
        equal(g.coins, 0);
        equal(g.genes, 0);
        equal(g.warehouseIndex, home);
        equal(g.board[center - 1], null);
    }
});

test('on a full board all actions that free tiles preserve the warehouse and dispenser', () => {
    for (const action of ['merge', 'unseal', 'delivery', 'discard']) {
        const data = JSON.parse(built().save());
        data.board = data.board.map((c: Item | null) => c ?? goods());
        if (action === 'delivery') data.board[16] = goods(3);
        const g = reload(new Game(JSON.stringify(data)));
        deepStrictEqual(g.board, data.board);
        equal(g.warehouseIndex, home);
        equal(g.fire(center), -1);
        if (action === 'merge') equal(g.drag(16, 17), 'merge');
        if (action === 'unseal') equal(g.drag(16, 15), 'unseal');
        if (action === 'delivery') ok(g.deliver(g.current()[0]));
        if (action === 'discard') ok(g.discard(16));
        equal(g.board[16], null, action);
        equal(g.warehouseIndex, home);
        equal(g.board[center]?.kind, 'source');
        if (action === 'merge') deepStrictEqual(g.board[17], goods(2));
        if (action === 'unseal') deepStrictEqual(g.board[15], goods(2));
        if (action === 'delivery') ok(g.coins > 0);
        if (action === 'delivery') ok(g.settling && !g.discard(18));
        else ok(g.discard(18));
        equal(reload(g).board.filter(c => c?.kind === 'warehouse').length, 1);
    }
});

test('invalid warehouse contents and missing or duplicate pieces fail validation', () => {
    const save = JSON.parse(built().save());
    for (const contents of [undefined, null, [null], Array(6).fill(goods()), [goods(13)], [warehouse],
        [save.board[center]], [save.board[15]], [{ kind: 'souvenir', product: 0, level: 1 }],
        [{ kind: 'building', product: 0, level: 5 }]]) {
        ok(new Game(JSON.stringify({ ...save, warehouse: contents })).loadFailed);
    }
    for (const tile of [null, { ...warehouse, level: 2 }, { ...warehouse, product: 1 }]) {
        const board = save.board.slice();
        board[home] = tile;
        ok(new Game(JSON.stringify({ ...save, board })).loadFailed);
    }
    save.board[16] = warehouse;
    ok(new Game(JSON.stringify(save)).loadFailed);
});
