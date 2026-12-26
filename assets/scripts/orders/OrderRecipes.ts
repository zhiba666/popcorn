import { customerCodes, maxGoodsLevel, productRoute } from '../Config';
import type { Order } from '../Config';

type Needs = Order['needs'];
type Pick = (length: number) => number;

// Rebuild a day's complete menu from its number alone. Delivering a ticket,
// changing inventory, or reloading a save cannot reroll the other tickets.
function dailyPicker(day: number): Pick {
    let state = Math.imul(day % 2147483647, 0x9e3779b1);
    return length => {
        if (length < 1) throw Error('订单可选项不足');
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return Math.floor(state / 4294967296 * length);
    };
}

// At five coins per second, four base butter jobs at five seconds pay 100.
// Use the original factory time even after motor or gene upgrades, then
// apply the combination bonus once and round only the final payout.
export function orderGold(needs: Needs): number {
    const value = needs.reduce((sum, n) => {
        const position = productRoute.indexOf(n.product);
        if (position < 0) throw Error('未知订单商品');
        return sum + 5 * (5 + .5 * position) * n.count * 2 ** (n.level - 1);
    }, 0);
    return Math.round(value * (10 + needs.length - 1) / 10);
}

// Each row is one order's grades. At six orders, three are singles,
// two are pairs and the last is a trio. Only one item reaches the peak.
function grades(day: number, pick: Pick): number[][] {
    if (day === 1) return [[3]];
    if (day === 2) return [[3], [3]];
    if (day === 3) return [[3], [3, 2]];
    // Raising all grades at once would double the work overnight. Stagger
    // each step across the menu and raise the highest target last.
    const grade = (delay: number) => Math.min(maxGoodsLevel - 1,
        3 + [8, 17, 31, 55].filter(start => day >= start + delay).length);
    const result = [[grade(0) - 1], [grade(2)]];
    if (day >= 7) result.push([grade(4) - 1 + pick(2)]);
    result.push([grade(1), grade(0) - 1]);
    if (day >= 11) result.push([grade(3), grade(2) - 1 + pick(2)]);
    if (day >= 16) result.push([grade(5) + 1, grade(1) - 1, grade(2) - 1]);
    return result;
}

// Anchor two rotating products to prevent a long dry spell for any flavour.
// Fill the remaining slots from today's eligible menu, without replacement.
function menu(day: number, available: number[], debut: number | undefined, count: number, pick: Pick) {
    const target = Math.min(count, available.length, 4 + pick(3));
    const choices = available.slice(), selected: number[] = [];
    function take(product: number) {
        const index = choices.indexOf(product);
        if (index < 0 || selected.length === target) return;
        selected.push(product);
        choices.splice(index, 1);
    }
    if (debut !== undefined) take(debut);
    const offset = day % available.length * 2;
    take(available[offset % available.length]);
    take(available[(offset + 1) % available.length]);
    while (selected.length < target) take(choices[pick(choices.length)]);
    // Rotate the easy and hard roles as well as the product selection.
    const first = debut === undefined ? 0 : 1;
    for (let i = selected.length - 1; i > first; --i) {
        const j = first + pick(i - first + 1);
        [selected[i], selected[j]] = [selected[j], selected[i]];
    }
    return selected;
}

export function makeOrders(day: number, available: number[], debut?: number): Order[] {
    const pick = dailyPicker(day);
    const rows = grades(day, pick);
    const active = menu(day, available, debut, rows.length, pick);
    // Introduce a new line in a single-item order. Leave existing recipes to
    // cover the combination orders, even if its blueprint is still unbuilt.
    const repeatable = active.filter(p => p !== debut);
    // The three customers in each flavour group prefer that flavour across
    // both food families. Draw each portrait at most once per day.
    const guests = Array.from({ length: 6 }, (_, flavour) =>
        customerCodes.split('').filter((_, i) => i % 6 === flavour));
    let lastPair: number[] = [];
    return rows.map((levels, index) => {
        const extra = repeatable.filter(p => guests[p % 6].length > 0);
        const primary = active[index] ?? extra[pick(extra.length)];
        const fans = guests[primary % 6];
        const code = fans.splice(day === 1 ? 0 : pick(fans.length), 1)[0];
        const products = [primary];
        while (products.length < levels.length) {
            const choices = repeatable.filter(p => !products.includes(p) &&
                (levels.length !== 2 || !lastPair.includes(primary) || !lastPair.includes(p)));
            products.push(choices[pick(choices.length)]);
        }
        if (levels.length === 2) lastPair = products;
        const needs = products.map((product, i) => ({
            product, level: product === debut ? Math.min(levels[i], 3 + Math.floor(day / 30)) : levels[i], count: 1,
        }));
        return { id: code + day, stage: day, needs, gold: orderGold(needs) };
    });
}
