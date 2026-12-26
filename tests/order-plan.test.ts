import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game, type Order } from '../assets/scripts/Game';
import { farmToSupply, type FarmStation } from '../assets/scripts/farm/Farm';
import { layout } from '../assets/scripts/farm/FarmMap';
import { recipe } from '../assets/scripts/workshop/Factory';
import { geneCost } from '../assets/scripts/BoardSupply';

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
function waitFor(g: Game, ready: () => boolean) {
    const end = g.elapsed + 360000;
    while (!ready()) {
        ok(g.elapsed < end, 'No production path on day ' + g.day);
        g.advanceTime(60);
    }
}

function purchase(g: Game, area: number, action: FarmStation['action']) {
    const f = g.farm, site = f.fields[area].stations.find(s => s.action === action)!;
    const price = f.price(site);
    ok(price);
    waitFor(g, () => g.cash >= price);
    Object.assign(f.player, { x: site.x, y: site.y });
    ok(f.purchase(site), 'Failed to buy ' + area + ' ' + action);
    Object.assign(f.player, layout.spawn);
}

function harvestOpening() {
    const g = new Game(), f = g.farm, {mill, packer} = layout.fields[0];
    purchase(g, 0, 'mill');
    purchase(g, 0, 'packer');
    const work = (x: number, y: number, seconds: number) => {
        Object.assign(f.player, {x, y});
        for (let i = 0; i < seconds * 20; i++) {
            f.control(.05);
            g.advance(.05, true);
        }
    };
    for (let trip = 0; trip < 2; trip++) {
        for (const plant of f.fields[0].plants) {
            if (f.pack >= 100) break;
            if (plant.readyAt <= g.elapsed) work(plant.x, plant.y, 1.2);
        }
        ok(f.pack >= 100);
        work(mill.x, mill.y + mill.h / 2 + 20, 2);
        g.advanceTime(20);
        work(mill.x, mill.y + mill.h / 2 + 20, .2);
        work(packer.x, packer.y - packer.h / 2 - 20, 2);
        g.advanceTime(8);
    }
    Object.assign(f.player, layout.spawn);
    ok(g.cash >= 80 && g.build(0) && g.build(2));
    return g;
}

function automateRequiredFields(g: Game) {
    // Open in farm order up to the furthest ingredient needed today.
    let last = 0;
    for (const order of g.current()) for (const need of order.needs) {
        const [base, flavour] = recipe(need.product + 2);
        last = Math.max(last, farmToSupply.indexOf(base - 8), farmToSupply.indexOf(flavour));
    }
    for (let area = 0; area <= last; area++) {
        const field = g.farm.fields[area];
        if (!field.open) purchase(g, area, 'unlock');
        if (!field.line.mill) purchase(g, area, 'mill');
        if (!field.line.packer) purchase(g, area, 'packer');
        if (!field.line.belt) purchase(g, area, 'belt');
        while (field.workers.length < 3) purchase(g, area, 'worker');
    }
}

function craft(g: Game, product: number, level: number): number {
    const machine = product + 2;
    const factory = g.supply;
    const { rank, stock } = factory.info(product);
    if (level > rank) {
        const first = craft(g, product, level - 1);
        const seal = g.day > 2 ? g.board.findIndex((item, i) =>
            item?.kind === 'seal' && item.product === product && item.level === level - 1 && g.visible(i)) : -1;
        const other = seal >= 0 ? seal : craft(g, product, level - 1);
        equal(g.drag(first, other), seal >= 0 ? 'unseal' : 'merge');
        return other;
    }
    if (!stock) {
        const base = product < 6 ? 0 : 1;
        if (!factory.state.supplies[8 + base]) {
            waitFor(g, () => factory.maxFill(base) > 0);
            ok(factory.fill(base, 1), `day ${g.day}: base ${base} out of inputs`);
            g.advanceTime(5);
        }
        waitFor(g, () => factory.maxFill(machine) > 0);
        ok(factory.fill(machine, 1), `day ${g.day}: cannot feed machine ${machine}`);
        ok(factory.boost(machine));
        g.advanceTime(60); // Finish processing, transport and packaging.
        equal(factory.info(product).stock, 1);
    }
    const source = g.sourceFor(product);
    ok(source >= 0);
    if (g.board[source]!.product !== product) ok(g.switchSource(source));
    const tile = g.fire(source);
    ok(tile >= 0, `day ${g.day}: could not fire product ${product}`);
    deepStrictEqual(g.board[tile], { kind: 'goods', product, level: rank });
    return tile;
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
    // Buy cheaper ranks first. Retain products at the actual grade they were made.
    for (let level = 1; level <= geneCost.length; ++level) {
        for (let i = 0; i < 6; i++) {
            if (!g.supply.canModify(i, g.day) || g.supply.info(i).stock) continue;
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
            ok(g.build(id), `day ${day}: failed to build ${id}`);
            ok(!g.build(id));
            built.push([day, id]);
        }
        if (day === 2) {
            const speed = g.supply.rate(2);
            ok(g.upgrade(2, 'speed'));
            ok(g.supply.rate(2) < speed);
        }
        if (day > 1) automateRequiredFields(g);
        invest(g);
        for (const order of g.current()) {
            serve(g, order);
            ++served;
        }
        equal(g.supply.state.stage, day < 5 ? 0 : day < 23 ? 1 : day < 57 ? 2 : 3);
        g = settle(g);
    }
    deepStrictEqual(built, [
        [2, 3], [5, 4], [7, 1], [8, 8], [12, 5], [17, 9],
        [23, 10], [30, 6], [38, 11], [47, 12], [57, 7], [68, 13],
    ]);
    equal(g.day, 71);
    equal(g.capacity, 10);
    equal(g.supply.next, undefined);
    ok(g.supply.state.open.every(Boolean));
    equal(g.board.filter(c => c?.kind === 'source').length, 6);
    ok(g.supply.state.genes.every(rank => rank > 1));
    equal(served, 385);
    const fields = g.farm.fields;
    ok(fields.every(field => field.open && field.line.boxes > 0));
    // Every ingredient was used and the leftover amount reconciles with
    // completed boxes, including the ten starter units of processed milk.
    for (const [area, field] of fields.entries()) {
        const stock = g.supplies[farmToSupply[area]];
        const delivered = field.line.boxes * 10 + (area === 1 ? 10 : 0);
        ok(stock >= 0 && stock < delivered);
    }
});
