import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game, offlineLimit } from '../assets/scripts/Game';
import { Play } from '../assets/scripts/Play';
import { center, maxGoodsLevel } from '../assets/scripts/Config';
import { layout } from '../assets/scripts/farm/FarmMap';
import { recipe } from '../assets/scripts/farm/FarmLine';
import { construction } from '../assets/scripts/farm/FarmGrowth';

function reload(g: Game) {
    const restored = new Game(g.save());
    ok(!restored.loadFailed);
    return restored;
}

test('first real harvest to day two, with no preset, free goods or debug actions', t => {
    t.mock.method(Date, 'now', () => 100000);
    let g = new Game();
    const f = g.farm, field = f.fields[0], {mill, packer} = layout.fields[0];
    const wait = (seconds: number) => {
        for (let i = 0; i < Math.round(seconds * 30); i++) {
            f.control(1 / 30);
            g.advance(1 / 30, true);
        }
    };
    const stand = (x: number, y: number) => Object.assign(f.player, {x, y});
    equal(g.cash, construction.mill + construction.packer);
    equal(g.coins, 0);
    equal(g.sourceFor(0), -1);
    equal(g.supply.totalStock, 0);
    deepStrictEqual(g.supplies, [0, 0, 10, 0, 0, 0, 0, 0, 0, 0]);
    for (const key of ['mill', 'packer'] as const) {
        const station = field.stations.find(s => s.action === key)!;
        stand(station.x, station.y);
        ok(f.purchase(station));
    }
    equal(g.cash, 0);
    for (const plant of field.plants) {
        if (f.pack >= recipe.raw * recipe.box) break;
        if (plant.readyAt > f.clock) continue;
        stand(plant.x, plant.y);
        wait(1.2);
    }
    ok(f.bags[0] >= recipe.raw * recipe.box);
    stand(mill.x, mill.y + mill.h / 2 + 20);
    wait(2);
    g.advanceTime(20);
    wait(.2);
    ok(f.goods[0] >= recipe.box);
    stand(packer.x, packer.y - packer.h / 2 - 20);
    wait(1.5);
    g.advanceTime(8);
    const paid = field.line.boxes * recipe.box;
    ok(paid > 0);
    equal(g.cash, paid * field.line.unitPrice);
    equal(g.supplies[0], paid);
    equal(g.coins, 0);
    g = reload(g);
    equal(g.supplies[0], paid);
    const cash = g.cash;
    ok(g.build(0) && g.build(2));
    equal(g.cash, cash);
    equal(g.sourceFor(0), center);
    ok(!g.factory.fill(2, 1));
    ok(g.factory.fill(0, 4));
    g.advanceTime(60);
    equal(g.supplies[0], paid - 4);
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
    ok(g.settling && !g.deliver(ticket) && !g.upgrade(2, 'speed'));
    g = reload(g);
    ok(g.confirmDay() && !g.confirmDay());
    equal(g.day, 2);
    equal(g.coins, 120);
    equal(g.blueprint, 3);
    ok(g.build(3) && g.upgrade(2, 'speed'));
    ok(!g.upgrade(2, 'click'));
    equal(g.coins, 20);
    equal(g.cash, cash);
    equal(g.factory.totalStock, 3);
    deepStrictEqual(reload(g).current(), g.current());
});

test('a new flavour needs its actual farm area for genes even after receiving its machine blueprint', () => {
    const g = new Game();
    ok(g.build(0) && g.build(2));
    const first = g.current()[0];
    ok(g.prepareTicket(first) && g.deliver(first) && g.confirmDay());
    ok(!g.modify(0) && !g.modify(1));
    equal(g.genes, 10);
    const gate = g.farm.fields[1].stations.find(s => s.action === 'unlock')!;
    g.cash = construction.unlock[1] + construction.mill + construction.packer;
    Object.assign(g.farm.player, {x:gate.x, y:gate.y});
    ok(g.farm.purchase(gate));
    ok(g.modify(0));
    equal(g.genes, 0);
    const restored = reload(g);
    equal(restored.factory.info(0).rank, 2);
    equal(restored.factory.info(6).rank, 2);
    equal(restored.factory.info(1).rank, 1);
    ok(!restored.modify(1));
});

test('manual queues survive partial production, refunds, the offline limit and backwards clocks', t => {
    let now = 100000;
    t.mock.method(Date, 'now', () => now);
    const g = new Game();
    ok(g.build(0) && g.build(2));
    g.factory.deliverSupplies([100,0,0,0,0,0,0,0]);
    ok(g.factory.fill(0, 10));
    g.advanceTime(.6);
    ok(!g.factory.refund(0, 10) && g.factory.refund(0, 2));
    const raw = g.save();
    now += (offlineLimit + 300) * 1000;
    const restored = new Game(raw);
    equal(restored.elapsed, offlineLimit + .6);
    equal(restored.supplies[0], 92);
    equal(restored.supplies[8], 8);
    equal(restored.factory.totalStock, 0);
    ok(restored.factory.fill(2, 5));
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
    ok(play.game.cash > g.cash && play.game.factory.totalStock === 12);
    play.persist();
    equal(written.length, 1);
    equal(new Game(written[0]).offline, 0);
});
