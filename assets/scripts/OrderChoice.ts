import { starReward, thresholdsFor } from './Config';
import type { Product } from './Factory';
import type { Game, Order } from './Game';
import type { OrderPlan } from './OrderPlan';

// Only the next order for each customer is active. Pickup and merge income
// have already been paid when the player reaches the delivery screen.
export function choiceReward(g: Game, order: Order) {
    const code = order.id[0];
    const next = g.done.filter(id => id[0] === code).length + 1;
    const star = thresholdsFor(code).indexOf(next) + 1;
    return { gold: g.orderGold(order) + (star ? starReward(code, star) : 0), star };
}

export type MachineGoal = {
    product: Product;
    cost: number;
    any: boolean;
    routes: { code: string; left: number }[];
    missingGold: number;
    needsSpace: boolean;
};

export function machineGoal(g: Game): MachineGoal | undefined {
    const product = g.nextProduct;
    if (product === undefined) return;
    const { budget: cost } = g.quote(product, 'repair');
    const gates = g.repairRequirements(product);
    const routes: MachineGoal['routes'] = [];
    for (const { ids, met } of gates) {
        // A first delivery can be for any customer.
        if (!ids.length && !met) routes.push({ code: '', left: 1 });
        // Keep completed mandatory routes visible. A fulfilled alternative
        // removes the entire choice, including the unchosen customer's badge.
        if (met && ids.length > 1) continue;
        for (const id of ids) {
            const code = id[0];
            const done = g.done.filter(key => key[0] === code).length;
            routes.push({ code, left: met ? 0 : Number(id.slice(1)) - done });
        }
    }
    return {
        product, cost, routes, any: gates.some(gate => gate.ids.length > 1),
        missingGold: Math.max(0, cost - g.coins), needsSpace: !g.board.includes(null),
    };
}

export function advancesGoal(goal: MachineGoal | undefined, order: Order): boolean {
    return !!goal?.routes.some(route => route.left > 0 && (!route.code || route.code === order.id[0]));
}

// Compare actual allocations, including substitutes. Two tickets can point at
// the same cell even when another copy would still cover the pinned order.
export function deliveryLosses(g: Game, deliver: Order, target?: Order) {
    if (!target || target.id === deliver.id) return [];
    const before = g.allocations(target.needs);
    const next = g.board.slice();
    for (const i of g.allocations(deliver.needs).flat()) next[i] = null;
    const left = g.allocations(target.needs, next);
    return target.needs.flatMap(({ product, level }, i) => {
        const lost = before[i].length - left[i].length;
        return lost > 0 ? [{ product, level, lost }] : [];
    });
}

// Compare every ready order at once. Three customers needing one item each
// can conflict over two pieces even though every pair could be served.
export function competingOrders(g: Game, plans: OrderPlan[]): Order[] {
    const ready = plans.filter(plan => plan.state === '已齐货').map(plan => plan.order);
    if (ready.length < 2) return [];
    const needs = ready.flatMap(o => o.needs);
    const all = g.allocations(needs);
    const uncovered = needs.filter((n, i) => all[i].length < n.count);
    return ready.filter(order => order.needs.some(n => uncovered.some(u => n.product === u.product &&
        (n.level === u.level || Math.min(n.level, u.level) < g.factory.state.products[n.product].rank))));
}
