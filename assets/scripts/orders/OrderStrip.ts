import { customerCodes } from '../Config';
import { fx, goodsArt, numberText, portrait } from '../Paint';
import type { OrderFood, Paint } from '../Paint';
import type { Order } from '../Game';
import { cx, cy } from '../board/BoardMotion';
import { checkMark, type BoardFeedback } from '../board/BoardFeedback';
import type { OrderPlan } from './OrderPlan';
import { action, finish, foodGrade, icon, ivory } from '../Ui';
import { headerY } from '../Viewport';

const leftEdge = 9, width = 750 - 2 * leftEdge, pitch = width / 3.5, bottom = 277;
const fullyVisible = (x: number) => x - 95 >= leftEdge && x + 95 <= leftEdge + width;
function stripLeft(count: number, offset: number) {
    const overflow = count * pitch - width;
    return leftEdge - (overflow > 0 ? Math.min(overflow, offset) : overflow / 2);
}
type Ticket = { x: number; y: number; w: number; h: number; order: Order; product?: number };

export function paperY(room: number) { return 156 - room * .47; }

// The ticket and the incoming trail must agree on the item's row and column.
function dishes(n: number, x: number, paperTop: number) {
    const columns = n <= 3 ? n : n <= 6 ? Math.ceil(n / 2) : 4;
    const rows = Math.ceil(n / columns);
    const stride = 178 / columns, line = (230 - paperTop - 5) / rows;
    const size = Math.min(96, stride - 3, line);
    // Narrow trios have room to separate the food from its labels vertically.
    // Keep a little headroom for the clip and the customer's pickup pulse.
    const lift = n === 3 ? Math.min(11, (line - size) / 3) : 0;
    return Array.from({ length: n }, (_, i) => {
        const row = Math.floor(i / columns), count = Math.min(columns, n - row * columns);
        const mid = paperTop + 5 + (row + .5) * line;
        return { x: x + (i % columns - (count - 1) / 2) * stride,
            y: mid - lift, size, badgeBottom: Math.min(n === 3 ? 224 : 225, mid + size / 2 + lift) };
    });
}

function receipt(p: Paint, x: number, y: number, ready: boolean) {
    const left = x - 95, h = 255 - y;
    p.box(left - 2, y + 5, 194, h + 2, 16, '#42160569');
    if (ready) {
        p.box(left - 5, y - 5, 200, h + 11, 19, '#096449');
        p.box(left - 4, y - 4, 198, h + 8, 18, '#84f7af');
    }
    if (p.shop) p.shop('ticket', left, y, 190, h);
    else p.box(left, y, 190, h, 15, ivory);
}

const payoutWidth = (reward: string) => 60 + 13 * reward.length;
const guestSize = (x: number) => Math.min(50, x * 1.6);
function waveX(face: number, left: number) {
    const gap = left + Math.round((face - left) / pitch) * pitch;
    return gap < leftEdge ? gap + pitch : Math.max(24, gap);
}

function payout(p: Paint, x: number, gold: number) {
    const reward = numberText(gold), w = payoutWidth(reward);
    const coinX = x - w / 2 + 12;
    p.art('stockPlate', 0, x, 247, w, 36);
    icon(p, 0, coinX, 247, 40);
    p.text(reward, x + 7, 247, 22, ivory, true, 'center', w - 46);
    return coinX;
}

function guestPose(x: number, top: number, paperTop: number, canTap: boolean) {
    // Leave ears above the receipt and tuck the base of the bust behind it.
    const face = canTap ? x - 47 : x;
    const size = Math.min(canTap ? 105 : 160, 102 + (86 - top) * .43);
    const faceY = Math.max(top - 6 + size / 2, paperTop + 10 - size / 2);
    return { face, faceY, size };
}

function ticket(p: Paint, plan: OrderPlan, x: number, top: number, paperTop: number,
                food: OrderFood, cheer: number, slots: ReturnType<typeof dishes>, hits: Ticket[]) {
    const { order, rows, state } = plan;
    const ready = state === '已齐货', room = 86 - top;
    const canTap = ready && fullyVisible(x);
    const pose = guestPose(x, top, paperTop, canTap);
    const { face, faceY, size } = pose;
    finish(p, 'shadow', face - size * .6, paperTop - 13, size * 1.2, 32, 16);
    const customer = customerCodes.indexOf(order.id[0]);
    portrait(p, customer, face, faceY - 4 * cheer, size + 5 * cheer);
    if (cheer > 0) icon(p, 10, face - size * .41, faceY - size * .15 - 9 * cheer, 41 * cheer);

    receipt(p, x, paperTop, ready);
    if (canTap) {
        const h = Math.min(64, 52 + room * .16), y = paperTop - h - 9;
        action(p, '交付', x + 3, y, 91, h, 'mint', 26);
        hits.push({ x, y: Math.max(top, y - 7), w: 98, h: h + 14, order });
    } else p.shop?.('clip', x - 84, paperTop - 17, 45, 26);

    rows.forEach((r, j) => {
        const { x: cx, y, size: w, badgeBottom } = slots[j];
        food(r.product, r.level, cx, y, w + (r.have ? 3 * cheer : 0), 1, p);
        const font = w < 60 ? 18 : 20, by = badgeBottom - font / 2;
        foodGrade(p, r, cx + w / 2, by, font);
        if (r.have === r.count) checkMark(p, cx - w / 2 + (rows.length === 3 ? 12 : 10), by, (w < 60 ? 11 : 13) + cheer);
        if (!r.have && fullyVisible(x)) {
            // Keep a full touch target on short screens even when the clip sits above the paper.
            const side = Math.min(178 / rows.length, 96), hitTop = Math.min(146, paperTop);
            hits.push({ x: cx - side / 2, y: hitTop, w: side, h: 230 - hitTop, order, product: r.product });
        }
    });

    const coinX = payout(p, x, order.gold);
    if (canTap) return { customer, x, coinX, slots, pose };
}

type PaidTicket = NonNullable<ReturnType<typeof ticket>>;
type Shipment = { cell: number; level: number }[][];
type Delivery = {
    paid: PaidTicket;
    goods: { cell: number; product: number; level: number; slot: number }[];
    age: number;
    last: boolean;
    guestX?: number;
};

const flight = .34, stagger = .035, coinFlight = .4, coinGap = .06;
const arrival = (sale: Delivery) => flight + (sale.goods.length - 1) * stagger;
const collected = (sale: Delivery) => arrival(sale) + coinFlight + 2 * coinGap;

// During play the food travels behind any new drag. The final shipment
// stays in the light while the settlement panel slides up below it.
function flyGoods(p: Paint, sale: Delivery, inset = 0) {
    sale.goods.forEach(({ cell, product, level, slot }, i) => {
        const t = Math.max(0, (sale.age - stagger * i) / flight);
        if (t >= 1) return;
        const { x, y } = sale.paid.slots[slot];
        const u = 1 - (1 - t) ** 2, arc = Math.sin(Math.PI * u);
        const px = cx(cell) * (1 - u) + x * u + (i % 2 ? -36 : 36) * arc;
        const py = y + (cy(cell) - 6 - y) * (1 - u) + inset;
        const size = 78 - 52 * t;
        p.art('effects', fx.glow, px, py, size * 1.6, size * 1.6, .55 * arc);
        goodsArt(p, product, level, px, py, size, Math.min(1, 6 * (1 - t)));
    });
}

function celebrate(p: Paint, sale: Delivery, inset: number) {
    sale.goods.forEach(({ slot }, i) => {
        const t = (sale.age - flight - i * stagger + .05) / .23;
        if (t <= 0 || t >= 1) return;
        const { x, y } = sale.paid.slots[slot];
        const pulse = Math.sin(t * Math.PI);
        p.art('effects', fx.glow, x, inset + y, 96, 96, .72 * pulse);
        p.art('effects', fx.star, x + 18, inset + y - 16 * t, 34 * pulse);
    });
    const t = (sale.age - arrival(sale) + .08) / .43;
    if (t >= 1 || sale.guestX === undefined) return;
    const { paid, last, guestX: x } = sale, jump = Math.sin(t * Math.PI);
    const { pose } = paid;
    if (t <= 0) {
        if (last) portrait(p, paid.customer, x, inset + pose.faceY, pose.size);
        return;
    }
    // Only a half-gap is visible beside a ticket flush with the left edge.
    const size = last ? pose.size * (1 - .06 * Math.sin(2 * Math.PI * t))
        : guestSize(x) * (.93 + .09 * jump);
    const y = last ? Math.max(headerY + 31 + size / 2,
        inset + pose.faceY - 8 * jump + 4 * Math.sin(2 * Math.PI * t)) : inset + 274 - 5 * jump;
    const alpha = Math.min(1, last ? 1 : 6 * t, 4 * (1 - t));
    p.art('effects', fx.glow, x, y, size * 1.6, size * 1.6, .85 * jump);
    portrait(p, paid.customer, x, y, size, alpha);
    for (const side of [-1, 1]) p.art('effects', fx.star, x + side * size * .47, y - side * 16, 32 * jump);
}

export class OrderStrip {
    private offset = 0;
    private destination = 0;
    private top = 86;
    private max = 0;
    private payable = new Map<string, PaidTicket>();
    private deliveries: Delivery[] = [];
    private count = 0;

    // Let the final shipment clear the board as the receipt comes up beneath it.
    // A restored settlement has no pending sale and opens at its resting position.
    get settlementProgress() {
        const sale = this.deliveries[this.deliveries.length - 1];
        if (!sale?.last) return 1;
        const t = Math.min(1, sale.age / arrival(sale));
        return t * t * (3 - 2 * t);
    }

    private layout(count: number) {
        this.max = Math.max(0, count * pitch - width);
        this.offset = Math.min(this.max, this.offset);
        this.destination = Math.min(this.max, this.destination);
    }
    private clamp(value: number) { return Math.max(0, Math.min(this.max, value)); }

    start(y: number) {
        if (y < this.top || y >= bottom) return;
        this.destination = this.offset;
        return this.offset;
    }
    drag(offset: number) {
        this.offset = this.destination = this.clamp(offset);
    }
    snap() {
        if (!this.max) return;
        // The final stop is a half step beyond the last whole card.
        this.destination = this.offset >= this.max - pitch / 4
            ? this.max : this.clamp(Math.round(this.offset / pitch) * pitch);
    }
    tick(dt: number) {
        const animating = this.deliveries.length > 0;
        for (let i = this.deliveries.length - 1; i >= 0; i--) {
            const sale = this.deliveries[i];
            sale.age += dt;
            if (sale.age >= collected(sale) + .16) this.deliveries.splice(i, 1);
        }
        const dx = this.destination - this.offset;
        if (!dx) return animating;
        this.offset = Math.abs(dx) < .6 ? this.destination : this.offset + dx * Math.min(1, dt * 24);
        return true;
    }
    reveal(index: number, count: number) {
        this.layout(count);
        if (index < 0 || !this.max) return;
        const l = index * pitch, r = l + pitch;
        if (l < this.offset) this.drag(l);
        else if (r > this.offset + width) this.drag(Math.ceil((r - width) / pitch) * pitch);
        this.snap();
    }
    delivered(order: Order, shipment: Shipment) {
        const paid = this.payable.get(order.id);
        if (!paid) return;
        this.payable.delete(order.id);
        const goods = shipment.flatMap((row, i) => row.map(({ cell, level }) => ({
            cell, level, product: order.needs[i].product, slot: i,
        })));
        if (!goods.length) return;
        // Wave from the gap between the next tickets' payout plates. The final
        // guest stays at the original receipt while the settlement slides in.
        const last = this.count === 1, left = stripLeft(this.count - 1, this.offset);
        const { face } = paid.pose;
        const guestX = last ? face : waveX(face, left);
        if (last) for (const sale of this.deliveries) sale.guestX = undefined;
        this.deliveries.push({ paid, goods, last, age: 0, guestX });
    }
    clearDelivery() {
        this.deliveries.length = 0;
        this.payable.clear();
    }
    private coins(p: Paint, sale: Delivery, inset: number, behind: boolean, balanceX: number) {
        for (let i = 0; i < 3; i++) {
            const t = (sale.age - arrival(sale) - coinGap * i) / coinFlight;
            if (t < 0 || t >= 1) continue;
            const arc = Math.sin(Math.PI * t), u = t * t * (3 - 2 * t);
            const x = balanceX + (sale.paid.coinX - balanceX) * (1 - t) ** 2 - (2 - i) * 9 * arc;
            // With the settlement open the payout plate is gone. Launch from
            // the arrival flash instead, above the title even on tall phones.
            const startY = sale.last ? sale.paid.slots[0].y + 26 : 247;
            const y = (startY + inset) * (1 - u) + headerY * u;
            // Pass behind live portraits and buttons, then emerge on the HUD.
            const under = this.count > 0 && y < inset + paperY(86 - this.top) + 17 && y > headerY + 18;
            if (under !== behind) continue;
            const py = behind ? y - inset : y, size = 30 + 7 * arc;
            p.art('effects', fx.glow, x, py, 56, 56, .48 * arc);
            p.art('icons', 0, x, py, size * (.6 + .4 * Math.cos(2 * Math.PI * t) ** 2), size);
        }
    }
    drawDelivery(p: Paint, boardInset: number, balanceX = 38) {
        for (const sale of this.deliveries) {
            if (sale.last) flyGoods(p, sale, boardInset);
            celebrate(p, sale, boardInset);
            this.coins(p, sale, boardInset, false, balanceX);
            const t = (sale.age - collected(sale) + .1) / .26;
            if (t > 0 && t < 1) {
                const pulse = Math.sin(Math.PI * t);
                p.art('effects', fx.glow, balanceX, headerY, 86, 86, .68 * pulse);
                p.art('effects', fx.star, balanceX + 18, headerY - 13, 43 * pulse);
            }
        }
    }
    draw(p: Paint, plans: OrderPlan[], now: number,
         feedback: BoardFeedback, food: OrderFood, room: number, boardInset = 0, balanceX = 38) {
        this.layout(plans.length);
        this.count = plans.length;
        this.payable.clear();
        const top = 86 - room, paperTop = paperY(room);
        // Preserve the paid column across scrolls, but follow the paper on resize.
        if (top !== this.top) {
            this.top = top;
            for (const { paid } of this.deliveries) {
                paid.slots = dishes(paid.slots.length, paid.x, paperTop);
                paid.pose = guestPose(paid.x, top, paperTop, true);
            }
        }
        for (const sale of this.deliveries) this.coins(p, sale, boardInset, true, balanceX);
        const first = stripLeft(plans.length, this.offset);
        const hits: Ticket[] = [];
        const visible = plans.filter((_, index) => {
            const center = first + (index + .5) * pitch;
            return fullyVisible(center);
        }).map(plan => plan.order.id);
        const cards = plans.flatMap((plan, i) => {
            const left = first + i * pitch;
            if (left >= leftEdge + width || left + pitch <= leftEdge) return [];
            const x = left + pitch / 2, slots = dishes(plan.rows.length, x, paperTop);
            const cheer = feedback.react(p, plan, now, slots, visible);
            return [{ plan, x, slots, cheer }];
        });
        // Choose a free gap until the wave begins. If a scroll or another sale
        // closes it mid-wave, retire just that portrait without moving the payment.
        for (let i = this.deliveries.length - 1; i >= 0; --i) {
            const sale = this.deliveries[i];
            if (sale.last || sale.guestX === undefined) continue;
            if (sale.age < arrival(sale) - .08) sale.guestX = waveX(sale.paid.pose.face, first);
            const guest = sale.guestX;
            const covered = cards.some(({ plan, x }) =>
                Math.abs(x - guest) < guestSize(guest) * .51 + payoutWidth(numberText(plan.order.gold)) / 2);
            if (covered || this.deliveries.some((s, j) =>
                j > i && s.guestX !== undefined && Math.abs(s.guestX - guest) < 70)) sale.guestX = undefined;
        }
        const paint = (canvas: Paint) => {
            for (const { plan, x, slots, cheer } of cards) {
                const paid = ticket(canvas, plan, x, top, paperTop, food, cheer, slots, hits);
                if (paid) this.payable.set(plan.order.id, paid);
            }
        };
        if (this.max) {
            p.clip(leftEdge, top - 9, width, bottom - top + 4, paint);
            const track = 288, x = leftEdge + (width - track) / 2;
            const thumb = track * width / (this.max + width);
            p.box(x, 267, track, 7, 3, '#643413');
            p.box(x + (track - thumb) * this.offset / this.max, 267, thumb, 7, 3, '#fff6c0');
        } else paint(p);
        for (const sale of this.deliveries) if (!sale.last) flyGoods(p, sale);
        return hits;
    }
}
