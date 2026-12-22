import { test } from 'node:test';
import { deepStrictEqual, equal, match, ok } from 'node:assert/strict';
import { applyDebugAction, debugTimes } from '../assets/scripts/DebugActions';
import { Game } from '../assets/scripts/Game';

test('debug coins use the shared wallet and supplies stay separate from construction materials', t => {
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
    deepStrictEqual(restored.factory.state.supplies, before.map((n, i) => i === 2 ? 0 : n + (i < 2 ? 63 : 64)));
    equal(restored.storedMaterials, 0);
    applyDebugAction(restored, { kind: 'coins', amount: 0 });
    equal(restored.farm.coins, 0);
});

test('clearing inputs preserves prepaid work and adding missing ingredients restarts feeding', () => {
    const g = new Game();
    g.factory.deliverSupplies([1, 1, 0, 0, 0, 0, 0]);
    applyDebugAction(g, { kind: 'supplies', crop: 'all', amount: 0 });
    ok(g.factory.state.supplies.every(n => !n));
    match(applyDebugAction(g, { kind: 'time', seconds: 60 }), /入库 1 件/);
    equal(g.factory.nextArrival(), null);
    applyDebugAction(g, { kind: 'supplies', crop: 0, amount: 5 });
    equal(g.factory.nextArrival(), null);
    applyDebugAction(g, { kind: 'supplies', crop: 1, amount: 5 });
    ok(g.factory.state.feeding);
    ok(!new Game(g.save()).loadFailed);
    match(applyDebugAction(g, { kind: 'time', seconds: 600 }), /入库 5 件/);
});

test('debug time advances farm deliveries and production together without replay on restore', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = new Game(), field = g.farm.fields[0];
    const stock = g.factory.totalStock;
    field.level = 2;
    for (const job of [0, 1] as const) field.workers.push({ ...field.gate, job, bag: 0, cursor: 0, right: true, actionTime: 0, speedLevel: 0, skillLevel: 0 });
    g.factory.state.supplies[1] = 100;
    for (const { seconds, label } of debugTimes) {
        const start = g.farm.clock;
        ok(applyDebugAction(g, { kind: 'time', seconds }).includes(label));
        equal(g.farm.clock, start + seconds);
    }
    ok(field.gathered > 0 && g.factory.totalStock > stock + 1);
    const restored = new Game(g.save());
    ok(!restored.loadFailed);
    equal(restored.offline, 0);
    equal(restored.farm.clock, g.farm.clock);
    deepStrictEqual(restored.factory.state, g.factory.state);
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
    applyDebugAction(g, { kind: 'supplies', crop: 7, amount: 0 });
    applyDebugAction(g, { kind: 'time', seconds: Infinity });
    applyDebugAction(g, { kind: 'time', seconds: 61 });
    equal(g.save(), initial);
    const invalid = new Game('{}');
    applyDebugAction(invalid, { kind: 'coins', amount: 1000 });
    equal(invalid.coins, 0);
});
