import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../cocos/assets/scripts/Game';
import { startingCash, startingCoins } from '../cocos/assets/scripts/farm/FarmGrowth';
import { layout } from '../cocos/assets/scripts/farm/FarmMap';

test('invalid farm data cannot release stock or credit either balance', () => {
    const state = JSON.parse(new Game().save());
    state.coins = 500;
    state.cash = 300;
    state.farm.fields[0].line.mill = true;
    state.farm.incoming[0] = 10;
    state.farm.fields.pop();
    const game = new Game(JSON.stringify(state));
    ok(game.loadFailed);
    equal(game.cash, startingCash);
    equal(game.coins, startingCoins);
    equal(game.supplies[0], 0);
    deepStrictEqual(game.farm.incoming, Array(8).fill(0));
});

test('loaded goods restore once in factory order with no second cash payout', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = new Game();
    const before = g.supplies.slice();
    let earned = 0;
    for (const [index, field] of g.farm.fields.entries()) {
        field.open = field.line.mill = true;
        g.farm.goods[index] = index + 1;
        earned += g.farm.goods[index] * field.line.unitPrice;
    }
    // Save between payment at the dock and receipt by the factory.
    Object.assign(g.farm.player, layout.dispatch);
    g.farm.control(.01);
    g.farm.elapse(40, true);
    const incoming = [1, 5, 2, 3, 4, 6, 7, 8];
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

test('milk deliveries are distinct from the second factory slot for rice', () => {
    const g = new Game();
    const dairy = g.farm.fields[1];
    dairy.open = dairy.line.mill = true;
    g.farm.goods[1] = 10;
    Object.assign(g.farm.player, layout.dispatch);
    g.farm.control(.01);
    g.farm.elapse(10, true);
    const state = JSON.parse(g.save());
    equal(state.farm.incoming[2], 10);
    const resumed = new Game(JSON.stringify(state));
    ok(!resumed.loadFailed);
    equal(resumed.supplies[2], g.supplies[2] + 10);
    state.farm.incoming[1] = 10;
    ok(new Game(JSON.stringify(state)).loadFailed);
});

test('the dock restores in order, manual work pauses offline and an employee never collects products', t => {
    let now = 100000;
    t.mock.method(Date, 'now', () => now);
    const g = new Game(), f = g.farm;
    f.fields[0].line.mill = true;
    f.fields[1].open = f.fields[1].line.mill = true;
    f.fields[1].line.output = 9;
    f.goods[1] = 3;
    Object.assign(f.player, layout.dispatch);
    f.control(.01);
    f.goods[0] = 2;
    f.control(.01);
    g.advance(.75, true);
    const save = g.save();
    now += 60000;
    const manual = new Game(save);
    ok(!manual.loadFailed);
    equal(manual.farm.loadProgress, .75);
    equal(manual.farm.waiting, 5);
    equal(manual.farm.loadingArea, 1);
    equal(manual.cash, g.cash);
    manual.farm.loader = true;
    const hired = manual.save();
    now += 2250;
    const working = new Game(hired);
    ok(!working.loadFailed);
    equal(working.farm.waiting, 2);
    equal(working.farm.loadingArea, 0);
    equal(working.farm.fields[1].line.output, 9);
    equal(working.supplies[2], g.supplies[2] + 3);
    equal(working.cash, g.cash + 3 * f.fields[1].line.unitPrice);
    const reloaded = new Game(working.save());
    reloaded.advance(1, true);
    equal(reloaded.farm.waiting, 0);
    equal(reloaded.supplies[0], 2);
    equal(reloaded.farm.fields[1].line.output, 9);
});

test('corrupt dock state and retired versions cannot pay out', () => {
    const g = new Game();
    g.farm.fields[0].line.mill = true;
    const raw = g.save(), data = JSON.parse(raw);
    data.v--;
    ok(new Game(JSON.stringify(data)).loadFailed);
    for (const bad of [{loadLevel: 6}, {loader: 1}, {loadProgress: .5},
        {queue: [{area: 0, qty: -1}]}, {queue: [{area: 1, qty: 1}]},
        {queue: [{area: 0, qty: 1}], loadProgress: 1}]) {
        const state = JSON.parse(raw);
        Object.assign(state.farm, bad);
        const restored = new Game(JSON.stringify(state));
        ok(restored.loadFailed);
        equal(restored.cash, startingCash);
    }
});

test('each crop resumes its remaining seconds within the current growth cycle', t => {
    t.mock.method(Date, 'now', () => 100000);
    const game = new Game();
    game.farm.applyPreset(3);
    for (const field of game.farm.fields) field.plants[0].readyAt = field.plot.grow * .75;
    const restored = new Game(game.save());
    ok(!restored.loadFailed);
    deepStrictEqual(restored.farm.snapshot(), game.farm.snapshot());
    const state = JSON.parse(game.save());
    for (const bad of [-1, null, game.farm.fields[0].plot.grow + 1]) {
        state.farm.fields[0].crops[0] = bad;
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
