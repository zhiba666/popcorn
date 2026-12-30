import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../cocos/assets/scripts/Game';
import { saveKey, saveVersion } from '../cocos/assets/scripts/SaveData';
import { center, initialBoard, maxGoodsLevel } from '../cocos/assets/scripts/Config';
import { emptyNear, previewDrag, visible } from '../cocos/assets/scripts/board/BoardRules';
import { dayOrders } from '../cocos/assets/scripts/orders/OrderProgress';

test('board queries preserve row boundaries, nearest-tile tie breaking and drag limits', () => {
    const board = initialBoard();
    equal(emptyNear(board, center), center);
    board[center] = { kind: 'source', product: 0, level: 1 };
    equal(emptyNear(board, center), 24);
    equal(visible(board, 0), false);
    equal(visible(board, 15), true);
    board[24] = { kind: 'goods', product: 0, level: 1 };
    equal(previewDrag(board, 24, 15), 'unseal');
    equal(board[15]?.kind, 'seal');
    equal(emptyNear(board, center), center - 1);
    board[center - 1] = board[24];
    equal(emptyNear(board, center), 38);

    board.fill({ kind: 'seal', product: 0, level: 1 });
    board[6] = { kind: 'goods', product: 0, level: 1 };
    equal(visible(board, 7), false);
    equal(previewDrag(board, 6, 7), '');
    equal(emptyNear(board, center), -1);
    board[7] = board[6] = { kind: 'goods', product: 0, level: maxGoodsLevel };
    equal(previewDrag(board, 6, 7), '');
});

test('purchasing a production machine cannot reroll the day or create extra orders', () => {
    const g = new Game(), opening = dayOrders(1);
    equal(opening.length, 1);
    ok(!g.build(2) && !g.build(3));
    equal(g.missingField, '玉米田');
    ok(!g.buildReady && !g.build(0));
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    deepStrictEqual(g.current(), opening);
    ok(!g.confirmDay() && !g.build(3));
    ok(g.prepareTicket(opening[0]) && g.deliver(opening[0]));
    equal(g.blueprint, undefined);
    ok(g.confirmDay());
    deepStrictEqual(g.current(), dayOrders(2));
    equal(g.blueprint, undefined);
    g.farm.fields[1].open = g.farm.fields[2].open = true;
    ok(!g.build(3) && !g.buildReady);
    for (const order of g.current()) ok(g.prepareTicket(order) && g.deliver(order));
    equal(g.reward().blueprint, 1);
    ok(!g.build(3));
    ok(g.confirmDay());
    equal(g.blueprint, 3);
    ok(g.build(3));
    deepStrictEqual(g.current(), dayOrders(3));
});

test('the installed save key remains stable and invalid states are rejected', () => {
    equal(saveKey, 'popcorn-economy-v15');
    const data = JSON.parse(new Game().save());
    equal(data.v, saveVersion);
    for (const change of [{v: undefined}, {v: saveVersion - 1}, {genes: -1}, {day: 0}, {coins: -1}, {cash: -1}, {cash: 0.3}, {at: -10}, {cash: 2 ** 54}])
        ok(new Game(JSON.stringify({ ...data, ...change })).loadFailed);
});

test('invalid customer progress and inconsistent source ranks still reject the save', () => {
    const data = JSON.parse(new Game().save());
    const invalid = (changes: object) => new Game(JSON.stringify({ ...data, ...changes })).loadFailed;
    for (const done of [['R1', 'R1'], ['F1'], ['R11'], ['R1', 'R3'], ['B1', 'R10'], ['X1']])
        ok(invalid({ done }), JSON.stringify(done));
    equal(invalid({ done: ['R2'] }), true);
    const g = new Game();
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    Object.assign(data, JSON.parse(g.save()));
    equal(invalid({}), false);
    data.board[center].level++;
    equal(invalid({}), true);
});

test('a full board blocks a new dispenser without charging either currency or consuming the blueprint', () => {
    const g = new Game();
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    for (let day = 1; day <= 2; day++) {
        for (const order of g.current()) ok(g.prepareTicket(order) && g.deliver(order));
        ok(g.confirmDay());
    }
    g.farm.fields[1].open = g.farm.fields[2].open = true;
    const slot = g.board.indexOf(null);
    ok(slot >= 0);
    g.board = g.board.map(c => c ?? { kind: 'goods', product: 0, level: 1 });
    const before = [g.cash, g.coins];
    ok(!g.build(3));
    equal(g.blueprint, 3);
    g.board[slot] = null;
    ok(g.build(3));
    deepStrictEqual([g.cash, g.coins], before);
    equal(g.board.at(slot)?.kind, 'source');
    equal(g.factory.info(1).stock, 0);
    ok(!new Game(g.save()).loadFailed);
});
