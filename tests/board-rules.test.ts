import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import {
    center, columns, initialBoard, maxGoodsLevel, productRoute, regions, unlockDay,
    type Item,
} from '../cocos/assets/scripts/Config';
import { emptyNear, previewDrag, visible } from '../cocos/assets/scripts/board/BoardRules';

const goods = (product: number, level: number): Item => ({ kind: 'goods', product, level });

test('the 15 starting tiles are surrounded by 12 connected, disjoint product regions', () => {
    const board = initialBoard();
    equal(board.length, 7 * 9);
    equal(columns, 7);
    equal(board[center], null);
    equal(board[32]?.kind, 'warehouse');
    equal(board.filter(c => !c).length, 14);
    deepStrictEqual(board.flatMap((item, i) => item?.kind !== 'seal' ? [i] : []),
        [16, 17, 18, 23, 24, 25, 30, 31, 32, 37, 38, 39, 44, 45, 46]);
    const seals = board.flatMap((item, i) => item?.kind === 'seal' ? [i] : []);
    equal(seals.length, 48);
    deepStrictEqual(regions.flatMap(r => r.cells).sort((a, b) => a - b), seals);
    deepStrictEqual(regions.map(r => r.day), [1, 3, 5, 8, 10, 12, 15, 18, 21, 24, 27, 30]);
    regions.forEach(({ cells, day }, index) => {
        equal(cells.length, 4);
        const connected = new Set([cells[0]]);
        for (const i of connected) {
            for (const j of cells) {
                if (Math.abs(i % columns - j % columns) +
                    Math.abs(Math.floor(i / columns) - Math.floor(j / columns)) === 1) connected.add(j);
            }
        }
        equal(connected.size, cells.length);
        for (const i of cells) {
            const seal = board[i]!;
            equal(unlockDay(i), day);
            equal(seal.product, productRoute[index]);
            ok(Number.isInteger(seal.level) && seal.level > 0 && seal.level < maxGoodsLevel);
            equal(visible(board, i, day - 1), false);
        }
    });
});

test('date and orthogonal exploration are both required, with no wrap between rows', () => {
    const board = initialBoard();
    deepStrictEqual(board.flatMap((item, i) => item?.kind === 'seal' && visible(board, i) ? [i] : []), [15, 22]);
    board[16] = goods(1, 1);
    equal(previewDrag(board, 16, 9), '');
    equal(previewDrag(board, 16, 9, 0, 2), '');
    equal(previewDrag(board, 16, 9, 0, 3), 'unseal');
    equal(visible(board, 2, 3), false);
    board[9] = goods(1, 2);
    equal(visible(board, 2, 2), false);
    equal(visible(board, 2, 3), true);
    board[13] = null;
    equal(visible(board, 14, 68), false);
    equal(visible(board, 13, 1), true);
    equal(previewDrag(board, 16, 13), 'move');
    equal(visible(board, 12, 1), false);
    equal(visible(board, -1), false);
    equal(visible(board, board.length), false);
});

test('the first shot can unseal a pair of butter tiles, but higher grades cannot skip a seal', () => {
    const board = initialBoard();
    board[center] = { kind: 'source', product: 0, level: 1 };
    const slot = emptyNear(board, center);
    equal(slot, center - columns);
    board[slot] = goods(1, 1);
    equal(previewDrag(board, slot, 15), '');
    board[slot] = goods(0, 2);
    equal(previewDrag(board, slot, 15), '');
    board[slot] = goods(0, 1);
    equal(previewDrag(board, slot, 15), 'unseal');
    board[15] = goods(0, 2);
    board[slot] = null;
    equal(previewDrag(board, 15, 22), 'unseal');
    board[16] = goods(0, maxGoodsLevel);
    board[17] = goods(0, maxGoodsLevel);
    equal(previewDrag(board, 16, 17), '');
});

test('each region can be cleared by its launch day, including after a gene upgrade', () => {
    for (let rank = 1; rank <= 6; rank++) {
        const board = initialBoard();
        // Even if the player built all dispensers before exploring, eight working slots remain.
        for (let product = 0; product < 6; product++) {
            board[emptyNear(board, center)] = { kind: 'source', product, level: 1 };
        }
        for (const [index, { day, cells }] of regions.entries()) {
            const product = productRoute[index];
            for (const i of cells) if (board[i]!.level < rank) board[i] = null;
            function make(level: number): number {
                if (level === rank) {
                    const slot = emptyNear(board, center);
                    ok(slot >= 0);
                    board[slot] = goods(product, level);
                    return slot;
                }
                const a = make(level - 1), b = make(level - 1);
                equal(previewDrag(board, a, b, 0, day), 'merge');
                board[a] = null;
                board[b] = goods(product, level);
                return b;
            }
            while (cells.some(i => board[i])) {
                const target = cells.find(i => board[i] && visible(board, i, day));
                ok(target !== undefined, `No path on day ${day} at gene level ${rank}`);
                const from = make(board[target]!.level);
                equal(previewDrag(board, from, target, 0, day), 'unseal');
                board[from] = null;
                board[target] = null; // Result sold or discarded before trying the next seal.
            }
        }
        equal(board.filter(c => c?.kind === 'seal').length, 0);
    }
});
