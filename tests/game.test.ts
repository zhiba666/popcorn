import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game, offlineLimit } from '../cocos/assets/scripts/Game';
import { Play } from '../cocos/assets/scripts/Play';
import { center, maxGoodsLevel } from '../cocos/assets/scripts/Config';
import { unloadSeconds } from '../cocos/assets/scripts/farm/Farm';
import { layout } from '../cocos/assets/scripts/farm/FarmMap';
import { recipe } from '../cocos/assets/scripts/farm/FarmLine';
import { construction, loadingValues, startingCash } from '../cocos/assets/scripts/farm/FarmGrowth';
import { dayOrders } from '../cocos/assets/scripts/orders/OrderProgress';

function reload(g: Game) {
    const restored = new Game(g.save());
    ok(!restored.loadFailed);
    return restored;
}

function withCornField() {
    const game = new Game();
    game.farm.fields[0].open = true;
    return game;
}

function farmFrame(g: Game, dx = 0, dy = 0, dt = 1 / 30) {
    let remaining = dt;
    const { completed } = g.farm.control(remaining, dx, dy, left => {
        g.advance(remaining - left, true);
        remaining = left;
    });
    g.advance(remaining, true);
    return completed;
}

function standStill(g: Game, seconds: number) {
    for (let i = 0; i < Math.round(seconds * 30); i++) farmFrame(g);
}

test('the product catalog records acquired grades, never order targets, sealed tiles or failed shots', () => {
    let g = withCornField();
    ok(g.build(0) && g.build(2));
    const first = g.current()[0];
    equal(first.needs[0].level, 3);
    ok(g.visible(15));
    equal(g.fire(center), -1);
    deepStrictEqual(g.discoveredLevels(0), []);
    g.supply.seed(1);
    const shot = g.fire(center);
    deepStrictEqual(g.discoveredLevels(0), [1]);
    equal(g.drag(shot, 15), 'unseal');
    deepStrictEqual(g.discoveredLevels(0), [1, 2]);
    equal(g.drag(15, 22), 'unseal');
    ok(g.deliver(first) && g.confirmDay());
    g = reload(g);
    deepStrictEqual(g.discoveredLevels(0), [1, 2, 3]);
    deepStrictEqual(g.discoveredLevels(1), []);
});

test('a direct high-level shot skips undiscovered grades and never unlocks the paired product', t => {
    t.mock.method(Math, 'random', () => .99);
    const g = Game.preset('late');
    const source = g.sourceFor(0);
    deepStrictEqual(g.discoveredLevels(0), []);
    const a = g.fire(source), b = g.fire(source);
    deepStrictEqual(g.discoveredLevels(0), [3]);
    equal(g.drag(a, b), 'merge');
    deepStrictEqual(g.discoveredLevels(0), [3, 4]);
    ok(g.discard(b));
    deepStrictEqual(g.discoveredLevels(6), []);
    ok(g.switchSource(source));
    equal(g.drag(g.fire(source), g.warehouseIndex), 'store');
    const restored = reload(g);
    deepStrictEqual(restored.discoveredLevels(0), [3, 4]);
    deepStrictEqual(restored.discoveredLevels(6), [3]);
    ok(restored.discard(restored.takeWarehouse(0)));
    deepStrictEqual(reload(restored).discoveredLevels(6), [3]);
});

test('legacy saves recover exact catalog entries from board and warehouse and validate new masks', () => {
    const g = withCornField();
    ok(g.build(0) && g.build(2));
    ok(g.prepareTicket(g.current()[0]));
    deepStrictEqual(g.discoveredLevels(0), [3]);
    const data = JSON.parse(g.save());
    delete data.catalog;
    data.warehouse.push({ kind: 'goods', product: 0, level: maxGoodsLevel });
    const migrated = new Game(JSON.stringify(data));
    ok(!migrated.loadFailed);
    deepStrictEqual(migrated.discoveredLevels(0), [3, maxGoodsLevel]);
    ok(migrated.discard(migrated.takeWarehouse(0)) && migrated.deliver(migrated.current()[0]));
    deepStrictEqual(reload(migrated).discoveredLevels(0), [3, maxGoodsLevel]);
    const masks: number[] = JSON.parse(migrated.save()).catalog;
    for (const catalog of [null, {}, [], masks.concat(0)]) {
        ok(new Game(JSON.stringify({ ...data, catalog })).loadFailed);
    }
    for (const [product, mask] of [[0, -1], [0, .5], [0, 2 ** maxGoodsLevel], [1, 1]]) {
        const catalog = masks.slice();
        catalog[product] = mask;
        ok(new Game(JSON.stringify({ ...data, catalog })).loadFailed);
    }
});

test('first real harvest to day two, with no preset, free goods or debug actions', t => {
    t.mock.method(Date, 'now', () => 100000);
    let g = new Game();
    const f = g.farm, field = f.fields[0], { intake, pickup, mill, plot } = layout.fields[0];
    const wait = (seconds: number) => standStill(g, seconds);
    const walk = (x: number, y: number) => {
        for (let i = 0; i < 240; i++) {
            const dx = x - f.player.x, dy = y - f.player.y, distance = Math.hypot(dx, dy);
            if (distance < 4) return;
            equal(farmFrame(g, dx / distance, dy / distance, 1 / 60), undefined);
        }
        throw Error('Cannot reach farm point ' + x + ', ' + y);
    };
    equal(g.cash, startingCash);
    equal(g.coins, 0);
    equal(g.sourceFor(0), -1);
    equal(g.supply.totalStock, 0);
    deepStrictEqual(g.supplies, [0, 0, 10, 0, 0, 0, 0, 0, 0, 0]);
    ok(f.fields.every(a => !a.open && !a.line.mill));
    ok(!g.build(0) && field.canBuild() && !field.canUnlock());
    const visit = (action: 'mill' | 'unlock') => {
        const site = field.stations.find(s => s.action === action)!;
        walk(site.x, site.y);
        wait(1);
        if (action === 'mill') {
            ok(g.cash < startingCash && g.cash > startingCash - construction.mill);
            equal(f.price(site), construction.mill - (startingCash - g.cash));
            ok(!field.line.mill);
        }
        let completed;
        for (let i = 0; i < 16 && !completed; i++) completed = farmFrame(g);
        equal(completed, site);
        equal(f.paid(site), 0);
        ok(!f.purchase(site));
    };
    visit('mill');
    const afterPurchase = startingCash - construction.mill;
    equal(g.cash, afterPurchase);
    ok(!field.open && field.canUnlock() && !g.build(0));
    ok(!f.fields[1].canBuild());
    walk(layout.spawn.x, f.player.y);
    walk(layout.spawn.x, intake.y);
    visit('unlock');
    ok(field.open && f.fields[1].canBuild());
    equal(g.cash, afterPurchase);
    // Cover each contiguous row in two sweeps with the fixed harvest radius.
    // A single 48-plant crop cannot fill the 60-item shelf.
    const offset = plot.width / 4;
    for (let round = 1; round <= 2; round++) {
        for (const side of [-1, 1]) {
            for (const row of [-1, 0, 1]) {
                walk(plot.x + side * offset + plot.oddRowShiftX / 2, plot.y + side * row * plot.height / 3);
                wait(1.5);
            }
        }
        equal(f.bags[0], field.plants.length);
        walk(intake.x, intake.y);
        wait(unloadSeconds(field.plants.length));
        equal(f.bags[0], 0);
        g.advanceTime(field.plot.grow);
        if (round === 1) {
            // Milling begins on the first landing and continues as the crop regrows.
            const active = unloadSeconds(field.plants.length) - .4 + field.plot.grow;
            equal(field.line.output, Math.floor(active / field.line.millSeconds));
            g.advanceTime(field.line.input * field.line.millSeconds);
        }
        equal(field.line.output, Math.min(round * field.plants.length, recipe.capacity));
    }
    equal(field.line.output, recipe.capacity);
    walk(layout.spawn.x, intake.y);
    walk(layout.spawn.x, layout.dispatch.y);
    walk(pickup.x, layout.dispatch.y);
    equal(f.goods[0], 0);
    ok(pickup.x > mill.x + mill.w / 2);
    walk(pickup.x, pickup.y);
    wait(.2);
    equal(f.goods[0], 0);
    wait(.3);
    ok(f.goods[0] > 0 && f.goods[0] < recipe.capacity);
    equal(field.line.output + f.goods[0], recipe.capacity);
    wait(unloadSeconds(recipe.capacity) - .5);
    equal(f.goods[0], recipe.capacity);
    walk(pickup.x, layout.dispatch.y);
    walk(layout.dispatch.x, layout.dispatch.y);
    for (let i = 0; i < 20 && !f.waiting; ++i) farmFrame(g);
    ok(f.waiting > 0 && f.waiting < recipe.capacity);
    equal(f.waiting + f.goods[0], recipe.capacity);
    equal(g.cash, afterPurchase);
    wait(loadingValues[0]);
    ok(f.goods[0] > 0);
    equal(f.waiting + f.goods[0], recipe.capacity - 1);
    equal(f.shipped[0], 1);
    equal(g.cash, afterPurchase + field.line.unitPrice);
    wait(unloadSeconds(recipe.capacity) - .4 - loadingValues[0]);
    equal(f.goods[0], 0);
    const concurrent = Math.floor((unloadSeconds(recipe.capacity) - .4) / loadingValues[0]);
    equal(f.shipped[0], concurrent);
    equal(f.waiting, recipe.capacity - concurrent);
    wait(f.waiting * loadingValues[0]);
    const paid = f.shipped[0];
    equal(paid, recipe.capacity);
    equal(f.waiting, 0);
    equal(g.cash, afterPurchase + paid * field.line.unitPrice);
    equal(g.supplies[0], paid);
    equal(g.coins, 0);
    g = reload(g);
    equal(g.supplies[0], paid);
    const cash = g.cash;
    ok(g.build(0) && g.build(2));
    equal(g.cash, cash);
    equal(g.sourceFor(0), center);
    ok(!g.factory.fill(2, 1));
    equal(g.factory.state.units[0].job?.progress, 0);
    equal(g.supplies[0], paid - 1);
    g.advanceTime(4 * g.factory.rate(0));
    equal(g.supplies[0], paid - 5);
    equal(g.supplies[8], 4);
    equal(g.supplies[2], 10);
    equal(g.fire(center), -1);
    ok(g.factory.fill(2, 4));
    equal(g.supplies[8], 0);
    equal(g.supplies[2], 6);
    g.advanceTime(5);
    equal(g.factory.totalStock, 0, 'must first pass through the belt and the packing machine');
    g = reload(g);
    g.advanceTime(60);
    equal(g.factory.totalStock, 4);
    const ticket = g.current()[0];
    const shot = g.fire(center);
    equal(g.drag(shot, 15), 'unseal');
    equal(g.drag(15, 22), 'unseal');
    ok(g.ready(ticket) && g.deliver(ticket));
    equal(g.coins, 100);
    ok(g.settling && !g.deliver(ticket) && !g.researchPrice(0));
    g = reload(g);
    ok(g.confirmDay() && !g.confirmDay());
    equal(g.day, 2);
    equal(g.coins, 120);
    equal(g.blueprint, undefined);
    ok(!g.build(3) && g.factory.boost(0));
    equal(g.missingField, undefined);
    ok(g.current().every(order => order.needs.every(need => need.product === 0)));
    ok(!g.researchPrice(0));
    equal(g.coins, 120);
    equal(g.cash, cash);
    equal(g.factory.totalStock, 3);
    deepStrictEqual(reload(g).current(), g.current());
});

test('a new flavour needs its actual farm area for genes even after the first settlement', () => {
    const g = withCornField();
    ok(g.build(0) && g.build(2));
    const first = g.current()[0];
    ok(g.prepareTicket(first) && g.deliver(first) && g.confirmDay());
    ok(!g.modify(0) && !g.modify(1));
    equal(g.genes, 10);
    const dairy = g.farm.fields[1];
    dairy.open = dairy.line.mill = true;
    dairy.line.feed(3);
    g.advanceTime(dairy.line.millSeconds / 2);
    const price = dairy.line.unitPrice;
    ok(!g.build(3));
    ok(g.modify(0));
    equal(g.genes, 0);
    equal(dairy.line.raw, 1);
    equal(dairy.line.recipeRaw, 2);
    equal(dairy.line.unitPrice, price);
    const restored = reload(g);
    const line = restored.farm.fields[1].line;
    equal(line.raw, 1);
    equal(line.recipeRaw, 2);
    restored.advanceTime(2 * line.millSeconds);
    equal(line.input, 0);
    equal(line.output, 2);
    equal(restored.factory.info(0).rank, 2);
    equal(restored.factory.info(6).rank, 2);
    equal(restored.factory.info(1).rank, 1);
    for (const order of restored.current()) ok(restored.prepareTicket(order) && restored.deliver(order));
    ok(restored.confirmDay());
    equal(restored.day, 3);
    equal(restored.blueprint, 3);
    equal(restored.missingField, '甘蔗田');
    ok(!restored.build(3));
    ok(!restored.modify(1));
});

test('both finished series use the corresponding field and neither requires the dairy', () => {
    const g = new Game();
    const required = Array.from({ length: 14 }, (_, id) => g.supply.requiredField(id)?.plot.area);
    deepStrictEqual(required, [0, 4, undefined, 2, 3, 5, 6, 7, undefined, 2, 3, 5, 6, 7]);
    g.farm.fields.forEach(f => { f.open = true; });
    ok(g.build(0) && g.build(2));
    ok(!g.buildReady && !g.build(3), 'opening the field does not grant a blueprint');
});

test('partial deliveries and a pending settlement resume with the same orders and rewards', () => {
    const g = Game.preset('middle');
    const orders = dayOrders(g.day);
    ok(g.prepareTicket(orders[0]) && g.deliver(orders[0]));
    const resumed = reload(g);
    deepStrictEqual(resumed.current(), orders.slice(1));
    deepStrictEqual(resumed.reward(), g.reward());
    for (const order of resumed.current()) ok(resumed.prepareTicket(order) && resumed.deliver(order));
    const pending = reload(resumed);
    const coins = pending.coins, reward = pending.reward();
    ok(pending.settling && pending.confirmDay() && !pending.confirmDay());
    equal(pending.coins, coins + reward.gold);
    deepStrictEqual(reload(pending).current(), dayOrders(g.day + 1));
});

test('an installed machine requires its field in the saved farm', () => {
    const g = withCornField();
    ok(g.build(0) && g.build(2));
    const first = g.current()[0];
    ok(g.prepareTicket(first) && g.deliver(first) && g.confirmDay());
    g.farm.fields[1].open = g.farm.fields[2].open = true;
    ok(!g.build(3));
    for (const order of g.current()) ok(g.prepareTicket(order) && g.deliver(order));
    ok(g.confirmDay());
    ok(g.build(3));
    ok(reload(g).supply.info(1).open);
    const save = JSON.parse(g.save());
    save.farm.fields[2].open = false;
    ok(new Game(JSON.stringify(save)).loadFailed);
});

test('automatic processing and manual queues survive refunds, the offline limit and backwards clocks', t => {
    let now = 100000;
    t.mock.method(Date, 'now', () => now);
    const g = withCornField();
    ok(g.build(0) && g.build(2));
    g.factory.deliverSupplies([100,0,0,0,0,0,0,0]);
    equal(g.supplies[0], 99);
    g.advanceTime(.6);
    ok(Math.abs(g.factory.state.units[0].job!.progress - .4) < 1e-8);
    ok(!g.factory.refund(0, 1));
    const raw = g.save();
    now += (offlineLimit + 300) * 1000;
    const restored = new Game(raw);
    equal(restored.elapsed, offlineLimit + .6);
    equal(restored.supplies[0], 0);
    equal(restored.supplies[8], 100);
    equal(restored.factory.state.units[0].job, undefined);
    equal(restored.factory.totalStock, 0);
    ok(restored.factory.fill(2, 7));
    ok(!restored.factory.refund(2, 7) && restored.factory.refund(2, 2));
    equal(restored.supplies[8], 95);
    equal(restored.supplies[2], 5);
    const next = restored.save();
    now -= 1000;
    const older = new Game(next);
    equal(older.offline, 0);
    const saved = older.save();
    now += 61000;
    const ready = new Game(saved);
    equal(ready.offline, 5);
    equal(ready.coins, 0);
    equal(ready.elapsed, restored.elapsed + 60);
    equal(reload(ready).offline, 0);
    deepStrictEqual(reload(ready).supplies, ready.supplies);
});

test('each loader delivery starts automatic production at the same time in long steps, short steps and offline', t => {
    let now = 100000;
    t.mock.method(Date, 'now', () => now);
    const game = withCornField(), farm = game.farm, line = farm.fields[0].line;
    ok(game.build(0));
    line.mill = farm.loader = true;
    const amount = 60;
    farm.goods[0] = amount;
    Object.assign(farm.player, layout.dispatch);
    const expectedCash = game.cash + amount * line.unitPrice;
    // Two loaders (the player and the employee) work as soon as goods arrive.
    for (let i = 0; i < 30 && !farm.shipped[0]; i++) standStill(game, 1 / 30);
    equal(farm.shipped[0], 1);
    ok(farm.waiting > 0 && farm.goods[0] > 0);
    equal(game.factory.state.units[0].job?.progress, 0);
    standStill(game, 4);
    equal(farm.goods[0], 0);
    equal(farm.waiting, amount - 41);
    equal(farm.shipped[0], 41);
    game.advance(.05, true);
    const save = game.save(), stepped = new Game(save);
    // The pair have loaded half the next shipment. The employee finishes
    // that shipment alone, before the third production job ends.
    ok(Math.abs(stepped.farm.loadProgress - .5) < 1e-8);
    stepped.advanceTime(.09);
    equal(stepped.farm.shipped[0], 41);
    stepped.advanceTime(.01);
    equal(stepped.farm.shipped[0], 42);
    stepped.advanceTime(.35);
    equal(stepped.farm.shipped[0], 43);
    equal(stepped.supplies[8], 3);
    equal(stepped.factory.state.units[0].job?.progress, 0);
    equal(stepped.supplies[0], 39);
    const seconds = 65.7;
    for (let ms = 450; ms < seconds * 1000; ms += 250) stepped.advanceTime(.25);
    game.advanceTime(seconds);
    now += seconds * 1000;
    const offline = new Game(save);
    // The factory ran for 4.05 seconds before saving, for 46.5 jobs total.
    for (const g of [game, stepped, offline]) {
        ok(!g.loadFailed);
        equal(g.farm.shipped[0], amount);
        equal(g.cash, expectedCash);
        equal(g.supplies[8], 46);
        equal(g.supplies[0], amount - 47);
        ok(Math.abs(g.factory.state.units[0].job!.progress - .5) < 1e-8);
        equal(g.factory.totalStock, 0);
    }
});

test('high grades and warehouse contents survive a full-board delivery and cannot be spent twice', () => {
    const g = Game.preset('complete');
    const order = g.current()[0], coins = g.coins;
    const top = { kind: 'goods' as const, product: order.needs[0].product, level: maxGoodsLevel };
    g.warehouse.push(top);
    ok(!g.ready(order));
    ok(g.prepareTicket(order));
    g.board = g.board.map(c => c ?? { ...top });
    equal(g.takeWarehouse(0), -1);
    const stock = g.factory.totalStock;
    equal(g.fire(g.sourceFor(0)), -1);
    equal(g.factory.totalStock, stock);
    ok(g.deliver(order));
    const next = reload(g);
    equal(next.coins, coins + order.gold);
    ok(!next.deliver(order));
    deepStrictEqual(next.warehouse, [top]);
    const slot = next.takeWarehouse(0);
    ok(slot >= 0);
    equal(next.board[slot]?.level, maxGoodsLevel);
    ok(next.discard(slot));
    equal(next.coins, coins + order.gold);
});

test('interrupting multi-frame recovery never saves partial work or pays deliveries twice', t => {
    let now = 100000;
    t.mock.method(Date, 'now', () => now);
    const g = Game.preset('middle');
    g.supplies.fill(0);
    g.factory.dispatch();
    g.supplies[2] = g.supplies[8] = 12;
    ok(g.factory.fill(2, 12));
    g.farm.goods[0] = 10;
    Object.assign(g.farm.player, layout.dispatch);
    const expectedCash = g.cash + 10 * g.farm.fields[0].line.unitPrice;
    standStill(g, unloadSeconds(10));
    equal(g.farm.goods[0], 0);
    equal(g.farm.shipped[0], 9);
    equal(g.farm.waiting, 1);
    const raw = g.save();
    now += 600000;
    const written: string[] = [];
    const play = new Play({ music() {}, sound() {}, save(data) { written.push(data); } }, raw, undefined, true);
    ok(play.restoring);
    play.continueRestore(0);
    ok(play.restoring);
    play.persist();
    play.hide();
    equal(written.length, 0);
    now += 120000;
    play.show();
    let steps = 0;
    while (play.restoring) {
        ok(++steps < 1000);
        play.continueRestore(0);
    }
    ok(steps > 1);
    const expected = new Game(raw);
    deepStrictEqual(JSON.parse(play.game.save()), JSON.parse(expected.save()));
    equal(play.game.cash, expectedCash);
    equal(play.game.factory.totalStock, 12);
    play.persist();
    equal(written.length, 1);
    equal(new Game(written[0]).offline, 0);
});
