import { test } from 'node:test';
import { deepStrictEqual, equal, match, ok } from 'node:assert/strict';
import { applyDebugAction, debugTimes } from '../cocos/assets/scripts/DebugActions';
import { Game } from '../cocos/assets/scripts/Game';
import { newWorker } from '../cocos/assets/scripts/farm/Farm';
import { layout } from '../cocos/assets/scripts/farm/FarmMap';
import { recipe } from '../cocos/assets/scripts/farm/FarmLine';

test('debug coins use the shared wallet and supplies persist', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = new Game();
    g.coins = 7;
    applyDebugAction(g, { kind: 'coins', amount: 1000 });
    equal(g.farm.coins, 1007);
    const before = g.factory.state.supplies.slice();
    applyDebugAction(g, { kind: 'supplies', crop: 'all', amount: 64 });
    applyDebugAction(g, { kind: 'supplies', crop: 2, amount: 0 });
    const restored = new Game(g.save());
    ok(!restored.loadFailed);
    equal(restored.coins, 1007);
    deepStrictEqual(restored.factory.state.supplies, before.map((n, i) => i === 2 ? 0 : n + (i < 8 ? 64 : 0)));
    applyDebugAction(restored, { kind: 'coins', amount: 0 });
    equal(restored.farm.coins, 0);
});

test('clearing raw materials preserves prepaid jobs and restocking only starts base production', () => {
    const g = new Game();
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    applyDebugAction(g, { kind: 'supplies', crop: 0, amount: 8 });
    equal(g.supply.state.units[0].job?.progress, 0);
    equal(g.supplies[0], 7);
    g.advanceTime(30);
    ok(g.supply.fill(2, 1));
    applyDebugAction(g, { kind: 'supplies', crop: 'all', amount: 0 });
    equal(g.supplies[8], 7);
    match(applyDebugAction(g, { kind: 'time', seconds: 60 }), /入库 1 件/);
    applyDebugAction(g, { kind: 'supplies', crop: 2, amount: 5 });
    match(applyDebugAction(g, { kind: 'time', seconds: 600 }), /入库 0 件/);
    ok(!new Game(g.save()).loadFailed);
    ok(g.supply.fill(2, 5));
    match(applyDebugAction(g, { kind: 'time', seconds: 600 }), /入库 5 件/);
});

test('debug time advances farm deliveries and production together without replay on restore', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = new Game(), field = g.farm.fields[0];
    const stock = g.factory.totalStock;
    field.open = field.line.mill = g.farm.loader = true;
    field.workers.push(newWorker(field, 0));
    g.farm.goods[0] = 3;
    Object.assign(g.farm.player, layout.dispatch);
    const initialCash = g.cash;
    for (let i = 0; i < 12; ++i) {
        g.farm.control(.05);
        g.advance(.05, true);
    }
    equal(g.farm.goods[0], 0);
    equal(g.farm.waiting, 1);
    equal(g.farm.shipped[0], 2);
    equal(g.cash, initialCash + 2 * field.line.unitPrice);
    ok(g.build(0) && g.build(2));
    g.supplies[8] = 3;
    ok(g.supply.fill(2, 3));
    for (const { seconds, label } of debugTimes) {
        const start = g.farm.clock;
        ok(applyDebugAction(g, { kind: 'time', seconds }).includes(label));
        equal(g.farm.clock, start + seconds);
    }
    ok(field.gathered > 0 && g.factory.totalStock > stock + 1);
    equal(field.line.output, recipe.capacity);
    equal(g.farm.shipped[0], 3);
    equal(g.cash, initialCash + 3 * field.line.unitPrice);
    const restored = new Game(g.save());
    ok(!restored.loadFailed);
    equal(restored.offline, 0);
    equal(restored.farm.clock, g.farm.clock);
    equal(restored.cash, g.cash);
    equal(restored.farm.shipped[0], 3);
    deepStrictEqual(restored.factory.state, JSON.parse(g.save()).factory);
});

test('invalid debug inputs, overflows and failed loads leave the game untouched', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = new Game();
    g.coins = 1;
    g.farm.incoming[2] = 1;
    const initial = g.save();
    applyDebugAction(g, { kind: 'coins', amount: Number.MAX_SAFE_INTEGER });
    applyDebugAction(g, { kind: 'coins', amount: -1 });
    applyDebugAction(g, { kind: 'supplies', crop: 2, amount: Number.MAX_SAFE_INTEGER });
    applyDebugAction(g, { kind: 'supplies', crop: 'all', amount: 0.5 });
    applyDebugAction(g, { kind: 'supplies', crop: 8, amount: 0 });
    applyDebugAction(g, { kind: 'time', seconds: Infinity });
    applyDebugAction(g, { kind: 'time', seconds: 61 });
    equal(g.save(), initial);
    const invalid = new Game('{}');
    applyDebugAction(invalid, { kind: 'coins', amount: 1000 });
    equal(invalid.coins, 0);
});
