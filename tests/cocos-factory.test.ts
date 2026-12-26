import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { Game } from '../assets/scripts/Game';
import { Play } from '../assets/scripts/Play';
import { machineNames, machineProducts, supplies } from '../assets/scripts/Config';
import { goodsFrame } from '../assets/scripts/Paint';
import { controlsAt, expansionSeconds, stations } from '../assets/scripts/workshop/FactoryMap';
import type { Point } from '../assets/scripts/workshop/FactoryMap';
import { recorder } from './cocosDrawing';

function dayStart(day: number) {
    const g = new Game();
    while (g.day < day) {
        while (g.blueprint !== undefined) ok(g.build(g.blueprint));
        for (const order of g.current()) {
            ok(g.prepareTicket(order));
            ok(g.deliver(order));
        }
        ok(g.confirmDay());
    }
    return g;
}

function screen(game = new Game(), pad = 0) {
    const saved: string[] = [];
    const play = new Play({ save: data => saved.push(data), music() {}, sound() {} }, game.save());
    play.extraHeight = () => pad;
    let farmVisits = 0;
    play.openFarm = () => { farmVisits++; };
    const drawing = recorder(), { labels, sprites, images } = drawing;
    const g = play.game, f = g.supply;
    ok(!g.loadFailed);
    const view = () => play.floor.camera.view(1211 + pad - play.dockRoom, f.state.stage);
    const normalized = (y: number) => y * 1334 / (1334 + pad);
    function draw(seconds = 0) {
        if (seconds) play.tick(seconds);
        drawing.clear();
        play.render(drawing.p);
        equal(drawing.offset, 0);
    }
    function tap(at: Point | string) {
        const point = typeof at === 'string' ? labels.get(at) : at;
        ok(point, 'Missing control ' + at);
        play.down(point[0], normalized(point[1]));
        play.up(point[0], normalized(point[1]));
        draw();
    }
    function geometry(id: number) {
        const station = stations(f).find(s => s.id === id);
        ok(station, 'Missing station ' + id);
        return controlsAt(view(), station);
    }
    function open(id: number) {
        ok(play.floor.focus(g, id, view().bottom));
        draw();
    }
    draw();
    return { play, g, f, draw, tap, labels, images, sprites, normalized, geometry, open, saved, view,
        get visits() { return farmVisits; } };
}

test('a missing first order reaches both free construction steps and the correct machine', () => {
    const h = screen(), { f, play, tap, g } = h;
    const food = h.sprites.find(s => s.sprite === 'harvest2' && s.y < 300);
    ok(food);
    tap([food.x, food.y]);
    equal(play.currentPage, 'factory');
    equal(g.blueprint, 0);
    ok(!h.images.includes('works/track0'));
    tap('免费建造');
    equal(g.blueprint, 2);
    equal(play.floor.panel, undefined);
    tap('免费建造');
    equal(g.blueprint, undefined);
    equal(play.floor.panel?.id, 2);
    ok(h.images.includes('works/track0'));
    ok(g.sourceFor(0) >= 0);
    equal(f.totalStock, 0);
    equal(g.coins, 0);
    tap('前往普通爆米花机');
    equal(play.floor.panel?.id, 0);
    tap('返回黄油爆米花机');
    equal(play.floor.panel?.id, 2);
    tap('定位发射器');
    equal(play.currentPage, 'board');
    equal(play.floor.panel, undefined);
    tap([food.x, food.y]);
    equal(play.floor.panel?.id, 2);
    tap('前往普通爆米花机');
    tap('前往农庄');
    equal(play.currentPage, 'farm');
    equal(h.visits, 1);
});

test('a blocked construction explains the missing dispenser slot and keeps the blueprint for retry', () => {
    const h = screen(dayStart(2)), { g, tap, labels } = h;
    g.board = g.board.map(item => item ?? { kind: 'goods', product: 0, level: 1 });
    tap('工 厂');
    ok(labels.has('焦糖爆米花机') && labels.has('蓝图 × 1'));
    tap('使用蓝图');
    ok(labels.has('请为发射器腾出一格'));
    equal(g.blueprint, 3);
    ok(g.discard(16));
    tap('使用蓝图');
    equal(g.blueprint, undefined);
    equal(g.sourceFor(1), 16);
    equal(h.play.floor.panel?.id, 3);
});

test('manual filling, partial returns, touch acceleration and public storage survive reload', t => {
    t.mock.method(Date, 'now', () => 1000000);
    const g = dayStart(2);
    g.supply.deliverSupplies([15, 0, 4, 0, 0, 0, 0, 0]);
    const h = screen(g), { f, tap } = h, { units, supplies } = f.state;
    tap('工 厂');
    h.open(0);
    tap('+10');
    tap('−1');
    tap('填料  10 份');
    equal(units[0].queued, 9);
    equal(supplies[0], 5);
    tap('−1');
    tap('取回  9 份');
    equal(units[0].queued, 0);
    equal(supplies[0], 14);
    tap('点击加速');
    equal(units[0].job?.progress, .1);
    tap('一键填满');
    equal(units[0].queued, 14);
    tap('全部取回');
    equal(supplies[0], 14);
    h.draw(1.5);
    equal(supplies[8], 1);
    h.open(2);
    const before = supplies[2];
    tap('一键填满');
    deepStrictEqual([supplies[8], supplies[2]], [0, before - 1]);
    tap('点击加速');
    const loaded = new Game(h.saved[h.saved.length - 1]);
    ok(!loaded.loadFailed);
    equal(loaded.supply.state.units[2].job?.progress, .1);
    loaded.advanceTime(15);
    equal(loaded.supply.totalStock, 1);
    equal(loaded.supply.take(0), 1);
    equal(loaded.supply.totalStock, 0);
});

test('a job starting between pointer down and release cannot be refunded', () => {
    const g = dayStart(2);
    g.supply.state.supplies[0] = 2;
    const h = screen(g);
    h.tap('工 厂');
    h.open(0);
    h.tap('一键填满');
    const [x, y] = h.labels.get('取回  1 份')!;
    h.play.down(x, y);
    h.draw(h.f.rate(0));
    h.play.up(x, y);
    equal(h.f.state.supplies[0], 0);
    equal(h.f.state.units[0].queued, 0);
    ok(h.f.state.units[0].job);
});

test('machine, click, belt and packing upgrades spend only their own cost in gold', () => {
    const h = screen(dayStart(2)), { g, f, tap } = h, { units } = f.state;
    tap('工 厂');
    h.open(2);
    const coins = g.coins, cash = g.cash;
    equal(f.cost(2, 'speed'), 100);
    tap('提速');
    equal(units[2].speed, 1);
    tap('强化');
    equal(units[2].click, 0);
    equal(g.coins, coins - 100);
    equal(g.cash, cash);
    g.coins = 10000;
    h.draw();
    tap('强化');
    equal(units[2].click, 1);
    h.open(14);
    const before = g.coins, belt = f.cost(16, 'speed');
    const [x, y] = h.labels.get('提速')!;
    tap([x, y + 336]);
    equal(g.coins, before - belt);
    equal(units[16].speed, 1);
    equal(units[14].speed, 0);
    tap('提速');
    tap('强化');
    equal(units[14].speed, 1);
    equal(units[14].click, 1);
    equal(units[16].click, 0);
    equal(g.cash, cash);
});

test('no placement or stock shortcuts bypass the main board or the farm', () => {
    const h = screen(Game.preset('complete'), 466);
    h.tap('工 厂');
    h.open(18);
    for (const name of supplies) ok(h.labels.has(name), name);
    ok(h.labels.has('前往农庄'));
    ok(!Array.from(h.labels.keys()).some(label => label.includes('模拟')));
    h.open(19);
    for (const name of machineProducts.slice(2)) ok(h.labels.has(name), name);
    const before = h.f.totalStock;
    h.tap(machineProducts[13]);
    equal(h.play.floor.panel?.product, 13);
    for (let i = 1; i <= 6; i++) {
        ok(h.labels.has(i + '级'));
        ok(h.images.includes('works/rice5-' + i));
    }
    ok(!Array.from(h.labels.keys()).some(label => label.includes('模拟')));
    h.tap('定位发射器');
    equal(h.play.currentPage, 'board');
    equal(h.g.board[h.g.sourceFor(11)]?.product, 11);
    equal(h.f.totalStock, before);
});

test('the circular expansion blueprint opens the correct panel without dropping an in-flight batch', () => {
    const g = dayStart(57);
    equal(g.blueprint, 7);
    g.supply.state.supplies.fill(10);
    ok(g.supply.fill(2, 2));
    g.supply.advance(g.supply.rate(2));
    const h = screen(g);
    h.tap('工 厂');
    h.open(7);
    equal(h.f.state.stage, 2);
    equal(h.f.state.lanes[0].length, 1);
    ok(!h.labels.has('建造'));
    h.tap('使用蓝图');
    equal(h.f.state.stage, 3);
    equal(h.play.floor.panel?.id, 7);
    ok(h.images.includes('works/ground2'));
    h.draw(expansionSeconds / 2);
    ok(h.images.includes('works/ground2') && h.images.includes('works/ground3'));
    h.draw(expansionSeconds / 2);
    ok(h.images.includes('works/ground3') && !h.images.includes('works/ground2'));
    h.draw(60);
    equal(h.f.totalStock, 2);
    const resumed = new Game(h.g.save());
    ok(!resumed.loadFailed);
    equal(resumed.supply.state.stock[2][0], 2);
});

test('a deferred ordinary rice cake blueprint is built before the first rice order', () => {
    const g = dayStart(7);
    equal(g.blueprint, 1);
    for (const order of g.current()) {
        ok(g.prepareTicket(order));
        ok(g.deliver(order));
    }
    ok(g.confirmDay());
    equal(g.blueprint, 1);
    const h = screen(g);
    h.tap('工 厂');
    h.open(8);
    h.tap('使用蓝图');
    equal(h.g.blueprint, 8);
    equal(h.play.floor.panel, undefined);
    ok(!h.f.state.open[15]);
    h.tap('使用蓝图');
    equal(h.play.floor.panel?.id, 8);
    ok(h.f.state.open[15] && h.f.state.open[17]);
    h.tap('前往普通米饼机');
    equal(h.play.floor.panel?.id, 1);
    h.tap('返回牛奶米饼机');
    equal(h.play.floor.panel?.id, 8);
    h.tap('定位发射器');
    equal(h.g.board[h.g.sourceFor(6)]?.product, 6);
});

test('Cocos art and all gear targets remain reachable in the four halls on short and tall screens', () => {
    for (const [stage, day] of [2, 17, 47, 68].entries()) {
        const g = dayStart(day);
        ok(g.build(g.blueprint!));
        for (const pad of [0, 466]) {
            const h = screen(g, pad);
            h.tap('工 厂');
            ok(h.images.includes('works/ground' + stage));
            equal(h.f.state.stage, stage);
            for (const { id } of stations(h.f)) {
                const { x, y, gx, gy } = h.geometry(id);
                h.tap([x, y]);
                if (id < 18) {
                    equal(h.play.floor.panel, undefined);
                    h.tap([gx, gy]);
                }
                equal(h.play.floor.panel?.id, id, 'day ' + day + ', id ' + id);
                ok(h.labels.has(machineNames[id]));
                const close = h.sprites.find(s => s.sprite === 'works/dismiss');
                ok(close);
                h.tap([close.x, close.y]);
                equal(h.play.floor.panel, undefined);
            }
        }
    }
});

test('dragging and pinching cancel a boost while a short tap accelerates exactly one job', () => {
    const h = screen(Game.preset('middle'), 466);
    h.tap('工 厂');
    ok(h.f.fill(2, 2));
    h.draw();
    const job = h.f.state.units[2].job!;
    const { x, y } = h.geometry(2);
    h.play.down(x, h.normalized(y));
    h.play.move(x + 40, h.normalized(y));
    h.play.up(x + 40, h.normalized(y));
    equal(job.progress, 0);
    h.draw();
    const center = h.geometry(2), sy = h.normalized(center.y);
    h.play.down(center.x, sy);
    h.play.pinch(center.x, sy, 1.4);
    h.play.up(center.x, sy);
    equal(job.progress, 0);
    h.draw();
    const after = h.geometry(2);
    ok(Math.hypot(after.x - center.x, after.y - center.y) < .01);
    h.tap([after.x, after.y]);
    equal(job.progress, h.f.clickRate(2));
    const loaded = new Game(h.saved[h.saved.length - 1]);
    ok(!loaded.loadFailed);
    ok(loaded.supply.state.units[2].job!.progress >= job.progress);
});

test('two busy lines use their actual food frames and feedback records one production tick', () => {
    const h = screen(Game.preset('complete'));
    h.tap('工 厂');
    const { f } = h;
    ok(f.fill(0, 8) && f.fill(7, 1) && f.fill(13, 1));
    const before = f.totalStock, base = f.state.supplies[8];
    h.draw(f.rate(13));
    equal(f.state.lanes[0][0].id, 7);
    equal(f.state.lanes[1][0].id, 13);
    ok(h.images.includes('harvest' + goodsFrame(5, 6)));
    ok(h.images.includes('works/rice5-6'));
    equal(f.state.supplies[8] - base, 7);
    h.draw(3);
    equal(f.totalStock - before, 2);
    const store = h.geometry(19);
    const feedback = Array.from(h.labels.entries()).find(([s, [, y]]) => s.startsWith('+') && y > store.y);
    ok(feedback);
    for (const id of [14, 15]) {
        const gear = h.geometry(id);
        ok(feedback[1][1] - 16 > gear.gy + gear.cog / 2);
    }
});

test('the first workbench uses the same build path as the blueprint card', () => {
    for (const pad of [0, 466]) {
        const h = screen(new Game(), pad);
        h.tap('工 厂');
        ok(h.images.includes('works/timber') && h.images.includes('works/plan'));
        h.tap('建造');
        equal(h.play.floor.panel?.id, 0);
        ok(!h.images.includes('works/timber'));
        ok(h.images.includes('works/popper') && h.images.includes('works/console'));
        equal(h.g.blueprint, 2);
        const close = h.sprites.find(s => s.sprite === 'works/dismiss')!;
        h.tap([close.x, close.y]);
        h.tap('建造');
        equal(h.play.floor.panel?.id, 2);
        ok(h.images.includes('works/bucketPack') && !h.images.includes('works/ricePack'));
        ok(h.g.sourceFor(0) >= 0);
    }
});

test('all motor levels use their own equipment and leave the grade of goods unchanged', () => {
    const h = screen(Game.preset('complete'));
    h.tap('工 厂');
    ok(h.f.fill(2, 1) && h.f.fill(8, 1));
    for (let speed = 0; speed <= 10; ++speed) {
        for (const unit of h.f.state.units) unit.speed = speed;
        h.draw();
        const tier = 1 + Math.floor(speed / 2);
        for (const kind of ['machine', 'press']) for (let i = 0; i < 6; ++i)
            ok(h.images.includes('works/' + kind + i + '-' + tier));
        for (const name of ['popper', 'steamer', 'bucketPack', 'ricePack']) {
            const deluxe = speed >= (name === 'popper' ? 4 : 6);
            ok(h.images.includes('works/' + name + (deluxe ? 'Deluxe' : '')));
        }
        ok(h.images.includes('works/rice0-6') && h.images.includes('harvest' + goodsFrame(0, 6)));
    }
});

test('an upgraded rice press changes on the panel and floor in sync, even when closed mid-animation', () => {
    const h = screen(Game.preset('complete'));
    h.tap('工 厂');
    h.f.state.units[8].speed = 1;
    h.open(8);
    h.tap('提速');
    equal(h.f.state.units[8].speed, 2);
    h.draw(.1);
    equal(h.images.filter(key => key === 'works/press0-1').length, 2);
    ok(!h.images.includes('works/press0-2'));
    const close = h.sprites.find(s => s.sprite === 'works/dismiss')!;
    h.tap([close.x, close.y]);
    h.draw(.22);
    equal(h.images.filter(key => key === 'works/press0-2').length, 1);
    h.draw(.21);
    ok(h.images.includes('works/spark'));
    h.draw(.5);
    ok(!h.images.includes('works/spark'));
});

test('working parts and badges stop with their jobs after a burst of production', () => {
    const h = screen(Game.preset('middle'));
    h.tap('工 厂');
    ok(h.f.fill(0, 1) && h.f.fill(1, 1) && h.f.fill(8, 1));
    h.draw(.05);
    for (const key of ['flywheel', 'kernel', 'piston', 'die0', 'badgeCorn', 'badgeRice'])
        ok(h.images.includes('works/' + key), key);
    const { x, y } = h.geometry(8);
    h.tap([x, y]);
    ok(h.images.includes('works/spark'));
    h.draw(60);
    h.draw(1);
    h.tap([x, y]);
    for (const key of ['flywheel', 'spark', 'piston', 'die0', 'jaw', 'kernel'])
        ok(!h.images.includes('works/' + key), key);
    ok(h.images.includes('works/badgeIdle'));
});
