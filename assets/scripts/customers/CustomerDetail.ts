import { customerCodes as codes, customerNames as people, productNames as names, orderWave, thresholdsFor } from '../Config';
import type { Game, Order } from '../Game';
import { goodsArt, numberText, portrait } from '../Paint';
import type { Paint } from '../Paint';
import { green, icon, ink } from '../Ui';
import { choiceReward } from '../orders/OrderChoice';
import type { OrderPlan } from '../orders/OrderPlan';
import { PRODUCTS } from '../workshop/Factory';
import type { Product } from '../workshop/Factory';
import { frame } from '../ui/Dialog';
import type { Dialog } from '../ui/Dialog';
import { customerReply } from './CustomerReply';

const orderStyles = {
    已齐货: { label: '可交付', fill: '#e5f3ce', edge: '#69b783', badge: '#187765' },
    可合成: { label: '可合成', fill: '#fff0bc', edge: '#efb343', badge: '#a15b0d' },
    缺少原料: { label: '缺少原料', fill: '#ffe5c7', edge: '#f0a66b', badge: '#ad5124' },
};

function customerHeader(dialog: Dialog, g: Game, customer: number, y: number, count: number, total: number,
                        notify: (message: string, seconds: number) => void) {
    const { p, hit } = dialog;
    const stars = g.stars(codes[customer]);
    const complete = count === total;
    const thresholds = thresholdsFor(codes[customer]);
    const next = thresholds[stars];
    const hint = complete ? '订单已全部完成'
        : !count && next === 1 ? '交付首单升至 1 星'
        : next ? '再交付 ' + (next - count) + ' 单升至 ' + (stars + 1) + ' 星'
        : '还剩 ' + (total - count) + ' 单';

    if (p.shop) p.shop('cameo', 284, y + 98, 182, 204);
    else {
        p.box(277, y + 96, 196, 196, 98, '#fff0bc');
        p.box(288, y + 107, 174, 174, 87, '#ffe4a2');
    }
    p.text('✦', 254, y + 167, 37, '#f3b43d');
    p.text('✦', 276, y + 226, 21, '#ed9c31');
    p.text('✦', 481, y + 137, 27, '#f3b43d');
    portrait(p, customer, 375, y + 194, p.shop ? 149 : 186);
    if (complete) {
        // A double-ring postmark sits beside the portrait, clear of the face.
        const stamp = 486, top = y + 236;
        p.box(stamp - 50, top - 50, 100, 100, 50, green);
        p.box(stamp - 46, top - 46, 92, 92, 46, '#ecf6d7');
        p.box(stamp - 41, top - 41, 82, 82, 41, green);
        p.box(stamp - 39, top - 39, 78, 78, 39, '#ecf6d7');
        p.text('全部', stamp, top - 13, 23, green);
        p.text('送达', stamp, top + 13, 23, green);
    }
    for (let i = 0; i < 5; i++)
        icon(p, 10, 279 + 48 * i, y + 316, 46, i < stars ? 1 : 0.24);
    p.box(506, y + 300, 32, 32, 16, '#f6dfa9');
    p.text('?', 522, y + 317, 23, '#8d562e');
    hit(238, y + 286, 329, 64, () =>
        notify('交付第 ' + thresholds.join('、') + ' 单时升星', 3));
    const latest = g.orderList.filter(o => o.id[0] === codes[customer] && g.done.includes(o.id)).pop();
    const memory = latest ? customerReply(latest.id) : '尚未结识';
    p.text(memory, 375, y + 359, 25, '#915427', true, 'center', 544);

    p.text('交付进度', 98, y + 408, 24, ink, true, 'left');
    p.text(count + ' / ' + total, 212, y + 408, 24, green, true, 'left');
    p.text(hint, 652, y + 408, 23, complete ? green : '#985622', true, 'right');
    const gap = 5, width = (554 - gap * (total - 1)) / total;
    for (let i = 0; i < total; i++) {
        const x = 98 + i * (width + gap);
        p.box(x, y + 433, width, 17, 8, i < count ? '#239677' : '#efdbab');
        if (i < count) p.box(x + 6, y + 435, width - 12, 4, 2, '#67c9a0');
    }
    p.box(98, y + 484, 193, 2, 1, '#eacb8e');
    p.box(459, y + 484, 193, 2, 1, '#eacb8e');
    p.text(complete ? '交付记录' : '街坊订单', 375, y + 485, 25, ink);
}

function customerCard(p: Paint, g: Game, order: Order, top: number, height: number, active?: OrderPlan) {
    const done = g.done.includes(order.id);
    const style = active && orderStyles[active.state];
    const middle = top + height / 2;
    if (style) p.box(95, top, 560, height, 22, style.edge);
    const edge = style ? 3 : 0;
    p.box(95 + edge, top + edge, 560 - 2 * edge, height - 2 * edge, 21,
        style ? style.fill : done ? '#faebcb' : '#f0e4cc');
    const single = order.needs.length === 1;
    p.text(order.title, 209, top + 34, Math.min(26, Math.floor(275 / order.title.length)),
        active ? ink : done ? '#75442b' : '#866344', true, 'left');
    order.needs.forEach((n, i) => {
        const y = top + 76 + i * 56;
        const size = single ? 78 : 52, cy = single ? middle : y - 3;
        const radius = single ? 42 : 26;
        p.box(151 - radius, cy - radius, radius * 2, radius * 2, radius, '#fff8e5');
        goodsArt(p, n.product, n.level, 151, cy, size, active || done ? 1 : 0.76);
        p.text(names[n.product] + ' ' + n.level + '级' + (n.count > 1 ? ' ×' + n.count : ''), 209, y, 23, '#815334', false, 'left');
    });
    if (order.stage === PRODUCTS.length) {
        p.text('奖励 ' + numberText((active ? choiceReward(g, order).gold : g.orderGold(order))) + ' 金币', 638, top + 35, 18, green, true, 'right');
    }
    if (style) {
        p.box(504, middle - 24, 134, 48, 24, style.badge);
        p.text(style.label, 560, middle, 22, '#fffaf0');
        p.text('›', 619, middle - 1, 32, '#fffaf0');
    } else if (done) {
        p.box(578, middle - 22, 44, 44, 22, '#228469');
        p.text('✓', 600, middle, 29, '#ffffff');
    } else {
        const repair = order.stage < PRODUCTS.length && !g.factory.info(order.stage as Product).open;
        p.art('icons', 8, 540, middle, 38, 38, 0.8);
        const condition = g.waveLocked(order) ? '第' + (orderWave(order.id) + 1) + '批' : '未开启';
        p.text(repair ? '待修复' : condition, 599, middle, 22, '#805c3d');
    }
}

export function drawCustomerDetail(dialog: Dialog, g: Game, customer: number, plans: OrderPlan[],
                                   scroll: number | undefined, showOrder: (order: Order) => void,
                                   notify: (message: string, seconds: number) => void) {
    const { p, hit } = dialog;
    const code = codes[customer];
    let content = 0;
    const rows = g.orderList.filter(o => o.id[0] === code).map(order => {
        const height = 112 + 56 * (order.needs.length - 1);
        if (content) content += 14;
        const top = content;
        content += height;
        return { order, top, height, active: plans.find(q => q.order === order) };
    });
    const count = rows.filter(r => g.done.includes(r.order.id)).length;
    const height = Math.min(content, 490), max = content - height;
    const y = frame(dialog, people[customer], 518 + height + 40, true);
    customerHeader(dialog, g, customer, y, count, rows.length, notify);
    const top = y + 518, bottom = top + height;
    // On entry, keep one previous card visible if both fit. Returning from a
    // receipt preserves the exact scroll position, including an offset of zero.
    let offset = scroll ?? 0;
    if (scroll === undefined && count < rows.length) {
        const previous = rows[count - 1], current = rows[count];
        const bothFit = previous && current.height + previous.height + 14 <= height;
        offset = Math.min(max, bothFit ? previous.top : current.top);
    }
    const draw = (p: Paint) => {
        for (const row of rows) {
            const start = top + row.top - offset;
            const first = Math.max(start, top), last = Math.min(start + row.height, bottom);
            if (first >= last) continue;
            customerCard(p, g, row.order, start, row.height, row.active);
            if (row.active) hit(95, first, 560, last - first, () => showOrder(row.order));
        }
    };
    if (max > 0) {
        p.clip(95, top, 560, height, draw);
        const thumb = height * height / content;
        p.box(663, top, 6, height, 3, '#efdbab');
        p.box(663, top + (height - thumb) * offset / max, 6, thumb, 3, '#b88650');
    } else draw(p);
    return { area: { x: 85, y: top, w: 580, h: height }, max, offset };
}
