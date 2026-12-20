import { customerCodes as codes, materials } from '../Config';
import type { Game, Item, Order } from '../Game';
import { goodsArt, numberText, portrait } from '../Paint';
import type { Paint } from '../Paint';
import { button, cream, finish, green, icon, ink } from '../Ui';
import { coinX, headerY } from '../Viewport';
import { cx, cy } from '../board/BoardMotion';
import { customerReply } from '../customers/CustomerReply';
import { frame } from '../ui/Dialog';
import type { Dialog } from '../ui/Dialog';

type Point = { x: number; y: number };
export interface Delivery {
    start: number;
    items: { item: Item; cell: number }[];
}

interface DeliveryView {
    order: Order;
    gift: number;
    delivery?: Delivery;
    time: number;
    boardInset: number;
    menuRow: boolean;
}

// One total everywhere, including on orders that raise friendship.
export function drawPayout(p: Paint, o: Order, gold: number, y: number, large: boolean) {
    const x = o.amount ? 163 : 294;
    icon(p, 0, x, y, large ? 78 : 63);
    p.text('+' + numberText(gold), x + 43, y, large ? 44 : 35, '#8b4615', true, 'left', 200);
    if (!o.amount) return;
    p.art('harvest',60+o.material*4,464,y,large?72:58);
    p.text(materials[o.material][0]+' ×'+o.amount, 509, y, large ? 32 : 27, ink, true, 'left', 145);
}

// Small deliveries use the existing hint rail. No overlay or input region
// sits over the board. A customer without another visible ticket appears here.
export function drawDeliveryBanner(p: Paint, g: Game, view: DeliveryView, y: number, center: number, ticketFace?: Point) {
    if (!view.delivery) return;
    const o = view.order, age = view.time - view.delivery.start;
    const stars = view.gift ? g.stars(o.id[0]) : 0;
    const w = o.amount ? 490 : 370, left = center - w / 2;
    const lift = Math.sin(Math.PI * Math.min(1, age / .55));
    p.box(left, y - 26, w, 53, 26, '#643617');
    p.box(left + 2, y - 26, w - 4, 50, 25, '#155b50');
    const cameo = { x: left + 32, y: y - 5 - lift * 5 };
    portrait(p, codes.indexOf(o.id[0]), cameo.x, cameo.y, 64 + 5 * lift);
    p.glints?.(cameo.x, cameo.y, 36, age / .64);
    p.text(stars ? '升至 ' + stars + ' 星' : '订单送达', left + 125, y, 25, cream);
    const coin = left + 213, gear = left + 378;
    icon(p, 0, coin, y, 48);
    p.text('+' + numberText(g.orderGold(o) + view.gift), coin + 23, y, 26, '#ffe285', true, 'left', 116);
    if (o.amount) {
        p.art('harvest',60+o.material*4,gear,y,44);
        p.text(materials[o.material][0]+' ×'+o.amount, gear + 22, y, 22, cream, true, 'left', 84);
    }
    const face = ticketFace ?? cameo;
    if (stars && age > .3) {
        const pop = Math.sin(Math.PI * Math.min(1, (age - .3) / .5));
        const top = face.y - (face === cameo ? 31 : 38 + Math.min(24, view.boardInset * .16));
        for (let i = 0; i < stars; ++i) {
            const rise = i === stars - 1 ? pop : 0;
            const size = 30 + 10 * rise;
            const starY = Math.max(top - 8 * rise, 80 + size / 2 - view.boardInset);
            icon(p, 10, face.x + (i - (stars - 1) / 2) * 26, starY, size);
        }
    }
    deliveryEffect(p, g, view, face, { coin, gear, y }, view.boardInset);
}

function deliveryEffect(p: Paint, g: Game, view: DeliveryView, face: Point,
                        payout: { coin: number; gear: number; y: number }, offset: number) {
    if (!view.delivery) return;
    const { start, items } = view.delivery;
    const age = view.time - start;
    items.forEach(({ item, cell }, i) => {
        const t = Math.max(0, (age - 0.058 * i) / 0.43);
        if (t >= 1) return;
        const from = cy(cell) + view.boardInset - offset;
        const x = cx(cell) + (face.x - cx(cell)) * t;
        const y = from + (face.y - from) * t - 80 * Math.sin(Math.PI * t);
        goodsArt(p, item.product, item.level, x, y, 87 - 38 * t, Math.min(1, (1 - t) * 4));
    });
    // On a compact layout, show the building reward on the
    // reward itself, both on the board and in the milestone dialog.
    if (view.menuRow && view.order.amount) {
        p.glints?.(payout.gear, payout.y, 38, (age - .38) / .68);
    }
    const flyMaterial = !view.menuRow && !!view.order.amount;
    for (let i = 0; i < (flyMaterial ? 6 : 5); i++) {
        const t = (age - .38 - i * .055) / .5;
        if (t < 0 || t >= 1) continue;
        const gear = i === 5, dx = gear ? payout.gear : payout.coin;
        const to = gear ? g.canCollect ? 250 : 303 : coinX;
        // Rise clear of the reward label before curving towards the wallet.
        const across = t * t * (3 - 2 * t);
        p.art(gear?'harvest':'icons',gear?60+view.order.material*4:0, dx + (to - dx) * across + (gear ? 110 : -88) * Math.sin(Math.PI * across),
            payout.y + (headerY - offset - payout.y) * t * (.7 + .3 * t), 54 - t * 10,54 - t * 10, Math.min(1, (1 - t) * 6));
    }
}

export function drawReward(dialog: Dialog, g: Game, view: DeliveryView, reward: Game['lastProductionReward'],
                           arrivalMessage: string, offset: number) {
    const { p, hit } = dialog, o = view.order;
    const face = codes.indexOf(o.id[0]), final = g.done.length === g.orderList.length;
    const age = view.delivery ? view.time - view.delivery.start : 2;
    const extra = arrivalMessage ? 50 : 0;
    const y = frame(dialog, '订单完成', (reward ? 596 : 532) + extra);
    const lift = Math.sin(Math.PI * Math.min(1, age / .62));
    finish(p, 'sun', 283, y + 102, 184, 175, 84);
    portrait(p, face, 375, y + 195 - 8 * lift, 164 + 8 * lift);
    p.glints?.(375, y + 194, 98, age / .82);
    for (const side of [-1, 1]) {
        const x = 375 + side * (132 + lift * 13);
        p.text('✦', x, y + 174 - lift * 10, 41, '#eda425');
        p.text('✦', x + side * 26, y + 214, 23, '#efc16a');
    }
    if (view.gift) {
        const stars = g.stars(o.id[0]);
        const width = 46 * stars + 24;
        p.box(375 - width / 2, y + 231, width, 51, 25, '#853f1c');
        for (let i = 0; i < stars; ++i) {
            const pop = i === stars - 1 ? Math.sin(Math.PI * Math.min(1, Math.max(0, (age - .38) / .55))) : 0;
            icon(p, 10, 375 + (i - (stars - 1) / 2) * 46, y + 256 - pop * 9, 47 + pop * 22);
        }
    }
    const reply = o.id[0] === 'J' ? '「' + o.title + '」筹备完成！' : customerReply(o.id);
    p.text(reply, 375, y + 313, 26, ink, true, 'center', 552);
    drawPayout(p, o, g.orderGold(o) + view.gift, y + 380, true);
    if (reward) {
        const added = Math.round(reward.added * Math.min(1, Math.max(0, (age - .38) / .59)));
        const line = reward.added ? '全厂生产 +' + reward.seconds + ' 秒    入库 ' + added + ' 件'
            : '全厂生产 +' + reward.seconds + ' 秒    暂无新增入库';
        p.text(line, 375, y + 448, 24, green);
    }
    if (extra) p.text(arrivalMessage, 375, y + (reward ? 504 : 440), 23, green);
    button(p, hit, final ? '看看成果' : '继续', 188, y + (reward ? 491 : 427) + extra, 374, 68, dialog.close);
    deliveryEffect(p, g, view, { x: 375, y: y + 151 },
        { coin: o.amount ? 163 : 294, gear: 464, y: y + (view.menuRow ? 380 : 342) }, offset);
}
