import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { Factory, capacity, maxClick, maxSpeed, recipe, spacing } from '../cocos/assets/scripts/workshop/Factory';
import { FactoryCamera } from '../cocos/assets/scripts/workshop/FactoryMap';
import { PackingFeedback } from '../cocos/assets/scripts/workshop/PackingFeedback';
import { lineLayout } from '../cocos/assets/scripts/workshop/WorkshopLayout';
import { BoardSupply } from '../cocos/assets/scripts/BoardSupply';
import { Farm } from '../cocos/assets/scripts/farm/Farm';

function near(value: number, expected: number) {
    ok(Math.abs(value - expected) < 1e-6, value + ' vs ' + expected);
}

function prepared(stage: number, ...ids: number[]) {
    const f = new Factory();
    f.expand(stage);
    f.state.supplies.fill(1000);
    for (const id of ids) ok(f.build(id));
    return f;
}

test('clicks animate only committed deposits and actual releases, including a blocked exit', () => {
    const f = prepared(1, 0, 2), fx = new PackingFeedback();
    const { lanes, units, supplies } = f.state;
    const finish = (id: number, time: number) => {
        for (let i = 0; i < 10; ++i) ok(fx.boost(f, id, time));
    };
    ok(units[0].job && f.fill(2, 2));
    const before = supplies[8];
    finish(0, 0);
    equal(supplies[8], before + 1);
    near(fx.door(18, .2), 1);
    equal(fx.door(19, .2), 0);
    finish(2, 1);
    const first = lanes[0][0];
    equal(fx.released(first, 1), 0);
    equal(fx.released({ ...first }, 1), undefined);
    finish(2, 1.1);
    equal(units[2].job?.progress, 1);
    equal(lanes[0].length, 1);
    ok(!fx.boost(f, 2, 1.1));
    f.advance(spacing / f.rate(16), fx.events(1.2));
    near(fx.released(first, 1.2)!, .2);
    equal(fx.released(lanes[0][1], 1.2), 0);
    equal(fx.released(first, 1.31), undefined);
    f.advance(first.distance / f.rate(16), fx.events(2));
    equal(units[14].job?.id, 2);
    equal(fx.packed(14, 2), undefined);
    finish(14, 2);
    equal(f.totalStock, 1);
    near(fx.packed(14, 2.1)!, .1);
    equal(fx.packed(15, 2.1), undefined);
    near(fx.door(19, 2.2), 1);
    equal(fx.packed(14, 2.46), undefined);
    equal(fx.door(19, 2.6), 0);
});

test('fast production batches each store once and never replays offline work', () => {
    const f = prepared(1, 0, 1, 2, 8), fx = new PackingFeedback();
    for (const id of [2, 8]) ok(f.fill(id, 10));
    const control = new Factory(f.state);
    const view = new FactoryCamera().view(1334, 1);
    const counters = (time: number) => {
        const labels: string[] = [];
        fx.draw({ box() {}, text: s => labels.push(s) }, 1, view, time);
        return labels;
    };
    f.advance(5, fx.events(1));
    const parcel = f.state.lanes[0][0];
    equal(fx.released(parcel, 1), 0);
    deepStrictEqual(counters(1), ['+5']);
    const closing = fx.door(18, 1.45);
    ok(closing > 0 && closing < 1);
    f.advance(10, fx.events(1.45));
    near(fx.door(18, 1.45), closing);
    deepStrictEqual(counters(1.45), ['+18', '+' + f.totalStock]);
    equal(fx.packed(15, 1.45), 0);
    control.advance(5);
    control.advance(10);
    deepStrictEqual(f.state, control.state);
    fx.clear();
    equal(fx.packed(15, 1.45), undefined);
    equal(fx.door(18, 1.45), 0);
    f.advance(8 * 3600);
    equal(f.totalStock, 20);
    f.advance(.01, fx.events(1.46));
    deepStrictEqual(counters(1.46), []);
    equal(fx.door(19, 1.46), 0);
});

test('base machines draw one portion at a time while flavour machines need manual loading', () => {
    const f = new Factory(), s = f.state;
    deepStrictEqual(s.supplies, Array(10).fill(0));
    s.supplies.fill(1000, 0, 8);
    deepStrictEqual(s.supplies, [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 0, 0]);
    ok(!f.fill(0, 1) && !f.build(16) && !f.build(14) && !f.build(8));
    s.supplies[0] = 2;
    ok(f.build(0) && f.build(2) && !f.build(0));
    deepStrictEqual(s.open.slice(14), [true, false, true, false]);
    equal(f.maxFill(2), 0);
    ok(!f.fill(2, 1));
    equal(s.supplies[2], 1000);
    equal(s.supplies[0], 1);
    equal(s.units[0].queued, 0);
    equal(f.maxFill(0), 0);
    ok(!f.fill(0, 1) && !f.refund(0, 1));
    f.advance(f.rate(0));
    equal(s.supplies[0], 0);
    equal(s.supplies[8], 1);
    equal(s.units[0].job?.progress, 0);
    f.advance(f.rate(0));
    equal(s.units[0].job, undefined);
    equal(s.supplies[1], 1000);
    equal(s.supplies[8], 2);
    equal(f.totalStock, 0);
    equal(f.maxFill(2), 2);
    equal(s.units[2].job, undefined);
    equal(s.lanes[0].length, 0);
    ok(f.fill(2, 2) && f.refund(2, 1));
    deepStrictEqual([s.supplies[8], s.supplies[2]], [1, 999]);
    ok(!f.refund(2, 1));
    f.advance(8 * 3600);
    equal(f.totalStock, 1);
    equal(s.supplies[8], 1);
});

test('both idle base machines resume immediately on delivery and wait again when out of stock', () => {
    const f = new BoardSupply(new Farm());
    const { supplies, units } = f.state;
    ok(f.build(0) && f.build(1));
    f.advance(3600);
    deepStrictEqual(units.slice(0, 2).map(u => u.job), [undefined, undefined]);
    f.deliverSupplies([2, 1, 0, 0, 0, 0, 0, 0]);
    deepStrictEqual(supplies.slice(0, 2), [1, 0]);
    deepStrictEqual(units.slice(0, 2).map(u => u.job?.progress), [0, 0]);
    f.advance(.6);
    f.deliverSupplies([0, 3, 0, 0, 0, 0, 0, 0]);
    near(units[1].job!.progress, .6 / f.rate(1));
    equal(supplies[1], 3);
    f.advance(3600);
    deepStrictEqual(supplies.slice(8), [2, 4]);
    deepStrictEqual(supplies.slice(0, 2), [0, 0]);
    deepStrictEqual(units.slice(0, 2).map(u => u.job), [undefined, undefined]);
    supplies[1] = 1;
    f.advance(f.rate(1));
    deepStrictEqual(supplies.slice(8), [2, 5]);
});

test('automatic base machines draw directly from stock and cannot load a queue', () => {
    const f = new Factory();
    ok(f.build(0) && f.build(1));
    for (const id of [0, 1]) {
        const unit = f.state.units[id];
        unit.job = { id, rank: 1, progress: .5 };
        f.state.supplies[id] = 2;
        unit.queued = 1;
        throws(() => new Factory(f.state));
        unit.queued = 0;
        const resumed = new Factory(f.state);
        equal(resumed.state.supplies[id], 2);
        resumed.advance(resumed.rate(id));
        equal(resumed.state.supplies[id], 1);
    }
});

test('manual batches can fill all remaining slots and only refund unstarted work', () => {
    const f = prepared(1, 2), s = f.state;
    ok(f.fill(2, capacity - 4));
    equal(s.units[2].queued, capacity - 5);
    ok(!f.fill(2, 5) && f.fill(2, 4));
    equal(f.maxFill(2), 0);
    equal(s.supplies[8], 1000 - capacity);
    ok(!f.refund(2, capacity) && f.refund(2, capacity - 1));
    deepStrictEqual([s.supplies[8], s.supplies[2]], [999, 999]);
    equal(s.units[2].queued, 0);
    ok(s.units[2].job);
});

test('shared milk is reserved once and grades remain undecided until firing', () => {
    const f = prepared(1, 2, 8), s = f.state;
    s.supplies[2] = 4;
    ok(f.fill(2, 3));
    equal(f.maxFill(8), 1);
    for (const qty of [0, -1, 1.2, NaN, Infinity, 2]) ok(!f.fill(8, qty));
    equal(s.supplies[9], 1000);
    ok(f.refund(2, 1) && f.fill(8, 2));
    deepStrictEqual([s.supplies[2], ...s.supplies.slice(8)], [0, 998, 998]);
    f.advance(.5);
    s.genes[0] = 3;
    f.advance(f.rate(2) - .5);
    equal(s.units[2].job?.rank, 1);
    equal(s.lanes[0][0].rank, 1);
    equal(s.units[8].job?.rank, 1);
    f.advance(f.rate(8) - f.rate(2));
    equal(s.units[8].job?.rank, 1);
    s.genes[0] = 6;
    const restored = new Factory(s);
    restored.advance(300);
    for (const id of [2, 8]) deepStrictEqual(restored.state.stock[id], [2, 0, 0, 0, 0, 0]);
    equal(restored.dispatch(2), 2);
    equal(restored.totalStock, 2);
    equal(restored.dispatch(), 2);
    equal(restored.dispatch(), 0);
    equal(f.totalStock, 0);
});

test('all twelve origins use their actual distance, belt velocity and own packing time', () => {
    for (let id = 2; id < 14; ++id) {
        const f = prepared(3, id), s = f.state;
        const series = id < 8 ? 0 : 1, i = (id - 2) % 6;
        const port = lineLayout(3, series).ports[i];
        const pack = 14 + series, belt = 16 + series;
        deepStrictEqual(recipe(id), [8 + series, i + 2]);
        ok(f.fill(id, 1));
        f.advance(f.rate(id));
        equal(s.lanes[series][0].id, id);
        near(s.lanes[series][0].distance, port);
        const speed = f.rate(belt), period = f.rate(pack);
        f.advance(port / speed / 2);
        s.units[belt].speed = 1;
        near(s.lanes[series][0].distance, port / 2);
        equal(f.rate(pack), period);
        f.advance(port / f.rate(belt) / 2);
        equal(s.units[pack].job?.id, id);
        equal(s.lanes[series].length, 0);
        f.advance(period * .75);
        equal(f.totalStock, 0);
        s.units[pack].speed = 1;
        near(s.units[pack].job!.progress, .75);
        f.advance(f.rate(pack) * .25);
        equal(s.stock[id][0], 1);
        equal(f.totalStock, 1);
    }
});

test('free taps finish at most one item and preserve old motor and tap levels across saves', () => {
    let f = prepared(3, 0, 2, 13), s = f.state;
    equal(f.rate(2), 5);
    for (const id of [-1, 1, 2, 3, 14, 16, 18, Infinity, NaN, .5]) ok(!f.boost(id));
    for (const id of [-1, 0, 1, 3, 14, 16, 18, Infinity, NaN, 2.5]) ok(!f.canFill(id));
    equal(f.clickRate(16), 0);
    ok(f.canFill(2) && f.canFill(13));
    ok(s.units[0].job && f.fill(2, 2));
    for (let i = 0; i < 10; ++i) ok(f.boost(0));
    equal(s.supplies[8], 999);
    equal(s.units[0].job?.progress, 0);
    equal(f.clickRate(2), .1);
    f.advance(4.5);
    s.units[2].speed = 1;
    s.units[2].click = maxClick;
    f = new Factory(s);
    s = f.state;
    equal(f.rate(2), 4);
    near(s.units[2].job!.progress, .9);
    equal(f.clickRate(2), .5);
    ok(f.boost(2));
    equal(s.units[2].job?.progress, 0);
    equal(s.lanes[0].length, 1);
    s.units[2].speed = maxSpeed;
    f.advance(30);
    equal(f.totalStock, 2);
    ok(f.fill(2, 1));
    f.advance(f.rate(2) + lineLayout(3, 0).ports[0] / f.rate(16));
    equal(s.units[14].job?.id, 2);
    for (let i = 0; i < 10; ++i) ok(f.boost(14));
    equal(f.totalStock, 3);
    ok(!f.boost(14));
});

function flood(stage: number) {
    const f = prepared(stage);
    for (let id = 2; id < 14; ++id) {
        if (!f.build(id)) continue;
        f.state.units[id].speed = maxSpeed;
        ok(f.fill(id, capacity));
    }
    return f;
}

function checkLanes(f: Factory) {
    const s = f.state;
    for (const series of [0, 1]) {
        let previous = -spacing;
        for (const parcel of s.lanes[series]) {
            equal(Number(parcel.id >= 8), series);
            ok(parcel.distance >= previous + spacing - 1e-6);
            ok(parcel.distance <= lineLayout(s.stage, series).length + 1e-6);
            previous = parcel.distance;
        }
    }
}

test('full exits stop producers, opposite ports and upstream traffic all get turns', () => {
    let f = flood(2);
    let stopped = false;
    for (let i = 0; i < 960; ++i) {
        f.advance(.125);
        if (i % 53 === 0) f = new Factory(f.state);
        checkLanes(f);
        const id = f.state.units.findIndex(unit => unit.job?.progress === 1);
        if (id >= 0) {
            stopped = true;
            const waiting = f.state.units[id].queued;
            ok(!f.boost(id));
            equal(f.state.units[id].queued, waiting);
        }
    }
    ok(stopped);
    for (const id of [2, 3, 4, 5, 6, 8, 9, 10, 11, 12]) ok(f.state.stock[id][0] > 10);
    f.advance(3600);
    equal(f.totalStock, 1000);
    ok(f.state.units.every(u => !u.job && !u.queued));
});

test('expansion keeps per-origin progress, packing work, genes and paid motor levels', () => {
    const f = prepared(2, 2, 8), s = f.state;
    s.units[2].speed = s.units[15].click = s.units[16].speed = 1;
    s.genes[0] = 4;
    ok(f.fill(8, 1));
    f.advance(f.rate(8) + lineLayout(2, 1).ports[0] / f.rate(17));
    ok(f.boost(15));
    ok(f.fill(2, 2));
    for (let i = 0; i < 10; ++i) ok(f.boost(2));
    f.advance(.5);
    const before = JSON.stringify(s.units);
    const ratio = s.lanes[0][0].distance / lineLayout(2, 0).ports[0];
    const speed = f.rate(2);
    equal(s.units[15].job?.rank, 1);
    f.expand(3);
    equal(JSON.stringify(s.units), before);
    near(s.lanes[0][0].distance / lineLayout(3, 0).ports[0], ratio);
    equal(f.rate(2), speed);
    const restored = new Factory(s);
    restored.advance(1000);
    equal(restored.state.genes[0], 4);
    equal(restored.state.stock[2][0], 2);
    equal(restored.state.stock[8][0], 1);
});

test('a shortened route can requeue upstream without overlapping or losing cargo', () => {
    const f = prepared(2, 6);
    f.state.units[6].speed = maxSpeed;
    ok(f.fill(6, capacity));
    f.advance(70);
    const n = f.state.lanes[0].length;
    ok(n > 1 + lineLayout(3, 0).ports[4] / spacing);
    f.expand(3);
    equal(f.state.lanes[0].length, n);
    checkLanes(f);
    const restored = new Factory(f.state);
    restored.advance(900);
    equal(restored.totalStock, capacity);
});

test('offline and live steps agree across both lanes and reloads, with no duplicate deliveries', () => {
    const offline = flood(3);
    ok(offline.build(0) && offline.build(1));
    let live = new Factory(offline.state);
    for (let n = 0; n < 5; ++n) {
        offline.advance(30);
        for (let tick = 0; tick < 900; ++tick) live.advance(1 / 30);
        checkLanes(live);
        deepStrictEqual(live.state.stock, offline.state.stock);
        deepStrictEqual(live.state.turns, offline.state.turns);
        deepStrictEqual(live.state.supplies, offline.state.supplies);
        live.state.units.forEach((unit, i) => {
            const other = offline.state.units[i];
            equal(unit.job?.id, other.job?.id);
            equal(unit.queued, other.queued);
            near(unit.job?.progress ?? 0, other.job?.progress ?? 0);
        });
        live.state.lanes.forEach((lane, i) => {
            equal(lane.length, offline.state.lanes[i].length);
            lane.forEach((parcel, j) => {
                const other = offline.state.lanes[i][j];
                equal(parcel.id, other.id);
                near(parcel.distance, other.distance);
            });
        });
        live = new Factory(live.state);
    }
    live.advance(8 * 3600);
    for (const row of live.state.stock.slice(2)) equal(row[0], capacity);
    equal(live.totalStock, capacity * 12);
    live.advance(8 * 3600);
    equal(live.totalStock, capacity * 12);
});

test('invalid saves cannot introduce unpaid jobs, mixed series or overlapping parcels', () => {
    const f = flood(3);
    f.advance(30);
    const altered = () => new Factory(f.state).state;
    for (const [id, speed, click] of [[2, maxSpeed + 1, 0], [2, 0, maxClick + 1], [16, 0, 1]]) {
        const legacy = altered();
        Object.assign(legacy.units[id], { speed, click });
        throws(() => new Factory(legacy));
    }
    const excess = altered();
    excess.units[2].queued = capacity;
    throws(() => new Factory(excess));
    const badLane = altered();
    badLane.lanes[0][0].id = 8;
    throws(() => new Factory(badLane));
    const overlap = altered();
    overlap.lanes[1][1].distance = overlap.lanes[1][0].distance;
    throws(() => new Factory(overlap));
    const badGrade = altered();
    badGrade.genes[0] = 0;
    throws(() => new Factory(badGrade));
    const unavailableGrade = altered();
    unavailableGrade.stock[2][1] = 1;
    throws(() => new Factory(unavailableGrade));
    const tooMany = altered();
    tooMany.genes[0] = 2;
    tooMany.stock[2] = [Number.MAX_SAFE_INTEGER, 1, 0, 0, 0, 0];
    throws(() => new Factory(tooMany));
});
