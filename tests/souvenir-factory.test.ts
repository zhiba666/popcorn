import { test } from 'node:test';
import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { Factory, PRODUCTS } from '../assets/scripts/workshop/Factory';
import type { PackedItem } from '../assets/scripts/workshop/Factory';

function rankedFactory(): Factory {
    const f = new Factory();
    for (const p of PRODUCTS) {
        if (p) ok(f.apply(p, 'repair'));
        ok(f.apply(p, 'rank') && f.apply(p, 'rank'));
    }
    f.deliverSupplies(Array(7).fill(4096));
    f.advance(86400);
    return f;
}

test('Dispenser upgrades change the souvenir grade independently per product', () => {
    const f = new Factory();
    ok(f.apply(1, 'repair'));
    for (const level of [0, 1, 2, 3, 4, 4]) {
        ok(f.apply(0, 'rank'));
        equal(f.info(0).dropLevel, level);
        equal(f.info(1).dropLevel, 0);
    }
    equal(new Factory(f.state).info(0).dropLevel, 4);
});

test('Packing notifies only the live game, once per piece even while stock is held across rank changes', () => {
    const f = new Factory(), receipts: PackedItem[] = [], events: number[][] = [];
    f.deliverSupplies([64, 64, 0, 0, 0, 0, 0]);
    f.onPacked = (p, rank) => events.push([p, rank]);
    f.apply(0, 'speed');
    f.advance(f.nextArrival(0)! - .01);
    ok(f.state.packing && f.hasOldOutput(0) === false);
    ok(f.apply(0, 'rank') && f.apply(0, 'rank'));
    f.nextArrival();
    f.quote(0, 'pack');
    deepStrictEqual(events, []);
    f.advance(.02, receipts);
    equal(receipts[0].added, 0);
    deepStrictEqual(events, [[0, 1]]);
    f.advance(f.nextArrival(0)! + .01, receipts);
    ok(receipts.at(-1)!.added > 0);
    f.advance(f.nextArrival(0)! + .01, receipts);
    equal(receipts.at(-1)!.job.rank, 3);
    deepStrictEqual(events, receipts.map(({ job }) => [job.product, job.rank]));
    const replay = new Factory(f.state), stepped: number[][] = [];
    replay.onPacked = (p, rank) => stepped.push([p, rank]);
    events.length = 0;
    f.advance(86400);
    for (let i = 0; i < 2400; i++) replay.advance(1);
    deepStrictEqual(events, stepped);
    ok(events.length > 0);
});

test('Stars persist without affecting rates, upgrade quotes or running jobs', () => {
    const f = rankedFactory();
    for (let i = 0; i < 8; i++) ok(f.take(0));
    f.advance(3);
    const oldJob = JSON.stringify(f.state.products[0].cooking);
    f.collect(1, 1);
    f.collect(3, 2);
    f.collect(4, 3);
    f.collect(3, 1);
    f.collect(4, 3);
    equal(JSON.stringify(f.state.products[0].cooking), oldJob);
    equal(f.info(0).packRate, 6);
    equal(f.info(1).feedRate, 24);
    equal(f.info(0).processSeconds, 12);
    equal(f.info(5).processSeconds, 12);
    equal(f.quote(0, 'pack').detail, '6 → 15 件/分');
    equal(f.quote(0, 'feed').detail, '24 → 30 件/分');
    equal(f.quote(0, 'speed').detail, '5 → 10 件/分');
    f.advance(11.5);
    equal(f.sharedStatus('feed').current?.duration, 60 / 24);
    equal(f.state.products[0].cooking?.duration, 12);
    f.advance(f.nextArrival(0)! - .01);
    equal(f.sharedStatus('pack').current?.duration, 60 / 6);
    const resumed = new Factory(f.state);
    deepStrictEqual(PRODUCTS.map(p => resumed.stars(p)), [0, 1, 0, 2, 3, 0]);
    equal(resumed.nextArrival(0), f.nextArrival(0));
    f.advance(18);
    resumed.advance(18);
    deepStrictEqual(f.state, resumed.state);
});

test('Old boosted jobs resume at base speed with the same progress, invalid jobs are rejected', () => {
    const f = rankedFactory();
    f.collect(1, 3);
    f.collect(3, 2);
    f.collect(4, 1);
    for (let i = 0; i < 4; i++) ok(f.take(1));
    f.advance(3);
    f.collect(4, 3);
    const cooking = f.state.products[1].cooking!, feeding = f.state.feeding!;
    cooking.duration = 60 / 5.25;
    cooking.left = cooking.duration / 2;
    feeding.duration = 60 / 26.4;
    feeding.left = feeding.duration / 4;
    const saved = new Factory(f.state);
    deepStrictEqual(saved.state.products[1].cooking, { duration: 12, left: 6 });
    equal(saved.state.feeding!.duration, 2.5);
    equal(saved.state.feeding!.left, .625);
    const resumed = new Factory(saved.state);
    resumed.advance(resumed.nextArrival(1)! - .01);
    const packing = resumed.state.packing!;
    packing.duration = 60 / 7.2;
    packing.left = packing.duration / 2;
    const restored = new Factory(resumed.state);
    equal(restored.state.packing!.duration, 10);
    equal(restored.state.packing!.left, 5);
    deepStrictEqual(new Factory(restored.state).state, restored.state);
    saved.state.products[1].cooking!.duration = .123;
    throws(() => new Factory(saved.state), /工坊存档无效/);
    for (const souvenirs of [[1], [0, 1, 2, 3, 4, 0], [0, 0, 0.5, 0, 0, 0]]) {
        throws(() => new Factory({ ...f.state, souvenirs }), /工坊存档无效/);
    }
});
