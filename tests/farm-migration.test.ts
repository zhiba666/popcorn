import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../assets/scripts/Game';
import { startingCash, startingCoins } from '../assets/scripts/farm/FarmGrowth';
import { layout } from '../assets/scripts/farm/FarmMap';

test('old game and farm versions cannot release stock or credit either balance', () => {
    const state = JSON.parse(new Game().save());
    state.coins = 500;
    state.cash = 300;
    state.farm.fields[0].line.mill = state.farm.fields[0].line.packer = true;
    state.farm.incoming[0] = 10;
    for (const [v, farmVersion] of [[9, 10], [9, 13], [10, 12], [6, 13]]) {
        const save = { ...state, v, farm: { ...state.farm, v: farmVersion } };
        const game = new Game(JSON.stringify(save));
        ok(game.loadFailed);
        equal(game.cash, startingCash);
        equal(game.coins, startingCoins);
        equal(game.supplies[0], 0);
        deepStrictEqual(game.farm.incoming, Array(8).fill(0));
    }
});

test('pending boxes restore once in factory order with no second cash payout', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = new Game();
    const before = g.supplies.slice();
    let earned = 0;
    for (const [index, field] of g.farm.fields.entries()) {
        field.open = field.line.mill = field.line.packer = true;
        field.line.packing = (index + 1) * 10;
        earned += field.line.packing * field.line.unitPrice;
    }
    // Save after packing but before Game forwards the boxes to its warehouse.
    g.farm.elapse(40);
    const incoming = [10, 50, 20, 30, 40, 60, 70, 80];
    deepStrictEqual(g.farm.incoming, incoming);
    equal(g.cash, startingCash + earned);
    deepStrictEqual(g.supplies, before);
    const first = new Game(g.save());
    const second = new Game(first.save());
    for (const restored of [first, second]) {
        ok(!restored.loadFailed);
        deepStrictEqual(restored.supplies, before.map((n, i) => n + (incoming[i] ?? 0)));
        deepStrictEqual(restored.farm.incoming, Array(8).fill(0));
        equal(restored.coins, startingCoins);
        equal(restored.cash, g.cash);
    }
});

test('milk requires a dairy packer even though the second factory slot belongs to rice', () => {
    const g = new Game();
    const dairy = g.farm.fields[1];
    dairy.open = dairy.line.mill = dairy.line.packer = true;
    dairy.line.packing = 10;
    g.farm.elapse(4);
    const state = JSON.parse(g.save());
    equal(state.farm.incoming[2], 10);
    const resumed = new Game(JSON.stringify(state));
    ok(!resumed.loadFailed);
    equal(resumed.supplies[2], g.supplies[2] + 10);
    state.farm.incoming[1] = 10;
    ok(new Game(JSON.stringify(state)).loadFailed);
});

test('a rebalance preserves fractional growth in an existing eight-field save', t => {
    t.mock.method(Date, 'now', () => 100000);
    const game = new Game();
    game.farm.applyPreset(3);
    const state = JSON.parse(game.save());
    for (const field of state.farm.fields) {
        delete field.grow;
        field.crops[0] = 24;
    }
    const restored = new Game(JSON.stringify(state));
    ok(!restored.loadFailed);
    for (const f of restored.farm.fields) {
        equal(f.workers.length, 3);
        equal(f.plants[0].readyAt, .75 * f.plot.grow);
        equal(f.plants[1].readyAt, 0);
    }
    deepStrictEqual(new Game(restored.save()).farm.snapshot(), restored.farm.snapshot());
    for (const bad of [-10, null, 0]) {
        state.farm.fields[0].grow = bad;
        ok(new Game(JSON.stringify(state)).loadFailed);
    }
});

test('the eight grids, workers and partially loaded equipment resume together', t => {
    t.mock.method(Date, 'now', () => 100000);
    const game = new Game();
    const f = game.farm;
    f.applyPreset(3);
    f.bags[0] = 9;
    f.goods[2] = 7;
    f.fields[4].line.input = 70;
    game.advance(64.125);
    Object.assign(f.player, layout.dispatch);
    const restored = new Game(game.save());
    ok(!restored.loadFailed);
    deepStrictEqual(restored.farm.snapshot(), f.snapshot());
    deepStrictEqual(restored.supplies, game.supplies);
    equal(restored.farm.pack, 16);
    equal(restored.cash, game.cash);
    game.advance(200);
    restored.advance(200);
    deepStrictEqual(JSON.parse(restored.save()), JSON.parse(game.save()));
});
