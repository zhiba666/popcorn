import type { Game } from '../Game';

// Do not fold seals, warehouse pieces or future production into today's requirements.
export function demand(g: Game) {
    const rows = new Map<number, number[]>();
    for (const ticket of g.current()) for (const n of ticket.needs) {
        const levels = rows.get(n.product) ?? [];
        levels.push(n.level);
        rows.set(n.product, levels);
    }
    return Array.from(rows, ([product, levels]) => ({
        product, levels: levels.sort((a, b) => a - b), stock: g.supply.info(product).stock,
    }));
}
