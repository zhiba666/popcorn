import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { center, processingLevel, processingReward, processingSize, productNames } from '../assets/scripts/Config';
import { Game } from '../assets/scripts/Game';
import { startingCoins } from '../assets/scripts/farm/FarmGrowth';
import { saveKey } from '../assets/scripts/Paint';

function reload(g: Game) {
    const restored = new Game(g.save());
    ok(!restored.loadFailed);
    deepStrictEqual(restored.processing, g.processing);
    return restored;
}

function finishBatch(g: Game) {
    while (g.processingProgress < 15) {
        const to = g.processing.cells.findIndex((_, i) => g.processingPartner(i) >= 0);
        ok(to >= 0);
        const before = g.processingProgress;
        equal(g.dragProcessing(g.processingPartner(to), to), 'merge');
        equal(g.processingProgress, before + 1);
        const units = g.processing.cells.reduce((sum, c) => sum + (c ? 2 ** (c.level - 1) : 0), 0);
        equal(units, 16);
    }
    deepStrictEqual(g.processing.cells.filter(Boolean),
        [{ kind: 'goods', product: g.processing.product, level: 5 }]);
}

test('every preset keeps one freely movable processor next to the original dispenser', () => {
    for (const mode of ['start', 'middle', 'late', 'complete'] as const) {
        const g = Game.preset(mode);
        equal(g.processorIndex, center - 1);
        equal(g.board.filter(item => item?.kind === 'processor').length, 1);
        equal(g.board[center]?.kind, 'source');
        equal(g.warehouseIndex, center + 1);
        if (mode === 'start') equal(g.board.filter(item => !item).length, 12);
        ok(!g.discard(g.processorIndex));
        equal(g.fire(g.processorIndex), -1);
        equal(g.drag(g.processorIndex, g.warehouseIndex), 'swap');
        equal(g.drag(g.warehouseIndex, g.processorIndex), 'swap');
        equal(g.warehouse.length, 0);
        equal(g.drag(center, g.processorIndex), 'swap');
        equal(g.drag(g.processorIndex, 17), 'move');
        g.board[18] = { kind: 'goods', product: 0, level: 1 };
        equal(g.drag(18, 17), 'swap');
        equal(reload(g).processorIndex, 18);
    }
});

test('accepting fills only the 4x4 board, even when the main board is full and stock is empty', () => {
    const g = new Game();
    g.factory.state.products[0].stock = 0;
    g.board = g.board.map(item => item ?? { kind: 'goods', product: 0, level: 2 });
    const before = g.board.slice();
    equal(processingSize, 4);
    equal(processingLevel, 5);
    equal(g.processing.cells.length, 0);
    ok(!g.deliverProcessing());
    ok(g.acceptProcessing());
    ok(!g.acceptProcessing());
    equal(g.processing.cells.length, 16);
    equal(new Set(g.processing.cells).size, 16);
    ok(g.processing.cells.every(c => c?.kind === 'goods' && c.product === 0 && c.level === 1));
    equal(g.count(0, 1), 0);
    equal(g.processingProgress, 0);
    finishBatch(g);
    equal(g.count(0, 5), 0);
    ok(g.deliverProcessing());
    deepStrictEqual(g.board, before);
    equal(g.warehouse.length, 0);
    equal(g.factory.totalStock, 0);
});

test('only matching pieces merge and a double tap targets the closest partner in the small grid', () => {
    const g = new Game();
    equal(g.dragProcessing(0, 1), '');
    ok(g.acceptProcessing());
    for (const [from, to] of [[-1, 1], [0, 16], [0, 0], [1.5, 3]]) equal(g.dragProcessing(from, to), '');
    equal(g.processingPartner(5), 1);
    equal(g.dragProcessing(1, 5), 'merge');
    equal(g.processingPartner(5), -1);
    equal(g.processingPartner(1), -1);
    equal(g.dragProcessing(1, 0), '');
    equal(g.dragProcessing(5, 1), 'move');
    equal(g.dragProcessing(1, 0), 'swap');
    equal(g.processing.cells[0]?.level, 2);
    equal(g.processing.cells[1]?.level, 1);
    equal(g.processingProgress, 1);
    ok(!g.deliverProcessing() && !g.acceptProcessing());
    const restored = reload(g);
    finishBatch(restored);
    equal(restored.coins, startingCoins);
    ok(reload(restored).deliverProcessing());
});

test('clicking delivery once pays coins only and offers a fresh order, including locked flavours', () => {
    let g = new Game();
    const stock = g.factory.totalStock, tickets = g.current();
    for (let i = 0; i < productNames.length; i++) {
        equal(g.processing.product, i);
        ok(g.acceptProcessing());
        finishBatch(g);
        g = reload(g);
        equal(g.coins, startingCoins + i * processingReward);
        ok(g.deliverProcessing() && !g.deliverProcessing());
        equal(g.coins, startingCoins + (i + 1) * processingReward);
        equal(g.processingProgress, 0);
        equal(g.processing.cells.length, 0);
    }
    equal(g.processing.product, 0);
    equal(g.factory.totalStock, stock);
    equal(g.nextProduct, 1);
    deepStrictEqual(g.current(), tickets);
    deepStrictEqual(g.done, []);
    equal(g.cash, 0);
});

test('abandoning a partial or completed batch removes only those pieces and pays nothing', () => {
    const g = new Game();
    g.board[16] = { kind: 'goods', product: 0, level: 1 };
    const before = g.board.slice();
    ok(g.acceptProcessing());
    equal(g.dragProcessing(0, 1), 'merge');
    ok(g.abandonProcessing());
    equal(g.processing.product, 1);
    equal(g.processing.cells.length, 0);
    ok(g.acceptProcessing());
    finishBatch(g);
    ok(g.abandonProcessing());
    ok(!g.deliverProcessing());
    equal(g.coins, startingCoins);
    deepStrictEqual(g.board, before);
    deepStrictEqual(reload(g).processing, { product: 2, cells: [] });
});

test('the independent save rejects old versions, invalid facilities and impossible processing batches', () => {
    equal(saveKey, 'popcorn-economy-v9');
    const g = new Game();
    g.acceptProcessing();
    const data = JSON.parse(g.save());
    equal(data.v, 9);
    const invalid = (patch: object) => ok(new Game(JSON.stringify({ ...data, ...patch })).loadFailed);
    for (const v of [2, 3, 4, 7, 8]) invalid({ v });
    invalid({ processing: undefined });
    invalid({ warehouse: [g.board[g.processorIndex]] });
    for (const item of [null, { kind: 'processor', product: 1, level: 1 }, { kind: 'processor', product: 0, level: 2 }] as const) {
        const board = g.board.slice();
        board[g.processorIndex] = item;
        invalid({ board });
    }
    const board = g.board.slice();
    board[16] = board[g.processorIndex];
    invalid({ board });
    for (const product of [-1, 0.5, productNames.length]) invalid({ processing: { product, cells: [] } });
    invalid({ processing: { product: 0, cells: g.processing.cells.slice(1) } });
    for (const bad of [null, { product: 1 }, { level: 0 }, { level: 2 }, { kind: 'source' }] as const) {
        const cells = g.processing.cells.slice();
        cells[0] = bad && { ...cells[0]!, ...bad };
        invalid({ processing: { product: 0, cells } });
    }
});
