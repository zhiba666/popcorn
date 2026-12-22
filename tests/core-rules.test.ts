import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../assets/scripts/Game';
import { center, initialBoard, materials, maxGoodsLevel } from '../assets/scripts/Config';
import { emptyNear, previewDrag, visible } from '../assets/scripts/board/BoardRules';
import { currentOrders, validOrderProgress } from '../assets/scripts/orders/OrderProgress';

test('board queries preserve row boundaries, nearest-tile tie breaking and drag limits', () => {
    const board = initialBoard();
    equal(emptyNear(board, center), 24);
    equal(visible(board, 0), false);
    equal(visible(board, 15), true);
    board[24] = { kind: 'goods', product: 0, level: 1 };
    equal(previewDrag(board, 24, 15), 'unseal');
    equal(board[15]?.kind, 'seal');
    equal(emptyNear(board, center), 38);

    board.fill({ kind: 'seal', product: 0, level: 1 });
    board[6] = { kind: 'goods', product: 0, level: 1 };
    equal(visible(board, 7), false);
    equal(previewDrag(board, 6, 7), '');
    equal(emptyNear(board, center), -1);
    board[7] = board[6] = { kind: 'goods', product: 0, level: maxGoodsLevel };
    equal(previewDrag(board, 6, 7), '');
    board[7] = board[6] = { kind: 'building', product: 0, level: materials[0].length };
    equal(previewDrag(board, 6, 7), 'swap');
    board[7] = board[6] = { kind: 'souvenir', product: 0, level: 6 };
    equal(previewDrag(board, 6, 7), 'merge');
});

test('production lines open three independent customers even when none of the previous group have finished', () => {
    const done = ['R1', 'R2', 'R3'];
    ok(validOrderProgress(done, 1));
    deepStrictEqual(currentOrders(done, 1).map(o => o.id), ['R4', 'B1', 'D1']);
    deepStrictEqual(currentOrders(done, 2).map(o => o.id), ['R4', 'B1', 'D1', 'F1', 'L1', 'A1']);
    done.push('F1');
    equal(validOrderProgress(done, 1), false);
    equal(validOrderProgress(done, 2), true);
});

test('the fresh save namespace rejects legacy payloads and incorrect balances', () => {
    const data = JSON.parse(new Game().save());
    equal(data.v, 9);
    for (const change of [{v: 7}, {v: 8}, {coins: -1}, {cash: -1}, {cash: 0.3}, {at: -10}, {cash: 2 ** 54}])
        ok(new Game(JSON.stringify({ ...data, ...change })).loadFailed);
});

test('invalid customer progress and inconsistent source ranks still reject the save', () => {
    const data = JSON.parse(new Game().save());
    const invalid = (changes: object) => new Game(JSON.stringify({ ...data, ...changes })).loadFailed;
    for (const done of [['R1', 'R1'], ['F1'], ['R11'], ['R1', 'R3'], ['B1', 'R10'], ['X1']])
        ok(invalid({ done }), JSON.stringify(done));
    equal(invalid({ done: ['R2'] }), true);
    data.board[center].level++;
    equal(invalid({}), true);
});

test('construction needs space, the previous line and cash, but no order milestone', () => {
    const g = new Game();
    equal(g.upgradeBlock(0, 'rank')?.code, 'seal');
    equal(g.upgradeBlock(1, 'speed')?.code, 'locked');
    equal(g.upgradeBlock(2, 'repair')?.code, 'previousLine');
    equal(g.upgradeBlock(1, 'repair')?.code, 'cash');
    const slot = g.board.indexOf(null);
    g.board = g.board.map(c => c ?? { kind: 'goods', product: 0, level: 1 });
    g.cash = 1000;
    equal(g.upgradeBlock(1, 'repair')?.code, 'boardFull');
    ok(!g.buy(1, 'repair'));
    equal(g.cash, 1000);
    g.board[slot] = null;
    ok(g.buy(1, 'repair'));
    equal(g.cash, 0);
    equal(g.board[slot]?.kind, 'source');
    equal(g.done.length, 0);
    equal(g.factory.info(1).stock, 8);
    ok(!new Game(g.save()).loadFailed);
});
