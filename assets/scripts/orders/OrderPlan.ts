import type { Game, Order } from '../Game';

export type OrderPlan = {
    order: Order;
    state: '已齐货' | '未完成';
    rows: (Order['needs'][number] & { have: number; cells: number[] })[];
};

// Only the board can pay a ticket. Inventory, seals and the warehouse do not reserve goods.
export function planOrder(g: Game, order: Order): OrderPlan {
    const cells = g.allocations(order.needs);
    const rows = order.needs.map((n, i) => ({ ...n, have: cells[i].length, cells: cells[i] }));
    return { order, rows, state: rows.every(r => r.have === r.count) && g.canSupply(order) ? '已齐货' : '未完成' };
}
