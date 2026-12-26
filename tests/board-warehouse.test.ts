import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { center, unlockDay, warehouseCapacity } from '../assets/scripts/Config';
import type { Item } from '../assets/scripts/Config';
import { Game } from '../assets/scripts/Game';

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
    ok(g.build(0) && g.build(2));
    return g;
}

test('first construction leaves the warehouse movable alongside the new dispenser', () => {
    const g = Game.preset('start');
    equal(g.warehouseIndex, home);
    equal(g.board[center], null);
    ok(g.build(0));
    equal(g.board[center], null);
    ok(g.build(2));
    equal(g.warehouseIndex, home);
    equal(g.board[center]?.kind, 'source');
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
        ['start', 1, 5], ['middle', 8, 6], ['late', 68, 10], ['complete', 100, 10],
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

test('exact and higher-grade goods cannot fulfill a ticket until retrieved', () => {
    for (const level of [3, 6]) {
        const g = built(), ticket = g.current()[0];
        g.board[16] = goods(level);
        ok(g.ready(ticket));
        equal(g.drag(16, home), 'store');
        ok(!g.ready(ticket) && !g.deliver(ticket));
        equal(g.coins, 0);
        deepStrictEqual(g.allocations(ticket.needs), [[]]);
        const restored = reload(g);
        ok(restored.takeWarehouse(0) >= 0 && restored.deliver(ticket));
        equal(restored.coins, ticket.gold);
        equal(reload(restored).warehouse.length, 0);
    }
});

test('each upgraded shot spends one unit and fills exactly one free tile with goods', () => {
    for (const mode of ['middle', 'late', 'complete'] as const) {
        const g = reload(Game.preset(mode));
        const dispenser = g.sourceFor(0);
        const free = g.board.filter(item => !item).length;
        g.supply.seed(free);
        const { stock, rank } = g.supply.info(0);
        for (let i = 0; i < free; i++) {
            const tile = g.fire(dispenser);
            deepStrictEqual(g.board[tile], goods(rank));
        }
        equal(g.fire(dispenser), -1);
        equal(g.supply.info(0).stock, stock - free);
        deepStrictEqual(reload(g).board, g.board);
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

test('early gene clearance creates a usable slot, preserving old grades in the factory and warehouse', () => {
    const g = dayTwo();
    equal(g.drag(g.fire(center), home), 'store');
    g.genes = 110;
    ok(!g.modify(0)); // Day two alone cannot unlock the dairy.
    g.farm.fields[1].open = true;
    ok(g.modify(0) && g.modify(0));
    const milk = 19;
    equal(unlockDay(milk), 8);
    equal(g.board[milk], null);
    ok(g.visible(milk) && !g.visible(12));
    equal(g.drag(home, milk), 'move');
    g.supply.seed(1);
    const restored = reload(g);
    equal(restored.warehouseIndex, milk);
    deepStrictEqual(restored.warehouse, [goods()]);
    const count = restored.supply.state.stock[2][0];
    ok(count > 0);
    for (let i = 0; i < count; ++i) deepStrictEqual(restored.board[restored.fire(center)], goods());
    deepStrictEqual(restored.board[restored.fire(center)], goods(3));
    deepStrictEqual(restored.board[restored.takeWarehouse(0)], goods());
});

test('warehouse saves from earlier economies are rejected without importing balances', () => {
    const old = JSON.parse(built().save());
    old.coins = 83;
    equal(old.v, 10);
    old.genes = 702;
    old.board[center - 1] = goods(7);
    for (const v of [9, 6, 5, 4, 3, 2]) {
        if (v === 2) {
            delete old.warehouse;
            old.board[home] = null;
        }
        const g = new Game(JSON.stringify({ ...old, v }));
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
        if (action === 'delivery') data.board[16] = goods(6);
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
