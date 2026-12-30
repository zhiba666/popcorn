import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game, type Order } from '../cocos/assets/scripts/Game';
import { farmToSupply, loaderStation, officeStation, researchStation, workerStations, unloadSeconds, type FarmStation } from '../cocos/assets/scripts/farm/Farm';
import { layout, type Spot } from '../cocos/assets/scripts/farm/FarmMap';
import { loadingValues, researchCost } from '../cocos/assets/scripts/farm/FarmGrowth';
import { recipe } from '../cocos/assets/scripts/workshop/Factory';
import { geneCost } from '../cocos/assets/scripts/BoardSupply';

// Isolate the factory, board and orders from farming time. No base food,
// finished food, dispensers, blueprints or upgrades are injected here.
function stockedFarm() {
    const g = new Game();
    for (const f of g.farm.fields) f.open = true;
    g.supply.deliverSupplies([1500, 1000, 1000, 1000, 1000, 1000, 1000, 1000]);
    ok(g.build(0) && g.build(2));
    equal(g.supply.totalStock, 0);
    return g;
}

// Move the test player to interaction points. Currency, harvested items and
// worker deliveries must be produced by normal in-game transitions.
function work(g: Game, at: Spot, seconds = .05) {
    const f = g.farm;
    Object.assign(f.player, { x: at.x, y: at.y });
    for (let left = seconds; left > 1e-8; left -= .05) {
        let remaining = Math.min(left, .05);
        f.control(remaining, 0, 0, afterLanding => {
            g.advance(remaining - afterLanding, true);
            remaining = afterLanding;
        });
        g.advance(remaining, true);
    }
}

function dropOff(g: Game) {
    const f = g.farm, amount = f.goods.reduce((a, b) => a + b, 0);
    if (!amount) return;
    const before = f.waiting + f.shipped.reduce((a, b) => a + b, 0);
    work(g, layout.dispatch, unloadSeconds(amount));
    ok(!f.goods.some(Boolean));
    equal(f.waiting + f.shipped.reduce((a, b) => a + b, 0), before + amount);
}

function collectAndDeliver(g: Game) {
    const f = g.farm;
    for (const [area, field] of f.fields.entries()) {
        if (!field.line.output) continue;
        if (f.pack + field.line.output > f.capacity) dropOff(g);
        // The mill may have produced more while we were unloading at the dock.
        const amount = field.line.output;
        work(g, layout.fields[area].pickup, unloadSeconds(amount));
        equal(f.goods[area], amount);
    }
    dropOff(g);
    Object.assign(f.player, layout.spawn);
}

function waitFor(g: Game, ready: () => boolean, step = 60) {
    const end = g.elapsed + step * 500;
    while (!ready()) {
        ok(g.elapsed < end, 'No production path on day ' + g.day);
        // A loader empties the dock, but every trip to the dock is still manual.
        if (step === 60 && g.farm.loader) collectAndDeliver(g);
        g.advanceTime(step);
    }
}

function purchase(g: Game, area: number, action: Exclude<FarmStation['action'], 'office' | 'research'>) {
    const f = g.farm;
    const site = action === 'loader' ? loaderStation : action === 'worker' ? workerStations[area]
        : f.fields[area].stations.find(s => s.action === action)!;
    const price = f.price(site);
    ok(price !== undefined);
    waitFor(g, () => g.cash >= price);
    const hold = (target: FarmStation) => {
        work(g, target, 1.45);
        equal(f.control(.05).completed, target);
        g.advance(.05, true);
    };
    // Only the selected team can be charged after entering the shared office.
    const hire = action === 'worker' || action === 'loader';
    hold(hire ? officeStation : site);
    equal(f.funding, undefined);
    if (hire) {
        equal(f.price(site), price);
        const before = g.cash;
        ok(f.purchase(site), 'Failed to hire ' + area + ' ' + action);
        equal(g.cash, before - price);
    } else {
        equal(f.paid(site), 0);
        equal(f.price(site), undefined);
    }
    work(g, layout.spawn);
}

function openField(g: Game, area: number) {
    const field = g.farm.fields[area];
    ok(!field.open && field.canBuild() && !field.canUnlock());
    purchase(g, area, 'mill');
    ok(!field.open && !field.canBuild() && field.canUnlock());
    const next = g.farm.fields[area + 1];
    if (next) ok(!next.canBuild());
    purchase(g, area, 'unlock');
    ok(field.open && !field.canUnlock());
    if (next) ok(next.canBuild());
}

function harvestOpening() {
    const g = new Game(), f = g.farm, { intake, pickup } = layout.fields[0];
    openField(g, 0);
    const { plants, line } = f.fields[0], crop = plants.length;
    for (let trip = 1; trip <= 3; trip++) {
        // Each harvest fits into one shelf. Revisit the field after regrowth.
        for (const plant of plants) if (plant.readyAt <= g.elapsed) work(g, plant, 1.5);
        equal(f.bags[0], crop);
        work(g, intake, unloadSeconds(crop));
        equal(f.bags[0], 0);
        g.advanceTime(crop * line.millSeconds);
        equal(line.output, crop);
        work(g, pickup, unloadSeconds(crop));
        equal(f.goods[0], crop);
        dropOff(g);
        work(g, layout.dispatch, crop * loadingValues[f.loadLevel]);
        equal(f.shipped[0], trip * crop);
    }
    purchase(g, 0, 'loader');
    purchase(g, 0, 'worker');
    finishStation(g, loaderStation);
    ok(g.build(0) && g.build(2));
    return g;
}

function finishStation(g: Game, station: FarmStation) {
    const farm = g.farm;
    for (const { key, level, max } of farm.options(station).reverse()) {
        for (let i = level; i < max; i++) {
            const next = farm.options(station).find(o => o.key === key)!;
            waitFor(g, () => g.cash >= next.cost);
            Object.assign(farm.player, { x: station.x, y: station.y });
            ok(farm.upgrade(station, key), `area ${station.area}: failed to upgrade ${key}`);
        }
    }
    Object.assign(farm.player, layout.spawn);
}

function automateRequiredFields(g: Game, machine: number) {
    // The rice press needs its field a day before any order uses rice.
    // Base foods in stock slots 8 and 9 come from crops 0 and 1.
    const last = Math.max(...recipe(machine).map(i => farmToSupply.indexOf(i >= 8 ? i - 8 : i)));
    if (!g.farm.fields[last].open && !g.supply.state.open[machine]) {
        ok(!g.build(machine));
        equal(g.blueprint, machine);
    }
    for (let area = 0; area <= last; area++) {
        const field = g.farm.fields[area];
        if (!field.open) openField(g, area);
        while (field.workers.length < 3) purchase(g, area, 'worker');
    }
}

function craft(g: Game, product: number, level: number) {
    const machine = product + 2, factory = g.supply, source = g.sourceFor(product);
    ok(source >= 0);
    if (g.board[source]!.product !== product) ok(g.switchSource(source));
    // A shot can start at any unlocked grade. Carry pairs up to the order
    // grade, keeping unmatched pieces on the board for later deliveries.
    const maxShot = 1 + Math.floor(factory.info(product).rank / 2);
    for (let attempt = 0; attempt < 2 ** (level - 1); ++attempt) {
        if (!factory.info(product).stock) {
            waitFor(g, () => factory.maxFill(machine) > 0);
            ok(factory.fill(machine, 1), `day ${g.day}: cannot feed machine ${machine}`);
            ok(factory.boost(machine));
            waitFor(g, () => factory.info(product).stock > 0, 1);
            equal(factory.info(product).stock, 1);
        }
        let tile = g.fire(source);
        ok(tile >= 0, `day ${g.day}: could not fire product ${product}`);
        const shot = g.board[tile]!;
        ok(shot.kind === 'goods' && shot.product === product && shot.level >= 1 && shot.level <= maxShot);
        while (g.board[tile]!.level < level) {
            const grade = g.board[tile]!.level;
            const other = g.board.findIndex((item, i) => i !== tile && item?.product === product &&
                item.level === grade && (item.kind === 'goods' || item.kind === 'seal' && g.visible(i)));
            if (other < 0) break;
            const action = g.board[other]!.kind === 'seal' ? 'unseal' : 'merge';
            equal(g.drag(tile, other), action);
            tile = other;
        }
        if (g.board[tile]!.level === level) return;
    }
    throw Error(`day ${g.day}: could not craft product ${product} at grade ${level}`);
}

function serve(g: Game, order: Order) {
    ok(g.canSupply(order));
    for (const { product, level, count } of order.needs) {
        for (let i = 0; i < count; i++) craft(g, product, level);
    }
    const coins = g.coins;
    ok(g.ready(order) && g.deliver(order));
    ok(!g.deliver(order));
    equal(g.coins, coins + order.gold);
}

function resume(g: Game) {
    const save = g.save();
    const restored = new Game(save);
    ok(!restored.loadFailed, `day ${g.day}: save rejected`);
    equal(restored.day, g.day);
    deepStrictEqual(restored.board, g.board);
    deepStrictEqual(restored.done, g.done);
    deepStrictEqual(restored.supply.state, JSON.parse(save).factory);
    deepStrictEqual(restored.current(), g.current());
    return restored;
}

function settle(g: Game): Game {
    ok(g.settling);
    const { day, coins, genes, capacity } = g;
    const reward = g.reward();
    const next = resume(g);
    ok(next.settling);
    equal(next.coins, coins);
    equal(next.genes, genes);
    equal(next.fire(next.sourceFor(0)), -1);
    ok(next.confirmDay());
    ok(!next.confirmDay());
    equal(next.day, day + 1);
    equal(next.coins, coins + reward.gold);
    equal(next.genes, genes + reward.genes);
    equal(next.capacity, capacity + reward.storage);
    return next;
}

function invest(g: Game) {
    // Buy cheaper ranks first. Unfired stock uses the latest gene odds.
    for (let level = 1; level <= geneCost.length; ++level) {
        for (let i = 0; i < 6; i++) {
            if (!g.supply.canModify(i, g.day)) continue;
            const cost = geneCost[level - 1];
            if (g.supply.state.genes[i] !== level || g.genes < cost) continue;
            const before = g.genes;
            ok(g.modify(i));
            equal(g.genes, before - cost);
            equal(g.supply.info(i).rank, level + 1);
            equal(g.supply.info(i + 6).rank, level + 1);
        }
    }
}

test('day 8 recovers after deferring the rice machine and serving every other customer', t => {
    t.mock.method(Date, 'now', () => 100000);
    let g = stockedFarm();
    while (g.day < 8) {
        if (g.day === 7) equal(g.blueprint, 1);
        else if (g.blueprint !== undefined) ok(g.build(g.blueprint));
        for (const order of g.current()) serve(g, order);
        g = settle(g);
    }
    equal(g.blueprint, 1);
    ok(!g.build(8));
    for (const order of g.current()) if (g.canSupply(order)) serve(g, order);
    equal(g.current().length, 1);
    const milk = g.current()[0];
    equal(milk.needs[0].product, 6);
    ok(!g.deliver(milk) && !g.confirmDay());
    g = resume(g);
    ok(g.build(1));
    ok(!g.canSupply(milk) && !g.switchSource(g.sourceFor(0)));
    equal(g.blueprint, 8);
    ok(g.build(8));
    equal(g.sourceFor(6), g.sourceFor(0));
    serve(g, milk);
    equal(settle(g).day, 9);
});

test('70 days from hand-harvested corn to all twelve products without any resource grants', t => {
    t.mock.method(Date, 'now', () => 100000);
    let seed = 42;
    t.mock.method(Math, 'random', () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 0x100000000;
    });
    let g = harvestOpening();
    let served = 0;
    const built: number[][] = [];
    for (let day = 1; day <= 70; ++day) {
        equal(g.day, day);
        ok(!g.confirmDay());
        const id = g.blueprint;
        if (id !== undefined) {
            g = resume(g);
            equal(g.blueprint, id);
            if (id >= 2) {
                const debut = g.current().find(order => order.needs.some(n => n.product === id - 2));
                ok(debut && !g.canSupply(debut) && !g.deliver(debut));
            }
            automateRequiredFields(g, id);
            ok(g.build(id), `day ${day}: failed to build ${id}`);
            ok(!g.build(id));
            built.push([day, id]);
        }
        if (day === 2) {
            // The starting line now needs more milk. Cane can wait for the caramel blueprint.
            equal(id, undefined);
            automateRequiredFields(g, 2);
            const corn = g.farm.fields[0];
            equal(corn.line.priceLevel, 0);
            ok(g.farm.fields[1].open && !g.farm.fields[2].open);
            finishStation(g, corn.stations.find(s => s.action === 'mill')!);
            ok(!g.researchPrice(0));
        }
        // Spend only actual delivery earnings, at the shared research entrance.
        const pending = g.farm.fields.filter(field => field.open && !field.line.researched);
        if (pending.length && g.coins >= researchCost) {
            work(g, researchStation, 1.45);
            equal(g.farm.control(.05).completed, researchStation);
            g.advance(.05, true);
            for (const field of pending) {
                if (g.coins < researchCost) break;
                const price = field.line.unitPrice, balance = g.coins;
                ok(g.researchPrice(field.plot.area));
                equal(field.line.unitPrice, price * 2);
                equal(g.coins, balance - researchCost);
            }
            work(g, layout.spawn);
        }
        invest(g);
        for (const order of g.current()) {
            serve(g, order);
            ++served;
        }
        equal(g.supply.state.stage, day < 5 ? 0 : day < 15 ? 1 : day < 27 ? 2 : 3);
        g = settle(g);
    }
    deepStrictEqual(built, [
        [3, 3], [5, 4], [7, 1], [8, 8], [10, 5], [12, 9],
        [15, 10], [18, 6], [21, 11], [24, 12], [27, 7], [30, 13],
    ]);
    equal(g.day, 71);
    equal(g.capacity, 10);
    equal(g.supply.next, undefined);
    ok(g.supply.state.open.every(Boolean));
    equal(g.board.filter(c => c?.kind === 'source').length, 6);
    ok(g.supply.state.genes.every(rank => rank > 1));
    equal(served, 513);
    const fields = g.farm.fields;
    ok(fields.every((field, area) => field.open && field.line.researched && g.farm.shipped[area] > 0));
    // Every ingredient was used and the leftover amount reconciles with
    // loaded items, including the ten starter units of processed milk.
    for (const area of fields.keys()) {
        const id = farmToSupply[area];
        const stock = g.supplies[id] + (id < 2 ? g.supplies[8 + id] + Number(!!g.factory.state.units[id].job) : 0);
        const delivered = g.farm.shipped[area] + (area === 1 ? 10 : 0);
        ok(stock >= 0 && stock < delivered);
    }
});
