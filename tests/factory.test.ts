import { test } from 'node:test';
import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { Factory, ingredients, OUTPUT_SLOTS, PRODUCTS, RAW_SLOTS, SPINE_SLOTS } from '../assets/scripts/workshop/Factory';
import type { PackedItem, Piece, Product } from '../assets/scripts/workshop/Factory';
import { PackingFeedback, packingState } from '../assets/scripts/workshop/PackingFeedback';
import { Game } from '../assets/scripts/Game';

// Isolate belt capacity and timing from the finite stock at the dock.
function supplied() {
    const f=new Factory();
    f.deliverSupplies(Array(7).fill(500_000));
    return f;
}
function all() {
    const f = supplied();
    for (const p of PRODUCTS.slice(1)) ok(f.apply(p, 'repair'));
    return f;
}
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const round = (x: unknown) => JSON.parse(JSON.stringify(x, (_, n) =>
    typeof n === 'number' ? Math.round(n * 1e6) / 1e6 : n));
function head(f: Factory, id: Product = 0) {
    const time = f.nextArrival(id);
    ok(time !== null && time > 0);
    return time;
}
function busy() {
    const f = supplied();
    ok(f.apply(1, 'repair') && f.apply(0, 'rank'));
    ok(f.apply(0, 'speed') && f.apply(1, 'speed'));
    f.advance(180);
    return f;
}

test('each flavour owns one cooker, one chamber and one store, with independent rating caps', () => {
    const f = supplied();
    deepStrictEqual(PRODUCTS.map(p => f.quote(p, 'repair').cost), [0, 1000, 12000, 42000, 105000, 220000]);
    ok(!f.apply(2, 'repair') && !f.apply(1, 'merge') && !f.apply(1, 'rank'));
    for (const p of PRODUCTS.slice(1)) {
        ok(f.apply(p, 'repair'));
        ok(!f.apply(p, 'repair'));
        equal(f.info(p).stock, 8);
    }
    const tiers = [
        ['speed', 'motor', [5, 10, 15, 20, 25, 35, 50, 65, 85, 110, 140, 180],
            [1000, 1600, 2400, 3800, 6000, 9500, 15000, 22000, 33000, 48000, 72000]],
        ['merge', 'mergeRate', [6, 16, 22, 30, 40, 60, 80, 110, 150, 190],
            [1200, 2500, 4500, 7800, 13000, 20000, 32000, 51000, 80000]],
        ['feed', 'feedRate', [24, 30, 45, 60, 80, 120, 160, 210, 280, 380, 500, 660, 900],
            [3000, 4800, 7200, 10500, 16000, 24000, 36000, 54000, 80000, 120000, 180000, 270000]],
        ['pack', 'packRate', [6, 15, 20, 25, 30, 35, 45, 60, 75, 100, 130, 170, 220, 280],
            [3000, 3600, 5500, 8000, 12000, 18000, 27000, 40000, 60000, 90000, 135000, 200000, 300000]],
        ['capacity', 'capacity', [64, 128, 256, 512, 1024], [3500, 14000, 45000, 120000]],
    ] as const;
    for (const [kind, field, values, prices] of tiers) {
        equal(f.info(0)[field], values[0]);
        for (const [i, cost] of prices.entries()) {
            const quote = f.quote(0, kind);
            equal(quote.cost, cost);
            ok(!('parts' in quote));
            ok(f.apply(0, kind));
            equal(f.info(0)[field], values[i + 1]);
            const shared = kind === 'feed' || kind === 'pack';
            for (const p of PRODUCTS.slice(1)) equal(f.info(p)[field], shared ? values[i + 1] : values[0]);
        }
        ok(f.quote(0, kind).max);
        ok(!f.apply(0, kind));
    }
    equal(f.info(0).rank, 1);
    equal(f.apply(0, 'line' as never), false);
});

test('a new line delivers five per minute and the first cooker upgrade increases output', () => {
    const f = supplied();
    equal(head(f), 56.5);
    const minute = () => {
        while (f.take(0)) {}
        f.advance(60);
        return f.info(0).stock;
    };
    equal(minute(), 1);
    equal(minute(), 5);
    ok(f.apply(0, 'speed'));
    minute(); // Finish work begun at the old speed.
    equal(minute(), 6);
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

test('promotions leave all motor rates unchanged after reloading', () => {
    const f = all();
    for (const p of [4, 3, 1] as const) ok(f.apply(p, 'rank') && f.apply(p, 'rank'));
    f.advance(100);
    const restored = new Factory(f.state);
    equal(restored.rate(0, 'speed'), 5);
    equal(restored.rate(0, 'feed'), 24);
    equal(restored.rate(0, 'pack'), 6);
});

test('every line uses the six cash promotion prices, then stops', () => {
    const f=all();
    for(const p of PRODUCTS) {
        for(const cost of [1000,3000,8000,16000,32000,64000]) {
            equal(f.quote(p,'rank').cost,cost);
            ok(f.apply(p,'rank'));
        }
        ok(!f.apply(p,'rank'));
        equal(f.info(p).motor, 5);
        equal(f.info(p).mergeRate, 6);
    }
});

test('each grade collects the correct power of two then runs one fixed-duration cycle', () => {
    for (let grade = 1; grade <= 7; grade++) {
        const f = supplied(), w = f.state.products[0];
        for (let n = 1; n < grade; n++) ok(f.apply(0, 'rank'));
        const required = 2 ** (grade - 1), cycle = f.info(0).mergeSeconds;
        equal(cycle, 10);
        const first = 2.5 + required * 12 + RAW_SLOTS;
        f.advance(first - .001);
        equal(w.stored, required - 1);
        equal(w.merging, undefined);
        f.advance(.0011);
        equal(w.stored, 0);
        equal(w.merging?.rank, grade);
        equal(w.merging?.duration, cycle);
        const raw = w.raw.length;
        f.advance(cycle - .001);
        equal(w.output.length, 0);
        ok(w.raw.length >= raw);
        f.advance(.002);
        equal(w.output.length, 1);
        equal(w.output[0].rank, grade);
        equal(f.state.feeding?.rank ?? 1, 1);
    }
});

test('only one completed piece becomes usable at each packing event', () => {
    const f = supplied(), items: PackedItem[] = [];
    while (f.take(0)) {}
    const duration = head(f);
    equal(f.info(0).stock, 0);
    f.advance(duration - .001, items);
    ok(!f.take(0));
    equal(items.length, 0);
    const current = f.state.packing;
    f.advance(.001, items);
    equal(items.length, 1);
    equal(items[0].added, 1);
    equal(items[0].job, current);
    ok(f.take(0) && !f.take(0));
    equal(f.totalStock, 0);
    f.advance(12, items);
    equal(items.length, 2);
    equal(f.totalStock, 1);
});

test('a busy chamber pauses intake while the front conveyor fills and the cooker stops', () => {
    const f = supplied(), w = f.state.products[0];
    ok(f.apply(0, 'pack') && f.apply(0, 'speed') && f.apply(0, 'capacity'));
    f.advance(262);
    const before = f.info(0);
    equal(before.phase, '前带已满');
    equal(before.rawWaiting, RAW_SLOTS);
    ok(before.mergeJam);
    deepStrictEqual(w.raw, Array.from({ length: RAW_SLOTS }, (_, i) => i));
    ok(!w.cooking && !f.state.feeding && w.merging);
    const { left, duration } = w.merging;
    ok(f.apply(0, 'merge'));
    equal(w.merging.duration, duration);
    f.advance(left / 2);
    equal(w.raw.length, RAW_SLOTS);
    equal(w.stored, 0);
    f.advance(left / 2 + .0001);
    ok(w.cooking);
    equal(w.raw.length, RAW_SLOTS - 1);
    equal(w.merging?.duration, 60 / 16);
    f.advance(170);
    ok(!f.info(0).full);
    equal(f.info(0).rawWaiting, 0);
    ok(w.stock > before.stock + 30);
});

test('the last available slot accepts 64 ingredients even though the raw belt only holds 16', () => {
    const f = supplied();
    while (f.apply(0, 'rank')) {}
    f.advance(86400);
    ok(f.info(0).full && f.take(0));
    equal(f.info(0).reserved, 1);
    f.advance(400);
    const info = f.info(0);
    ok(info.stored > RAW_SLOTS && info.stored < 64);
    equal(info.reserved, 1);
    const next = new Factory(f.state);
    next.advance(head(next) - .0001);
    equal(next.totalStock, 63);
    next.advance(.001);
    equal(next.totalStock, 64);
    equal(next.info(0).reserved, 0);
    equal(next.nextArrival(0), null);
    ok(next.info(0).full);
});

test('full warehouses sleep independently and their feeder turns go to products still in demand', () => {
    const f = all();
    f.advance(86400);
    for (const p of PRODUCTS) ok(f.info(p).full);
    equal(f.nextArrival(), null);
    equal(f.state.feeding, undefined);
    ok(f.apply(5, 'capacity'));
    equal(f.state.feeding?.product, 5);
    const receipts: PackedItem[] = [];
    f.advance(480, receipts);
    ok(receipts.length > 30);
    ok(receipts.every(i => i.job.product === 5));
    ok(PRODUCTS.slice(0, 5).every(p => f.info(p).full && !f.info(p).reserved));
    ok(f.take(1));
    f.advance(86400);
    equal(f.totalStock, 5 * 64 + 128);
});

test('running feeder and cooker finish at the old speed and subsequent pieces start at the new speed', () => {
    const f = supplied(), w = f.state.products[0];
    f.advance(1.25);
    const job = copy(f.state.feeding);
    ok(f.apply(0, 'feed'));
    deepStrictEqual(f.state.feeding, job);
    f.advance(1.25);
    equal(f.state.feeding?.duration, 60 / 30);
    equal(w.cooking?.duration, 12);
    f.advance(.5);
    ok(f.apply(0, 'speed'));
    equal(w.cooking?.left, 11.5);
    f.advance(11.5);
    equal(w.raw.length, 1);
    equal(w.cooking?.duration, 6);
});

test('packing pressure propagates to all upstream stations and the first upgrade moves the jam', () => {
    const f = busy();
    ok(f.state.products.slice(0, 2).every(w => w.output.length === OUTPUT_SLOTS));
    equal(f.state.spine[0].length, SPINE_SLOTS[0]);
    ok(packingState(f).jam && packingState(f).blocked.length);
    const pack = { ...f.state.packing! }, old = f.totalStock;
    ok(f.apply(0, 'pack'));
    deepStrictEqual(f.state.packing, pack);
    f.advance(pack.left);
    equal(f.totalStock, old + 1);
    equal(f.state.packing?.duration, 4);
    f.advance(135);
    ok(f.totalStock >= old + 30);
    ok(!packingState(f).jam);
    ok(f.info(1).mergeJam);
});

test('a single item in handoff does not falsely flag a packaging bottleneck', () => {
    const f = supplied();
    f.advance(head(f) + .2);
    ok(f.sharedStatus('pack').waiting <= 1);
    ok(!packingState(f).jam);
});

test('a brief intake pause at grade five does not trigger a merger jam', () => {
    const f = supplied();
    for (let i = 0; i < 4; ++i) ok(f.apply(0, 'rank'));
    for (let i = 0; i < 5; ++i) ok(f.apply(0, 'speed'));
    ok(f.apply(0, 'feed') && f.apply(0, 'feed'));
    let peak = 0;
    for (let i = 0; i < 500; ++i) {
        f.advance(.3);
        peak = Math.max(peak, f.info(0).rawWaiting);
        equal(f.info(0).mergeJam, false);
    }
    ok(peak >= 3);
});

test('feed shortage, ordinary cooking and a genuinely full warehouse are distinct', () => {
    const f = all();
    equal(f.sharedStatus('feed').waiting, 5);
    const solo = supplied();
    solo.advance(3);
    equal(solo.info(0).phase, '加工中');
    solo.advance(86400);
    ok(solo.info(0).full);
    ok(!packingState(solo).jam);
    ok(solo.apply(0, 'capacity'));
    equal(solo.sharedStatus('feed').current?.product, 0);
});

test('saturated junctions alternate all six flavours without skipping the top row', () => {
    const f = all();
    for (const p of PRODUCTS) ok(f.apply(p, 'speed'));
    f.advance(600);
    const start = PRODUCTS.map(p => f.info(p).stock);
    ok(f.queuedForPack().length >= 40);
    ok(f.state.spine.every((b, i) => b.length === SPINE_SLOTS[i]));
    f.advance(600);
    const added = PRODUCTS.map(p => f.info(p).stock - start[p]);
    deepStrictEqual(added, PRODUCTS.map(() => 10));
});

test('single step and live frames agree on stock, queue positions, chamber timing and receipt order', () => {
    const a = all();
    for (const p of PRODUCTS) {
        if (p >= 2) ok(a.apply(p, 'rank'));
        for (let i = 0; i <= p; ++i) ok(a.apply(p, 'speed'));
    }
    a.advance(13.719);
    const b = new Factory(a.state), first: PackedItem[] = [], second: PackedItem[] = [];
    a.advance(600, first);
    for (let i = 0; i < 18000; i++) b.advance(1 / 30, second);
    deepStrictEqual(round(a.state), round(b.state));
    deepStrictEqual(first.map(i => i.job), second.map(i => i.job));
    ok(first.every((r, i) => !i || r.secondsAgo <= first[i - 1].secondsAgo));
    ok(first.length > 40);
});

test('material already on the belt survives promotion and the running cycle keeps its original recipe', () => {
    const f = supplied();
    ok(f.apply(0, 'rank'));
    f.advance(31);
    equal(f.info(0).stored, 1);
    const raw = copy(f.state.products[0].raw);
    ok(f.apply(0, 'rank'));
    equal(f.info(0).stored, 1);
    deepStrictEqual(f.state.products[0].raw, raw);
    equal(f.info(0).required, 4);
    f.advance(36);
    equal(f.state.products[0].merging?.rank, 3);
    ok(f.apply(0, 'rank'));
    equal(f.info(0).required, 4);
    f.advance(10);
    equal(f.info(0).required, 8);
    ok(f.hasOldOutput(0));
});

test('the initial eight goods never replenish without both ingredients', () => {
    const f = new Factory();
    equal(f.totalStock, 8);
    deepStrictEqual(f.state.supplies, Array(7).fill(0));
    equal(f.state.feeding, undefined);
    while (f.take(0)) {}
    f.deliverSupplies([2, 0, 0, 0, 0, 0, 0]);
    f.advance(28800);
    equal(f.totalStock, 0);
    f.deliverSupplies([0, 1, 0, 0, 0, 0, 0]);
    f.advance(28800);
    equal(f.totalStock, 1);
    deepStrictEqual(f.state.supplies, [1, 0, 0, 0, 0, 0, 0]);
});

test('odd stock and an in-flight item round once, before or after arrival, even through a reload', () => {
    for (const seconds of [31, 41, 45, 50, 57]) {
        const f = new Factory();
        while (f.totalStock > 1) ok(f.take(0));
        f.deliverSupplies([1, 1, 0, 0, 0, 0, 0]);
        f.advance(seconds);
        const next = f.promotion(0);
        equal(next.stock + next.pending, 1);
        ok(f.apply(0, 'rank'));
        equal(f.info(0).stock, next.stock);
        equal(f.info(0).reserved, next.pending);
        const restored = new Factory(f.state);
        restored.advance(100);
        equal(restored.totalStock, 1);
        equal(restored.info(0).reserved, 0);
        equal(restored.state.products[0].settled, 0);
        ok(restored.take(0));
        ok(!restored.take(0));
    }
});

test('consecutive promotions pool earlier output only once across all segments and partial saves', () => {
    const f = busy(), p = 1;
    const w = f.state.products[p];
    const existing = w.stock;
    const pieces = [f.state.packing, ...f.state.spine.flat(), ...w.output, w.merging]
        .filter((j): j is Piece => j?.product === p);
    ok(pieces.length >= 5);
    ok(f.apply(p, 'rank') && f.apply(p, 'rank'));
    const stock = Math.floor(existing / 4);
    equal(w.stock, stock);
    const early: PackedItem[] = [];
    f.advance(21, early);
    ok(w.settled && f.hasOldOutput(p));
    equal(w.stock, stock);
    const saved = new Factory(f.state);
    saved.advance(head(saved, p));
    equal(saved.info(p).stock, Math.ceil((existing + pieces.length) / 4));
    ok(!saved.hasOldOutput(p));
    equal(saved.state.products[p].settled, 0);
    saved.advance(86400);
    equal(saved.info(p).stock, 64);
});

test('arrival projections run cloned queues and wait for the requested product only', () => {
    const f = busy(), before = copy(f.state);
    let packed = 0;
    f.onPacked = () => ++packed;
    equal(f.nextArrival(3), null);
    const dates = [head(f), head(f, 1)];
    equal(f.nextArrival(), Math.min(...dates));
    ok(dates[0] !== dates[1]);
    deepStrictEqual(copy(f.state), before);
    equal(packed, 0);
    for (const p of [0, 1] as const) {
        const resume = new Factory(f.state);
        resume.advance(dates[p] - .001);
        equal(resume.info(p).stock, f.info(p).stock);
        resume.advance(.002);
        equal(resume.info(p).stock, f.info(p).stock + 1);
    }
});

test('packing progress follows only previously queued identities and expires without replay', () => {
    const f = busy(), marks = new PackingFeedback(), waiting = f.queuedForPack();
    f.apply(0, 'pack');
    marks.begin(f);
    ok(waiting.every(j => marks.tracks(j)));
    ok(!marks.tracks(f.state.packing!));
    const receipts: PackedItem[] = [];
    f.advance(18, receipts);
    marks.advance(18, receipts);
    const count = receipts.filter(r => waiting.includes(r.job)).length;
    ok(count > 0 && count < waiting.length);
    deepStrictEqual(marks.progress, { done: count, total: waiting.length });
    for (const j of f.queuedForPack()) equal(marks.tracks(j), waiting.includes(j));
    f.apply(0, 'pack');
    marks.begin(f);
    equal(marks.progress?.total, f.queuedForPack().length);
    receipts.length = 0;
    f.advance(90, receipts);
    marks.advance(108, receipts);
    equal(marks.progress, undefined);
    marks.advance(112);
    equal(marks.deliveries.length, 0);
});

test('warehouse reservations, feeding and packing never exceed capacity across random upgrades and reloads', () => {
    let f = all(), seed = 202612;
    const roll = (n: number) => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed % n;
    };
    for (let i = 0; i < 350; i++) {
        const p = PRODUCTS[roll(6)];
        if (i % 3 === 0) f.take(p);
        else f.apply(p, (['speed', 'feed', 'merge', 'pack', 'rank'] as const)[roll(5)]);
        f.advance(roll(900) / 67);
        for (const q of PRODUCTS) {
            const info = f.info(q);
            ok(info.stock + info.reserved <= info.capacity);
            ok(f.state.products[q].raw.length <= RAW_SLOTS);
        }
        f = new Factory(f.state);
    }
    f.advance(86400);
    ok(PRODUCTS.every(p => f.info(p).full));
});

test('the maximum six-store factory finishes even a long offline interval exactly once', () => {
    const f = all();
    for (const p of PRODUCTS) for (const kind of ['speed', 'feed', 'pack', 'merge', 'capacity', 'rank'] as const)
        while (f.apply(p, kind)) {}
    f.advance(30 * 86400);
    equal(f.totalStock, 6 * 1024);
    equal(f.nextArrival(), null);
    const stable = new Factory(f.state);
    stable.advance(86400);
    deepStrictEqual(stable.state, f.state);
});

function old(version?: 2 | 3 | 4) {
    const products = PRODUCTS.slice(0, (version ?? 1) < 3 ? 2 : 6).map(p =>
        ({ stock: p ? 0 : 8, rank: 1, speed: 0, capacityLevel: 0, held: p ? [] : [0] }));
    return { version, products, feed: 0, pack: 0, nextFeed: 1 as const, nextPack: 0 as const,
        jobs: [{ product: 0 as const, line: 0, rank: 1, processSeconds: 12, phase: 'feed' as 'feed' | 'queue' | 'pack',
            left: 1.5, duration: 2 }] };
}

test('unversioned, trial, six-product and tiered tray saves migrate paid motors and retire all extra lanes', () => {
    for (const v of [undefined, 2, 3, 4] as const) {
        const legacy = old(v), w = legacy.products[0];
        w.speed = v === 2 ? 2 : 6;
        legacy.feed = legacy.pack = v === 2 ? 1 : 6;
        w.held.push(0, 0);
        for (const line of [1, 2]) legacy.jobs.push({ ...legacy.jobs[0], line, phase: 'queue', duration: 0, left: 0 });
        const f = new Factory(legacy);
        equal(f.lineRefund, 81000);
        equal(f.state.version, 6);
        equal(f.totalStock, 20);
        equal(f.state.products.length, 6);
        equal(f.info(0).speed, v === 4 ? 6 : v === 2 ? 7 : 11);
        equal(f.state.feed, v === 4 || v === 2 ? 6 : 12);
        equal(f.state.pack, v === 4 ? 6 : v === 2 ? 2 : 13);
        equal(f.info(0).mergeSpeed, 0);
        const next = new Factory(f.state);
        equal(next.lineRefund, 0);
        equal(next.totalStock, 20);
        ok(!('held' in next.state.products[0]));
        ok(!('jobs' in next.state));
        w.speed = 12;
        throws(() => new Factory(legacy), /工坊存档无效/);
    }
});

test('legacy machines retain their rank on the new price curve across reloading', () => {
    for (const id of PRODUCTS.slice(2)) for (let rank = 3; rank <= 5; rank++) {
        const legacy = old(3);
        legacy.jobs = [];
        for (const w of legacy.products.slice(0, id + 1)) { w.stock = 64; w.held = [0]; }
        legacy.products[id].rank = rank;
        let f = new Factory(legacy);
        while (f.info(id).rank < 6) {
            const q = f.quote(id, 'rank');
            equal(q.cost,[0,1000,3000,8000,16000,32000][f.info(id).rank]);
            ok(f.apply(id, 'rank'));
            f = new Factory(f.state);
        }
        equal(f.info(id).rank,6);
    }
});

test('the new game never imports legacy production balances into its separate cash wallet', () => {
    const saved = JSON.parse(new Game().save());
    saved.v = 5;
    saved.factory = old(4);
    saved.coins = 23;
    const g = new Game(JSON.stringify(saved));
    ok(g.loadFailed);
    equal(g.coins, 0);
    equal(g.cash, 0);
    equal(g.factory.totalStock, 8);
});

test('restored clocks respect purchased motor levels and a ready junction cannot be left unscheduled', () => {
    const f = supplied(), s = copy(f.state);
    s.feeding!.left = s.feeding!.duration = 60 / 30;
    throws(() => new Factory(s), /工坊存档无效/);
    ok(f.apply(0, 'feed'));
    equal(new Factory(f.state).state.feeding!.duration, 2.5);
    f.advance(3);
    const pending = copy(f.state);
    pending.products[0].cooking!.left = pending.products[0].cooking!.duration = 60 / (5 * 1.05);
    throws(() => new Factory(pending), /工坊存档无效/);
    const six = all().state;
    six.spine[1].push({ product: 2, rank: 1, left: 0, duration: SPINE_SLOTS[1] });
    throws(() => new Factory(six), /工坊存档无效/);
});

test('invalid clocks, tracks, duplicates, ranks and reservations are rejected without editing the supplied state', () => {
    const f = busy(), snapshot = copy(f.state);
    for (const corrupt of [
        (s: typeof f.state) => s.products[0].stock = 64,
        (s: typeof f.state) => s.products[0].raw = [0, .5],
        (s: typeof f.state) => s.products[0].raw = Array(17).fill(0),
        (s: typeof f.state) => s.products[0].output[0].rank = 8,
        (s: typeof f.state) => s.products[0].output[0].product = 1,
        (s: typeof f.state) => s.products[0].stored = 2,
        (s: typeof f.state) => s.products[5].open = true,
        (s: typeof f.state) => s.products[0].mergeSpeed = -1,
        (s: typeof f.state) => s.packing!.left = -1,
        (s: typeof f.state) => s.packing!.rank = 0,
        (s: typeof f.state) => s.spine[1] = s.spine[0],
        (s: typeof f.state) => s.spine.pop(),
        (s: typeof f.state) => s.turns[1] = 20,
    ]) {
        const bad = copy(snapshot);
        corrupt(bad);
        throws(() => new Factory(bad), /工坊存档无效/);
    }
    deepStrictEqual(copy(f.state), snapshot);
});
