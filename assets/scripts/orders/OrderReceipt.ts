import { customerCodes as codes, customerNames as people, productNames as names, thresholdsFor } from '../Config';
import type { Game, Order } from '../Game';
import { goodsArt, portrait } from '../Paint';
import type { Paint } from '../Paint';
import { button, divider, finish, green, icon, ink } from '../Ui';
import { checkMark } from '../board/BoardFeedback';
import { frame } from '../ui/Dialog';
import type { Dialog } from '../ui/Dialog';
import { drawPayout } from './DeliveryFeedback';
import { choiceReward } from './OrderChoice';
import { planHint, restockHint } from './OrderHints';
import type { OrderPlan } from './OrderPlan';

function receiptCustomer(p: Paint, g: Game, order: Order, y: number) {
    const code = order.id[0], id = codes.indexOf(code);
    const stars = g.stars(code);
    finish(p, 'sun', 96, y + 104, 121, 121, 60);
    portrait(p, id, 157, y + 164, 132);
    p.text(people[id], 248, y + 129, 28, ink, true, 'left', 222);
    if (stars) for (let i = 0; i < thresholdsFor(code).length; ++i)
        icon(p, 10, 497 + i * 33, y + 129, 35, i < stars ? 1 : .24);
    p.text(order.request, 248, y + 184, 25, '#855027', false, 'left', 412);
}

function receiptProduct(p: Paint, r: OrderPlan['rows'][number], top: number, height: number) {
    const ready = r.have === r.count;
    const y = top + height / 2;
    const compact = height < 99;
    goodsArt(p, r.product, r.level, 147, y, Math.min(113, height - 6));
    p.text(names[r.product] + '  ' + r.level + ' 级', 221, y, compact ? 26 : 30, ink, true, 'left', 251);
    if (ready) checkMark(p, 626, y);
    p.text(r.have + ' / ' + r.count, ready ? 595 : 633, y, 28, ready ? green : '#8c5522', true, 'right');
}

export function drawReceipt(dialog: Dialog, g: Game, plan: OrderPlan, submit: () => void) {
    const { p, hit } = dialog, o = plan.order;
    const ready = g.ready(o);
    const work = ready ? '' : plan.space && !g.factory.totalStock && plan.state === '缺少原料'
        ? restockHint(g) : !plan.space || plan.state === '缺少原料' || plan.rows.some(r => r.seal)
        ? planHint(g, plan) : '';
    const n = plan.rows.length, row = n === 1 ? 126 : n < 4 ? 98 : 82;
    const height = 245 + n * row + (work ? 53 : 0) + 92 + (ready ? 145 : 35);
    const y = frame(dialog, o.title, height);
    receiptCustomer(p, g, o, y);
    let top = y + 245;
    p.box(91, top, 568, row * n, 28, '#fffdf3');
    plan.rows.forEach((r, i) => {
        if (i) divider(p, 115, top, 520);
        receiptProduct(p, r, top, row);
        top += row;
    });
    if (work) {
        p.text(work, 375, top + 31, 24, !plan.space ? '#a64d21' : green, true, 'center', 548);
        top += 53;
    }
    drawPayout(p, o, choiceReward(g, o).gold, top + 47, false);
    if (ready) button(p, hit, '交付订单', 203, top + 105, 344, 82, submit, true, 30);
}
