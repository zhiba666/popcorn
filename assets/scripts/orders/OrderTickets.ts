import { customerCodes as codes, productNames as names } from '../Config';
import type { Game, Order } from '../Game';
import { goodsArt, machineArt, portrait, type OrderFood, type Paint } from '../Paint';
import { button, finish, green, ink, orderPaper, type Hit } from '../Ui';
import { checkMark, type BoardFeedback } from '../board/BoardFeedback';
import { PRODUCTS } from '../workshop/Factory';
import { machineGoal } from './OrderChoice';
import { machineProgress } from './OrderHints';
import type { OrderPlan } from './OrderPlan';
import type { OrderStrip } from './OrderStrip';

interface Tickets {
    plans: OrderPlan[];
    strip: OrderStrip;
    feedback: BoardFeedback;
    food: OrderFood;
    time: number;
    boardInset: number;
    menuRow: boolean;
    workshop(): void;
    ending(): void;
    show(order: Order): void;
    deliver(order: Order): void;
}

export function drawOrderTickets(p: Paint, g: Game, hit: Hit, view: Tickets) {
    const { plans: list, feedback, time, menuRow, boardInset } = view;
    const ticketLift = Math.min(138, Math.round(boardInset * (menuRow ? .92 : .64)));
    if (!list.length || list[0].order.stage === PRODUCTS.length) {
        const goal = machineGoal(g), lift = menuRow ? ticketLift : Math.min(126, Math.round(boardInset * .57));
        const mid = 182 - lift / 2, top = 103 - lift;
        orderPaper(p, 18, top, 714, 152 + lift);
        if (!list.length) {
            if (goal) {
                machineArt(p, goal.product, 110, mid, 124 + lift * .16);
                p.text('下一台 · ' + names[goal.product] + '机', 204, mid - 31, 27, ink, true, 'left', 328);
                p.text(machineProgress(goal), 204, mid + 28, 23, green, true, 'left', 328);
                button(p, hit, '去工厂', 550, mid - 35, 154, 70, view.workshop);
            } else {
                portrait(p, codes.indexOf('J'), 135, mid, 147 + lift * .26);
                p.text('全街同庆', 252, mid - 30, 32, ink, true, 'left');
                p.text('订单全部送达', 252, mid + 28, 25, green, true, 'left');
                button(p, hit, '回顾庆典', 508, mid - 36, 184, 72, view.ending);
            }
            return;
        }
        const { order, state, rows } = list[0];
        const d = Math.min(100, 522 / rows.length);
        const first = 454 - d * (rows.length - 1) / 2, dish = 207 - lift * .22;
        const cheer = feedback.react(p, list[0], time, first, d, dish);
        portrait(p, codes.indexOf('J'), 110, mid - 10 * cheer, 131 + 8 * cheer + lift * .2);
        const head = top + 39 + lift * .18;
        p.text(order.title, 207, head, 29, ink, true, 'left', 335);
        hit(18, top, 714, 153 + lift, () => view.show(order));
        if (state === '已齐货') {
            button(p, hit, '交付', 562, head - 27, 142, 54, () => view.deliver(order), true, 26);
        } else {
            p.text('详情  ›', 633, head, 25, green);
        }
        rows.forEach((r, i) => {
            const x = first + i * d;
            goodsArt(p, r.product, r.level, x, dish, Math.min(d - 4, 66 + .19 * lift), r.have ? 1 : .82);
            if (r.have) checkMark(p, x - 23, dish + 24);
        });
        return;
    }
    if (p.shop) {
        const counterY = 156 - Math.min(38, boardInset * .18);
        finish(p, 'rail', 0, counterY, 750, 262 - counterY, 0);
    }
    const hits = view.strip.draw(p, list, time, feedback, view.food, ticketLift);
    for (const h of hits)
        hit(h.x, h.y, h.w, h.h, () => h.serve ? view.deliver(h.order) : view.show(h.order));
}
