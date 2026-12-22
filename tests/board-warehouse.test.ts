import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { startingCoins } from '../assets/scripts/farm/FarmGrowth';
import { center, warehouseCapacity } from '../assets/scripts/Config';
import type { Item } from '../assets/scripts/Config';
import { Game } from '../assets/scripts/Game';
import { quickPartner } from '../assets/scripts/orders/OrderPlan';

const home = center + 1;
const goods = (level = 1): Item => ({ kind: 'goods', product: 0, level });
const warehouse: Item = { kind: 'warehouse', product: 0, level: 1 };

function reload(g: Game) {
    const restored = new Game(g.save());
    ok(!restored.loadFailed);
    return restored;
}

test('new games and all presets keep one movable warehouse beside the first dispenser', () => {
    for (const mode of ['start', 'middle', 'late', 'complete'] as const) {
        const g = Game.preset(mode);
        equal(g.warehouseIndex, home);
        equal(g.board.filter(c => c?.kind === 'warehouse').length, 1);
        equal(g.board[center]?.kind, 'source');
        equal(g.warehouse.length, 0);
        if (mode === 'start') equal(g.board.filter(c => !c).length, 12);
        equal(g.drag(center, home), 'swap');
        equal(g.warehouseIndex, center);
        equal(g.board[home]?.kind, 'source');
        equal(g.drag(center, home), 'swap');
        equal(g.warehouseIndex, home);
        equal(g.drag(home, 17), 'move');
        equal(g.drag(17, 17), '');
        ok(!g.discard(17));
        const restored = reload(g);
        equal(restored.warehouseIndex, 17);
        equal(restored.board[center]?.kind, 'source');
    }
});

test('a warehouse exchanges positions when dragged, but accepts at most five individual items', () => {
    const g = new Game();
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
    const g = new Game();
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

test('stored goods cannot fulfill orders or merge until returned', () => {
    const g = new Game(), ticket = g.current()[0];
    ok(g.prepareTicket(ticket));
    const tile = g.allocations(ticket.needs)[0][0];
    equal(g.drag(tile, home), 'store');
    ok(!g.ready(ticket) && !g.deliver(ticket));
    equal(g.coins, startingCoins);
    g.board[16] = { ...g.warehouse[0] };
    equal(quickPartner(g, 16), -1);
    ok(g.discard(16));
    ok(g.takeWarehouse(0) >= 0 && g.deliver(ticket));
    equal(reload(g).warehouse.length, 0);
});

test('old saves release retired slots and preserve goods, facilities and progress', () => {
    const source = Game.preset('middle');
    source.board[17] = goods(5);
    const old = JSON.parse(source.save());
    old.depot = Array.from({ length: 3 }, () => [1, 2, 3, 4]);
    old.collection = { seed: 42 };
    old.board[16] = { kind: 'building', product: 0, level: 1 };
    old.board[18] = { kind: 'souvenir', product: 0, level: 2 };
    old.warehouse = [goods(6), old.board[18], goods(3), old.board[16]];
    old.factory.souvenirs = [1, 0, 0, 0, 0, 0];
    old.factory.products[0].materials = [1];
    const restored = new Game(JSON.stringify(old));
    ok(!restored.loadFailed);
    deepStrictEqual(restored.board, source.board);
    deepStrictEqual(restored.warehouse, [goods(6), goods(3)]);
    deepStrictEqual(restored.done, source.done);
    equal(restored.coins, source.coins);
    equal(restored.cash, source.cash);
    const saved = JSON.parse(restored.save());
    ok(!('depot' in saved || 'collection' in saved));
    ok(!('souvenirs' in saved.factory || 'materials' in saved.factory.products[0]));
    deepStrictEqual(reload(restored).warehouse, restored.warehouse);
});

test('each upgraded shot spends one unit and fills exactly one free tile with goods', () => {
    for (const mode of ['middle', 'late', 'complete'] as const) {
        const g = reload(Game.preset(mode));
        const line = g.factory.state.products[0];
        const free = g.board.filter(item => !item).length, stock = line.stock;
        for (let i = 0; i < free; i++) {
            const tile = g.fire(center);
            deepStrictEqual(g.board[tile], goods(line.rank));
        }
        equal(g.fire(center), -1);
        equal(line.stock, stock - free);
        deepStrictEqual(reload(g).board, g.board);
    }
});

test('warehouse saves from earlier economies never populate the independent processing slot', () => {
    const old = JSON.parse(new Game().save());
    old.coins = 83;
    old.cash = 702;
    old.board[center - 1] = goods(7);
    delete old.processing;
    for (const v of [3, 2]) {
        if (v === 2) {
            delete old.warehouse;
            old.board[home] = null;
        }
        const g = new Game(JSON.stringify({ ...old, v }));
        ok(g.loadFailed);
        equal(g.coins, 0);
        equal(g.cash, 0);
        equal(g.warehouseIndex, home);
        equal(g.processorIndex, center - 1);
    }
});

test('on a full board all actions that free tiles preserve both movable facilities', () => {
    for (const action of ['merge', 'unseal', 'delivery', 'discard']) {
        const data = JSON.parse(new Game().save());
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
        equal(g.processorIndex, center - 1);
        if (action === 'merge') deepStrictEqual(g.board[17], goods(2));
        if (action === 'unseal') deepStrictEqual(g.board[15], goods(2));
        if (action === 'delivery') ok(g.coins > data.coins);
        ok(g.discard(18));
        equal(reload(g).board.filter(c => c?.kind === 'warehouse').length, 1);
    }
});

test('invalid warehouse contents and missing or duplicate pieces fail validation', () => {
    const save = JSON.parse(new Game().save());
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
