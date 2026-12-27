import type { Game, Order } from '../Game';
import type { OrderFood, Paint } from '../Paint';
import { finish, type Hit } from '../Ui';
import type { BoardFeedback } from '../board/BoardFeedback';
import { planOrder, type OrderPlan } from './OrderPlan';
import { paperY, stripBottom, type OrderStrip } from './OrderStrip';

interface Tickets {
    plans: OrderPlan[];
    strip: OrderStrip;
    feedback: BoardFeedback;
    food: OrderFood;
    time: number;
    boardInset: number;
    balanceX?: number;
    menuRow: boolean;
    details(product: number): void;
    deliver(order: Order): void;
}

export function ticketPlans(g: Game) {
    return g.current().map(order => planOrder(g, order))
        .sort((a, b) => Number(b.state === '已齐货') - Number(a.state === '已齐货'));
}

function ticketLift(boardInset: number, menuRow: boolean) {
    return Math.min(138, Math.round(boardInset * (menuRow ? .92 : .64)));
}

// The village backdrop ends at the rail, seven units below the receipt edge.
export function orderRailY(boardInset: number, menuRow: boolean) {
    return paperY(ticketLift(boardInset, menuRow)) + 7;
}

export function orderBottom(boardInset: number, menuRow: boolean) {
    return stripBottom(ticketLift(boardInset, menuRow));
}

export function drawOrderTickets(p: Paint, hit: Hit, view: Tickets) {
    const { plans, feedback, time, menuRow, boardInset } = view;
    const lift = ticketLift(boardInset, menuRow);
    if (p.shop) {
        const y = orderRailY(boardInset, menuRow);
        finish(p, 'rail', 0, y, 750, stripBottom(lift) - 15 - y, 0);
    }
    const hits = view.strip.draw(p, plans, time, feedback, view.food, lift, boardInset, view.balanceX);
    for (const h of hits)
        hit(h.x, h.y, h.w, h.h, () => h.product === undefined ? view.deliver(h.order) : view.details(h.product));
}
