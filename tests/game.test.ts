import { test } from 'node:test';
import { deepStrictEqual, equal, match, ok } from 'node:assert/strict';
import { Game, orders } from '../assets/scripts/Game';
import { Factory, PRODUCTS } from '../assets/scripts/workshop/Factory';
import { customerCodes, initialBoard } from '../assets/scripts/Config';
import { quickPartner } from '../assets/scripts/orders/OrderPlan';
import type { Product } from '../assets/scripts/workshop/Factory';

// Version 1 paid the first two parts on later orders.
function legacyGame(): Game {
    const saved = JSON.parse(new Game().save());
    delete saved.progress;
    return new Game(JSON.stringify({ ...saved, v: 1, parts: [0,0,0,0,0] }));
}

function source(g: Game, product: Product): number {
    return g.board.findIndex(c => c?.kind === 'source' && c.product === product);
}

// Use actual production, inventory and board operations. Only idle time is skipped.
function make(g: Game, product: Product, level: number): number {
    const info = g.factory.info(product);
    ok(info.open && level >= info.rank);
    if (level === info.rank) {
        if (!info.stock) {
            let arrival=g.factory.nextArrival(product);
            for (let trip=0;arrival===null && !g.factory.info(product).stock;trip++) {
                ok(trip<10,'No output after repeated manual harvests for line '+product);
                if(trip)g.advance(46);
                for (const area of [0,product+1]) {
                    Object.assign(g.farm.player,g.farm.fields[area].gate);
                    for (const [dx,dy,steps] of [[0,1,15],[1,0,9],[0,-1,8],[-1,0,13]]) {
                        for (let j=0;j<steps;j++) {
                            g.farm.control(.2,dx,dy);
                            g.advance(.2,undefined,true);
                        }
                    }
                    Object.assign(g.farm.player,g.farm.fields[area].gate);
                    g.farm.control(2);
                    g.advance(2,undefined,true);
                }
                arrival=g.factory.nextArrival(product);
            }
            if(!g.factory.info(product).stock) {
                ok(arrival!==null);
                g.advance(arrival+.0001);
            }
        }
        // Make room with a real manual merge when bonus pieces fill the board.
        if (!g.board.includes(null)) {
            const from = g.board.findIndex((item, i) => item?.kind === 'souvenir' &&
                g.board.some((_, j) => g.previewDrag(i, j) === 'merge'));
            ok(from >= 0, 'A pair must be available to keep the order route playable');
            const to = g.board.findIndex((_, j) => g.previewDrag(from, j) === 'merge');
            equal(g.drag(from, to), 'merge');
        }
        const i = g.fire(source(g, product));
        ok(i >= 0);
        return i;
    }
    const left = make(g, product, level - 1);
    const right = make(g, product, level - 1);
    equal(g.drag(left, right), 'merge');
    return right;
}

function unsealToSix(g: Game, product: Product): void {
    const [one, two, three, otherThree, five] = [
        [15, 22, 29, 36, 14], [9, 10, 3, 8, 7], [19, 12, 11, 4, 13],
        [26, 33, 40, 47, 27], [53, 52, 54, 59, 55], [43, 50, 51, 58, 49],
    ][product];
    const pair = make(g, product, 2);
    equal(g.drag(make(g, product, 1), one), 'unseal');
    equal(g.drag(one, two), 'unseal');
    equal(g.drag(two, three), 'unseal');
    equal(g.drag(make(g, product, 2), pair), 'merge');
    equal(g.drag(pair, otherThree), 'unseal');
    equal(g.drag(otherThree, three), 'merge');
    equal(g.drag(three, five), 'unseal');
    equal(g.count(product, 6), 1);
}

function unsealHigh(g: Game, product: Product): void {
    const [a, b, c] = [
        [0, 1, 2], [5, 6, 20], [34, 41, 48], [60, 61, 62], [42, 57, 56], [21, 28, 35],
    ][product];
    equal(g.drag(make(g, product, 6), a), 'unseal');
    equal(g.drag(make(g, product, 6), b), 'unseal');
    equal(g.drag(b, c), 'unseal');
}

function complete(g: Game, id: string): number {
    const order = g.current().find(o => o.id === id);
    ok(order, 'Available: ' + id);
    for (const n of order.needs) {
        const missing = n.count - g.count(n.product, n.level);
        for (let i = 0; i < missing; i++) make(g, n.product as Product, n.level);
    }
    const before = g.coins;
    ok(g.deliver(order));
    equal(g.deliver(order), false);
    return g.coins - before;
}

test('a fresh shop accepts any available customer and allows immediate board operations', () => {
    const g = new Game();
    deepStrictEqual(g.current().map(o => o.id), ['R1', 'B1', 'D1']);
    ok(g.unlocked(0, 'speed') && g.unlocked(0, 'rank') && g.unlocked(0, 'pack'));
    equal(g.blocked(1, 'repair'), '先完成一张订单');
    equal(g.drag(31, 23), 'move');
    equal(g.drag(g.fire(23), 15), 'unseal');
    ok(g.discard(15));
    for (let i = 0; i < 5; ++i) ok(g.fire(23) >= 0);
    equal(g.count(0, 1), 5);
    const saved = JSON.parse(g.save());
    deepStrictEqual(saved.progress, { orderBook: 3 });
    ok(!('guide' in saved) && !('freePlay' in saved.factory));
    const other = new Game();
    unsealToSix(other, 0);
    equal(complete(other, 'B1'), 1050);
    ok(other.buy(1, 'repair'));
    deepStrictEqual(other.current().map(o => o.id), ['R1', 'B2', 'D1', 'F1', 'L1']);
    equal(other.factory.info(0).rank, 1);
});

test('order gold pays for a farm crew and hand-picked corn covers a workshop shortfall', () => {
    const g = new Game();
    unsealToSix(g, 0);
    equal(complete(g, 'R1'), 1050);
    equal(g.coins, 1325);

    const farm = g.farm, corn = farm.fields[0];
    const stand = (action: 'build' | 'team' | 0 | 1) => {
        const station = corn.stations.find(s => s.action === action)!;
        farm.player.x = station.x;
        farm.player.y = station.y;
    };
    equal(g.drag(g.withdraw(0, 1), g.withdraw(0, 1)), 'merge');
    stand('build');
    ok(g.buildFarm(0));
    stand(0);
    ok(farm.hire(0, 0));
    stand('team');
    ok(farm.rest(0, 0));
    stand(1);
    ok(farm.hire(0, 1));
    equal(g.coins, 1325 - 48 - 48 - 60);
    equal(g.blocked(0, 'merge'), '金币不足');

    const before = g.coins;
    Object.assign(farm.player, corn.gate);
    for (let i = 0; i < 15; ++i) {
        farm.control(.2, 0, 1);
        g.advance(.2, undefined, true);
    }
    equal(g.coins, before + corn.gathered);
    ok(g.buy(0, 'merge'));
    equal(g.coins, before + corn.gathered - 1200);
});

// Fund two working lines with real production, board actions and customer payments.
function opening(onReward = (_amount: number) => {}) {
    const g = new Game();
    unsealToSix(g, 0);
    onReward(complete(g, 'B1'));
    ok(g.buy(1, 'repair'));
    unsealToSix(g, 1);
    onReward(complete(g, 'R1'));
    ok(g.buy(0, 'rank'));
    onReward(complete(g, 'F1'));
    ok(g.buy(1, 'speed'));
    onReward(complete(g, 'B2'));
    ok(g.buy(0, 'speed'));
    onReward(complete(g, 'R2'));
    ok(g.buy(0, 'pack'));
    return new Game(g.save());
}

test('the first two lines deliver materials to the depot without touching board slots', () => {
    const g = opening();
    deepStrictEqual(g.current().map(o => o.id), ['R3', 'B3', 'D1', 'F2', 'L1']);
    equal(g.storedMaterials,20);
    for (const order of orders) if (order.stage < 2 && !g.done.includes(order.id)) complete(g, order.id);
    equal(g.done.length, 14);
    equal(g.storedMaterials,56);
});

test('two upgraded lines settle at five original and six caramel per minute', () => {
    const f = opening().factory;
    f.deliverSupplies([1000,1000,1000,0,0,0,0]);
    equal(f.rate(0, 'feed'), 24);
    equal(f.rate(0, 'pack'), 15);
    for (const p of [0, 1] as const) {
        equal(f.rate(p, 'speed'), 10);
        equal(f.rate(p, 'merge'), 6);
    }
    // Keep both lines running until throughput stabilizes.
    for (let minute = 0; minute < 20; ++minute) {
        for (const p of [0, 1] as const) while (f.take(p)) {}
        f.advance(60);
    }
    for (const p of [0, 1] as const) while (f.take(p)) {}
    f.advance(300);
    deepStrictEqual([f.info(0).stock, f.info(1).stock], [25, 30]);
});

test('old motor durations are converted once before offline production', t => {
    t.mock.method(Date, 'now', () => 100_000);
    const old = new Game();
    const line = old.factory.state.products[0];
    for (let i = 0; i < 300 && !(old.factory.state.feeding && line.cooking && line.merging && old.factory.state.packing); ++i)
        old.advance(.5);
    ok(old.factory.apply(0, 'speed') && old.factory.apply(0, 'pack'));
    const data = JSON.parse(old.save());
    data.v = 4; data.parts = [0,0,0,0,0];
    data.progress.graduated = false;
    const state = data.factory;
    state.version = 5;
    const { cooking, merging } = state.products[0];
    [state.feeding, cooking, merging, state.packing].forEach((job, i) => {
        const duration = 60 / [120, 30, 34, 30][i];
        job.left = job.left / job.duration * duration;
        job.duration = duration;
    });
    const game = new Game(JSON.stringify(data));
    equal(game.loadFailed, false);
    const f = game.factory;
    const jobs = ({ state: s }: Factory) => [s.feeding!, s.products[0].cooking!, s.products[0].merging!, s.packing!];
    deepStrictEqual(jobs(f).map(t => t.duration), [2.5, 12, 10, 10]);
    const before = jobs(old.factory);
    jobs(f).forEach((job, i) => ok(Math.abs(job.left / job.duration - before[i].left / before[i].duration) < 1e-8));
    deepStrictEqual(f.state.products[0].raw, old.factory.state.products[0].raw);
    equal(f.totalStock, old.factory.totalStock);
    const saved = game.save();
    deepStrictEqual(JSON.parse(new Game(saved).save()).factory, JSON.parse(saved).factory);
    const first = f.nextArrival(0)!;
    f.advance(first - .001);
    equal(f.totalStock, old.factory.totalStock);
    f.advance(.002);
    equal(f.totalStock, old.factory.totalStock + 1);
    data.at -= 60_000;
    const offline = new Game(JSON.stringify(data)), live = new Game(saved);
    live.advance(60);
    equal(offline.loadFailed, false);
    deepStrictEqual(JSON.parse(offline.save()).factory, JSON.parse(live.save()).factory);
});

test('legacy saves shed the retired counter and order tracking without changing goods or earnings', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = opening();
    const i = make(g, 0, 4), j = make(g, 0, 4);
    const current = JSON.parse(g.save());
    ok(!('counter' in current.progress));
    for (const tip of [false, true]) {
        const counter = { sold: 1, product: 0, level: 4, tip };
        const old = { ...current, tracked: 'D1', progress: { ...current.progress, counter } };
        const restored = new Game(JSON.stringify(old));
        equal(restored.loadFailed, false);
        deepStrictEqual(JSON.parse(restored.save()), current);
        equal(quickPartner(restored, i), j);
        equal(complete(restored, 'R3'), 2100);
        ok(!('tracked' in JSON.parse(restored.save())));
        ok(!('counter' in JSON.parse(restored.save()).progress));
    }
});

test('old requests reserve exact bags first, then use the lowest suitable whole substitute once', () => {
    const g = opening();
    const exact = make(g, 0, 4);
    g.coins=100_000;
    for (let rank = 3; rank <= 5; ++rank) ok(g.buy(0, 'rank'));
    const high = make(g, 0, 7), reserved = make(g, 0, 6), low = make(g, 0, 5);
    const need = (level: number, count = 1) => ({ product: 0, level, count });
    deepStrictEqual(g.allocations([need(4, 3), need(6)]), [[exact, low, high], [reserved]]);
    deepStrictEqual(g.allocations([need(5, 2), need(4, 2)]), [[low], [exact, reserved]]);
    const restored = new Game(g.save());
    equal(restored.loadFailed, false);
    deepStrictEqual(restored.allocations([need(4, 2), need(6)]), [[exact, low], [reserved]]);
});

test('a delivery on a full board frees the item slot and cannot pay again on reload', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = new Game();
    unsealToSix(g, 0);
    while (g.board.includes(null)) make(g, 0, 1);
    const n = g.count(0, 1), coins = g.coins;
    const [order] = g.current();
    equal(g.board[14]?.level, 6);
    ok(g.deliver(order));
    equal(g.coins - coins, 1050);
    equal(g.count(0, 1), n);
    equal(g.board[14], null);
    const restored = new Game(g.save());
    ok(!restored.loadFailed && !restored.deliver(order));
    equal(restored.count(0, 5), 0);
    equal(restored.coins, g.coins);
    deepStrictEqual(restored.factory.state, g.factory.state);
});

test('a real leftover remains discardable after promotion even if the board never filled', () => {
    const g = new Game();
    unsealToSix(g, 0);
    complete(g, 'R1');
    complete(g, 'B1');
    const orphan = make(g, 0, 1);
    ok(g.board.includes(null));
    ok(g.buy(0, 'rank'));
    const restored = new Game(g.save());
    ok(restored.discard(orphan));
    equal(restored.count(0, 1), 0);
    equal(restored.count(0, 5), 0);
});

test('gold promotion checks the live price, is atomic on failure and cannot charge an order reward', () => {
    const g = opening();
    const price = g.quote(0,'rank').cost;
    const materials=g.storedMaterials;
    g.coins=price-1;
    equal(g.blocked(0,'rank'),'金币不足');
    ok(!g.buy(0,'rank'));
    equal(g.coins,price-1);
    g.coins++;
    ok(g.buy(0,'rank'));
    equal(g.coins,0);
    equal(new Game(g.save()).storedMaterials,materials);
});

test('restock offers follow real jams and respect the wallet and seals', () => {
    const g = legacyGame();
    g.coins = 2000;
    while (g.factory.take(0)) {}
    g.advance(1.2);
    equal(g.restockOffer(0, 1), undefined);
    equal(g.restockOffer(0, 5), 'speed');
    ok(g.buy(0, 'speed'));
    g.coins = 8000;
    ok(g.buy(0, 'pack'));
    g.advance(g.factory.nextArrival(0)!);
    equal(g.restockOffer(0, 5), 'merge');
    equal(g.drag(g.fire(31), 15), 'unseal');
    g.coins=1000;
    equal(g.restockOffer(0, 5), 'rank');
    ok(g.buy(0, 'rank'));
    equal(g.restockOffer(0, 5), undefined);
});

test('v4 in-progress saves retain their goods and earnings, dropping retired flags on resave', () => {
    const g = new Game();
    unsealToSix(g, 0);
    complete(g, 'R1');
    make(g, 0, 5);
    g.advance(86400);
    const data = JSON.parse(g.save());
    data.v = 4; data.parts = [0,0,0,0,0];
    data.guide = 3;
    data.progress = { met: true, graduated: false, lastTask: 'rabbit', triedHold: true, discard: false, orderBook: 3 };
    data.factory.version = 5;
    const restored = new Game(JSON.stringify(data));
    equal(restored.loadFailed, false);
    deepStrictEqual(restored.current().map(o => o.id), ['R2', 'B1', 'D1']);
    const clean = JSON.parse(restored.save());
    deepStrictEqual(clean.progress, { orderBook: 3 });
    ok(!('guide' in clean) && !('freePlay' in clean.factory));
    ok(restored.unlocked(0, 'speed') && restored.unlocked(0, 'merge'));
    deepStrictEqual(restored.board, g.board);
    deepStrictEqual(restored.depot, g.depot);
    equal(restored.coins, g.coins);
    equal(restored.orderList.find(o => o.id === 'B3')?.amount, 4);
    equal(restored.orderList.find(o => o.id === 'Q9')?.needs[0].count, 1);
});

test('existing v4 shops keep recipes and material awards after dropping order tracking', () => {
    const data = JSON.parse(opening().save());
    data.v = 4; data.parts = [0,0,0,0,0];
    data.factory.version = 5;
    data.factory.freePlay = true;
    data.progress.graduated = true;
    delete data.progress.orderBook;
    data.tracked = 'B3';
    let g = new Game(JSON.stringify(data));
    for (let i = 0; i < 2; i++) {
        equal(g.loadFailed, false);
        ok(!('tracked' in JSON.parse(g.save())));
        equal(g.orderList.find(o => o.id === 'B3')?.amount, 4);
        equal(g.orderList.find(o => o.id === 'Q9')?.needs[0].count, 2);
        g = new Game(g.save());
    }
    const before = g.storedMaterials;
    complete(g, 'B3');
    equal(g.storedMaterials, before + 4);
    data.progress.orderBook = 4;
    ok(new Game(JSON.stringify(data)).loadFailed);
});

test('the same goods can be used for a merge or unseal after loading a previously tracked order', () => {
    const g = new Game();
    unsealToSix(g, 0);
    const six = g.board.findIndex(cell => cell?.kind === 'goods' && cell.level === 6);
    g.board[7] = null; // make the original level-six seal visible
    const spare = make(g, 0, 6);
    const saved = JSON.stringify({ ...JSON.parse(g.save()), tracked: 'R1' });
    for (const [to, action] of [[spare, 'merge'], [0, 'unseal']] as const) {
        const restored = new Game(saved);
        ok(!restored.loadFailed);
        equal(restored.drag(six, to), action);
        equal(restored.board[six], null);
        equal(restored.board[to]?.level, 7);
        ok(!('tracked' in JSON.parse(restored.save())));
    }
});

test('open product lines expose all motors and warehouse upgrades', () => {
    const g = opening();
    const initial = g.coins;
    for (const p of [0, 1] as const) {
        for (const k of ['capacity', 'speed', 'merge', 'feed', 'pack'] as const) ok(g.unlocked(p, k));
        ok(!g.unlocked(2, 'capacity'));
    }
    ok(g.buy(0, 'merge'));
    equal(g.coins, initial - 1200);
    const restored = new Game(g.save());
    equal(restored.factory.info(0).mergeSpeed, 1);
    equal(restored.factory.info(1).mergeSpeed, 0);
    equal(restored.factory.info(0).rank, 2);
    equal(restored.factory.info(0).speed, 1);
});

test('all later products can improve their merger and warehouse independently', () => {
    const g = opening();
    g.coins = 2_000_000;
    for (const p of PRODUCTS.slice(2)) {
        g.done = orders.filter(o => o.stage < p).map(o => o.id);
        ok(!g.unlocked(p, 'merge') && !g.unlocked(p, 'capacity'));
        ok(g.buy(p, 'repair'));
        equal(g.factory.info(p).stock, 8);
        ok(g.buy(p, 'merge') && g.buy(p, 'capacity'));
        equal(g.factory.info(p).capacity, 128);
        equal(g.factory.info(p).mergeSpeed, 1);
        equal(g.factory.info(0).capacity, 64);
        equal(g.factory.info(0).mergeSpeed, 0);
        ok(!new Game(g.save()).loadFailed);
    }
});

test('legacy saves switch to material rewards and preserve them across reloads', () => {
    let g = legacyGame();
    unsealToSix(g,0);
    ok(g.deliver(orders[0]));
    g=new Game(g.save());
    equal(g.depot[0][0],4);
    complete(g,'R2');
    equal(g.depot[1][0],4);
    const data = JSON.parse(new Game().save());
    delete data.progress;
    ok(new Game(JSON.stringify(data)).loadFailed);
});

// Captured from the two-product build with its real in-flight batches. Only
// unchanged cells are shared with the initial board to keep the fixture legible.
function trialSave(graduated: boolean) {
    const board = initialBoard();
    for (const i of [14, 15, 22, 29, 36]) board[i] = null;
    board[31] = { kind: 'source', product: 0, level: 2 };
    if (graduated) {
        for (const i of [3, 7, 8, 9, 10]) board[i] = null;
        board[24] = { kind: 'source', product: 1, level: 1 };
    } else board[23] = { kind: 'goods', product: 0, level: 6 };
    return {
        v: 2, at: 100000, board, sound: true, music: true, guide: 4,
        progress: {
            met: true, repairSeen: true, graduated, discard: false, parts: graduated, feed: false,
            storage: graduated ? [2, 2] : [0, 0], shortages: graduated ? [2, 2] : [0, 0],
            triedHold: true, triedRank: true, split: graduated || undefined,
        },
        discoveries: graduated ? ['0:6', '1:6', '0:7', '0:8', '1:7'] : ['0:6'],
        factory: {
            version: 2, feed: 0, pack: graduated ? 1 : 0, nextFeed: graduated ? 0 : 1, nextPack: graduated ? 0 : 1,
            products: [
                { stock: graduated ? 64 : 8, rank: 2, speed: graduated ? 1 : 0, capacityLevel: 0, held: [0] },
                { stock: graduated ? 15 : 0, rank: 1, speed: graduated ? 1 : 0, capacityLevel: 0, held: graduated ? [0] : [] },
            ],
            jobs: graduated ? [
                { product: 1, line: 0, rank: 1, processSeconds: 6, phase: 'pack', duration: 3, left: 3 },
                { product: 1, line: 0, rank: 1, processSeconds: 6, phase: 'feed', duration: 2, left: 2 },
            ] : [
                { product: 0, line: 0, rank: 2, processSeconds: 12, phase: 'pack', duration: 6, left: 4 },
                { product: 0, line: 0, rank: 2, processSeconds: 12, phase: 'process', duration: 12, left: 12 },
            ],
        },
        coins: graduated ? 41220 : 1059,
        parts: [graduated ? 9 : 0, 0, 0, 0, 0],
        done: graduated ? ['R1', 'B1', 'R2', 'F1', 'B2', 'R3', 'R4', 'B3', 'D1', 'D2', 'F2', 'F3', 'L1', 'L2']
            : ['R1', 'B1'],
    };
}

test('v2 resumes both partial and finished 14-order saves without losing unlocks', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const graduated of [false, true]) {
        const data = trialSave(graduated);
        let g = new Game(JSON.stringify(data));
        equal(g.loadFailed, false);
        equal(JSON.parse(g.save()).v, 7);
        g = new Game(g.save());
        deepStrictEqual(g.board, data.board);
        equal(g.storedMaterials,data.done.length*4);
        deepStrictEqual(g.done, data.done);
        equal(g.factory.state.version, 6);
        equal(g.factory.info(graduated ? 1 : 0).stock, graduated ? 23 : 16);
        equal(g.coins, data.coins);
        equal(g.hasCreated(0, 6), true);
        equal(g.factory.state.products.length, 6);
        equal(g.unlocked(2, 'merge'), false);
        equal(g.unlocked(2, 'capacity'), false);
        if (graduated) {
            ok(g.unlocked(0, 'merge') && g.unlocked(1, 'capacity'));
            ok(g.buy(2, 'repair'));
            ok(new Game(g.save()).current().some(o => o.id === 'N1'));
        } else {
            ok(g.unlocked(0, 'merge') && g.unlocked(0, 'speed'));
            equal(g.current()[0].id, 'R2');
            ok(g.buy(1, 'repair'));
            ok(g.current().some(o => o.id === 'F1'));
            complete(g, 'R2');
            equal(g.coins, 2409);
            equal(g.storedMaterials,g.done.length*4);
        }
        data.parts[0] = -1;
        ok(new Game(JSON.stringify(data)).loadFailed);
    }
});

test('v3 preserves recipes and backfills materials without double awarding', () => {
    const data = JSON.parse(new Game().save());
    data.v = 3; data.parts = [0,0,0,0,0];
    data.progress = { met: false, discard: false };
    deepStrictEqual(new Game(JSON.stringify(data)).current().map(o => o.id), ['R1', 'B1', 'D1']);
    data.factory.products[0].speed = 1;
    equal(new Game(JSON.stringify(data)).orderList[0].amount, 4);
    data.factory.products[0].speed = 0;
    for (const trialParts of [false, true]) {
        data.progress.trialParts = trialParts;
        data.done = ['B1'];
        data.coins = trialParts ? 925 : 625;
        data.parts[0] = trialParts ? 1 : 0;
        let g = new Game(JSON.stringify(data));
        equal(g.loadFailed, false);
        g = new Game(g.save());
        equal(g.coins, data.coins);
        equal(g.storedMaterials,data.done.length*4);
        ok(g.unlocked(0, 'feed') && g.unlocked(0, 'merge') && g.unlocked(0, 'capacity'));
        for(const id of ['R1','R2','R3'])complete(g,id);
        equal(g.storedMaterials,16);
    }
});

test('7 × 9 initial layout, revealed edge, no movement or collection of seals', () => {
    const g = legacyGame();
    equal(g.board.length, 63);
    equal(g.board.filter(c => !c).length, 14);
    equal(g.board.filter((c, i) => c?.kind === 'seal' && g.visible(i)).length, 16);
    for (let p = 0; p < 6; p++) {
        const levels = g.board.filter(c => c?.kind === 'seal' && c.product === p).map(c => c!.level);
        deepStrictEqual(levels.sort(), [1, 2, 3, 3, 5, 6, 6, 7]);
    }
    equal(source(g, 0), 31);
    equal(g.visible(14), false);
    equal(g.discard(15), false);
    equal(g.discard(31), false);
    equal(g.drag(15, 16), '');
    const one = g.fire(31);
    equal(g.drag(one, 14), '');
    equal(g.drag(one, 22), '');
    equal(g.drag(one, 9), '');
    equal(g.drag(one, 15), 'unseal');
    ok(g.visible(14));
    equal(g.coins, 3);
    equal(g.drag(31, one), 'move');
    equal(g.drag(one, 15), 'swap');
    equal(g.coins, 3);
    equal(source(g, 0), 15);
});

test('hover previews never move items or award coins, and agree with release', () => {
    const g = legacyGame();
    const first = g.fire(31), second = g.fire(31);
    const check = (from: number, to: number, expected: string) => {
        const before = JSON.stringify(g);
        equal(g.previewDrag(from, to), expected);
        equal(JSON.stringify(g), before);
        equal(g.drag(from, to), expected);
        if (!expected) equal(JSON.stringify(g), before);
    };
    check(first, -1, '');
    check(first, first, '');
    check(first, 22, ''); // revealed but requires level 2
    check(first, 9, '');  // different product
    check(31, 15, '');
    check(first, 16, 'move');
    check(16, 31, 'swap');
    check(31, second, 'merge');
    check(second, 22, 'unseal');
    equal(g.coins, 10);
    equal(g.board[22]?.level, 3);
    equal(source(g, 0), 16);
});

test('stock and board limits never charge for failed shots, full board allows unseal', () => {
    const g = legacyGame();
    for (let i = 0; i < 8; i++) ok(g.fire(31) >= 0);
    equal(g.fire(31), -1);
    equal(g.coins, 8);
    g.advance(180);
    for (let i = 0; i < 6; i++) ok(g.fire(31) >= 0);
    const stock = g.factory.info(0).stock;
    ok(stock > 0);
    equal(g.fire(31), -1);
    equal(g.factory.info(0).stock, stock);
    equal(g.coins, 14);
    equal(g.drag(16, 15), 'unseal');
    ok(g.discard(15));
    equal(g.coins, 16);
    equal(g.factory.info(0).stock, stock);
});

test('one shared item cannot fulfill multiple orders or partial requests', () => {
    const g = legacyGame();
    deepStrictEqual(g.current().map(o => o.id), ['R1', 'B1', 'D1']);
    unsealToSix(g, 0);
    equal(g.coins, 275);
    equal(g.ready(orders[1]), false);
    ok(g.ready(orders[0]));
    ok(g.ready(orders[4]));
    complete(g, 'R1');
    equal(g.coins, 1325);
    equal(g.blocked(0, 'speed'), '');
    equal(g.ready(orders[4]), false);
    make(g, 0, 6);
    equal(g.deliver(orders[1]), false);
    equal(g.count(0, 6), 1);
    complete(g, 'R2');
    equal(g.coins, 4033);
    equal(g.storedMaterials,8);
    equal(g.buy(0, 'rank'), true);
    equal(g.coins, 3033);
    equal(g.stars('R'), 1);
});

test('first customer advances live production once; repair still needs 1,000 coins', t => {
    // Prevent accidental time between loading and the idle reward.
    t.mock.method(Date, 'now', () => 100000);
    const g = legacyGame();
    const rabbit = orders.find(o => o.id === 'R1')!;
    const fox = orders.find(o => o.id === 'F1')!;
    equal(g.productionBonusSeconds(fox), 0);
    equal(g.productionBonusSeconds(rabbit), 60);
    equal(g.deliver(rabbit), false);
    equal(g.lastProductionReward, null);
    equal(g.factory.info(0).stock, 8);
    unsealToSix(g, 0);
    g.advance(16);
    const beforeReward = new Factory(g.factory.state);
    beforeReward.advance(60);
    ok(g.deliver(rabbit));
    equal(g.coins, 1325);
    deepStrictEqual(g.lastProductionReward, { seconds: 60, added: 2 });
    equal(g.factory.info(0).stock, 5);
    equal(g.factory.nextArrival(), beforeReward.nextArrival());
    equal(g.productionBonusSeconds(rabbit), 0);
    equal(g.blocked(1, 'repair'), '');
    g.coins = 999;
    equal(g.blocked(1, 'repair'), '金币不足');
    equal(g.buy(1, 'repair'), false);
    const before = JSON.stringify(g.factory.state);
    equal(g.deliver(rabbit), false);
    equal(JSON.stringify(g.factory.state), before);
    g.coins = 1000;
    ok(g.buy(1, 'repair'));
    equal(g.coins, 0);
    equal(g.factory.info(1).stock, 8);
});

test('first two distinct customers count across saves and advance both lines together', () => {
    let g = legacyGame();
    unsealToSix(g, 0);
    complete(g, 'B1');
    const saved = JSON.parse(g.save());
    saved.at += 60_000; // Ignore wall time during the round trip.
    g = new Game(JSON.stringify(saved));
    equal(g.loadFailed, false);
    equal(g.lastProductionReward, null);
    deepStrictEqual(JSON.parse(g.save()).factory, saved.factory);
    g.coins = 1000;
    ok(g.buy(1, 'repair'));
    const fox = orders.find(o => o.id === 'F1')!;
    equal(g.productionBonusSeconds(fox), 60);
    unsealToSix(g, 1);
    g.factory.deliverSupplies([0,0,10,0,0,0,0]);
    g.advance(g.factory.nextArrival(1)! - 1);
    const expected = new Factory(g.factory.state);
    expected.advance(60);
    const delta = expected.totalStock - g.factory.totalStock;
    ok(expected.info(0).stock > g.factory.info(0).stock);
    ok(expected.info(1).stock > g.factory.info(1).stock);
    complete(g, 'F1');
    deepStrictEqual(g.factory.state, expected.state);
    deepStrictEqual(g.lastProductionReward, { seconds: 60, added: delta });
    equal(g.productionBonusSeconds(orders[0]), 0);
    complete(g, 'R1');
    equal(g.lastProductionReward, null);
});

test('a full warehouse consumes the reward without carrying it to a repeat order', () => {
    const g = legacyGame();
    make(g, 0, 6);
    g.factory.deliverSupplies([100,100,0,0,0,0,0]);
    g.advance(3600);
    equal(g.factory.info(0).stock, 64);
    complete(g, 'R1');
    deepStrictEqual(g.lastProductionReward, { seconds: 60, added: 0 });
    equal(g.productionBonusSeconds(orders[1]), 0);
    complete(g, 'R2');
    equal(g.lastProductionReward, null);
    equal(g.factory.info(0).stock, 0);
    equal(g.factory.nextArrival(), 56.5);
    equal(g.productionBonusSeconds(orders[4]), 60);
});

test('the 14 deliveries and their star bonuses pay exactly 26,850 before crafting income', () => {
    const g = legacyGame();
    const openingOrders = g.orderList.filter(o => o.stage < 2);
    equal(openingOrders.reduce((sum, o) => sum + o.gold, 0), 25200);
    let paid = 0;
    for (const o of openingOrders) {
        if (o.id === 'B2') ok(g.buy(1, 'repair'));
        for (const n of o.needs) {
            for (let i = 0; i < n.count; ++i) make(g, n.product as Product, n.level);
        }
        const before = g.coins;
        ok(g.deliver(o));
        paid += g.coins - before;
    }
    equal(paid, 26850);
    equal(g.storedMaterials,56);
});

test('repair gates enforce both AND pairs, both OR routes and explicit recipe stages', () => {
    const g = legacyGame();
    g.coins = 1_000_000;
    const denied = (p: Product) => {
        const before = [g.coins, source(g, p), JSON.stringify(g.factory.state)];
        equal(g.buy(p, 'repair'), false);
        deepStrictEqual([g.coins, source(g, p), JSON.stringify(g.factory.state)], before);
    };
    const chain = (id: string) => Array.from({ length: Number(id.slice(1)) }, (_, i) => id[0] + (i + 1));
    denied(1);
    g.done = chain('R4');
    denied(2);
    ok(g.buy(1, 'repair'));
    denied(2);
    g.done = chain('F3');
    denied(2);
    g.done.push(...chain('R4'), ...chain('D2'));
    ok(!g.current().some(o => ['R5', 'D3'].includes(o.id)));
    ok(g.buy(2, 'repair'));
    ok(g.current().some(o => o.id === 'D3'));
    ok(!g.current().some(o => o.id === 'R5'));
    g.done.push('N1', 'N2');
    ok(g.current().some(o => o.id === 'R5'));
    g.done = g.done.slice(0, -2);
    for (const [p, a, b] of [[3, 'N4', 'H4'], [4, 'T6', 'G6']] as const) {
        const prior = g.done;
        g.done = [...prior, ...chain(a).slice(0, -1), ...chain(b).slice(0, -1)];
        denied(p);
        for (const id of [a, b]) {
            g.done = [...prior, ...chain(id)];
            equal(g.blocked(p, 'repair'), '');
        }
        ok(g.buy(p, 'repair'));
    }
    const prior = g.done;
    for (const id of ['U4', 'V3']) {
        g.done = [...prior, ...chain(id)];
        denied(5);
    }
    g.done.push(...chain('U4'));
    ok(g.buy(5, 'repair'));
    denied(5);
    deepStrictEqual(PRODUCTS.map(p => g.factory.info(p).rank), [1, 1, 1, 1, 1, 1]);
    equal(g.coins, 1000000 - 1000 - 3000 - 21000 - 52500 - 110000);
    equal(g.board.filter(c => c?.kind === 'source').length, 6);
    const save = JSON.parse(g.save());
    ok(!new Game(JSON.stringify(save)).loadFailed);
    const loadFails = (data: unknown) => ok(new Game(JSON.stringify(data)).loadFailed);
    loadFails({ ...save, progress: undefined });
    loadFails({ ...save, done: g.done.filter(id => id !== 'V3') });
    loadFails({ ...save, done: [...g.done, 'J1'] });
    loadFails({ ...save, done: [...g.done, 'Q2'] });
    const sixth = source(g, 5);
    save.board[sixth] = null;
    loadFails(save);
    save.board[sixth] = { kind: 'source', product: 5, level: 2 };
    loadFails(save);
    save.board[sixth] = g.board[sixth];
    save.board[save.board.indexOf(null)] = g.board[sixth];
    loadFails(save);
});

test('a returning feast player keeps ranks without a new currency award', t => {
    t.mock.method(Date, 'now', () => 100000);
    const g = legacyGame();
    g.done = orders.filter(order => order.stage < 6).map(order => order.id);
    for (const p of PRODUCTS) {
        if (p) {
            ok(g.factory.apply(p, 'repair'));
            g.board[g.board.indexOf(null)] = { kind: 'source', product: p, level: 1 };
        }
        const rank = p < 2 ? 7 : 6;
        for (let i = 1; i < rank; ++i) ok(g.factory.apply(p, 'rank'));
        g.board[source(g, p)]!.level = rank;
    }
    const first = new Game(g.save());
    ok(!first.loadFailed);
    ok(!('parts' in JSON.parse(first.save())));
    const again=new Game(first.save());
    deepStrictEqual(again.depot,first.depot);
    equal(again.factory.info(0).rank, 7);
    equal(again.current()[0].id, 'J1');
});

test('a new game clears every seal, earns six rank-six machines and serves all 96 orders', t => {
    t.mock.method(Date, 'now', () => 100000);
    let fixedGold = 0, albumGold = 0;
    let g = opening(reward => fixedGold += reward);
    const serve = (id: string) => {
        const order = g.current().find(o => o.id === id)!;
        const paid = complete(g, id);
        // Filling the order may just have unlocked another album bonus.
        const bonus = Math.round(order.gold * (100 + g.factory.bonus(0)) / 100) - order.gold;
        albumGold += bonus;
        fixedGold += paid - bonus;
    };
    const resume = () => {
        const restored = new Game(g.save());
        equal(restored.loadFailed, false);
        deepStrictEqual(restored.factory.state, g.factory.state);
        deepStrictEqual(restored.board, g.board);
        deepStrictEqual(restored.done, g.done);
        deepStrictEqual(restored.depot, g.depot);
        equal(restored.coins, g.coins);
        g = restored;
    };
    for (const p of PRODUCTS.slice(1)) {
        if (p >= 2) {
            equal(g.nextProduct, p);
            ok(g.buy(p, 'repair'));
            equal(g.factory.info(p).stock, 8);
            resume();
            unsealToSix(g, p);
        }
        unsealHigh(g, PRODUCTS[p - 1]);
        if (p === 5) unsealHigh(g, p);
        while (orders.some(o => o.stage <= p && !g.done.includes(o.id))) {
            const available = g.current();
            ok(available.length && available.every(o => o.stage <= p));
            serve(available[0].id);
            equal(g.regularDone, g.done.length);
        }

        ok(g.buy(p, 'rank'));
        if (p >= 2) {
            for (const id of PRODUCTS.slice(0, p + 1)) {
                if (g.factory.info(id).rank !== 2) continue;

                ok(g.buy(id, 'rank'));
            }
        }
        resume();
    }
    equal(g.board.filter(c => c?.kind === 'seal').length, 0);
    equal(g.regularDone, 90);
    deepStrictEqual(g.current().map(o => o.id), ['J1']);
    equal(g.stars('J'), 0);
    for(let grade=3;grade<=5;grade++)for(const p of PRODUCTS)ok(g.buy(p,'rank'));
    for (const p of PRODUCTS) {
        equal(g.factory.info(p).rank, 6);
        equal(g.board[source(g, p)]?.level, 6);
    }
    for (const p of PRODUCTS) {
        const coins = g.coins;
        ok(g.buy(p, 'rank'));
        equal(g.coins, coins-64000);
        equal(g.factory.info(p).rank, 7);
        resume();
    }

    for (let n = 1; n <= 6; n++) {
        resume();
        deepStrictEqual(g.current().map(o => o.id), ['J' + n]);
        serve('J' + n);
        equal(g.stars('J'), [1, 2, 3, 4, 4, 5][n - 1]);
    }
    resume();
    equal(g.regularDone, 90);
    equal(g.done.length, 96);
    ok(g.farm.fields.every(field=>field.open && field.gathered>0));
    equal(fixedGold, 1878600);
    ok(albumGold > 0);
    deepStrictEqual(g.current(), []);
    for (const code of customerCodes) equal(g.stars(code), 5);
    equal(g.factory.state.pack, 1);
    make(g, 5, 7);
});

test('the original two-product route opens the third repair, supports upgrades and resumes', () => {
    let g = legacyGame();
    unsealToSix(g, 0);
    for (const id of ['R1', 'R2', 'B1']) complete(g, id);
    equal(g.blocked(1, 'repair'), '');
    complete(g, 'D1');
    ok(g.buy(0, 'speed'));
    ok(g.buy(0, 'rank'));

    ok(g.buy(1, 'repair'));
    equal(g.buy(1, 'repair'), false);
    equal(g.board.filter(c => c?.kind === 'source').length, 2);
    deepStrictEqual(g.current().map(o => o.id), ['R3', 'B2', 'D2', 'F1', 'L1']);
    unsealToSix(g, 1);
    complete(g, 'F1');
    for (const id of ['B2', 'L1', 'D2', 'F2', 'B3', 'R3', 'R4', 'F3', 'L2']) {
        g = new Game(g.save());
        equal(g.loadFailed, false);
        complete(g, id);
    }
    equal(g.done.length, 14);
    equal(g.current().length, 0);
    equal(g.nextProduct, 2);
    equal(g.blocked(2, 'repair'), '');
    deepStrictEqual(['R', 'B', 'D', 'F', 'L'].map(id => g.stars(id)), [2, 2, 1, 2, 1]);


    ok(g.buy(0, 'rank'));
    ok(g.buy(1, 'rank'));

    equal(g.factory.info(0).rank, 3);
    equal(g.factory.info(1).rank, 2);
});

test('upgrade and repair checks do not spend resources on blocked purchases', () => {
    const g = legacyGame();
    g.coins = 8000;
    equal(g.buy(1, 'repair'), false);
    match(g.blocked(0, 'rank'), /解封/);
    equal(g.buy(0, 'rank'), false);

    equal(g.coins, 8000);
    equal(g.drag(g.fire(31), 15), 'unseal');
    const item = g.fire(31);
    ok(g.buy(0, 'rank'));
    equal(g.board[item]?.level, 1);
    equal(g.board[g.fire(31)]?.level, 2);
    g.done = ['R1', 'R2', 'R3', 'R4'];
    while (g.board.includes(null)) make(g, 0, 2);
    const balance = g.coins;
    equal(g.buy(1, 'repair'), false);
    equal(g.coins, balance);
    equal(g.factory.info(1).open, false);
    ok(g.discard(item));
    ok(g.buy(1, 'repair'));
    equal(source(g, 1), item);
});

test('old level-ten goods merge to eleven and twelve, preserving coins and first discoveries on reload', () => {
    const old = legacyGame();
    for (const i of [16, 17, 18, 23]) old.board[i] = { kind: 'goods', product: 0, level: 10 };
    const g = new Game(old.save());
    ok(!g.loadFailed);
    equal(g.drag(16, 17), 'merge');
    equal(g.coins, 15000);
    equal(g.drag(18, 23), 'merge');
    const pair = new Game(g.save());
    ok(!pair.loadFailed && pair.hasCreated(0, 11));
    equal(pair.count(0, 11), 2);
    equal(pair.drag(17, 23), 'merge');
    const result = new Game(pair.save());
    ok(!result.loadFailed && result.hasCreated(0, 11) && result.hasCreated(0, 12));
    equal(result.count(0, 12), 1);
    equal(result.coins, 15000 * 2 + 37500);
    const bad = JSON.parse(result.save());
    bad.board[23].level = 13;
    ok(new Game(JSON.stringify(bad)).loadFailed);
});

test('goods and building items stop at their own caps', () => {
    const g = legacyGame();
    g.board[16] = { kind: 'goods', product: 0, level: 12 };
    g.board[17] = { ...g.board[16] };
    equal(quickPartner(g, 16), -1);
    equal(g.drag(16, 17), '');
    equal(g.count(0, 12), 2);
    g.board[18]={kind:'building',product:0,level:4};
    g.board[23]={...g.board[18]};
    ok(g.drag(18,23)!=='merge');
    equal(g.coins,0);
});

test('offline items finish once, stop when full, and never reward coins', () => {
    const g = new Game();
    g.sound = false;
    g.music = false;
    g.advance(g.factory.nextArrival(0)! - 1);
    const data = JSON.parse(g.save());
    data.at -= 2000;
    const resume = new Game(JSON.stringify(data));
    equal(resume.offline, 1);
    equal(resume.factory.info(0).stock, 9);
    equal(resume.sound || resume.music, false);
    data.at -= 86_400_000;
    const full = new Game(JSON.stringify(data));
    equal(full.offline, 56);
    equal(full.factory.info(0).stock, 64);
    equal(full.coins, 0);
    equal(new Game(full.save()).offline, 0);
    data.at = Date.now() + 60_000;
    equal(new Game(JSON.stringify(data)).offline, 0);
    data.board[31] = null;
    ok(new Game(JSON.stringify(data)).loadFailed);
    ok(new Game('{').loadFailed);
});
