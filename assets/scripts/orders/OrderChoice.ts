import type { Product } from '../workshop/Factory';
import type { Game } from '../Game';

export type MachineGoal = {
    product: Product;
    cost: number;
    missingCash: number;
    needsSpace: boolean;
};

export function machineGoal(g: Game): MachineGoal | undefined {
    const product = g.nextProduct;
    if (product === undefined) return;
    const { cost } = g.quote(product, 'repair');
    return {
        product, cost, missingCash: Math.max(0, cost - g.cash), needsSpace: !g.board.includes(null),
    };
}
