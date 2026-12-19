import { checkMark } from './BoardFeedback';
import { materials, customerCodes, customerNames, productNames } from './Config';
import type { Game, Order } from './Game';
import { paper, closeButton, heading } from './Ui';
import { advancesGoal, choiceReward, competingOrders, deliveryLosses, machineGoal } from './OrderChoice';
import type { MachineGoal } from './OrderChoice';
import type { OrderPlan } from './OrderPlan';
import { goodsBadge, machineArt, numberText, portrait, productInk } from './Paint';
import type { OrderFood, Paint } from './Paint';

type Rect = { x: number; y: number; w: number; h: number };
const ink = '#64361e', green = '#187765', rust = '#a64d21';
const rowHeight = 150, gap = 10, pitch = rowHeight + gap;

export function machineProgress(goal: MachineGoal) {
    if (goal.routes.some(r => r.left > 0)) {
        return goal.routes.map(({ code, left }) => {
            if (!code) return '交付任意一单';
            const name = customerNames[customerCodes.indexOf(code)];
            return name + (left ? '还差 ' + left + ' 单' : ' ✓');
        }).join(goal.any ? '  或  ' : '  ＋  ');
    }
    const todo = [];
    if (goal.missingGold) todo.push('还差 ' + numberText(goal.missingGold) + ' 金币');
    if (goal.needsSpace) todo.push('请腾出 1 格');
    return todo.length ? '订单已达成 · ' + todo.join(' · ') : '条件已达成，可去工厂修复';
}

function workload({ rows, state }: OrderPlan) {
    if (state === '已齐货') return '可直接交付';
    const short = rows.filter(r => r.missing);
    if (short.length === 1) return '缺' + productNames[short[0].product] + ' ' + short[0].missing + ' 件';
    if (short.length) return '缺' + short.map(r => productNames[r.product] + r.missing).join('、');
    const shots = rows.reduce((sum, r) => sum + r.shots, 0);
    const steps = rows.reduce((sum, r) => sum + r.steps, 0);
    return '预计' + [shots && '取 ' + shots + ' 件', steps && '合成 ' + steps + ' 次'].filter(Boolean).join(' · ');
}

function drawRow(p: Paint, g: Game, plan: OrderPlan, top: number, goal: MachineGoal | undefined,
    selected: boolean, food: OrderFood, compare: boolean, usesTarget: boolean) {
    const { order, rows, state } = plan;
    const ready = state === '已齐货';
    const badge = !plan.space || state === '缺少原料' || usesTarget ? rust : green;
    const face = customerCodes.indexOf(order.id[0]);
    const advances = advancesGoal(goal, order);
    const edge = selected ? 4 : 2;
    p.box(52, top, 646, rowHeight, 22, selected ? '#f3a62a' : ready ? '#98c485' : '#efd5a1');
    p.box(52 + edge, top + edge, 646 - 2 * edge, rowHeight - 2 * edge, 20, ready ? '#edf8d9' : '#fff0cf');
    portrait(p, face, 119, top + (advances ? 56 : 74), advances ? 100 : 111);
    if (goal && advances) {
        p.box(60, top + 104, 122, 36, 18, '#ffda79');
        p.box(61, top + 105, 34, 34, 17, '#fffae7');
        machineArt(p, goal.product, 78, top + 122, 33);
        p.text('推进解锁', 135, top + 122, 19, ink);
    }
    p.text(customerNames[face], 192, top + 29, 25, ink, true, 'left');
    if (selected) {
        p.box(428, top + 13, 73, 31, 15, '#a74e14');
        p.text('目标', 465, top + 29, 20, '#fff9e3');
    }

    // Ordinary orders have up to three different goods. Show exact finished
    // quantities, not the material equivalents consumed by other orders.
    const compact = rows.length > 2;
    rows.forEach((r, i) => {
        const x = 214 + i * (compact ? 107 : 162);
        food(r.product, r.level, x, top + 78, compact ? 51 : 57, r.have ? 1 : .8, p);
        if (r.have === r.count) checkMark(p, x - 15, top + 95);
        goodsBadge(p, r.product, r.level, x + 20, top + 91, 37);
        if (!compact) p.text(productNames[r.product], x + 43, top + 65, 21, productInk[r.product], true, 'left');
        p.text(r.have + '/' + r.count, x + 43, top + (compact ? 78 : 91), 20, r.have ? green : '#865128', true, 'left');
    });
    const { gold, star } = choiceReward(g, order);
    const work = usesTarget ? '会用到目标单的备货' : compare && star ? '交付后升至 ' + star + ' 星'
        : !plan.space ? '先腾出制作空间' : workload(plan);
    p.text(work, 192, top + 126, 22, badge, true, 'left', 307);

    p.box(514, top + 19, 2, rowHeight - 38, 1, ready ? '#c9dfae' : '#eccf91');
    const center = top + (order.amount ? 52 : 75);
    p.art('icons', 0, 543, center, 45);
    p.text(numberText(gold), 570, center, 26, ink, true, 'left', 93);
    if (order.amount) {
        p.art('harvest', 60+order.material*4, 543, top + 102, 43);
        p.text(materials[order.material][0]+' ×'+order.amount, 570, top + 102, 22, ink, true, 'left', 92);
    }
    p.text('›', 676, top + 74, 37, '#a26a36');
}

/** All rectangles use design coordinates. Only the visible part of a row is interactive. */
export function drawOverview(p: Paint, g: Game, plans: OrderPlan[], target: Order | undefined,
    offset: number, food: OrderFood, conflict: boolean) {
    const progress = machineGoal(g);
    const goal = conflict ? undefined : progress;
    if (conflict) {
        const competing = competingOrders(g, plans);
        plans = plans.filter(plan => competing.includes(plan.order));
    }
    const content = Math.max(0, plans.length * pitch - gap);
    const header = goal ? 219 : conflict ? 156 : 111;
    const view = Math.min(content, 6 * pitch - gap);
    const wave = g.activeWave;
    const next = !conflict && wave.after;
    const height = header + view + (next ? 94 : 69);
    const y = Math.round((1334 - height) / 2);
    const max = content - view;
    offset = Math.max(0, Math.min(offset, max));
    const close = { x: 620, y: y + 13, w: 90, h: 90 };
    paper(p, 24, y, 702, height);
    heading(p, conflict ? '选择交付对象' : '订单总览', y + 58, 36);
    p.text(plans.length + ' 单', 100, y + 60, 24, green);
    closeButton(p, 665, y + 58);
    if (conflict) p.text('现货不够同时交付，先给谁？', 375, y + 113, 25, rust);
    const factory = goal && !g.blocked(goal.product, 'repair')
        ? { x: 52, y: y + 105, w: 646, h: 100 } : undefined;
    if (goal) {
        p.box(52, y + 105, 646, 100, 23, '#ffdf91');
        p.box(63, y + 115, 80, 80, 40, '#fff9dd');
        machineArt(p, goal.product, 103, y + 155, 79);
        p.text(productNames[goal.product] + '机', 158, y + 132, 26, ink, true, 'left');
        const pending = goal.product >= 2 && goal.routes.some(r => r.left);
        const price = pending ? (goal.cost ? '达标后最多 ' + numberText(goal.cost) : '达标后免费')
            : goal.cost ? numberText(goal.cost) + ' 金币' : '免费修复';
        p.text(factory ? '去工厂  ›' : price + ' · 1 格空位',
            679, y + 132, factory ? 26 : 23, '#855023', true, 'right', 354);
        p.text(machineProgress(goal), 158, y + 175, 23, '#175f51', true, 'left', 523);
    }
    const area = { x: 52, y: y + header, w: 646, h: view };
    const hits: (Rect & { order: Order })[] = [];
    const draw = (list: Paint) => plans.forEach((plan, i) => {
        const top = area.y + i * pitch - offset;
        const first = Math.max(area.y, top);
        const last = Math.min(area.y + view, top + rowHeight);
        if (first >= last) return;
        const usesTarget = conflict && deliveryLosses(g, plan.order, target).length > 0;
        drawRow(list, g, plan, top, progress, target === plan.order, food, conflict, usesTarget);
        hits.push({ x: area.x, y: first, w: area.w, h: last - first, order: plan.order });
    });
    if (max) {
        p.clip(area.x, area.y, area.w, view, draw);
        const thumb = view * view / content;
        p.box(703, area.y, 6, view, 3, '#efdbab');
        p.box(703, area.y + (view - thumb) * offset / max, 6, thumb, 3, '#b88650');
    } else draw(p);
    const note = conflict ? '点顾客查看订单 · 金币已含升星奖励' : '金币已含升星奖励';
    if (next) {
        const short: Record<string, string> = { N: '猫老师', H: '刺猬', T: '水獭', G: '山羊', U: '猫头鹰', V: '獾', Q: '小熊猫' };
        const triggers = next.map(id => short[id[0]] + '第' + id.slice(1) + '单');
        p.text('下批到店  ·  完成' + triggers.join('或'), 375, y + height - 63, 22, green, true, 'center', 620);
    }
    p.text(note, 375, y + height - (next ? 30 : 36), 22, '#87552d');
    return { area, max, hits, close, factory };
}
