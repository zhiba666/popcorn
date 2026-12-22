import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { customerCodes, orders } from '../assets/scripts/Config';
import { currentOrders, presetOrders, validOrderProgress } from '../assets/scripts/orders/OrderProgress';

test('fixed catalog has 180 unique recipes, with the same rising curve for each trio', () => {
    const signatures = new Set<string>();
    const curves: number[][] = [];
    let total = 0, items = 0;
    equal(customerCodes.length, 18);
    equal(orders.length, 180);
    for (let customer = 0; customer < 18; ++customer) {
        const stage = Math.floor(customer / 3);
        const curve: number[] = [];
        for (let visit = 0; visit < 10; ++visit) {
            const order = orders[customer * 10 + visit];
            equal(order.id, customerCodes[customer] + (visit + 1));
            equal(order.stage, stage);
            const keys = order.needs.map(({ product, level, count }) => {
                ok(Number.isInteger(product) && product >= 0 && product < 6);
                ok(Number.isInteger(level) && level >= 6 && level <= 12);
                equal(count, 1);
                return product + '/' + level;
            });
            ok(keys.length > 0 && keys.length <= 8);
            equal(new Set(keys).size, keys.length, order.id);
            signatures.add(keys.sort().join(','));
            const difficulty = order.needs.reduce((sum, n) => sum + 2 ** (n.level - 6), 0);
            if (visit) ok(difficulty > curve[visit - 1], order.id);
            if (stage) ok(difficulty > curves[stage - 1][visit], order.id);
            equal(order.gold, 500 * difficulty, order.id);
            curve.push(difficulty);
            total += order.gold;
            items += keys.length;
        }
        if (customer % 3 === 0) curves.push(curve);
        else deepStrictEqual(curve, curves[stage]);
    }
    equal(signatures.size, 180);
    equal(total, 3_544_500);
    equal(items, 572);
});

test('chain boundaries allow blocked tickets but never skip a visit or credit locked goods', () => {
    const reachable = [3, 13, 37, 64, 98, 180];
    for (let lines = 1; lines <= 6; ++lines) {
        const done = presetOrders(lines, lines);
        equal(currentOrders([], lines).length, lines * 3);
        equal(done.length, reachable[lines - 1]);
        ok(validOrderProgress(done, lines));
        const blocked = currentOrders(done, lines);
        equal(blocked.length === 0, lines === 6);
        for (const order of blocked) {
            ok(order.needs.some(n => n.product >= lines));
            equal(validOrderProgress([...done, order.id], lines), false);
        }
    }
    ok(validOrderProgress(['B1', 'R1', 'R2'], 2));
    for (const bad of [['R2'], ['R1', 'R1'], ['R1', 'R3'], ['R01'], ['J11'], ['?'], [null]])
        equal(validOrderProgress(bad), false);
});
