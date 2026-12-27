import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { Game } from '../cocos/assets/scripts/Game';
import { Play } from '../cocos/assets/scripts/Play';
import { machineNames, machineProducts, supplies } from '../cocos/assets/scripts/Config';
import { goodsFrame } from '../cocos/assets/scripts/Paint';
import { controlsAt, expansionSeconds, stations } from '../cocos/assets/scripts/workshop/FactoryMap';
import type { Point } from '../cocos/assets/scripts/workshop/FactoryMap';
import { machineModel } from '../cocos/assets/scripts/workshop/WorkshopLayout';
import { recorder } from './cocosDrawing';

function dayStart(day: number, openFields = 1) {
    const g = new Game();
    for (const field of g.farm.fields.slice(0, openFields)) field.open = true;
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
    const saved: string[] = [], sounds: string[] = [];
    const play = new Play({ save: data => saved.push(data), music() {}, sound(event) { sounds.push(event); } }, game.save());
    play.extraHeight = () => pad;
    let farmVisits = 0;
    play.openFarm = () => { farmVisits++; };
    const drawing = recorder(), { labels, sprites, images } = drawing;
    let thumb: number | undefined;
    drawing.p.box = (x, _y, w, h, _r, color) => {
        if (color === '#ffbf37' && w === 48 && h === 45) thumb = x + w / 2;
    };
    const g = play.game, f = g.supply;
    ok(!g.loadFailed);
    const view = () => play.floor.camera.view(1211 + pad - play.dockRoom, f.state.stage);
    const normalized = (y: number) => y * 1334 / (1334 + pad);
    function draw(seconds = 0) {
        if (seconds) play.tick(seconds);
        thumb = undefined;
        drawing.clear();
        play.render(drawing.p);
        equal(drawing.offset, 0);
    }
    function tap(at: Point | string, duration = 0) {
        const point = typeof at === 'string' ? labels.get(at) : at;
        ok(point, 'Missing control ' + at);
        play.down(point[0], normalized(point[1]));
        if (duration) draw(duration);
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
    function slide(x: number) {
        const rail = sprites.find(s => s.sprite === 'works/cubby');
        ok(rail && thumb !== undefined);
        const y = normalized(rail.y);
        play.down(thumb, y);
        play.move(x, y);
        draw();
        play.up(x, y);
        draw();
    }
    draw();
    return { play, g, f, draw, tap, labels, images, sprites, normalized, geometry, open, saved, sounds, view, slide,
        get thumb() { return thumb; },
        get visits() { return farmVisits; } };
}

test('board and factory share close feedback, without shrinking the hit area on tall screens', () => {
    for (const pad of [0, 466]) {
        const h = screen(Game.preset('middle'), pad), { play, draw, tap, sprites } = h;
        const icon = () => sprites.find(s => s.sprite === 'uiClose');
        for (const page of ['board', 'factory']) {
            if (page === 'board') tap([690, 45]);
            else {
                tap('工 厂');
                h.open(2);
            }
            const normal = icon();
            ok(normal && normal.width === 70 && !h.labels.has('×'));
            const { x, y } = normal, v = h.normalized(y);
            play.down(x, v);
            draw();
            deepStrictEqual(icon(), { ...normal, width: 60, y: y + 4 });
            play.dirty = false;
            play.move(x - 46, v);
            ok(play.dirty);
            draw();
            deepStrictEqual(icon(), normal);
            play.up(x - 46, v);
            draw();
            deepStrictEqual(icon(), normal);
            play.down(x, v);
            play.cancel();
            play.up(x, v);
            draw();
            deepStrictEqual(icon(), normal);
            tap([x + (page === 'board' ? 45 : 41), y]);
            ok(play.headerVisible && !icon());
        }
    }
});

test('the demand summary still reaches free construction and the correct machine', () => {
    const h = screen(), { f, play, tap, g } = h;
    tap('今日需求');
    tap('黄油爆米花');
    equal(play.currentPage, 'factory');
    equal(g.blueprint, 0);
    ok(!g.buildReady && !h.labels.has('免费建造'));
    ok(h.labels.has('先开放玉米田') && h.labels.has('前往农庄'));
    g.farm.fields[0].open = true;
    h.draw();
    ok(g.buildReady);
    ok(!h.images.includes('works/track0'));
    tap('免费建造');
    equal(g.blueprint, 2);
    ok(!g.farm.fields[1].open && g.buildReady);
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
    tap('今日需求');
    tap('黄油爆米花');
    equal(play.floor.panel?.id, 2);
    tap('前往普通爆米花机');
    tap('前往农庄');
    equal(play.currentPage, 'farm');
    equal(h.visits, 1);
});

test('an earned caramel blueprint points to the farm until its sugarcane field opens', () => {
    for (const pad of [0, 466]) {
        const h = screen(dayStart(3), pad), { g, tap, labels } = h;
        equal(g.blueprint, 3);
        ok(!g.buildReady);
        tap('工 厂');
        ok(labels.has('焦糖爆米花机') && labels.has('先开放甘蔗田'));
        ok(!labels.has('使用蓝图') && !labels.has('建造'));
        tap('前往农庄');
        equal(h.play.currentPage, 'farm');
        equal(h.visits, 1);
        equal(g.blueprint, 3);
        ok(!g.factory.state.open[3]);
        g.farm.fields[1].open = g.farm.fields[2].open = true;
        h.play.selectPage('factory');
        h.draw();
        ok(g.buildReady && !labels.has('先开放甘蔗田'));
        tap('使用蓝图');
        equal(g.blueprint, undefined);
        equal(h.play.floor.panel?.id, 3);
    }
});

test('a blocked construction explains the missing dispenser slot and keeps the blueprint for retry', () => {
    const h = screen(dayStart(3, 3)), { g, tap, labels } = h;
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

test('machine panels explain the hold upgrade and only flavour machines have a load slider', () => {
    const h = screen(Game.preset('complete'));
    h.tap('工 厂');
    for (let id = 0; id < 18; ++id) {
        h.open(id);
        ok(h.labels.has('长按加速'));
        for (const label of ['点击加速', '点击效率', '一键填满', '全部取回', '+1', '−1', '+10', '−10'])
            ok(!h.labels.has(label), label);
        equal(h.thumb !== undefined, id >= 2 && id < 14);
        if (id >= 2 && id < 14) ok(h.labels.has('1 件'));
        if (id < 2) {
            ok(h.f.state.units[id].job);
            ok([...h.labels.keys()].some(s => s.startsWith('自动加工中')));
            ok(!h.labels.has('填料') && !h.labels.has('取料') && !h.labels.has('加料'));
        }
    }
});

test('empty machines default to the available amount and become fillable as supplies arrive', () => {
    const h = screen(dayStart(2));
    h.tap('工 厂');
    h.open(2);
    equal(h.thumb, 635);
    ok(h.labels.has('0 份') && h.labels.has('填料'));
    h.tap('填料');
    equal(h.f.state.units[2].job, undefined);
    h.f.deliverSupplies([3, 0, 0, 0, 0, 0, 0, 0]);
    h.draw(4.5);
    equal(h.thumb, 635);
    ok(h.labels.has('3 份'));
    h.tap('填料');
    equal(h.f.state.units[2].queued, 2);
    equal(h.f.state.supplies[8], 0);
    h.draw(30);
    equal(h.thumb, 635);
    ok(h.labels.has('0 份') && h.labels.has('填料'));
});

test('the load slider previews exact amounts and only its action button moves stock', t => {
    t.mock.method(Date, 'now', () => 1000000);
    for (const pad of [0, 466]) {
        const g = dayStart(2);
        g.supply.deliverSupplies([20, 0, 10, 0, 0, 0, 0, 0]);
        const h = screen(g, pad), { f, tap, labels, slide } = h, { units, supplies } = f.state;
        tap('工 厂');
        h.draw(30);
        h.open(2);
        const check = (n: number, action?: string) => {
            ok(labels.has(n + ' 份'));
            for (const name of ['填料', '加料', '取料']) equal(labels.has(name), name === action);
        };
        check(20, '填料');
        slide(375);
        check(10, '填料');
        equal(units[2].job, undefined);
        tap('填料');
        h.open(2);
        equal(h.thumb, 375);
        check(10);
        slide(240);
        check(5, '取料');
        slide(375);
        check(10);
        slide(700);
        check(10, '加料');
        slide(240);
        deepStrictEqual([units[2].queued, supplies[8], supplies[2]], [9, 10, 10]);
        tap('取料');
        check(5);
        deepStrictEqual([units[2].queued, supplies[8], supplies[2]], [4, 15, 15]);
        slide(510);
        check(8, '加料');
        tap('加料');
        check(13);
        deepStrictEqual([units[2].queued, supplies[8], supplies[2]], [12, 7, 7]);
        slide(0);
        check(12, '取料');
        tap('取料');
        check(1);
        const loaded = new Game(h.saved[h.saved.length - 1]);
        ok(!loaded.loadFailed);
        equal(loaded.supply.state.units[2].job?.progress, 0);
        equal(loaded.supply.state.units[2].queued, 0);
        deepStrictEqual([loaded.supplies[8], loaded.supplies[2]], [19, 19]);
        loaded.advanceTime(15);
        equal(loaded.supply.totalStock, 1);
        equal(loaded.supply.take(0), 1);
        equal(loaded.supply.totalStock, 0);
    }
});

test('at capacity the slider can return just one portion and dragging onto a button never confirms', () => {
    const h = screen(Game.preset('complete'), 466);
    h.tap('工 厂');
    h.open(8);
    ok(h.labels.has('100 份'));
    h.tap('填料');
    const unit = h.f.state.units[8];
    equal(unit.queued, 99);
    h.slide(635);
    ok(h.labels.has('0 份') && h.labels.has('加料'));
    h.tap('加料');
    equal(unit.queued, 99);
    h.slide(363);
    ok(h.labels.has('1 份') && h.labels.has('取料'));
    const rail = h.sprites.find(s => s.sprite === 'works/cubby')!;
    const [x, y] = h.labels.get('取料')!;
    h.play.down(363, h.normalized(rail.y));
    h.play.move(x, h.normalized(y));
    h.play.up(x, h.normalized(y));
    equal(unit.queued, 99);
    h.draw();
    h.slide(363);
    h.tap('取料');
    equal(unit.queued, 98);
    h.slide(635);
    ok(h.labels.has('1 份') && h.labels.has('加料'));
    h.tap('加料');
    equal(unit.queued, 99);
});

test('a job starting between pointer down and release cannot be refunded', () => {
    const g = dayStart(2);
    g.supply.state.supplies[8] = 2;
    const h = screen(g);
    h.tap('工 厂');
    h.open(2);
    h.tap('填料');
    h.slide(100);
    const [x, y] = h.labels.get('取料')!;
    h.play.down(x, y);
    h.draw(h.f.rate(2));
    h.play.up(x, y);
    equal(h.f.state.supplies[8], 0);
    equal(h.f.state.units[2].queued, 0);
    ok(h.f.state.units[2].job);
});

test('machine, hold, belt and packing upgrades spend only their own cost in gold', () => {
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
    ok(h.labels.has('长按加速已升级'));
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
    ok(h.labels.has('长按加速已升级'));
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
    ok(h.labels.has('发射概率') && !h.labels.has('分级库存'));
    const chances = ['20%', '40%', '25%', '15%'];
    for (let i = 1; i <= chances.length; i++) {
        ok(h.labels.has(i + '级'));
        ok(h.images.includes('works/rice5-' + i));
        equal(h.labels.get(chances[i - 1])?.[0], h.labels.get(i + '级')![0]);
    }
    ok(!h.labels.has('5级') && !h.labels.has('6级'));
    ok(!Array.from(h.labels.keys()).some(label => label.includes('模拟')));
    h.tap('定位发射器');
    equal(h.play.currentPage, 'board');
    equal(h.g.board[h.g.sourceFor(11)]?.product, 11);
    equal(h.f.totalStock, before);
});

test('returning from the board requests both floors only during a consecutive expansion', () => {
    const h = screen();
    h.play.selectPage('factory');
    equal(h.play.floor.previousStage(h.f), undefined);
    h.draw();
    for (const stage of [1, 2]) {
        h.play.toBoard();
        h.f.expand(stage);
        h.play.selectPage('factory');
        equal(h.play.floor.previousStage(h.f), stage - 1);
        h.draw();
        h.draw(expansionSeconds / 2);
        ok(h.images.includes('works/ground' + (stage - 1)));
        ok(h.images.includes('works/ground' + stage));
        equal(h.play.floor.previousStage(h.f), stage - 1);
        h.draw(expansionSeconds / 2);
        equal(h.play.floor.previousStage(h.f), undefined);
        ok(!h.images.includes('works/ground' + (stage - 1)));
    }
    const resumed = screen(dayStart(24, 8));
    resumed.play.selectPage('factory');
    equal(resumed.play.floor.previousStage(resumed.f), undefined);
    resumed.draw();
    deepStrictEqual(resumed.images.filter(id => id.startsWith('works/ground')), ['works/ground2']);
});

test('the circular expansion blueprint opens the correct panel without dropping an in-flight batch', () => {
    const g = dayStart(27, 8);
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
    equal(h.play.floor.previousStage(h.f), 2);
    h.play.tick(expansionSeconds * 2, true);
    equal(h.view().expansion?.progress, 0, 'waiting for the ring texture must not skip the animation');
    ok(h.images.includes('works/ground2'));
    ok(!h.images.includes('works/powerTower'));
    h.draw(expansionSeconds / 2);
    ok(h.images.includes('works/ground2') && h.images.includes('works/ground3'));
    ok(h.images.includes('works/powerTower'));
    h.draw(expansionSeconds / 2);
    ok(h.images.includes('works/ground3') && !h.images.includes('works/ground2'));
    const tower=h.images.indexOf('works/powerTower');
    ok(h.images.indexOf('works/track2Right')>=0 && h.images.indexOf('works/track2Right')<tower);
    ok(tower<h.images.indexOf('works/towerWheel') && h.images.indexOf('works/towerWheel')<h.images.indexOf('works/front3'));
    equal(h.play.floor.previousStage(h.f), undefined);
    h.draw(60);
    equal(h.f.totalStock, 2);
    const resumed = new Game(h.g.save());
    ok(!resumed.loadFailed);
    equal(resumed.supply.state.stock[2][0], 2);
});

test('a deferred ordinary rice cake blueprint is built before the first rice order', () => {
    const g = dayStart(7, 4);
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
    ok(h.labels.has('先开放水稻田') && !h.labels.has('使用蓝图'));
    h.g.farm.fields[4].open = true;
    h.draw();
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

test('tapping a machine with a compact warning opens every missing input and its source', () => {
    const g=dayStart(30,8);
    ok(g.build(g.blueprint!));
    const h=screen(g);
    h.tap('工 厂');
    equal(h.images.filter(k=>k==='works/badgeMissing').length,2);
    const {x,y}=h.geometry(4);
    h.tap([x,y]);
    equal(h.play.floor.panel?.id,4);
    ok(h.labels.has('缺普通爆米花、草莓'));
    h.tap('前往普通爆米花机');
    equal(h.play.floor.panel?.id,0);
    ok(h.labels.has('缺玉米 · 到货自动加工'));
});

test('tapping each visible machine or store opens its own panel in all four halls on short and tall screens', () => {
    for (const [stage, day] of [3, 12, 24, 30].entries()) {
        const g = dayStart(day, 8);
        ok(g.build(g.blueprint!));
        for (const pad of [0, 466]) {
            const h = screen(g, pad);
            h.tap('工 厂');
            ok(h.images.includes('works/ground' + stage));
            ok(!h.images.includes('works/settings') && !h.images.includes('works/settingsSmall'));
            equal(h.f.state.stage, stage);
            for (const { id } of stations(h.f)) {
                const body = id >= 18 ? h.geometry(id) :
                    h.sprites.find(s => s.sprite === 'works/' + machineModel(id, h.f.state.units[id].speed));
                ok(body);
                h.tap([body.x, body.y]);
                equal(h.play.floor.panel?.id, id, 'day ' + day + ', id ' + id);
                ok(h.labels.has(machineNames[id]));
                const close = h.sprites.find(s => s.sprite === 'uiClose');
                ok(close);
                h.tap([close.x, close.y]);
                equal(h.play.floor.panel, undefined);
            }
        }
    }
});

test('a short press on a busy machine opens its upgrade panel without boosting the job', () => {
    const h = screen(Game.preset('middle'), 466);
    h.tap('工 厂');
    ok(h.f.fill(2, 2));
    h.draw();
    const { x, y } = h.geometry(2);
    h.tap([x, y], .249);
    equal(h.play.floor.panel?.id, 2);
    ok(h.labels.has('强化') && h.labels.has('提速'));
    ok(!h.sounds.includes('boost'));
    ok(Math.abs(h.f.state.units[2].job!.progress - .249 / h.f.rate(2)) < 1e-8);
});

test('holding a machine boosts only its running job at 250 ms and every 200 ms until release', t => {
    t.mock.method(Date, 'now', () => 100000);
    const h = screen(Game.preset('middle'), 466);
    h.tap('工 厂');
    ok(h.g.upgrade(2, 'click'));
    ok(h.f.fill(2, 2) && h.f.fill(8, 1));
    h.draw();
    const { x, y } = h.geometry(2), sy = h.normalized(y);
    let elapsed = 0;
    function step(dt: number, count: number) {
        h.draw(dt);
        elapsed += dt;
        equal(h.play.floor.panel, undefined);
        equal(h.sounds.filter(s => s === 'boost').length, count);
        for (const id of [2, 8]) {
            const progress = h.f.state.units[id].job!.progress;
            const extra = id === 2 ? count * h.f.clickRate(id) : 0;
            ok(Math.abs(progress - elapsed / h.f.rate(id) - extra) < 1e-8, 'job ' + id);
        }
    }
    h.play.down(x, sy);
    h.play.move(x + 4, sy);
    step(.249, 0);
    step(.001, 1);
    step(.199, 1);
    step(.001, 2);
    step(.6, 3); // A stalled frame must not apply several boosts at once.
    const loaded = new Game(h.saved[h.saved.length - 1]);
    ok(!loaded.loadFailed);
    equal(loaded.supply.state.units[2].job!.progress, h.f.state.units[2].job!.progress);
    h.play.up(x + 4, sy);
    step(.5, 3);
});

test('drag, pinch and touch cancellation stop both pending and repeating machine holds', () => {
    for (const gesture of ['drag', 'pinch', 'cancel']) for (const alreadyBoosted of [false, true]) {
        const h = screen(Game.preset('middle'), 466);
        h.tap('工 厂');
        ok(h.f.fill(2, 2));
        h.draw();
        const { x, y } = h.geometry(2), sy = h.normalized(y), scale = h.view().scale;
        const dt = alreadyBoosted ? .25 : .15;
        h.play.down(x, sy);
        h.draw(dt);
        if (gesture === 'drag') h.play.move(x + 40, sy);
        else if (gesture === 'pinch') h.play.pinch(x, sy, 1.4);
        else h.play.cancel();
        h.draw(.5);
        const after = h.geometry(2);
        if (gesture === 'drag') ok(after.x > x);
        if (gesture === 'pinch') {
            ok(h.view().scale > scale);
            ok(Math.hypot(after.x - x, after.y - y) < .01);
        }
        h.play.up(x, sy);
        h.draw(.25);
        equal(h.play.floor.panel, undefined, gesture);
        const count = Number(alreadyBoosted);
        equal(h.sounds.filter(s => s === 'boost').length, count, gesture);
        const expected = (dt + .75) / h.f.rate(2) + count * h.f.clickRate(2);
        ok(Math.abs(h.f.state.units[2].job!.progress - expected) < 1e-8, gesture);
    }
});

test('holding an idle machine gives one denial and consumes the release without opening a panel', () => {
    const h = screen(Game.preset('middle'));
    h.tap('工 厂');
    const { x, y } = h.geometry(2);
    equal(h.f.state.units[2].job, undefined);
    h.play.down(x, y);
    h.draw(.25);
    h.draw(.2);
    h.draw(.2);
    h.play.up(x, y);
    h.draw();
    equal(h.play.floor.panel, undefined);
    equal(h.sounds.filter(s => s === 'denied').length, 1);
    ok(!h.sounds.includes('boost'));
    h.tap([x, y]);
    equal(h.play.floor.panel?.id, 2);
});

test('backgrounding the factory ends a hold on the ordinary popper', t => {
    t.mock.method(Date, 'now', () => 100000);
    const h = screen(Game.preset('middle'));
    h.tap('工 厂');
    const { x, y } = h.geometry(0);
    h.play.down(x, y);
    h.draw(.25);
    equal(h.sounds.filter(s => s === 'boost').length, 1);
    h.play.hide();
    h.play.show();
    h.draw(.4);
    h.play.up(x, y);
    h.draw();
    equal(h.sounds.filter(s => s === 'boost').length, 1);
    equal(h.play.floor.panel, undefined);
});

test('two busy lines use their actual food frames and feedback records one production tick', () => {
    const h = screen(Game.preset('complete'));
    h.tap('工 厂');
    const { f } = h;
    ok(f.state.units[0].job && f.fill(7, 1) && f.fill(13, 1));
    const before = f.totalStock, base = f.state.supplies[8];
    h.draw(f.rate(13));
    equal(f.state.lanes[0][0].id, 7);
    equal(f.state.lanes[1][0].id, 13);
    ok(h.images.includes('harvest' + goodsFrame(5, 1)));
    ok(h.images.includes('works/rice5-1'));
    equal(f.state.supplies[8] - base, 7);
    h.draw(3);
    equal(f.totalStock - before, 2);
    const store = h.geometry(19);
    const feedback = Array.from(h.labels.entries()).find(([s, [, y]]) => s.startsWith('+') && y > store.y);
    ok(feedback);
    for (const id of [14, 15]) {
        const machine = h.geometry(id);
        ok(feedback[1][1] - 16 > machine.panelY);
    }
});

test('the first workbench uses the same build path as the blueprint card', () => {
    for (const pad of [0, 466]) {
        const h = screen(dayStart(1), pad);
        h.tap('工 厂');
        ok(h.images.includes('works/timber') && h.images.includes('works/plan'));
        h.tap('建造');
        equal(h.play.floor.panel?.id, 0);
        ok(!h.images.includes('works/timber'));
        ok(h.images.includes('works/popper') && h.images.includes('works/console'));
        equal(h.g.blueprint, 2);
        const close = h.sprites.find(s => s.sprite === 'uiClose')!;
        h.tap([close.x, close.y]);
        h.tap('建造');
        equal(h.play.floor.panel?.id, 2);
        ok(h.images.includes('works/bucketPack') && !h.images.includes('works/ricePack'));
        ok(h.g.sourceFor(0) >= 0);
    }
});

test('all motor levels use their own equipment and show base products before firing', () => {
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
        ok(h.images.includes('works/rice0-1') && h.images.includes('harvest' + goodsFrame(0, 1)));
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
    const close = h.sprites.find(s => s.sprite === 'uiClose')!;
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
    ok(h.f.state.units[0].job && h.f.state.units[1].job && h.f.fill(8, 1));
    h.f.state.supplies[0] = h.f.state.supplies[1] = 0;
    h.draw(.05);
    for (const key of ['flywheel', 'kernel', 'piston', 'die0', 'badgeCorn', 'badgeRice'])
        ok(h.images.includes('works/' + key), key);
    const { x, y } = h.geometry(8);
    h.tap([x, y], .25);
    ok(h.images.includes('works/spark'));
    h.draw(60);
    h.draw(1);
    h.tap([x, y], .25);
    for (const key of ['flywheel', 'spark', 'piston', 'die0', 'jaw', 'kernel'])
        ok(!h.images.includes('works/' + key), key);
    ok(h.images.includes('works/badgeIdle'));
});
