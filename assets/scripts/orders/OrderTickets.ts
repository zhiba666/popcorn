import { productNames as names } from '../Config';
import type { Game, Order } from '../Game';
import { machineArt, type OrderFood, type Paint } from '../Paint';
import { button, finish, green, ink, orderPaper, type Hit } from '../Ui';
import type { BoardFeedback } from '../board/BoardFeedback';
import { machineGoal } from './OrderChoice';
import { machineProgress } from './OrderHints';
import { planOrder, type OrderPlan } from './OrderPlan';
import type { OrderStrip } from './OrderStrip';

interface Tickets {
    plans: OrderPlan[];
    strip: OrderStrip;
    feedback: BoardFeedback;
    food: OrderFood;
    time: number;
    boardInset: number;
    menuRow: boolean;
    dispensers(): void;
    deliver(order: Order): void;
}

export function ticketPlans(g: Game) {
    // Preserve atlas order within each group. A claim on the same goods can
    // make several tickets ready at once, so re-evaluate after each delivery.
    return g.current().map(order => planOrder(g, order))
        .sort((a, b) => Number(b.state === '已齐货') - Number(a.state === '已齐货'));
}

export function drawOrderTickets(p: Paint, g: Game, hit: Hit, view: Tickets) {
    const { plans: list, feedback, time, menuRow, boardInset } = view;
    const ticketLift = Math.min(138, Math.round(boardInset * (menuRow ? .92 : .64)));
    if (!list.length) {
        const goal = machineGoal(g), lift = menuRow ? ticketLift : Math.min(126, Math.round(boardInset * .57));
        const mid = 182 - lift / 2, top = 103 - lift;
        orderPaper(p, 18, top, 714, 152 + lift);
        if (goal) {
            machineArt(p, goal.product, 110, mid, 124 + lift * .16);
            p.text('下一台 · ' + names[goal.product] + '机', 204, mid - 31, 27, ink, true, 'left', 328);
            p.text(machineProgress(goal), 204, mid + 28, 23, green, true, 'left', 328);
            button(p, hit, '发射器', 550, mid - 35, 154, 70, view.dispensers);
        } else p.text('订单全部送达', 375, mid, 30, green);
        return;
    }
    if (p.shop) {
        const counterY = 156 - Math.min(38, boardInset * .18);
        finish(p, 'rail', 0, counterY, 750, 262 - counterY, 0);
    }
    const hits = view.strip.draw(p, list, time, feedback, view.food, ticketLift);
    for (const h of hits)
        hit(h.x, h.y, h.w, h.h, () => view.deliver(h.order));
}
