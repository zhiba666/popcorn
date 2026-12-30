import { deepStrictEqual, equal, ok, rejects } from 'node:assert/strict';
import { test } from 'node:test';
import { BundleQueue, cancelled, type PackageName } from '../cocos/assets/scripts/engine/BundleQueue';
import { ArtTask, PageArt, riceDay, type ArtName } from '../cocos/assets/scripts/ArtBundles';

const settle = () => new Promise<void>(resolve => setImmediate(resolve));

function downloads() {
    let now = 1000;
    const started: PackageName[] = [];
    const pending = new Map<PackageName, (ok: boolean) => void>();
    const queue = new BundleQueue(name => new Promise<string>((resolve, reject) => {
        ok(!pending.has(name), name);
        started.push(name);
        pending.set(name, success => {
            pending.delete(name);
            if (success) resolve(name);
            else reject(Error('offline ' + name));
        });
    }), () => now);
    return {queue, started, step: (ms: number) => { now += ms; },
        finish: (name: PackageName, success = true) => pending.get(name)!(success)};
}

test('art and audio share two slots, only one speculative slot and one download per bundle', async () => {
    const {queue, started, finish} = downloads();
    equal(queue.prefetch('audio'), undefined);
    queue.prefetch('farm-scene');
    queue.prefetch('audio-indoor');
    const board = queue.request('board');
    const portraits = queue.request('collection');
    const product = queue.request('production');
    equal(queue.request('board'), board);
    deepStrictEqual(started, ['audio', 'board']);
    finish('audio');
    await settle();
    equal(queue.prefetch('audio'), 'audio');
    deepStrictEqual(started, ['audio', 'board', 'collection']);
    finish('board');
    await board;
    finish('collection');
    finish('production');
    await Promise.all([portraits, product]);
    deepStrictEqual(started, ['audio', 'board', 'collection', 'production']);
    equal(await queue.request('board'), 'board');
    equal(started.length, 4);
});

test('a foreground visit joins the existing preload; leaving drops obsolete waiting packages', async () => {
    const {queue, started, finish} = downloads();
    queue.prefetch('workshop');
    const visit = queue.request('workshop');
    const other = queue.request('production');
    const old = queue.request('workshop-extra');
    const next = queue.request('board');
    queue.discardWaiting(name => name === 'board');
    await rejects(old, error => error === cancelled);
    finish('workshop');
    await visit;
    deepStrictEqual(started, ['workshop', 'production', 'board']);
    finish('production');
    finish('board');
    await Promise.all([other, next]);
});

test('hidden games pause the waiting list; warnings cool only speculative work for thirty seconds', async () => {
    const {queue, started, step, finish} = downloads();
    queue.suspend();
    queue.prefetch('audio');
    const work = queue.request('farm-work');
    equal(started.length, 0);
    queue.memoryWarning();
    queue.resume();
    finish('farm-work');
    await work;
    step(29999);
    queue.prefetch('audio');
    deepStrictEqual(started, ['farm-work']);
    step(1);
    queue.prefetch('audio');
    deepStrictEqual(started, ['farm-work', 'audio']);
    finish('audio');
    await settle();
    queue.suspend();
    const waiting = queue.request('board');
    queue.destroy();
    await rejects(waiting, error => error === cancelled);
});

test('invisible preloads back off at 3, 10 and 30 seconds; player requests can bypass the wait', async t => {
    t.mock.method(console, 'warn', () => {});
    const {queue, started, step, finish} = downloads();
    queue.prefetch('board-rice');
    for (const wait of [3000, 10000, 30000, 30000]) {
        const n = started.length;
        finish('board-rice', false);
        await settle();
        step(wait - 1);
        queue.prefetch('board-rice');
        equal(started.length, n);
        step(1);
        queue.prefetch('board-rice');
        equal(started.length, n + 1);
    }
    finish('board-rice', false);
    await settle();
    const foreground = queue.request('board-rice');
    finish('board-rice');
    equal(await foreground, 'board-rice');
    equal(queue.prefetch('board-rice'), 'board-rice');
});

test('failed texture initialization is throttled independently from package download', async t => {
    let now = 0, attempts = 0;
    t.mock.method(console, 'warn', () => {});
    t.mock.method(Date, 'now', () => now);
    const task = new ArtTask(async () => {
        if (++attempts < 3) throw Error('broken local texture');
    });
    await task.warm();
    now = 2999;
    equal(task.warm(), undefined);
    equal(attempts, 1);
    now = 3000;
    await task.warm();
    equal(attempts, 2);
    await task.load();
    equal(task.state, 'ready');
    equal(attempts, 3);
});

test('a failed day-seven preload stays silent and a real visit gets its own attempt before manual retry', async t => {
    t.mock.method(console, 'warn', () => {});
    const requests: boolean[] = [];
    const pages = new PageArt(async (group, background) => {
        if (group !== 'board-rice') return;
        requests.push(background);
        if (requests.length < 3) throw Error('offline');
    }, () => {}, () => {});
    await pages.preload('board-rice');
    equal(pages.preload('board-rice'), undefined);
    ok(pages.waitFor(false, 1));
    await settle();
    equal(pages.waitFor(false, 1), undefined);
    deepStrictEqual(requests, [true]);
    equal(pages.waitFor(false, 1, undefined, true)?.failed, false);
    await settle();
    const failed = pages.waitFor(false, 1, undefined, true);
    ok(failed?.failed);
    deepStrictEqual(requests, [true, false]);
    failed.retry();
    await settle();
    equal(pages.waitFor(false, 1, undefined, true), undefined);
    deepStrictEqual(requests, [true, false, false]);
});

test('memory pressure evicts speculative rice and floors, but keeps a live expansion intact', async () => {
    const resident = new Set<ArtName>();
    const pages = new PageArt(async name => { resident.add(name); }, () => {}, name => resident.delete(name));
    pages.waitFor(false, 1);
    await pages.preload('board-rice');
    pages.releaseInactive('board', false);
    ok(!resident.has('board-rice') && resident.has('board'));
    pages.waitFor(false, 1, undefined, true);
    await settle();
    pages.releaseInactive('board', true);
    ok(resident.has('board-rice'));
    pages.waitFor(true, 2);
    await pages.preload('workshop-3');
    pages.releaseInactive('factory');
    ok(resident.has('workshop-2') && !resident.has('workshop-3') && resident.has('workshop-late'));
    pages.waitFor(true, 3, 2);
    await settle();
    pages.releaseInactive('factory');
    ok(resident.has('workshop-2') && resident.has('workshop-3') && resident.has('workshop-late'));
    pages.waitFor(true, 3);
    ok(!resident.has('workshop-2') && resident.has('workshop-3'));
});

test('the rice grid follows the product calendar and can be unloaded without losing shared products', async () => {
    const resident = new Set<ArtName>();
    equal(riceDay, 8);
    const pages = new PageArt(async name => { resident.add(name); }, () => {}, name => resident.delete(name));
    ok(pages.waitFor(false, 0));
    await settle();
    equal(pages.waitFor(false, 0), undefined);
    deepStrictEqual([...resident].sort(), ['board', 'collection', 'production']);
    ok(pages.waitFor(false, 1, undefined, true));
    await settle();
    ok(resident.has('board-rice'));
    pages.releasePage('board');
    deepStrictEqual([...resident], ['production']);
});

test('a cold factory requests its own hall only, including when restoring a late save', async () => {
    for (let stage = 0; stage < 4; ++stage) {
        const decoded = new Set<ArtName>();
        const pages = new PageArt(async group => { decoded.add(group); }, () => {}, () => {});
        ok(pages.waitFor(true, stage, undefined, stage > 0));
        await settle();
        equal(pages.waitFor(true, stage, undefined, stage > 0), undefined);
        const expected = ['production', 'workshop', 'workshop-' + stage];
        if (stage > 0) expected.push('board-rice', 'workshop-extra');
        if (stage > 1) expected.push('workshop-late');
        deepStrictEqual([...decoded].sort(), expected.sort());
        equal(decoded.has('workshop-late'), stage > 1);
    }
});

test('a shared rice download survives either tab being evicted and is reclaimed back on the farm', async () => {
    for (const firstFactory of [true, false]) {
        let finish!: () => void;
        const gate = new Promise<void>(resolve => { finish = resolve; });
        let loads = 0, releases = 0;
        const pages = new PageArt(async name => {
            if (name === 'board-rice') { ++loads; await gate; }
        }, () => {}, name => { if (name === 'board-rice') ++releases; });
        ok(pages.waitFor(firstFactory, 1, undefined, true));
        ok(pages.waitFor(!firstFactory, 1, undefined, true));
        pages.releaseInactive(firstFactory ? 'board' : 'factory', true);
        finish();
        await settle();
        equal(pages.waitFor(!firstFactory, 1, undefined, true), undefined);
        equal(loads, 1);
        equal(releases, 0);
        pages.releaseInactive('farm');
        pages.releaseProduction();
        equal(releases, 1);
    }
});

test('retrying a failed late machine package leaves the installed hall and first line intact', async t => {
    t.mock.method(console, 'warn', () => {});
    const requests: ArtName[] = [];
    let offline = true;
    const pages = new PageArt(async name => {
        requests.push(name);
        if (name === 'workshop-late' && offline) throw Error('offline');
    }, () => {}, () => {});
    ok(pages.waitFor(true, 2, 1, true));
    await settle();
    const failure = pages.waitFor(true, 2, 1, true);
    ok(failure?.failed);
    deepStrictEqual(requests.splice(0).sort(), ['board-rice', 'production', 'workshop', 'workshop-1',
        'workshop-2', 'workshop-extra', 'workshop-late']);
    offline = false;
    failure.retry();
    await settle();
    equal(pages.waitFor(true, 2, 1, true), undefined);
    equal(pages.waitFor(true, 2, undefined, true), undefined);
    deepStrictEqual(requests, ['workshop-late']);
});
