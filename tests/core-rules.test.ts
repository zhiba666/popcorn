import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game, orders } from '../assets/scripts/Game';
import type { UpgradeBlock } from '../assets/scripts/Game';
import { center, initialBoard, materials, maxGoodsLevel } from '../assets/scripts/Config';
import { emptyNear, previewDrag, visible } from '../assets/scripts/board/BoardRules';
import { activeWave, currentOrders, firstDeliveryBonus, regularDone, stars, waveLocked } from '../assets/scripts/orders/OrderProgress';
import { drawPanel } from '../assets/scripts/workshop/FactoryPanel';
import { recorder } from './cocosDrawing';

test('board queries preserve row boundaries, nearest-tile tie breaking and drag limits', () => {
    const board = initialBoard();
    equal(emptyNear(board, center), 24);
    equal(visible(board, 0), false);
    equal(visible(board, 15), true);
    board[24] = { kind: 'goods', product: 0, level: 1 };
    equal(previewDrag(board, 24, 15), 'unseal');
    equal(board[15]?.kind, 'seal');
    equal(emptyNear(board, center), 30);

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

test('an alternative host, an older shop or a later repair opens a wave but keeps customer chains', () => {
    const progress = { orderBook: 3 } as const;
    const done = ['R1', 'R2', 'R3', 'R4', 'F1', 'F2', 'F3', 'H1'];
    const target = orders.find(o => o.id === 'R5')!;
    const wave = activeWave(progress, done, 3);
    deepStrictEqual(wave, { stage: 2, index: 0, total: 2, after: ['N2', 'H2'] });
    equal(waveLocked(target, wave), true);
    equal(waveLocked(target, activeWave(progress, done, 4)), false);
    equal(waveLocked(target, activeWave({ ...progress, openThrough: 2 }, done, 3)), false);
    done.push('H2');
    const ids = currentOrders(progress, done, 3).map(o => o.id);
    ok(ids.includes('R5') && ids.includes('H3') && ids.includes('N1'));
    ok(!ids.includes('H4') && !ids.includes('N3'));
});

test('stars, regular order count and production bonuses count different milestones', () => {
    const done = ['N1', 'N2', 'N3', 'N4'];
    equal(stars(done, 'N'), 3);
    equal(regularDone([...done, 'J1']), 4);
    const bonus = (id: string) => firstDeliveryBonus(done, orders.find(o => o.id === id)!);
    equal(bonus('N5'), 0);
    equal(bonus('H1'), 60);
    done.push('H1');
    equal(bonus('T1'), 0);
});

test('v5 restores discoveries and grants depot materials once, then writes v7 fields in order', () => {
    const legacy = JSON.parse(new Game().save());
    delete legacy.farm;
    delete legacy.depot;
    Object.assign(legacy, { v: 5, done: ['R1'], tracked: 'R2', discoveries: [{}], parts: [0, 0, 0, 0, 0] });
    const g = new Game(JSON.stringify(legacy));
    equal(g.loadFailed, false);
    equal(g.hasCreated(0, 6), true);
    equal(g.depot[0][0], 4);
    const saved = g.save();
    const data = JSON.parse(saved);
    equal(data.v, 7);
    deepStrictEqual(Object.keys(data), ['v', 'progress', 'farm', 'depot', 'collection', 'discoveries', 'at',
        'factory', 'board', 'coins', 'done', 'sound', 'music']);
    const restored = new Game(saved);
    equal(restored.loadFailed, false);
    deepStrictEqual(restored.done, ['R1']);
    deepStrictEqual(restored.depot, g.depot);
    equal(restored.hasCreated(0, 6), true);
});

test('v6 combines both balances once and ignores a separate demo after the farm was integrated', () => {
    const old = JSON.parse(new Game().save());
    Object.assign(old, { v: 6, coins: 940 });
    Object.assign(old.farm, { v: 5, coins: 60 });
    const demo = JSON.stringify({ v: 2, coins: 300, fields: [0, 0, 0].map(level => ({ level, gathered: 0 })) });
    const loaded = new Game(JSON.stringify(old), demo);
    equal(loaded.loadFailed, false);
    equal(loaded.importedFarm, false);
    equal(loaded.coins, 1000);
    ok(loaded.buy(0, 'speed'));
    equal(loaded.farm.coins, 0);
    ok(loaded.fire(center) >= 0);
    const saved = JSON.parse(loaded.save());
    equal(saved.coins, 1);
    equal(saved.farm.v, 6);
    equal('coins' in saved.farm, false);
    const restored = new Game(JSON.stringify(saved), demo);
    equal(restored.loadFailed, false);
    equal(restored.coins, 1);
    equal(restored.farm.coins, 1);
});

test('pre-v6 games add a demo balance only after a successful import', () => {
    const old = JSON.parse(new Game().save());
    delete old.farm;
    delete old.depot;
    Object.assign(old, { v: 5, coins: 125, parts: [0, 0, 0, 0, 0] });
    const demo = { v: 1, coins: 85, fields: [1, 0, 0].map(level => ({ level, gathered: 0 })) };
    const loaded = new Game(JSON.stringify(old), JSON.stringify(demo));
    ok(loaded.importedFarm);
    equal(loaded.coins, 210);
    const restored = new Game(loaded.save(), JSON.stringify(demo));
    equal(restored.importedFarm, false);
    equal(restored.coins, 210);
    demo.fields[2].level = 99;
    const failed = new Game(JSON.stringify(old), JSON.stringify(demo));
    equal(failed.importedFarm, false);
    equal(failed.coins, 125);
});

test('missing, negative and overflowing farm balances cannot be silently migrated', () => {
    const old = JSON.parse(new Game().save());
    Object.assign(old, { v: 6, coins: 1 });
    old.farm.v = 5;
    for (const amount of [undefined, -1, 1.5, Number.MAX_SAFE_INTEGER]) {
        old.farm.coins = amount;
        equal(new Game(JSON.stringify(old)).loadFailed, true);
    }
    old.farm.coins = 150;
    old.v = 7;
    equal(new Game(JSON.stringify(old)).loadFailed, true);
});

test('invalid issued recipes, source ranks and missing predecessors still reject the save', () => {
    const data = JSON.parse(new Game().save());
    const invalid = (changes: object) => new Game(JSON.stringify({ ...data, ...changes })).loadFailed;
    equal(invalid({ progress: { orderBook: 3, issued: { R1: [99] } } }), true);
    equal(invalid({ done: ['R2'] }), true);
    data.board[center].level++;
    equal(invalid({}), true);
});

test('the first unmet upgrade requirement drives both eligibility and the legacy message', () => {
    const g = new Game();
    equal(g.upgradeBlock(0, 'rank')?.code, 'seal');
    equal(g.upgradeBlock(1, 'speed')?.code, 'locked');
    equal(g.upgradeBlock(2, 'repair')?.code, 'previousLine');
    g.board = g.board.map(c => c ?? { kind: 'goods', product: 0, level: 1 });
    equal(g.upgradeBlock(1, 'repair')?.code, 'orders');
    g.done = ['R1'];
    deepStrictEqual(g.upgradeBlock(1, 'repair'), { code: 'boardFull', message: '请为发射器留出一格' });
    g.board[24] = null;
    equal(g.upgradeBlock(1, 'repair')?.code, 'coins');
    equal(g.blocked(1, 'repair'), '金币不足');
    equal(g.buy(1, 'repair'), false);
    g.coins = g.quote(1, 'repair').cost;
    equal(g.upgradeBlock(1, 'repair'), undefined);
    equal(g.blocked(1, 'repair'), '');
    ok(g.buy(1, 'repair'));
    equal(g.coins, 0);
    deepStrictEqual(g.board[24], { kind: 'source', product: 1, level: 1 });
    equal(g.upgradeBlock(1, 'repair')?.code, 'alreadyOpen');
});

test('workshop navigation and coin shortfall depend on the code even if text changes', () => {
    const g = new Game();
    const view = { scale: 1, dx: 375, dy: 600, top: 175, bottom: 1081 };
    const screen = recorder();
    function panel(code: UpgradeBlock['code']) {
        screen.clear();
        g.upgradeBlock = () => ({ code, message: '先完成解封，再留出一格' });
        let command = '';
        drawPanel(screen.p, g, { product: 1, device: 'repair' }, view, [], undefined,
            (_x, _y, _w, _h, action) => { command = action; });
        return command;
    }
    equal(panel('orders'), 'orders');
    equal(panel('celebration'), 'orders');
    equal(panel('boardFull'), 'board');
    equal(panel('seal'), 'seal');
    equal(panel('locked'), 'stay');
    equal(panel('coins'), 'stay');
    ok(screen.labels.has('还差 1,000 金币'));
});
