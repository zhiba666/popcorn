import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { center, columns, holdInterval, type Item } from '../cocos/assets/scripts/Config';
import { boardGoodsSize } from '../cocos/assets/scripts/Paint';
import { attracted, BoardMotion, cx, cy, flightTime, held, HeldMotion, mergeContact, pose } from '../cocos/assets/scripts/board/BoardMotion';

const machine: Item = { kind: 'source', product: 0, level: 1 };
const goods: Item = { kind: 'goods', product: 0, level: 1 };
const chest: Item = { kind: 'warehouse', product: 0, level: 1 };

test('a shot depresses the lever, lifts the dispenser and lands in the original 150 ms', () => {
    const m = new BoardMotion();
    equal(flightTime, .15);
    for (const to of [center - columns, center + columns, center - 1, 0]) {
        m.fire(machine, center, goods, to, 0);
        const press = m.sample(machine, .05)!, rebound = m.sample(machine, .11)!;
        ok(press.lever! > .9 && press.sy < 1 && rebound.sy > 1);
        ok(rebound.lever! < .05);
        const launch = m.sample(goods, 0)!, peak = m.sample(goods, .075)!;
        ok(launch.y > cy(center) && launch.sx < .4);
        ok(peak.lift > 30 && peak.sy > launch.sy);
        deepStrictEqual(m.sample(goods, flightTime), pose(cx(to), cy(to)));
        ok(m.sample(goods, .18)!.sy < 1);
        m.advance(.3);
        ok(!m.playing);
    }
});

test('a repeat arriving on an early frame continues the stroke and leaves the previous snack in flight', () => {
    const m = new BoardMotion(), next = { ...goods };
    m.fire(machine, center, goods, center - columns, 0, 0, true);
    const now = 2 / 30;
    const before = m.sample(machine, now);
    m.fire(machine, center, next, center + 1, now, 1, true);
    deepStrictEqual(m.sample(machine, now), before);
    for (let i = 0; i < 8; i++) {
        const lever = m.sample(machine, now + i * holdInterval / 8)!.lever!;
        ok(lever >= 0 && lever <= 1);
    }
    m.advance(now + holdInterval + .001);
    equal(m.sample(machine, .149), undefined);
    ok(m.sample(goods, .149) && m.sample(next, .149));
});

test('leaving the chest keeps the held snack under the moving finger as it regains size', () => {
    const drag = new HeldMotion(1), x = cx(center), y = cy(center);
    drag.hover(x + 44, y, center, 1.2);
    deepStrictEqual(drag.sample(x + 44, y, 1.2), held(x + 44, y, .2));
    const docked = drag.sample(x + 45, y, 1.3);
    deepStrictEqual(docked, held(x, y, .3, center, .1));
    drag.hover(x + 47, y, -1, 1.3);
    deepStrictEqual(drag.sample(x + 47, y, 1.3), docked);
    const leaving = drag.sample(x + 56, y, 1.33);
    ok(leaving.sx > docked.sx && leaving.sx < 1.22 && leaving.lift < 53 && leaving.lift > 24);
    equal(drag.sample(x + 64, y, 1.33).x, leaving.x + 8);
    drag.hover(x + 150, y, -1, 1.34); // A non-chest tile must not restart the return.
    deepStrictEqual(drag.sample(x + 150, y, 1.4), held(x + 150, y, .4));
});

test('rapid chest crossings inherit the live pickup pose and can be released into storage mid-return', () => {
    const drag = new HeldMotion(0), x = cx(center), y = cy(center);
    for (const [now, cell, dx] of [[.01, center, 44], [.03, -1, 47], [.04, center, 45],
        [.04, -1, 48], [.055, center, 40]]) {
        const before = drag.sample(x + dx, y, now);
        drag.hover(x + dx, y, cell, now);
        deepStrictEqual(drag.sample(x + dx, y, now), before);
    }
    const m = new BoardMotion(), at = drag.sample(x + 34, y, .07);
    m.store(chest, goods, at, center, .07);
    deepStrictEqual(m.sample(chest, .07)!.incoming, { item: goods, x: at.x, y: at.y, size: boardGoodsSize(goods.level) * at.sx });
    deepStrictEqual(drag.sample(x, y, .15), held(x, y, .15, center, .1));
});

test('two matching ingredients compress into one interruptible result', () => {
    const m = new BoardMotion(), result = { ...goods, level: 2 };
    const x = cx(center), y = cy(center);
    const start = held(x - 25, y, .15);
    m.merge(result, center, 0, 3, start, goods);
    const initial = m.sample(result, 0)!.fusion!;
    deepStrictEqual(initial.from, start);
    deepStrictEqual(initial.target, pose(x, y));
    const contact = m.sample(result, mergeContact - .001)!.fusion!;
    equal(contact.item, goods);
    ok(contact.from.sy < .7 && contact.target.sy < .7);
    ok(Math.hypot(contact.from.x - contact.target.x, contact.from.y - contact.target.y) < 2);
    equal(m.sample(result, mergeContact)!.fusion, undefined);
    ok(m.sample(result, .12)!.sy > 1);
    m.stop(result);
    ok(!m.playing);
});

test('merging continues the visual attraction and compresses along the approach axis', () => {
    const m = new BoardMotion(), result = { ...goods, level: 2 };
    const x = cx(center), y = cy(center);
    deepStrictEqual(attracted(center, x + 25, y - 32, 0), pose(x, y));
    deepStrictEqual(attracted(center, x + 25, y - 32, .045), pose(x + 2, y - 4, 1 + .07));
    const target = attracted(center, x, y - 32, .15), from = held(x, y - 32, .15);
    deepStrictEqual(target, pose(x, y - 8, 1 + .14));
    m.merge(result, center, 0, 0, from, goods, target);
    deepStrictEqual(m.sample(result, 0)!.fusion!.target, target);
    const middle = m.sample(result, mergeContact / 2)!.fusion!;
    equal(middle.from.x, x);
    equal(middle.target.x, x);
    ok(middle.target.y - middle.from.y > (target.y - from.y) / 2);
    deepStrictEqual(m.sample(result, mergeContact), pose(x, y + 5, .9, .65));
});

test('a mid-flight merge inherits the moving target and settles at the destination on time', () => {
    const m = new BoardMotion(), result = { ...goods, level: 2 };
    const x = cx(center), y = cy(center);
    m.fire(machine, center - 1, goods, center, 0);
    const now = flightTime / 2, target = m.sample(goods, now)!;
    m.stop(goods);
    m.merge(result, center, now, 1, held(x + 22, y, .12), { ...goods }, target);
    deepStrictEqual(m.sample(result, now)!.fusion!.target, target);
    const before = m.sample(result, now + mergeContact - .0001)!.fusion!.target;
    ok(Math.hypot(before.x - x, before.y - y - 5) < .1 && before.lift < .01);
    m.advance(now + .261);
    ok(!m.playing);
});

test('stopping a chest cancels its incoming food and retrieval has no dispenser lever', () => {
    const m = new BoardMotion(), x = cx(center), y = cy(center);
    m.store(chest, goods, held(x + 18, y, 0), center, 0);
    const entering = m.sample(chest, .07)!.incoming!;
    ok(entering.x < x + 3 && entering.y < y - 20 && entering.size < boardGoodsSize(goods.level));
    m.stop(chest);
    ok(!m.playing);
    m.fire(chest, center, goods, center - 1, .08);
    const opened = m.sample(chest, .11)!;
    equal(opened.lever, undefined);
    equal(opened.incoming, undefined);
});

test('discard reverses from the live pose, lands once, and never animates another identical piece', () => {
    for (const cell of [0, 6, center, 62]) {
        const m = new BoardMotion();
        m.discard(goods, cell, 0, 252);
        const before = m.sample(goods, .09)!;
        ok(before.transfer && before.sx < 1);
        equal(m.sample({ ...goods }, .09), undefined);
        m.discard(goods, cell, .09, 252, true);
        for (const key of ['x', 'y', 'sx', 'sy', 'lift'] as const) equal(m.sample(goods, .09)![key], before[key]);
        const back = m.sample(goods, .132)!;
        m.discard(goods, cell, .132, 252);
        equal(m.sample(goods, .132)!.x, back.x);
        equal(m.sample(goods, .132)!.y, back.y);
        m.advance(.6);
        ok(!m.playing);
        m.discard(goods, cell, .8, 252, true);
        const leaving = m.sample(goods, .8)!;
        equal(leaving.x, 606);
        equal(leaving.y, 252);
        ok(leaving.sx < .25);
        const home = m.sample(goods, 1.4)!;
        equal(home.x, cx(cell));
        equal(home.y, cy(cell));
        m.advance(1.4);
        ok(!m.playing);
    }
});
