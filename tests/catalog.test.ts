import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import {
    customerCodes, customerNames, maxGoodsLevel, orders, productNames, regularCount,
    thresholdsFor,
} from '../assets/scripts/Config';
import { atlas, goodsArt, machineArt, portrait, productInk, productTint, stationArt, type Paint } from '../assets/scripts/Paint';
import { souvenirArt } from '../assets/scripts/collections/SouvenirArt';

test('goods, dispensers, station icons, materials, keepsakes and customers use distinct atlas cells', () => {
    const seen = new Set<string>();
    const paint: Paint = {
        art(sheet, index) {
            const [cols, rows] = atlas[sheet];
            ok(index >= 0 && index < cols * rows);
            const key = sheet + '/' + index;
            ok(!seen.has(key), 'repeated illustration ' + key);
            seen.add(key);
        },
        box() {}, text() {}, clip() {},
    };
    equal(maxGoodsLevel, 12);
    deepStrictEqual(atlas.harvest, [10, 10]);
    ok(!('badges' in atlas) && !('machines' in atlas));
    for (let p = 0; p < 6; ++p) {
        for (let level = 1; level <= maxGoodsLevel; ++level) {
            goodsArt(paint, p, level, 0, 0, 80);
            const frame = level <= 10 ? 10 * p + level - 1 : (level === 11 ? 80 : 90) + p;
            ok(seen.has('harvest/' + frame));
        }
        machineArt(paint, p, 0, 0, 80);
        stationArt(paint, p, 0, 0, 256);
        for (let level = 1; level <= 7; ++level) souvenirArt(paint, p, level, 0, 0, 128);
    }
    stationArt(paint, 'feed', 0, 0, 256);
    stationArt(paint, 'pack', 0, 0, 256);
    for (let i = 0; i < customerCodes.length; ++i) portrait(paint, i, 0, 0, 160);
    equal(seen.size, 72 + 6 + 8 + 24 + 18 + 13);
    equal(new Set(productInk).size, 6);
    equal(new Set(productTint).size, 6);
});

test('the current catalog awards construction materials and prices all dishes by recipe', () => {
    equal(new Set(orders.map(o => o.id)).size, orders.length);
    for (const o of orders) {
        ok(o.amount >= 4 && o.material >= 0 && o.material < 3);
        const portions = o.needs.reduce((n, r) => n + r.count * 2 ** (r.level - 6), 0);
        equal(o.gold, portions * [900, 900, 1100, 1250, 1500, 1700, 2000][o.stage], o.id);
    }
});

test('all customer chains reach five stars and only request products available at their stage', () => {
    equal(customerCodes, 'RBDFLNHTGUVQJ');
    equal(customerNames.length, customerCodes.length);
    equal(regularCount, 90);
    equal(orders.length, 96);
    ok(orders.every(o => !('request' in o)));
    for (const code of customerCodes) {
        const chain = orders.filter(o => o.id[0] === code);
        const thresholds = thresholdsFor(code);
        equal(thresholds.length, 5);
        equal(thresholds[0], 1);
        equal(thresholds[4], chain.length);
        ok(thresholds.every((n, i) => i === 0 || n > thresholds[i - 1]));
        chain.forEach((order, i) => {
            equal(order.id, code + (i + 1));
            ok(order.title.trim(), order.id);
            equal(order.stage === productNames.length, code === 'J');
            if (i) ok(chain[i - 1].stage <= order.stage);
            for (const need of order.needs) {
                ok(productNames[need.product] && need.product <= order.stage, order.id);
                ok(need.level >= 6 && need.level <= 10 && need.count >= 1);
            }
        });
    }
    deepStrictEqual(thresholdsFor('N'), [1, 3, 4, 5, 6]);
    deepStrictEqual(thresholdsFor('J'), [1, 2, 3, 4, 6]);
});

test('all six stages distribute construction supplies and pay for grade-six equivalents', () => {
    const awards = Array(3).fill(0);
    const materials = productNames.map(() => 0);
    const celebration = productNames.map(() => [0, 0]);
    let regularGold = 0, celebrationGold = 0;
    for (const order of orders) {
        ok(order.amount>0 && !('parts' in order));
        awards[order.material]+=order.amount;
        const finale = order.id[0] === 'J';
        if (finale) celebrationGold += order.gold;
        else regularGold += order.gold;
        for (const need of order.needs) {
            materials[need.product] += need.count * 2 ** (need.level - 6);
            if (finale) celebration[need.product][need.level - 9] += need.count;
        }
    }
    ok(awards.every(n=>n>=7*8));
    deepStrictEqual(materials, [233, 196, 154, 137, 183, 120]);
    for (const pair of celebration) deepStrictEqual(pair, [1, 3]);
    const opening = orders.filter(o => o.stage < 2);
    equal(opening.length, 14);
    equal(opening.reduce((sum, o) => sum + o.gold, 0), 25200);
    for (const o of opening) {
        equal(o.amount,4);
    }
    equal(regularGold, 1045150);
    equal(celebrationGold, 672000);
    equal(regularGold + celebrationGold, 1717150);
});
