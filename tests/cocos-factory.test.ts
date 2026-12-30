import { cx, cy, tileTop } from '../cocos/assets/scripts/board/BoardMotion';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { Game } from '../cocos/assets/scripts/Game';
import { Play } from '../cocos/assets/scripts/Play';
import { machineNames, machineProducts, supplies } from '../cocos/assets/scripts/Config';
import { goodsFrame, goodsScale, ingredientStart } from '../cocos/assets/scripts/Paint';
import { controlsAt, expansionSeconds, stations } from '../cocos/assets/scripts/workshop/FactoryMap';
import type { Point } from '../cocos/assets/scripts/workshop/FactoryMap';
import { lineLayout, machineModel } from '../cocos/assets/scripts/workshop/WorkshopLayout';
import { recorder, workshopArt } from './cocosDrawing';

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
    const grip = () => sprites.find(s => s.sprite === 'uiGrip');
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
        const handle = grip();
        ok(handle);
        const y = normalized(handle.y);
        play.down(handle.x, y);
        play.move(x, y);
        draw();
        play.up(x, y);
        draw();
    }
    draw();
    return { play, g, f, draw, tap, labels, images, sprites, normalized, geometry, open, saved, sounds, view, slide,
        paint: drawing.p,
        get thumb() { return grip()?.x; },
        get visits() { return farmVisits; } };
}

function assertPanelClosed(play: Play) {
    equal(play.floor.panel, undefined);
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

test('outgoing dialogs draw once without registering buttons, sliders or a second close', () => {
    for (const pad of [0, 466]) for (const page of ['board', 'factory']) {
        const h = screen(Game.preset('middle'), pad), alpha: number[] = [];
        const close = () => h.sprites.find(a => a.sprite === 'uiClose');
        h.paint.faded = (a, draw) => { alpha.push(a); draw(); };
        if (page === 'board') h.tap([690, 45]);
        else {
            h.tap('工 厂');
            h.open(2);
        }
        h.draw(.8);
        const { x, y } = close()!;
        h.tap([x, y], .36);
        ok(h.play.headerVisible);
        const hits = h.play['input'].areas;
        ok(!hits.some(hit => hit.control || 'slide' in hit));
        h.draw(.07);
        ok(close()!.y > y);
        ok(alpha[0] === 1 && alpha[1] > .5 && alpha[1] < .7);
        const coins = h.g.coins, music = h.g.music;
        const label = h.labels.get(page === 'board' ? '开启' : '填料')!;
        h.tap(label);
        equal(h.g.coins, coins);
        equal(h.g.music, music);
        ok(!h.play.floor.dismissing && !h.play['overlays'].dismissing);
        equal(alpha.length, 2);
    }
});

test('the final dismissal frame restores the whole board even at a low frame rate', () => {
    const h = screen(Game.preset('complete'));
    let applications = 0;
    h.paint.faded = (_, draw) => { ++applications; draw(); };
    h.tap([330, 45]);
    h.draw(.9);
    const close = h.sprites.find(a => a.sprite === 'uiClose')!;
    h.tap([close.x, close.y]);
    equal(applications, 1);
    h.play.dirty = false;
    h.draw(.22);
    ok(h.play.dirty && !h.labels.has('经营日') && !h.images.includes('uiClose'));
    equal(applications, 1);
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
    ok(!h.images.some(k=>k.startsWith('works/belt_0_16_')));
    tap('免费建造');
    equal(g.blueprint, 2);
    ok(!g.farm.fields[1].open && g.buildReady);
    assertPanelClosed(play);
    tap('免费建造');
    equal(g.blueprint, undefined);
    equal(play.floor.panel?.id, 2);
    ok(h.images.some(k=>k.startsWith('works/belt_0_16_')));
    ok(g.sourceFor(0) >= 0);
    equal(f.totalStock, 0);
    equal(g.coins, 0);
    tap('前往普通爆米花机');
    equal(play.floor.panel?.id, 0);
    tap('返回黄油爆米花机');
    equal(play.floor.panel?.id, 2);
    tap('定位发射器');
    equal(play.currentPage, 'board');
    assertPanelClosed(play);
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

test('machine panels show free tap progress and only flavour machines have a load slider', () => {
    const h = screen(Game.preset('complete'));
    h.tap('工 厂');
    for (let id = 0; id < 18; ++id) {
        h.open(id);
        ok(h.labels.has('单击 +10%'));
        for (const label of ['长按加速', '强化', '提速', '点击加速', '点击效率', '一键填满', '全部取回', '+1', '−1', '+10', '−10'])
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

test('loading and refunding both ingredients follow opposite paths and only run after a transaction', () => {
    const h = screen(Game.preset('complete'));
    h.tap('工 厂');
    h.open(8);
    h.draw(.5);
    const { play, f } = h;
    const extraMilk = () => h.sprites.filter(a => a.sprite === 'harvest74' && a.width < 60 && a.y > 200 && a.y < 540);
    const x = () => extraMilk().at(-1)!.x;
    const [bx, by] = h.labels.get('填料')!;
    const before = f.state.supplies[2];
    play.down(bx, by);
    h.draw(.12);
    play.cancel();
    h.draw(.2);
    equal(extraMilk().length, 0);
    equal(f.state.supplies[2], before);
    h.tap('填料');
    h.draw(.14);
    const start = x();
    h.draw(.20);
    ok(x() < start && start > 300);
    equal(f.state.supplies[2], before - 100);
    h.slide(115);
    h.tap('取料');
    h.draw(.14);
    const reverse = x();
    h.draw(.20);
    ok(x() > reverse && reverse < 160);
    equal(f.state.supplies[2], before - 1);
    h.slide(115);
    h.tap('取料');
    h.draw(.30);
    equal(extraMilk().length, 0);
    equal(play.floor.panel?.activity, undefined);
    h.slide(635);
    h.tap('加料');
    h.draw(.19);
    ok(extraMilk().length);
    h.open(19);
    equal(play.floor.panel?.activity, undefined);
    equal(extraMilk().length, 0);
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
    const rail = h.sprites.find(s => s.sprite === 'uiGrip')!;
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

test('the production rate and tap bonus rows are read-only on short and tall screens', () => {
    for (const extra of [0, 466]) {
        const h = screen(Game.preset('complete'), extra);
        h.tap('工 厂');
        const coins = h.g.coins, cash = h.g.cash;
        for (const id of [0, 1, 2, 13, 14, 15, 16, 17]) {
            h.open(id);
            h.draw(.4);
            const pace = [...h.labels.keys()].find(s => s.endsWith(' 秒/件'))!;
            h.tap(pace);
            h.tap('单击 +10%', .35);
            equal(h.g.coins, coins);
            equal(h.g.cash, cash);
            ok(h.f.state.units.every(u => !u.speed && !u.click));
        }
    }
});

test('free taps on both packers commit exactly one finished product with no wallet changes', () => {
    for (const series of [0, 1]) {
        const h = screen(Game.preset('complete')), { f, g } = h;
        h.tap('工 厂');
        const producer = series ? 8 : 2, packer = 14 + series, belt = packer + 2;
        ok(f.fill(producer, 1));
        h.draw(f.rate(producer) + lineLayout(f.state.stage, series).ports[0] / f.rate(belt));
        const before = f.totalStock, coins = g.coins, cash = g.cash;
        equal(f.state.units[packer].job?.id, producer);
        const { x, y } = h.geometry(packer);
        for (let i = 0; i < 10; i++) h.tap([x, y]);
        equal(f.totalStock, before + 1);
        equal(h.sounds.filter(s => s === 'boost').length, 10);
        ok(h.sounds.includes('packed'));
        equal(g.coins, coins);
        equal(g.cash, cash);
        equal(h.play.floor.panel, undefined);
        h.tap([x, y], .4);
        equal(f.totalStock, before + 1);
        equal(h.play.floor.panel, undefined);
    }
});

test('product trays stagger the painted samples while odds and the emitter change immediately', () => {
    const h = screen(Game.preset('complete'), 466);
    h.tap('工 厂');
    h.open(19);
    h.draw(.55);
    const total = h.f.totalStock;
    const count = (name: string) => h.images.filter(key => key === 'works/' + name).length;
    equal(count('cornSaucer'), 6);
    equal(count('riceSaucer'), 6);
    equal(count('cornShelf'), 4);
    const [x, y] = h.labels.get(machineProducts[13])!;
    const lastPlate = () => h.sprites.filter(a => a.sprite === 'works/riceSaucer').at(-1)!;
    const initial = lastPlate();
    h.play.down(x, h.normalized(y));
    h.draw(.13);
    ok(lastPlate().width < initial.width && lastPlate().y > initial.y);
    h.play.up(x, h.normalized(y));
    h.draw(.094);
    equal(count('riceShelf'), 4);
    equal(count('cornShelf'), 0);
    const sample = (level: number) => h.sprites.find(s => s.sprite === 'riceCakes' + goodsFrame(5, level) &&
        s.y > h.labels.get(level + '级')![1] && s.y < h.labels.get('定位发射器')![1])!;
    const slot = (level: number) => sample(level).width / goodsScale(11, level);
    ok(slot(1) > slot(2) && slot(2) > slot(3));
    ok(Math.abs(slot(3) - slot(4)) < 1e-6);
    h.draw(.45);
    for (let level = 1; level <= 4; level++) ok(Math.abs(slot(level) - 72) < 1e-6);
    h.tap(machineProducts[3]);
    h.draw(.03);
    equal(count('cornShelf'), 4);
    h.tap(machineProducts[8]);
    equal(count('riceShelf'), 4);
    equal(h.f.totalStock, total);
    h.tap('定位发射器');
    equal(h.play.currentPage, 'board');
    equal(h.g.board[h.g.sourceFor(6)]?.product, 6);
    equal(h.f.totalStock, total);
});

test('the factory pin waits for the board, does not wrap a row and yields to the first touch', () => {
    const h = screen(Game.preset('complete'));
    h.tap('工 厂');
    h.open(19);
    h.tap(machineProducts[8]);
    const pin = () => h.sprites.find(a => a.sprite === 'uiBeacon');
    ok(pin() && h.images.includes('riceCakes0') && !h.images.includes('works/rice0-1'));
    h.tap('定位发射器');
    const b = h.g.board, source = h.g.sourceFor(6);
    equal(b[source]?.product, 6);
    const food = () => ({ kind: 'goods' as const, product: 0, level: 1 });
    for (const i of [source - 7, source + 7, source - 1, source + 1]) b[i] ??= food();
    h.draw();
    ok(pin() && pin()!.y < tileTop && h.labels.has(machineProducts[8]));
    ok(!h.images.some(name => name.startsWith('works/')));
    [b[6], b[source]] = [b[source], b[6]];
    b[5] = food();
    b[13] = food();
    b[7] = null; // start of next row
    h.play.toBoard(6);
    h.play.tick(3, true);
    h.draw();
    ok(pin() && pin()!.y < tileTop);
    b[13] = null;
    h.draw();
    ok(pin()!.y > cy(6) && pin()!.x === cx(6));
    b[13] = food();
    b[5] = null;
    h.draw();
    ok(pin()!.x < cx(6) && pin()!.y === cy(6));
    h.draw(2.65);
    equal(pin(), undefined);
    h.play.toBoard(6);
    const r = recorder();
    h.play.render(r.p, { failed: false, retry() {} });
    ok(!r.images.includes('uiBeacon'));
    h.play.tick(3);
    h.draw();
    ok(pin() && pin()!.x < cx(6));
    const stock = h.f.totalStock;
    h.play.down(cx(6), cy(6));
    h.draw();
    equal(pin(), undefined);
    h.play.up(cx(6), cy(6));
    equal(h.f.totalStock, stock - 1);
});

test('a new batch lifts only its own sample and the counters stay put across store changes', () => {
    const h = screen(Game.preset('complete'));
    h.tap('工 厂');
    h.open(18);
    h.draw(.6);
    const item = (sprite: string) => h.sprites.find(s => s.sprite === sprite)!;
    const berries = () => item('harvest' + (ingredientStart + 4));
    const nuts = () => item('harvest' + (ingredientStart + 5));
    const fruit = berries(), neighbour = nuts(), title = h.labels.get('草莓');
    equal(h.images.filter(n => n === 'works/willow').length, 3);
    equal(h.images.filter(n => n === 'works/grainBin').length, 5);
    ok(['cornSaucer', 'riceSaucer'].every(id => h.images.includes('works/' + id)));
    const delivery = [0, 0, 0, 0, 4, 0, 0, 0];
    h.f.deliverSupplies(delivery);
    h.draw(.02);
    h.f.deliverSupplies(delivery);
    h.draw(.13);
    ok(berries().y < fruit.y && berries().width > fruit.width);
    deepStrictEqual(nuts(), neighbour);
    deepStrictEqual(h.labels.get('草莓'), title);
    h.draw(.36);
    deepStrictEqual(berries(), fruit);
    h.open(19);
    h.draw(.6);
    const rice = () => item('riceCakes' + goodsFrame(5, 1));
    const serving = rice(), label = h.labels.get(machineProducts[13]);
    h.f.state.units[15].job = { id: 13, rank: 1, progress: .99 };
    const count = h.f.totalStock;
    h.draw(.1);
    h.draw(.025);
    h.draw(.134);
    ok(h.f.totalStock > count && rice().y < serving.y);
    deepStrictEqual(h.labels.get(machineProducts[13]), label);
    h.open(18);
    h.draw(.55);
    deepStrictEqual(berries(), fruit);
    h.open(19);
    h.draw(.13);
    equal(rice().width, serving.width);
    equal(rice().y - h.labels.get(machineProducts[13])![1], serving.y - label![1]);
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
        ok(h.images.includes('riceCakes' + goodsFrame(5, i)));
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

test('the last rectangular expansion blueprint opens the correct panel without dropping an in-flight batch', () => {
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
    equal(h.view().expansion?.progress, 0, 'waiting for the final hall must not skip the animation');
    ok(h.images.includes('works/ground2'));
    ok(!h.images.some(k=>k.startsWith('works/clock_')));
    h.draw(expansionSeconds / 2);
    ok(h.images.includes('works/ground2') && h.images.includes('works/ground3'));
    ok(h.images.some(k=>k.startsWith('works/clock_')));
    h.draw(expansionSeconds / 2);
    ok(h.images.includes('works/ground3') && !h.images.includes('works/ground2'));
    const belt=h.images.findIndex(k=>k.startsWith('works/belt_3_17_'));
    const packer=h.images.findIndex(k=>k==='works/machine15'||k.startsWith('works/run15_'));
    ok(belt>=0 && belt<packer && packer<h.images.indexOf('works/front3'));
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
    assertPanelClosed(h.play);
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

test('holding a machine with a compact warning opens every missing input and its source', () => {
    const g=dayStart(30,8);
    ok(g.build(g.blueprint!));
    const h=screen(g);
    h.tap('工 厂');
    equal(h.images.filter(k=>k==='works/badgeMissing').length,2);
    const {x,y}=h.geometry(4);
    h.tap([x,y],.25);
    equal(h.play.floor.panel?.id,4);
    ok(h.labels.has('缺普通爆米花、草莓'));
    h.tap('前往普通爆米花机');
    equal(h.play.floor.panel?.id,0);
    ok(h.labels.has('缺玉米 · 到货自动加工'));
});

test('entering each hall restores a close view and keeps each earned build action reachable', () => {
    const game = dayStart(1, 8), seen = new Set<number>();
    for (let day = 1; day <= 30; ++day) {
        while (game.blueprint !== undefined) {
            const id = game.blueprint;
            seen.add(id);
            for (const pad of [0, 466]) {
                const h = screen(game, pad);
                h.tap('工 厂');
                const entry = h.view();
                h.play.pinch(375, 600, .1);
                const far = h.view().scale;
                const expected = entry.stage === 0 ? 1.2 : 1.28;
                ok(Math.abs(entry.scale * .97 / far - expected) < .0001);
                h.play.toBoard();
                h.play.selectPage('factory');
                h.draw();
                deepStrictEqual(h.view(), entry);
                // The final hall is expanded from the blueprint card, before its bay exists.
                const action = id === 7 ? '使用蓝图' : '建造';
                const [x, y] = h.labels.get(action)!;
                ok(x >= 60 && x <= 690 && y >= 125 && y < 1211 + pad, 'day ' + day);
                h.tap(action);
                equal(h.play.floor.panel?.id, id, 'day ' + day);
            }
            ok(game.build(id));
        }
        if (day === 30) break;
        for (const order of game.current()) {
            ok(game.prepareTicket(order));
            ok(game.deliver(order));
        }
        ok(game.confirmDay());
    }
    equal(seen.size, 14);
});

test('only holding a fillable housing or tapping a store opens a panel in all four halls on short and tall screens', () => {
    for (const [stage, day] of [3, 12, 24, 30].entries()) {
        const g = dayStart(day, 8);
        ok(g.build(g.blueprint!));
        for (const pad of [0, 466]) {
            const h = screen(g, pad);
            h.tap('工 厂');
            ok(h.images.includes('works/ground' + stage));
            ok(!h.images.includes('works/settings') && !h.images.includes('works/settingsSmall'));
            equal(h.f.state.stage, stage);
            const entry = h.view().scale;
            h.play.pinch(375, 600, .1);
            h.draw();
            ok(entry > h.view().scale * 1.2);
            for (const { id } of stations(h.f)) {
                const body = id >= 18 ? h.geometry(id) :
                    h.sprites.find(s => s.sprite === 'works/' + machineModel(id) || s.sprite.startsWith('works/run'+id+'_'));
                ok(body);
                const fillable = id >= 2 && id < 14;
                h.tap([body.x, body.y], id < 18 ? .25 : 0);
                if (!fillable && id < 18) {
                    equal(h.play.floor.panel, undefined, 'non-fillable ' + id);
                    continue;
                }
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

test('a short press boosts only its own job once, saves immediately and works with no gold', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const oldLevel of [0, 1, 8]) {
        const game = Game.preset('middle');
        game.coins = 0;
        game.supply.state.units[2].click = oldLevel;
        const h = screen(game, 466);
        h.tap('工 厂');
        ok(h.f.fill(2, 2) && h.f.fill(8, 1));
        h.draw();
        const { x, y } = h.geometry(2);
        h.tap([x, y], .249);
        equal(h.play.floor.panel, undefined);
        equal(h.sounds.filter(s => s === 'boost').length, 1);
        const loaded = new Game(h.saved[h.saved.length - 1]);
        ok(!loaded.loadFailed);
        for (const id of [2, 8]) {
            const expected = .249 / h.f.rate(id) + (id === 2 ? .10 + .05*oldLevel : 0);
            ok(Math.abs(h.f.state.units[id].job!.progress - expected) < 1e-8);
            equal(loaded.factory.state.units[id].job!.progress, h.f.state.units[id].job!.progress);
        }
        equal(loaded.coins, 0);
        ok(h.labels.has('+' + (10 + oldLevel*5) + '%'));
    }
});

test('rapid taps save each job and the newest gesture owns feedback even behind another machine', () => {
    const h = screen(Game.preset('middle'));
    h.tap('工 厂');
    ok(h.f.fill(2, 2) && h.f.fill(8, 2));
    h.f.state.units[8].click = 1;
    h.draw();
    const rice = h.geometry(8), corn = h.geometry(2);
    const coins = h.g.coins;
    for (const {x,y} of [rice, corn, corn]) {
        h.play.down(x, y);
        h.play.up(x, y);
    }
    h.draw();
    ok(h.labels.has('+10%') && !h.labels.has('+15%'));
    equal(h.f.state.units[2].job!.progress, .2);
    equal(h.f.state.units[8].job!.progress, .15);
    equal(h.sounds.filter(s => s === 'boost').length, 3);
    equal(h.g.coins, coins);
    h.play.down(rice.x, rice.y);
    h.draw(.13);
    ok(h.images.includes('works/hopper') && !h.labels.has('+10%'));
    h.play.cancel();
    h.play.up(rice.x, rice.y);
    h.draw(.3);
    ok(!h.play.floor.panel && !h.labels.has('+10%') && !h.labels.has('+15%'));
});

test('a 250 ms hold opens a mixer once and consumes release over the new controls', () => {
    for (const amount of [0, 2, 100]) {
        const h = screen(Game.preset('middle'), 466);
        h.tap('工 厂');
        if (amount) ok(h.f.fill(2, amount));
        h.draw();
        const { x, y } = h.geometry(2), sy = h.normalized(y);
        const coins = h.g.coins, supplies = h.g.supplies[2];
        h.play.down(x, sy);
        h.play.move(x + 4, sy);
        h.draw(.249);
        assertPanelClosed(h.play);
        ok(h.images.includes('works/hopper'));
        h.draw(.001);
        const panel = h.play.floor.panel;
        equal(panel?.id, 2);
        h.draw(.6);
        equal(h.play.floor.panel, panel);
        const release = h.labels.get('填料') ?? h.labels.get('定位发射器')!;
        h.play.up(release[0], h.normalized(release[1]));
        h.draw();
        equal(h.play.floor.panel, panel);
        ok(!h.sounds.includes('boost'));
        equal(h.g.coins, coins);
        equal(h.g.supplies[2], supplies);
        if (amount) ok(Math.abs(h.f.state.units[2].job!.progress - .85 / h.f.rate(2)) < 1e-8);
        else ok(!h.f.state.units[2].job);
    }
});

test('drag, pinch and cancellation stop both pending taps and pending fill holds', () => {
    for (const gesture of ['drag', 'pinch', 'cancel']) for (const dt of [.05, .249]) {
        const h = screen(Game.preset('middle'), 466);
        h.tap('工 厂');
        ok(h.f.fill(2, 2));
        h.draw();
        const { x, y } = h.geometry(2), sy = h.normalized(y), scale = h.view().scale;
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
        ok(!h.sounds.includes('boost'), gesture);
        const expected = (dt + .75) / h.f.rate(2);
        ok(Math.abs(h.f.state.units[2].job!.progress - expected) < 1e-8, gesture);
    }
});

test('an idle mixer denies a tap and accepts a hold without sending any cargo', () => {
    const h = screen(Game.preset('middle'));
    h.tap('工 厂');
    const { x, y } = h.geometry(2);
    equal(h.f.state.units[2].job, undefined);
    h.tap([x, y]);
    assertPanelClosed(h.play);
    equal(h.sounds.filter(s => s === 'denied').length, 1);
    h.tap([x, y], .8);
    ok(!h.sounds.includes('boost'));
    equal(h.play.floor.panel?.id, 2);
    equal(h.f.state.units[2].job, undefined);
    h.tap('填料');
    ok(h.f.state.units[2].job);
});

test('automatic machines also boost for free, and a backgrounded touch has no release action', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const id of [0, 1, 2]) {
        const h = screen(Game.preset('middle'));
        h.tap('工 厂');
        if (id === 2) ok(h.f.fill(id, 1));
        const { x, y } = h.geometry(id), coins = h.g.coins;
        const job = h.f.state.units[id].job!;
        h.tap([x, y]);
        equal(job.progress, .1);
        h.play.down(x, y);
        h.draw(.2);
        h.play.hide();
        h.play.show();
        h.draw(.4);
        h.play.up(x, y);
        h.draw();
        equal(h.sounds.filter(s => s === 'boost').length, 1);
        equal(h.play.floor.panel, undefined);
        equal(h.g.coins, coins);
    }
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
    h.play.pinch(375,600,.1);
    h.draw();
    ok(h.images.includes('works/food7') && h.images.includes('works/food13'));
    ok(h.images.includes('works/tray0_0') && h.images.includes('works/tray1_0'));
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
        ok(h.images.includes('works/machine0') && !h.images.includes('works/machine2'));
        ok(!h.images.some(k=>k.startsWith('works/inlet_')));
        h.tap('建造');
        equal(h.play.floor.panel?.id, 0);
        ok(h.images.some(k=>k.startsWith('works/inlet_0_00_')));
        ok(h.images.includes('works/machine0') && h.images.includes('ledgerPage'));
        equal(h.g.blueprint, 2);
        const close = h.sprites.find(s => s.sprite === 'uiClose')!;
        h.tap([close.x, close.y]);
        h.tap('建造');
        equal(h.play.floor.panel?.id, 2);
        ok(h.images.includes('works/machine14') && !h.images.includes('works/machine15'));
        ok(h.g.sourceFor(0) >= 0);
    }
});

test('manual installation leaves the floor in view and only the painted title can fast-forward the card', () => {
    for (const pad of [0, 466]) {
        const h = screen(dayStart(1), pad);
        const { play, g, sprites, labels, images, tap } = h;
        const panel = () => sprites.find(s => s.sprite === 'ledgerPage')!;
        const close = () => sprites.find(s => s.sprite === 'uiClose')!;
        const bottom = h.view().bottom;
        tap('工 厂');
        tap('免费建造');
        const first = panel().y;
        const icon = () => sprites.find(s => s.sprite === 'works/machine0' && s.x === 128)!;
        const [,,w,h0]=workshopArt['works/machine0'].rect;
        equal(icon().width, w*(101/Math.max(w,h0)));
        ok(Math.abs(icon().y - first) < 25);
        ok(first > bottom - 200 && close().y < first && images.includes('works/machine0'));
        ok(!labels.has('加工速度') && !labels.has('长按加速') && !labels.has('建造'));
        h.draw(.29);
        equal(panel().y, first);
        tap('普通爆米花机');
        equal(play.floor.panel?.id, 0);
        ok(panel().y < first - 150 && labels.has('单击 +10%') && !labels.has('建造'));
        tap([close().x, close().y]);
        ok(labels.has('建造'));
        tap('免费建造');
        equal(play.floor.panel?.id, 2);
        const coins = g.coins;
        ok(!images.includes('uiGrip'));
        h.draw(.4);
        const start = panel().y;
        h.draw(.2);
        ok(panel().y < start);
        h.draw(.18);
        ok(images.includes('uiGrip') && labels.has('定位发射器'));
        equal(g.coins, coins);
        tap('定位发射器');
        equal(play.currentPage, 'board');
    }
});

test('legacy motor levels keep one model per id and retain the correct base food', () => {
    const h = screen(Game.preset('complete'));
    h.tap('工 厂');
    ok(h.f.fill(2, 1) && h.f.fill(8, 1));
    h.play.pinch(375, 600, .1);
    for (let speed = 0; speed <= 10; ++speed) {
        for (const unit of h.f.state.units) unit.speed = speed;
        h.draw();
        for (let id=0;id<16;id++) {
            const active=h.f.state.units[id].job;
            const kind=active ? 'run'+id+'_0' : machineModel(id);
            equal(h.images.filter(k=>k==='works/'+kind).length,1,kind+' on save level '+speed);
        }
        ok(!h.images.some(key=>key.includes('Deluxe') || /^works\/(press|machine)\d+-/.test(key)));
        ok(h.images.includes('riceCakes0') && h.images.includes('harvest' + goodsFrame(0, 1)));
    }
});

test('an old rice press keeps its model on the panel and floor after a save round-trip', () => {
    const g = Game.preset('complete');
    g.factory.state.units[8].speed = 9;
    const h = screen(g);
    h.tap('工 厂');
    h.open(8);
    equal(h.f.state.units[8].speed,9);
    equal(h.f.rate(8),g.factory.rate(8));
    ok(!h.labels.has('提速'));
    equal(h.images.filter(key=>key==='works/machine8').length,2);
    ok(h.f.fill(8,1));
    h.draw(.19);
    equal(h.images.filter(key=>key==='works/machine8').length,1);
    ok(h.images.some(k=>k.startsWith('works/run8_')));
    const close=h.sprites.find(s=>s.sprite==='uiClose')!;
    h.tap([close.x,close.y]);
    h.draw(.4);
    ok(!h.images.includes('works/machine8') && !h.labels.has('提速'));
});

test('working frames, supply crews and badges stop after a burst of production', () => {
    const h = screen(Game.preset('middle'));
    h.tap('工 厂');
    ok(h.f.state.units[0].job && h.f.state.units[1].job && h.f.fill(8, 1));
    h.f.state.supplies[0] = h.f.state.supplies[1] = 0;
    h.draw(.05);
    for (const key of ['run0_', 'run1_', 'run8_', 'supply1_', 'badgeCorn', 'badgeRice'])
        ok(h.images.some(k=>k.startsWith('works/'+key)),key);
    const {x,y}=h.geometry(8);
    h.tap([x,y]);
    ok(h.labels.has('+10%'));
    h.draw(60);
    h.draw(4);
    h.tap([x,y]);
    ok(!h.images.some(k=>/^works\/(run\d+|supply\d+|delivery\d+)_/.test(k)));
    ok(h.images.includes('works/badgeIdle') && h.images.includes('works/machine8'));
});

test('installation lands once and returning to the factory never replays the effect', () => {
    const h = screen();
    h.tap('工 厂');
    h.g.farm.fields[0].open = true;
    h.draw();
    h.tap('免费建造');
    const pose=()=>h.play.floor.motion.pose(0);
    ok(pose()!.scale < .2 && pose()!.lift>40);
    h.draw(.41);
    const flashes=()=>h.images.slice(h.images.indexOf('works/front0'),h.images.indexOf('works/vignette'))
        .filter(id=>id==='uiSpark').length;
    ok(pose()!.shine>.9);
    equal(flashes(),2);
    const close = h.sprites.find(s => s.sprite === 'uiClose')!;
    h.tap([close.x, close.y]);
    h.tap('合 成');
    equal(h.play.currentPage, 'board');
    h.tap('工 厂');
    equal(pose(),undefined);
    equal(flashes(),0);
    const {x,y}=h.geometry(0);
    h.tap([x,y]);
    equal(h.play.floor.panel,undefined);
    ok(h.sounds.includes('denied'));
});

test('belt slats and clock advance independently without moving the hall', () => {
    const h=screen(Game.preset('complete'));
    h.tap('工 厂');
    const at=(key:string)=>h.sprites.filter(s=>s.sprite.startsWith('works/'+key));
    const floor=at('ground3'),front=at('front3');
    equal(floor.length,1);
    equal(front.length,1);
    equal(at('belt_').length,2);
    equal(at('clock_0').length,1);
    h.draw(.15);
    equal(at('belt_3_16_1').length,1);
    equal(at('clock_0').length,1);
    h.draw(2);
    equal(at('clock_1').length,1);
    deepStrictEqual(at('ground3'),floor);
    deepStrictEqual(at('front3'),front);
});

test('a slider caught on the first frame keeps the drag while its sheet settles', () => {
    for (const pad of [0, 466]) {
        const g = dayStart(2);
        g.supply.deliverSupplies([20, 0, 10, 0, 0, 0, 0, 0]);
        const h = screen(g, pad);
        h.tap('工 厂');
        h.draw(31);
        h.open(2);
        const grip = () => h.sprites.find(s => s.sprite === 'uiGrip')!;
        const { x, y } = grip();
        h.play.down(x, h.normalized(y));
        h.draw(.08);
        ok(grip().y < y);
        h.play.move(375, h.normalized(y));
        h.draw(.26);
        h.play.up(375, h.normalized(y));
        h.draw();
        equal(h.thumb, 375);
        ok(h.labels.has('10 份'));
        equal(h.f.state.units[2].queued, 0);
        h.tap('填料');
        equal(h.f.state.units[2].queued + Number(!!h.f.state.units[2].job), 10);
    }
});
