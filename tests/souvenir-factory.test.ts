import { test } from 'node:test';
import { deepStrictEqual, equal, match, ok, throws } from 'node:assert/strict';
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

test('Drop chance unlocks per product at rank three, persists through expansion and stops at completion', () => {
    const f = new Factory();
    equal(f.info(0).chance, 0);
    ok(f.apply(0, 'rank'));
    ok(!f.apply(0, 'chance'));
    match(f.quote(0, 'chance').detail, /3 级解锁/);
    ok(f.apply(0, 'rank'));
    equal(f.info(0).chance, 30);
    ok(f.apply(1, 'repair'));
    equal(f.info(1).chance, 0);
    for (const [price, next] of [[3500, 45], [14000, 65], [40000, 85]]) {
        const quote = f.quote(0, 'chance');
        equal(quote.cost, price);
        equal(quote.detail, f.info(0).chance + '% → ' + next + '%');
        ok(f.apply(0, 'chance'));
        equal(f.info(0).chance, next);
    }
    ok(!f.apply(0, 'chance'));
    ok(f.apply(0, 'rank') && f.apply(0, 'merge'));
    equal(new Factory(f.state).info(0).chance, 85);
    ok(f.apply(1, 'rank') && f.apply(1, 'rank'));
    equal(f.info(1).chance, 30);
    f.collect(1, 3);
    ok(!f.apply(1, 'chance'));
    equal(f.stars(1), 3);
});

test('Packing notifies only the live game, once per piece even while stock is held across rank changes', () => {
    const f = new Factory(), receipts: PackedItem[] = [], events: number[][] = [];
    f.onPacked = (p, rank) => events.push([p, rank]);
    f.apply(0, 'speed');
    f.advance(f.nextArrival(0)! - .01);
    ok(f.state.packing && f.hasOldOutput(0) === false);
    ok(f.apply(0, 'rank') && f.apply(0, 'rank'));
    f.nextArrival();
    f.quote(0, 'pack');
    f.quote(0, 'chance');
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

test('Permanent boosts change effective rates and quotes, preserve current cycles and survive saving', () => {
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
    equal(f.info(0).packRate, 6.3);
    equal(f.info(1).feedRate, 26.4);
    equal(f.info(0).processSeconds, 10);
    equal(f.info(5).processSeconds, 10);
    equal(f.quote(0, 'pack').detail, '6.3 → 15.75 件/分');
    equal(f.quote(0, 'feed').detail, '26.4 → 33 件/分');
    equal(f.quote(0, 'speed').detail, '6 → 12 件/分');
    f.advance(11.5);
    equal(f.sharedStatus('feed').current?.duration, 60 / 26.4);
    equal(f.state.products[0].cooking?.duration, 10);
    f.advance(f.nextArrival(0)! - .01);
    equal(f.sharedStatus('pack').current?.duration, 60 / 6.3);
    const resumed = new Factory(f.state);
    deepStrictEqual(PRODUCTS.map(p => resumed.bonus(p)), [0, 5, 0, 10, 20, 0]);
    f.advance(18);
    resumed.advance(18);
    deepStrictEqual(f.state, resumed.state);
});

test('Legacy jobs and jobs started at intermediate boosts reload, invalid collection state is rejected', () => {
    const f = rankedFactory();
    f.collect(4, 1);
    for (let i = 0; i < 4; i++) ok(f.take(1));
    f.advance(3);
    f.collect(4, 3);
    const saved = new Factory(f.state);
    equal(saved.state.products[1].cooking?.duration, 60 / 5.25);
    saved.state.products[1].cooking!.duration = .123;
    throws(() => new Factory(saved.state), /工厂存档无效/);
    for (const souvenirs of [[1], [0, 1, 2, 3, 4, 0], [0, 0, 0.5, 0, 0, 0]]) {
        throws(() => new Factory({ ...f.state, souvenirs }), /工厂存档无效/);
    }
    f.state.products[0].chanceLevel = 4;
    throws(() => new Factory(f.state), /工厂存档无效/);
    const early = new Factory().state;
    early.products[0].chanceLevel = 1;
    throws(() => new Factory(early), /工厂存档无效/);
});
