import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../cocos/assets/scripts/Game';
import { workerStations, loaderStation, unloadSeconds } from '../cocos/assets/scripts/farm/Farm';
import { construction, loadingValues, startingCash, startingCoins } from '../cocos/assets/scripts/farm/FarmGrowth';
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

test('old corn and rice paths relocate safely, preserving workers, cargo and plant progress exactly once', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const [area, oldY] of [[0,330], [4,1910]]) {
        const data = JSON.parse(new Game().save());
        delete data.farm.layoutVersion;
        data.farm.player = { x:740, y:oldY };
        const closed = new Game(JSON.stringify(data));
        ok(!closed.loadFailed);
        const f = closed.farm;
        ok(f.canWalk(f.player.x, f.player.y));
        ok(f.player.x < layout.fields[area].plot.left && !f.station);
        equal(closed.cash, startingCash);

        for (const field of data.farm.fields.slice(0, area + 1)) field.line.mill = field.open = true;
        const field = data.farm.fields[area];
        field.workers.push({x:900, y:oldY, cursor:6, bag:1, returning:true, right:false, actionTime:0});
        field.line.output = 3;
        field.ground[6] = 1;
        data.farm.goods[area] = 2;
        data.farm.bags[area] = 1;
        const loaded = new Game(JSON.stringify(data));
        ok(!loaded.loadFailed);
        const migrated = loaded.farm;
        const plot = layout.fields[area].plot;
        deepStrictEqual(migrated.player, { x:plot.x, y:plot.y });
        const worker = migrated.fields[area].workers[0];
        deepStrictEqual([worker.x, worker.y, worker.cursor, worker.bag], [plot.x + 100, plot.y, 6, 1]);
        equal(migrated.fields[area].plants[6].ground, 1);
        equal(migrated.fields[area].line.output, 3);
        equal(migrated.pack, 3);
        const again = new Game(loaded.save());
        ok(!again.loadFailed);
        deepStrictEqual(again.farm.snapshot(), migrated.snapshot());
    }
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
    g.farm.control(unloadSeconds(g.farm.pack));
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
    g.farm.fields[0].open = true;
    dairy.open = dairy.line.mill = true;
    g.farm.goods[1] = 10;
    Object.assign(g.farm.player, layout.dispatch);
    g.farm.control(unloadSeconds(g.farm.pack));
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
    f.fields[0].open = f.fields[0].line.mill = true;
    f.fields[1].open = f.fields[1].line.mill = true;
    f.fields[1].line.output = 9;
    f.goods[1] = 3;
    Object.assign(f.player, layout.dispatch);
    f.control(unloadSeconds(3));
    f.goods[0] = 2;
    f.control(unloadSeconds(2));
    const unitMs = Math.round(loadingValues[f.loadLevel] * 1000);
    g.advance(.75 * unitMs / 1000, true);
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
    now += 2.25 * unitMs;
    const working = new Game(hired);
    ok(!working.loadFailed);
    equal(working.farm.waiting, 2);
    equal(working.farm.loadingArea, 0);
    ok(working.farm.loadProgress < 1e-8);
    equal(working.farm.fields[1].line.output, 9);
    equal(working.supplies[2], g.supplies[2] + 3);
    equal(working.cash, g.cash + 3 * f.fields[1].line.unitPrice);
    const reloaded = new Game(working.save());
    // The player and the employee now load the last two items together.
    reloaded.advance(unitMs / 1000, true);
    equal(reloaded.farm.waiting, 0);
    equal(reloaded.supplies[0], 2);
    equal(reloaded.farm.fields[1].line.output, 9);
});

test('a full mixed load at maximum speed pays once across frame steps, an offline shift and reload', t => {
    let now = 100000;
    t.mock.method(Date, 'now', () => now);
    const g = new Game(), f = g.farm;
    f.applyPreset(3);
    const each = f.capacity / f.fields.length;
    f.goods.fill(each);
    Object.assign(f.player, layout.dispatch);
    f.control(unloadSeconds(f.pack));
    equal(f.waiting, 1024);
    const due = g.cash + f.fields.reduce((total, field) => total + each * field.line.unitPrice, 0);
    for (let frame = 0; frame < 60; ++frame) g.advance(1 / 60, true);
    equal(f.shipped[0], 40);
    equal(f.waiting, 984);
    // The employee continues alone at 50 ms per unit, even with the player saved on the dock.
    const saved = g.save();
    now += f.waiting * 50 - 1;
    const restored = new Game(saved);
    ok(!restored.loadFailed);
    equal(restored.farm.waiting, 1);
    equal(restored.cash, due - f.fields[7].line.unitPrice);
    restored.advance(.001);
    const paid = new Game(restored.save());
    ok(!paid.loadFailed);
    equal(paid.cash, due);
    equal(paid.coins, startingCoins);
    equal(paid.farm.waiting, 0);
    equal(paid.farm.loadProgress, 0);
    deepStrictEqual(paid.farm.shipped, f.fields.map(() => each));
});

test('corrupt dock state and retired versions cannot pay out', () => {
    const g = new Game();
    g.farm.fields[0].open = g.farm.fields[0].line.mill = true;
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

test('each construction payment can be saved immediately without a screen or a second purchase', t => {
    t.mock.method(Date, 'now', () => 100000);
    let game = new Game();
    game.cash = 2 * construction.mill + construction.unlock[1];
    for (const area of [0, 1]) {
        for (const action of ['mill', 'unlock'] as const) {
            const farm = game.farm;
            const station = farm.fields[area].stations.find(s => s.action === action)!;
            Object.assign(farm.player, { x: station.x, y: station.y });
            const balance = game.cash, price = farm.price(station)!;
            equal(farm.control(.9).completed, undefined);
            equal(farm.paid(station), price / 2);
            const partial = new Game(game.save());
            ok(!partial.loadFailed);
            equal(partial.cash, balance - price / 2);
            const result = farm.control(.6);
            equal(result.completed, station);
            equal(result.outcome, 'constructed');
            game = new Game(game.save());
            ok(!game.loadFailed);
            equal(game.cash, balance - price);
            equal(game.farm.snapshot().deposits, undefined);
            ok(game.farm.fields[area].line.mill);
            equal(game.farm.fields[area].open, action === 'unlock');
            equal(game.farm.control(2).completed, undefined);
            equal(game.cash, balance - price);
        }
    }
    equal(game.cash, 0);
});

test('legacy hire credits survive reloads and are applied once, independently of construction payments', t => {
    t.mock.method(Date, 'now', () => 100000);
    const game = new Game(), f = game.farm;
    game.cash = 300;
    f.fields[0].open = f.fields[0].line.mill = true;
    const worker = workerStations[0];
    const mill = f.fields[1].stations.find(s => s.action === 'mill')!;
    const cost = construction.worker[0] + construction.mill + construction.loader;
    Object.assign(f.player, { x: mill.x, y: mill.y });
    f.control(.2);
    equal(f.paid(mill), 0);
    equal(f.control(.7).completed, undefined);
    equal(f.paid(mill), construction.mill / 2);

    // A previous version also allowed partial payment for a hire at the office.
    const data = JSON.parse(game.save());
    for (const s of [worker, loaderStation]) {
        const paid = f.cost(s)! / 2;
        data.farm.deposits.push({ area: s.area, action: s.action, paid });
        data.cash -= paid;
    }
    const initial = new Game(JSON.stringify(data));
    ok(!initial.loadFailed);
    equal(initial.cash, 300 - cost / 2);
    const restored = new Game(initial.save()), farm = restored.farm;
    ok(!restored.loadFailed);
    equal(farm.funding, undefined);
    equal(farm.snapshot().deposits?.length, 3);
    equal(restored.cash, initial.cash);
    for (const source of [loaderStation, worker, mill]) {
        const s = source !== mill ? source :
            farm.fields[source.area].stations.find(a => a.action === source.action)!;
        Object.assign(farm.player, { x: s.x, y: s.y });
        const due = farm.cost(s)! / 2, balance = restored.cash;
        equal(farm.paid(s), due);
        equal(farm.price(s), due);
        if (source === mill) {
            equal(farm.control(1.5).completed, s);
            ok(farm.fields[s.area].line.mill);
            ok(!farm.purchase(s));
        } else {
            equal(farm.funding, undefined);
            restored.cash = due - 1;
            ok(!farm.purchase(s));
            equal(restored.cash, due - 1);
            equal(farm.paid(s), due);
            restored.cash = balance;
            ok(farm.purchase(s));
        }
        equal(farm.paid(s), 0);
        equal(restored.cash, balance - due);
    }
    const final = new Game(restored.save());
    ok(!final.loadFailed);
    equal(final.cash, 300 - cost);
    equal(final.farm.snapshot().deposits, undefined);
    equal(final.farm.fields[0].workers.length, 1);
    equal(final.farm.price(worker), construction.worker[1]);
    ok(final.farm.fields[1].line.mill && final.farm.loader);
});

test('invalid, duplicate, unavailable and fully paid deposits invalidate the entire save', () => {
    const g = new Game();
    g.farm.fields[0].open = g.farm.fields[0].line.mill = true;
    g.cash = 765;
    const state = JSON.parse(g.save());
    const valid = {area: 1, action: 'mill', paid: 1};
    for (const deposits of [null, valid, [null], [valid, valid],
        ...[0, -1, .5, '1', construction.mill, construction.mill + 1].map(paid => [{...valid, paid}]),
        ...[-1, 0, 2, 8, '1'].map(area => [{...valid, area}]),
        ...['unknown', 'unlock', 'loader', 'worker'].map(action => [{...valid, action}])]) {
        state.farm.deposits = deposits;
        const restored = new Game(JSON.stringify(state));
        ok(restored.loadFailed, JSON.stringify(deposits));
        equal(restored.cash, startingCash);
        equal(restored.farm.snapshot().deposits, undefined);
    }
});

test('walking away, changing pages or reloading completes launched items once and cancels the rest', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const leave of ['walk', 'reload', 'page']) for (const [elapsed, launched] of [
        [.04, 0], [.1, 1], [.2, 2], [.35, 3], [.45, 5],
    ]) {
        let g = new Game();
        const pickup = layout.fields[0].pickup, before = g.supplies.slice();
        for (const field of g.farm.fields.slice(0, 2)) field.open = field.line.mill = true;
        g.farm.fields[0].line.output = 6;
        g.farm.goods[1] = 2;
        g.farm.bags[0] = 4;
        function interrupt() {
            g.farm.control(elapsed);
            ok(g.farm.cargo);
            if (leave === 'reload') {
                g = new Game(g.save());
                ok(!g.loadFailed);
                equal(g.farm.cargo, undefined);
            } else if (leave === 'page') {
                g.farm.interruptDwell();
                equal(g.farm.cargo, undefined);
            }
            Object.assign(g.farm.player, layout.spawn);
            g.farm.control(1);
            equal(g.farm.cargo, undefined);
        }
        Object.assign(g.farm.player, pickup);
        interrupt();
        const taken = launched;
        equal(g.farm.fields[0].line.output, 6 - taken);
        equal(g.farm.goods[0], taken);
        Object.assign(g.farm.player, pickup);
        g.farm.control(1);
        equal(g.farm.fields[0].line.output, 0);
        equal(g.farm.goods[0], 6);
        Object.assign(g.farm.player, layout.dispatch);
        interrupt();
        const f = g.farm, landed = launched;
        equal(f.waiting, landed);
        equal(f.goods[0], 6 - landed);
        equal(f.goods[1], 2);
        equal(g.cash, startingCash);
        Object.assign(f.player, layout.dispatch);
        f.control(1);
        equal(f.waiting, 8);
        equal(f.pack, 4);
        equal(f.bags[0], 4);
        g.advance(10, true);
        equal(f.waiting, 0);
        equal(g.cash, startingCash + 6 * f.fields[0].line.unitPrice + 2 * f.fields[1].line.unitPrice);
        deepStrictEqual(f.shipped.slice(0, 2), [6, 2]);
        deepStrictEqual(g.supplies.slice(0, 3), [before[0] + 6, before[1], before[2] + 2]);

        Object.assign(f.player, layout.fields[0].intake);
        interrupt();
        equal(g.farm.bags[0], 4 - Math.min(4, launched));
        equal(g.farm.fields[0].line.input, Math.min(4, launched));
        const again = new Game(g.save());
        ok(!again.loadFailed);
        equal(again.farm.bags[0] + again.farm.fields[0].line.input, 4);
        equal(again.cash, g.cash);
    }
});

test('invalid flight records cannot mint stock, exceed the bag or feed another mill', () => {
    const g = new Game();
    const f = g.farm;
    f.fields[0].line.mill = f.fields[0].open = true;
    f.fields[0].line.output = 3;
    f.bags[0] = 2;
    for (const transit of [null, {}, {kind:'mill',areas:[0,0,0]}, {kind:'mill',areas:[0,1]},
        {kind:'shelf',areas:[5]}, {kind:'shelf',areas:[0,0,0,0]}, {kind:'dispatch',areas:[0]},
        {kind:'shelf',areas:[]}, {kind:'mill',areas:'0'}, {kind:'worker',areas:[0]}]) {
        const data = JSON.parse(g.save());
        data.farm.transit = transit;
        ok(new Game(JSON.stringify(data)).loadFailed, JSON.stringify(transit));
    }
    const data = JSON.parse(g.save());
    data.farm.bags[0] = f.capacity;
    data.farm.transit = {kind:'shelf',areas:[0]};
    ok(new Game(JSON.stringify(data)).loadFailed);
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
