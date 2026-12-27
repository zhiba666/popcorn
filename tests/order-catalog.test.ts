import { test } from 'node:test';
import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { customerCodes, maxGoodsLevel, productTitles } from '../cocos/assets/scripts/Config';
import { availableProducts, capacityOn, dayOrders, dayReward, launchDays, productRoute }
    from '../cocos/assets/scripts/orders/OrderProgress';
import { orderGold } from '../cocos/assets/scripts/orders/OrderRecipes';

test('opening order teaches merging and pays for a single upgrade before day two', () => {
    const first = dayOrders(1);
    deepStrictEqual(first, [
        { id: 'R1', stage: 1, needs: [{ product: 0, level: 3, count: 1 }], gold: 100 },
    ]);
    deepStrictEqual(dayReward(1), { gold: 20, genes: 10, blueprint: null, storage: 0 });
    deepStrictEqual(availableProducts(2), [0]);
    deepStrictEqual(dayOrders(2).map(o => o.needs),
        [3, 4, 5].map(level => [{ product: 0, level, count: 1 }]));
    equal(dayReward(2).blueprint, 1);
    deepStrictEqual(availableProducts(3), [0, 1]);
    deepStrictEqual(dayOrders(3)[0].needs, [{ product: 1, level: 4, count: 1 }]);
    ok(dayOrders(4).some(o => o.needs.length === 2));
    for (const d of [0, -1, .5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
        throws(() => dayOrders(d), RangeError);
        throws(() => dayReward(d), RangeError);
        throws(() => capacityOn(d), RangeError);
    }
});

test('the first 30 days progress from a guided merge to eight daily tickets', () => {
    let count = 0;
    for (let day = 1; day <= 30; ++day) {
        const today = dayOrders(day);
        equal(today.length, day === 1 ? 1 : day < 4 ? 3 : day < 6 ? 4 : day < 9 ? 5 : day < 13 ? 6 : day < 18 ? 7 : 8);
        count += today.length;
    }
    equal(count, 193);
});

test('blueprints precede required orders, with a separate foundation day for rice cakes', () => {
    deepStrictEqual(productRoute, [0, 1, 2, 6, 3, 7, 8, 4, 9, 10, 5, 11]);
    deepStrictEqual(launchDays, [1, 3, 5, 8, 10, 12, 15, 18, 21, 24, 27, 30]);
    const granted = [0];
    for (let day = 1; day <= 100; ++day) {
        deepStrictEqual(availableProducts(day), granted);
        const today = dayOrders(day);
        for (const order of today) for (const n of order.needs) ok(granted.includes(n.product));
        const blueprint = dayReward(day).blueprint;
        if (blueprint === null) continue;
        if (blueprint === -1) {
            equal(day, 6);
            ok(dayOrders(day + 1).every(o => o.needs.every(n => n.product < 6)));
            continue;
        }
        ok(!granted.includes(blueprint));
        granted.push(blueprint);
        const debut = dayOrders(day + 1).filter(o => o.needs.some(n => n.product === blueprint));
        equal(debut.length, 1);
        equal(debut[0].needs.length, 1);
    }
    equal(dayReward(6).blueprint, -1);
    equal(dayReward(7).blueprint, 6);
    deepStrictEqual(granted, productRoute);
    equal(granted.length, productTitles.length);
});

test('production time and merge level set base pay, then a bundle bonus is applied once', () => {
    const item = (product: number, level = 3) => ({ product, level, count: 1 });
    for (const [i, product] of productRoute.entries()) {
        equal(orderGold([item(product)]), 100 + 10 * i);
        equal(orderGold([item(product, 4)]), 200 + 20 * i);
    }
    equal(orderGold([item(0), item(1)]), 231);
    equal(orderGold([item(0), item(1), item(6)]), 408);
    equal(orderGold([item(1, 2), item(2)]), 193);
    throws(() => orderGold([item(12)]));
});

test('daily payouts include a full additional day of gold every fifth day and exactly five extra slots', () => {
    let storage = 5, genes = 0;
    for (let day = 1; day <= 90; ++day) {
        equal(capacityOn(day), storage);
        const payout = dayReward(day);
        const revenue = dayOrders(day).reduce((sum, order) => sum + order.gold, 0);
        equal(payout.gold, day % 5 === 0 ? revenue : Math.round(revenue / 5));
        equal(payout.storage, Number([3, 9, 18, 31, 48].includes(day)));
        ok(Number.isSafeInteger(payout.genes) && payout.genes > 0);
        genes += payout.genes;
        storage += payout.storage;
    }
    ok(genes >= 6 * (10 + 100 + 1000 + 10000 + 100000));
    equal(capacityOn(100000), 10);
});

test('menus are repeatable across reloads and generated records never leak between calls', () => {
    for (const day of [1, 2, 7, 8, 16, 68, 200, 99999, 2 ** 32 + 9, Number.MAX_SAFE_INTEGER]) {
        const original = dayOrders(day), snapshot = JSON.parse(JSON.stringify(original));
        const payout = dayReward(day);
        original[0].needs[0].product = -1;
        original[0].gold = -1;
        availableProducts(day).splice(0);
        dayOrders(23);
        deepStrictEqual(dayOrders(day), snapshot);
        deepStrictEqual(dayReward(day), payout);
    }
});

test('long-run menus preserve customer preferences, variety and a bounded share of daily work', () => {
    const ids = new Set<string>(), portraits = new Set<string>(), variety = new Set<number>();
    let previousSize = 0, previousWork = 0;
    for (let day = 1; day <= 1000; ++day) {
        const orders = dayOrders(day), eligible = availableProducts(day);
        const active = new Set<number>(), recipes = new Set<string>();
        ok(orders.length >= previousSize && orders.length <= 8);
        previousSize = orders.length;
        const effort: number[] = [];
        for (const o of orders) {
            equal(o.stage, day);
            ok(!ids.has(o.id));
            ids.add(o.id);
            const guest = customerCodes.indexOf(o.id[0]);
            ok(guest >= 0);
            portraits.add(o.id[0]);
            equal(o.needs[0].product % 6, guest % 6);
            const products = o.needs.map(n => n.product);
            equal(new Set(products).size, products.length);
            ok(products.length >= 1 && products.length <= 3);
            let cost = 0, work = 0;
            for (const n of o.needs) {
                ok(eligible.includes(n.product));
                active.add(n.product);
                equal(n.count, 1);
                ok(Number.isInteger(n.level) && n.level >= 2 && n.level <= maxGoodsLevel);
                const units = 2 ** (n.level - 1);
                work += units;
                cost += units * (5 + .5 * productRoute.indexOf(n.product));
            }
            equal(o.gold, Math.round(cost * 5 * (9 + products.length) / 10));
            effort.push(work);
            recipes.add(o.needs.map(n => n.product + '/' + n.level).sort().join(','));
        }
        equal(recipes.size, orders.length);
        if (day < 18) continue;
        deepStrictEqual(orders.map(o => o.needs.length), [1, 1, 1, 1, 2, 2, 3, 3]);
        ok(active.size >= 5 && active.size <= 6);
        variety.add(active.size);
        const total = effort.reduce((n, value) => n + value, 0);
        ok(Math.max(...effort) <= .4 * total);
        ok(!previousWork || total <= previousWork * 1.4);
        // Measure the menu in level-one goods. A gene rank no longer fixes the shot grade.
        ok(total <= 2944);
        if (day >= 77) ok(total >= 2688);
        previousWork = total;
    }
    equal(portraits.size, customerCodes.length);
    deepStrictEqual([...variety].sort(), [5, 6]);
    for (let start = 30; start < 100; ++start) {
        const active = new Set<number>();
        for (let d = start; d < start + 6; ++d)
            for (const o of dayOrders(d)) for (const n of o.needs) active.add(n.product);
        equal(active.size, productTitles.length);
    }
});
