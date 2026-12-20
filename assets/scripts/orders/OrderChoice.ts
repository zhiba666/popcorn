import { starReward, thresholdsFor } from '../Config';
import type { Product } from '../workshop/Factory';
import type { Game, Order } from '../Game';
import { customerCount } from './OrderProgress';

// Only the next order for each customer is active. Pickup and merge income
// have already been paid when the player reaches the delivery screen.
export function choiceReward(g: Game, order: Order) {
    const code = order.id[0];
    const next = customerCount(g.done, code) + 1;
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
            const done = customerCount(g.done, code);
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
