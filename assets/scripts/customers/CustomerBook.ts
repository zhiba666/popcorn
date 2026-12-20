import { customerCodes as codes, customerNames as people, productNames as names, regularCount } from '../Config';
import type { Game } from '../Game';
import { machineArt, portrait } from '../Paint';
import { button, green, icon, ink, meter, tag } from '../Ui';
import { checkMark } from '../board/BoardFeedback';
import { machineGoal } from '../orders/OrderChoice';
import { machineProgress } from '../orders/OrderHints';
import { frame } from '../ui/Dialog';
import type { Dialog } from '../ui/Dialog';

interface BookActions {
    customer(index: number): void;
    workshop(): void;
    orders(): void;
    celebration(): void;
}

export function drawCustomerBook(dialog: Dialog, g: Game, actions: BookActions) {
    const { p, hit } = dialog;
    const next = g.nextProduct, chain = actions.customer;
    const active = g.current();
    const party = codes.indexOf('J'), cols = 2, pitch = 132;
    const rows = Math.ceil(party / cols);
    const y = frame(dialog, '街坊图鉴', 411 + pitch * rows, true);
    const regular = g.regularDone, all = regular === regularCount;
    p.text('常规订单  ' + regular + ' / ' + regularCount, 92, y + 136, 25, green, true, 'left');
    p.text(all ? '庆典已开启' : '再送 ' + (regularCount - regular) + ' 单开启庆典', 656, y + 136, 24, ink, true, 'right');
    meter(p, 92, y + 164, 566, regular / regularCount, 13);
    people.slice(0, party).forEach((name, j) => {
        const x = 84 + (j % cols) * 296, top = y + 208 + Math.floor(j / cols) * pitch;
        const w = 285, h = pitch - 12;
        const code = codes[j], list = g.orderList.filter(o => o.id[0] === code);
        const n = list.filter(o => g.done.includes(o.id)).length;
        const order = active.find(o => o.id[0] === code), complete = n === list.length;
        const ready = order && g.ready(order), known = !!n || !!order;
        p.box(x - 2, top - 2, w + 4, h + 6, 23, ready ? '#609867' : '#dba866');
        p.box(x, top, w, h, 21, ready ? '#e2f7dc' : known ? '#fffaf0' : '#f1e3c6');
        const size = 108;
        if (p.shop) p.shop('cameo', x + 10, top + 2, size - 10, h - 4);
        const face = p.shop ? size * .74 : size;
        portrait(p, j, x + size / 2 + 6, top + h / 2 - (p.shop ? 4 : 0), face, known ? 1 : .42);
        const left = x + size + 6;
        p.text(name, left, top + h * .31, 25, known ? ink : '#866247', true, 'left', 162);
        const stars = g.stars(code);
        if (stars) for (let i = 0; i < 5; ++i)
            icon(p, 10, left + 15 + i * 32, top + h * .68, 34, i < stars ? 1 : .22);
        else p.text(order ? '新朋友' : '待结识', left, top + h * .68, 22, order ? green : '#886444', true, 'left');
        if (ready) tag(p, '可交付', x + 56, top + h - 18, 100, green, 21);
        else if (complete) checkMark(p, x + size - 10, top + h - 22);
        hit(x, top, w, h, () => chain(j));
    });
    const footer = y + 208 + rows * pitch + 4;
    p.box(84, footer, 581, 163, 24, '#fbe3ac');
    const goal = machineGoal(g);
    if (goal && next !== undefined) {
        const route = goal.routes.find(r => r.left);
        machineArt(p, next, 151, footer + 54, 98);
        p.text('下一台  ·  ' + names[next] + '机', 216, footer + 54, 28, ink, true, 'left', 263);
        p.text(machineProgress(goal), 375, footer + 122, 24, green, true, 'center', 539);
        button(p, hit, route ? '看订单' : '去工厂', 494, footer + 21, 152, 62, () => {
            if (!route) actions.workshop();
            else if (route.code) chain(codes.indexOf(route.code));
            else actions.orders();
        }, true, 24);
    } else {
        const n = g.done.length - regular;
        portrait(p, party, 131, footer + 42, 86);
        p.text(people[party], 189, footer + 42, 25, ink, true, 'left');
        p.text('庆典  ' + n + ' / ' + (g.orderList.length - regularCount), 574, footer + 42, 24, green);
        button(p, hit, '庆典订单', 103, footer + 83, 260, 59, () => chain(party), true, 25);
        button(p, hit, n === g.orderList.length - regularCount ? '回顾庆典' : '备货清单', 385, footer + 83, 260, 59,
            actions.celebration, true, 25);
    }
}
