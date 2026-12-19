import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import {
    customerCodes, customerNames, fireGold, maxGoodsLevel, mergeGold, orders, priorOrders, secondOrders, productNames, regularCount,
    starReward, thresholdsFor,
} from '../assets/scripts/Config';
import { maxRank, SOUVENIR_BONUS } from '../assets/scripts/Factory';
import { atlas, goodsArt, goodsBadge, machineArt, portrait, productInk, productTint, stationArt, type Paint } from '../assets/scripts/Paint';
import { souvenirArt } from '../assets/scripts/SouvenirArt';

test('each product grade, dispenser, machine, material, keepsake and customer uses its own atlas cell', () => {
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
    deepStrictEqual(atlas.harvest, [10, 12]);
    deepStrictEqual(atlas.badges, [12, 6]);
    for (let p = 0; p < 6; ++p) {
        for (let level = 1; level <= maxGoodsLevel; ++level) {
            goodsArt(paint, p, level, 0, 0, 80);
            const frame = level <= 10 ? 10 * p + level - 1 : (level === 11 ? 100 : 110) + p;
            ok(seen.has('harvest/' + frame));
            goodsBadge(paint, p, level, 0, 0, 40);
            ok(seen.has('badges/' + (12 * p + level - 1)));
        }
        machineArt(paint, p, 0, 0, 80);
        stationArt(paint, p, 0, 0, 256);
        for (let level = 1; level <= 7; ++level) souvenirArt(paint, p, level, 0, 0, 128);
    }
    stationArt(paint, 'feed', 0, 0, 256);
    stationArt(paint, 'pack', 0, 0, 256);
    for (let i = 0; i < customerCodes.length; ++i) portrait(paint, i, 0, 0, 160);
    equal(seen.size, 72 * 2 + 6 + 8 + 24 + 18 + 13);
    equal(new Set(productInk).size, 6);
    equal(new Set(productTint).size, 6);
});

test('every promotion preserves the income of the skipped pickups and merge, even at full album bonus', () => {
    equal(fireGold.length, maxRank + 1);
    for (const bonus of SOUVENIR_BONUS) for (let level = 2; level <= maxRank; level++) {
        const skipped = fireGold[level - 1] * 2 + Math.round(mergeGold[level] * (100 + bonus) / 100);
        ok(fireGold[level] >= skipped, 'rank ' + level + ', bonus ' + bonus);
    }
});

test('all three editions award construction materials and price all dishes by their actual recipe', () => {
    for (const book of [priorOrders, secondOrders, orders]) {
        deepStrictEqual(book.map(o => o.id).sort(), orders.map(o => o.id).sort());
        ok(book.every(o=>o.amount>=4 && o.material>=0 && o.material<3));
        for (const o of book) {
            const portions = o.needs.reduce((n, r) => n + r.count * 2 ** (r.level - 6), 0);
            equal(o.gold, portions * [900, 900, 1100, 1250, 1500, 1700, 2000][o.stage], o.id);
        }
    }
});

test('all customer chains reach five stars and only request products available at their stage', () => {
    equal(customerCodes, 'RBDFLNHTGUVQJ');
    equal(customerNames.length, customerCodes.length);
    equal(regularCount, 90);
    equal(orders.length, 96);
    equal(new Set(orders.map(o => o.request)).size, orders.length);
    for (const code of customerCodes) {
        const chain = orders.filter(o => o.id[0] === code);
        const thresholds = thresholdsFor(code);
        equal(thresholds.length, 5);
        equal(thresholds[0], 1);
        equal(thresholds[4], chain.length);
        ok(thresholds.every((n, i) => i === 0 || n > thresholds[i - 1]));
        chain.forEach((order, i) => {
            equal(order.id, code + (i + 1));
            ok(order.request.trim() && order.request.length <= 20, order.id);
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
        equal(starReward(o.id[0], 1), 150);
    }
    equal(regularGold, 1045150);
    equal(celebrationGold, 672000);
    const gifts = [...customerCodes].flatMap(c => thresholdsFor(c).map((_, i) => starReward(c, i + 1)));
    equal(regularGold + celebrationGold + gifts.reduce((a, b) => a + b), 1878600);
});
