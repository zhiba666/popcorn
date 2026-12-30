import { currentCalendar, launchDays, productRoute, warehouseCapacity } from '../Config';
import type { Order } from '../Config';
import { makeOrders } from './OrderRecipes';

// Route indices are independent of the product IDs used by inventory and art.
// A launch day is the first order day, one day AFTER the blueprint reward.
export { productRoute, launchDays };

function checkDay(day: number) {
    if (!Number.isSafeInteger(day) || day < 1) throw new RangeError('经营日必须是正整数');
}

// Eligibility follows the calendar. Leaving a blueprint unbuilt does not
// replace the new product with something the player already has.
export function availableProducts(day: number, calendar = currentCalendar): number[] {
    checkDay(day);
    return productRoute.filter((_, i) => calendar.launchDays[i] <= day);
}

export function dayOrders(day: number, calendar = currentCalendar): Order[] {
    const available = availableProducts(day, calendar);
    const debut = calendar.launchDays.indexOf(day);
    return makeOrders(day, available, debut < 0 ? undefined : productRoute[debut]);
}

// Capacity at the START of the day. Settle today's extra slot only once.
export function capacityOn(day: number, calendar = currentCalendar): number {
    checkDay(day);
    return warehouseCapacity + calendar.storageDays.filter(d => d < day).length;
}

// Keep the first upgrade accessible after day one. The five ranks cost
// 10, 100, 1,000, 10,000 and 100,000 per ingredient, shared across series.
const genePayouts = [
    [1, 10], [8, 25], [16, 100], [21, 200], [31, 500],
    [41, 2000], [51, 5000], [61, 10000], [71, 25000],
];

export function dayReward(day: number, orders?: Order[], calendar = currentCalendar): {
    gold: number; genes: number; blueprint: number | null; storage: number;
} {
    const revenue = (orders ?? dayOrders(day, calendar)).reduce((total, order) => total + order.gold, 0);
    const next = calendar.launchDays.indexOf(day + 1);
    const blueprint = day === calendar.riceDay - 2 ? -1 : next < 0 ? null : productRoute[next];
    let genes = 0;
    for (const [start, amount] of genePayouts) {
        if (day < start) break;
        genes = amount;
    }
    return {
        gold: day % 5 === 0 ? revenue : Math.round(revenue / 5),
        genes, blueprint, storage: Number(calendar.storageDays.includes(day)),
    };
}
