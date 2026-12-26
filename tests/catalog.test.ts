import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import {
    customerCodes, maxGoodsLevel, launchDays, productRoute,
} from '../assets/scripts/Config';
import { dayOrders } from '../assets/scripts/orders/OrderProgress';
import { firstDay, machineRoute } from '../assets/scripts/BoardSupply';
import { atlas, goodsArt, machineArt, machineIcon, portrait, productInk, productTint, supplyIcon, type Paint } from '../assets/scripts/Paint';

test('goods, dispensers, farm supplies, storage and customers use distinct atlas cells', () => {
    const seen = new Set<string>();
    const paint: Paint = {
        art(sheet, index) {
            const [cols, rows] = atlas[sheet];
            ok(index >= 0 && index < cols * rows);
            const key = sheet + '/' + index;
            ok(!seen.has(key), 'repeated illustration ' + key);
            seen.add(key);
        },
        workshopArt(key) {
            ok(!seen.has('works/' + key), 'repeated machine icon ' + key);
            seen.add('works/' + key);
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
    }
    for (let p = 6; p < 12; ++p) {
        for (let level = 1; level <= maxGoodsLevel; ++level) {
            goodsArt(paint, p, level, 0, 0, 80);
            ok(seen.has('riceCakes/' + ((p - 6) * maxGoodsLevel + level - 1)));
        }
        machineArt(paint, p, 0, 0, 80);
    }
    const crops = ['harvest/72', 'works/grain', 'harvest/73', 'harvest/74',
        'harvest/75', 'harvest/76', 'harvest/77', 'harvest/78'];
    for (const [i, key] of crops.entries()) {
        supplyIcon(paint, i, 0, 0, 80);
        ok(seen.has(key), key);
    }
    for (const id of [14, 15, 18, 19]) machineIcon(paint, id, 0, 0, 80);
    for (const key of ['bucketPack', 'ricePack', 'granary', 'shipping']) ok(seen.has('works/' + key));
    for (let i = 0; i < customerCodes.length; ++i) portrait(paint, i, 0, 0, 160);
    equal(seen.size, 144 + 12 + 8 + 4 + 18);
    equal(productInk.length, 12);
    equal(productTint.length, 12);
});

test('all eighteen customers and twelve recipe chains recur across business days', () => {
    equal(customerCodes, 'RBDFLANHCTGEUVIQKJ');
    const codes = new Set<string>(), products = new Set<number>();
    for (let day = 1; day <= 180; ++day) {
        for (const order of dayOrders(day)) {
            codes.add(order.id[0]);
            for (const n of order.needs) {
                ok(firstDay(n.product + 2) <= day);
                products.add(n.product);
            }
        }
    }
    deepStrictEqual(codes, new Set(customerCodes));
    deepStrictEqual(products, new Set(productRoute));
    deepStrictEqual(machineRoute, [0, 2, 3, 4, 1, 8, 5, 9, 10, 6, 11, 12, 7, 13]);
    equal(firstDay(1), firstDay(8) - 1);
    deepStrictEqual(productRoute.map(id => firstDay(id + 2)), launchDays);
});
