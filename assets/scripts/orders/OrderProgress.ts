import { arrivals, orders, orderWave, priorOrders, productionReward, regularCount, secondOrders, thresholdsFor } from '../Config';
import type { Order } from '../Config';
import { maxRank, PRODUCTS, regularRank } from '../workshop/Factory';
import type { Product } from '../workshop/Factory';

export interface Progress {
    // Only grades that could ever need substituting must be pinned.
    issued?: Record<string, number[]>;
    orderBook?: 2 | 3;
    // Existing shops keep access to every wave they already had open.
    openThrough?: number;
}

const repairGates: string[][][] = [
    [], [], [['R4'], ['F3']], [['N4', 'H4']], [['T6', 'G6']], [['U4'], ['V3']],
];

export function requirements(p: Product, done: readonly string[]): { ids: readonly string[]; name: string; met: boolean }[] {
    if (p === 1) return [{ ids: [], name: '完成首次交付', met: !!done.length }];
    return repairGates[p].map(ids => ({ ids, name: ids.join(' 或 '), met: ids.some(id => done.includes(id)) }));
}

export function followsChain(id: string, done: readonly string[]): boolean {
    const step = Number(id.slice(1));
    return step === 1 || done.includes(id[0] + (step - 1));
}

export function orderList(progress: Progress): Order[] {
    if (progress.orderBook === 3) return orders;
    return progress.orderBook === 2 ? secondOrders : priorOrders;
}

export function regularDone(done: readonly string[]): number {
    return done.filter(id => id[0] !== 'J').length;
}

export function customerCount(done: readonly string[], customer: string): number {
    return done.filter(id => id[0] === customer).length;
}

export function stars(done: readonly string[], customer: string): number {
    const completed = customerCount(done, customer);
    return thresholdsFor(customer).filter(threshold => completed >= threshold).length;
}

export function firstDeliveryBonus(done: readonly string[], order: Order): number {
    // Existing saves already record first deliveries in chronological order.
    const customers = new Set(done.map(id => id[0]));
    if (customers.has(order.id[0]) || customers.size >= productionReward.customers) return 0;
    return productionReward.seconds;
}

export function wave(progress: Progress, done: readonly string[], stage: number) {
    const waves = arrivals.filter(a => a.stage === stage);
    const pending = stage <= (progress.openThrough ?? 0) ? -1 :
        waves.findIndex(a => !a.after.some(id => done.includes(id)));
    return { index: pending < 0 ? waves.length : pending, total: waves.length + 1, after: waves[pending]?.after };
}

export function activeWave(progress: Progress, done: readonly string[], nextProduct?: Product) {
    const stage = (nextProduct ?? PRODUCTS.length) - 1;
    return { stage, ...wave(progress, done, stage) };
}

export function waveLocked(order: Order, active: ReturnType<typeof activeWave>) {
    return order.stage === active.stage && orderWave(order.id) > active.index;
}

function availableOrders(progress: Progress, done: readonly string[], nextProduct?: Product): Order[] {
    const active = activeWave(progress, done, nextProduct);
    const celebration = regularDone(done) === regularCount;
    // Reaching the next repair gate always opens all preceding waves.
    return orderList(progress).filter(o => (o.stage === PRODUCTS.length ? celebration : o.stage <= active.stage)
        && !waveLocked(o, active) && !done.includes(o.id) && followsChain(o.id, done));
}

// Pin the grade only when issuing a ticket. During restoration the saved grade
// wins, even if the line has been promoted since this order was issued.
export function issueOrders(progress: Progress, done: readonly string[], nextProduct: Product | undefined,
    rankFor?: (product: number) => number) {
    const issued = progress.issued ?? {};
    for (const id of Object.keys(issued)) if (done.includes(id)) delete issued[id];
    for (const o of availableOrders(progress, done, nextProduct)) {
        if (issued[o.id] || o.needs.every(n => n.level >= (o.stage === PRODUCTS.length ? maxRank : regularRank))) continue;
        issued[o.id] = o.needs.map(n => rankFor ? Math.max(n.level, rankFor(n.product)) : n.level);
    }
    if (Object.keys(issued).length) progress.issued = issued;
    else delete progress.issued;
}

export function currentOrders(progress: Progress, done: readonly string[], nextProduct?: Product): Order[] {
    const list = availableOrders(progress, done, nextProduct), issued = progress.issued;
    if (!issued) return list;
    return list.map(order => {
        const levels = issued[order.id];
        if (!levels || order.needs.every((n, i) => n.level === levels[i])) return order;
        return { ...order, needs: order.needs.map((n, i) => ({ ...n, level: levels[i] })) };
    });
}
