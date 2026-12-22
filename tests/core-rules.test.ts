import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game, orders } from '../assets/scripts/Game';
import { center, initialBoard, materials, maxGoodsLevel } from '../assets/scripts/Config';
import { emptyNear, previewDrag, visible } from '../assets/scripts/board/BoardRules';
import { activeWave, currentOrders, regularDone, stars, waveLocked } from '../assets/scripts/orders/OrderProgress';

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

test('an alternative host or a later repair opens a wave but keeps customer chains', () => {
    const progress = {};
    const done = ['R1', 'R2', 'R3', 'R4', 'F1', 'F2', 'F3', 'H1'];
    const target = orders.find(o => o.id === 'R5')!;
    const wave = activeWave(done, 3);
    deepStrictEqual(wave, { stage: 2, index: 0, total: 2, after: ['N2', 'H2'] });
    equal(waveLocked(target, wave), true);
    equal(waveLocked(target, activeWave(done, 4)), false);
    done.push('H2');
    const ids = currentOrders(progress, done, 3).map(o => o.id);
    ok(ids.includes('R5') && ids.includes('H3') && ids.includes('N1'));
    ok(!ids.includes('H4') && !ids.includes('N3'));
});

test('stars and regular order count count different milestones', () => {
    const done = ['N1', 'N2', 'N3', 'N4'];
    equal(stars(done, 'N'), 3);
    equal(regularDone([...done, 'J1']), 4);
});

test('the fresh save namespace rejects legacy payloads and incorrect balances', () => {
    const data = JSON.parse(new Game().save());
    equal(data.v, 8);
    for (const change of [{v: 7}, {coins: -1}, {cash: -1}, {cash: 0.3}, {at: -10}, {cash: 2 ** 54}])
        ok(new Game(JSON.stringify({ ...data, ...change })).loadFailed);
});

test('invalid issued recipes, source ranks and missing predecessors still reject the save', () => {
    const data = JSON.parse(new Game().save());
    const invalid = (changes: object) => new Game(JSON.stringify({ ...data, ...changes })).loadFailed;
    equal(invalid({ progress: { issued: { R1: [99] } } }), true);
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
