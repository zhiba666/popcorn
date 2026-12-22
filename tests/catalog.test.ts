import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import {
    customerCodes, maxGoodsLevel, orders, regularCount,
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
    equal(seen.size, 72 + 6 + 8 + 24 + 18 + 18);
    equal(new Set(productInk).size, 6);
    equal(new Set(productTint).size, 6);
});

test('fixed orders use all portrait slots, including the five formerly reserved customers', () => {
    equal(customerCodes, 'RBDFLANHCTGEUVIQKJ');
    equal(regularCount, 180);
    equal(orders.length, regularCount);
    for (const [index, code] of Array.from(customerCodes).entries()) {
        const visitor = orders.filter(o => o.id[0] === code);
        equal(visitor.length, 10);
        for (const [i, order] of visitor.entries()) {
            equal(order.id, code + (i + 1));
            equal(order.stage, Math.floor(index / 3));
            ok(!('title' in order || 'material' in order || 'amount' in order));
        }
    }
});
