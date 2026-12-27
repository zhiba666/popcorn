import { customerCodes } from '../Config';
import { boardGoodsSize, fx, goodsArt, numberText, portrait } from '../Paint';
import type { OrderFood, Paint } from '../Paint';
import type { Order } from '../Game';
import { cx, cy } from '../board/BoardMotion';
import { checkMark, type BoardFeedback } from '../board/BoardFeedback';
import type { OrderPlan } from './OrderPlan';
import { action, finish, icon, ivory } from '../Ui';
import { headerY } from '../Viewport';

// The extra half ticket hints at scrolling. With fewer orders the whole group is centred.
const leftEdge = 9, width = 750 - 2 * leftEdge, pitch = width / 3.5;
const trayWidth = 196, trayHeight = 69, stride = 62, dishSize = 56;
const fullyVisible = (x: number, w = trayWidth) => x - w / 2 >= leftEdge - .01 && x + w / 2 <= leftEdge + width + .01;
function stripLeft(count: number, offset: number) {
    const overflow = count * pitch - width;
    return leftEdge - (overflow > 0 ? Math.min(overflow, offset) : overflow / 2);
}
type Ticket = { x: number; y: number; w: number; h: number; order: Order; product?: number };

// Keep the tray dimensions fixed. Share extra height between portraits and the status bar.
export function paperY(room: number) { return 137 - Math.round(room * .32); }
export function stripBottom(room: number) { return paperY(room) + trayHeight + 13; }

// Each ticket reserves three square positions. Shorter rows move together as a group.
function dishes(n: number, x: number, paperTop: number) {
    const y = paperTop + Math.floor(trayHeight / 2);
    return Array.from({ length: n }, (_, i) => ({
        x: x + (i - (n - 1) / 2) * stride, y,
    }));
}

function receipt(p: Paint, x: number, y: number, ready: boolean) {
    const left = x - trayWidth / 2, h = trayHeight;
    p.box(left - 2, y + 2, trayWidth + 4, h + 2, 11, '#42160569');
    if (ready) {
        p.box(left - 4, y - 4, trayWidth + 8, h + 8, 14, '#096449');
        p.box(left - 3, y - 3, trayWidth + 6, h + 6, 13, '#84f7af');
    }
    if (p.shop) p.shop('ticket', left, y, trayWidth, h);
    else p.box(left, y, trayWidth, h, 11, ivory);
}

const guestSize = 24;
function waveX(face: number, left: number) {
    const gap = left + Math.round((face - left) / pitch) * pitch;
    if (gap < guestSize) return gap + pitch;
    if (gap > 750 - guestSize) return gap - pitch;
    return gap;
}

function payout(p: Paint, right: number, bottom: number, gold: number, scale: number) {
    const reward = numberText(gold), w = Math.min(72, 37 + 9 * reward.length), h = 26 + 4 * scale;
    const x = right - w / 2, coinX = right - w + 9, coinY = bottom - h / 2;
    p.art('stockPlate', 0, x, coinY, w, h);
    icon(p, 0, coinX, coinY, h);
    p.text(reward, x + 7, coinY, 18, ivory, true, 'center', w - 28);
    return { coinX, coinY };
}

function guestPose(x: number, top: number, paperTop: number) {
    // Centre the portrait on the tray and tuck only its base behind the paper.
    const room = 86 - top, scale = Math.min(1, room / 60), size = 72 + scale * 52;
    const faceY = Math.max(top - 3 + size / 2, paperTop - size * .3 - Math.max(0, Math.min(20, room - 60)));
    return { face: x, faceY, size, scale };
}

function ticket(p: Paint, plan: OrderPlan, x: number, top: number, paperTop: number,
                food: OrderFood, cheer: number, slots: ReturnType<typeof dishes>, hits: Ticket[]) {
    const { order, rows, state } = plan;
    const ready = state === '已齐货';
    const canTap = ready && fullyVisible(x);
    const pose = guestPose(x, top, paperTop);
    const { face, faceY, size, scale } = pose;
    finish(p, 'shadow', face - size * .6, paperTop - 9, size * 1.2, 22, 11);
    const customer = customerCodes.indexOf(order.id[0]);
    portrait(p, customer, face, faceY - 3 * cheer, size + 4 * cheer);
    if (cheer > 0) icon(p, 4, face - size * .41, faceY - size * .15 - 7 * cheer, 29 * cheer);

    receipt(p, x, paperTop, ready);
    if (canTap) {
        const left = x - trayWidth / 2, h = 28 + 5 * scale, y = paperTop - h - 3;
        action(p, '交付', left, y, 67, h, 'mint', 19);
        // Leave the full-height product columns free for catalogue taps.
        hits.push({ x: left - 6, y: y - 15, w: 80, h: h + 17, order });
    }

    rows.forEach((r, j) => {
        const { x: cx, y } = slots[j];
        food(r.product, r.level, cx, y, dishSize + (r.have ? 3 * cheer : 0), 1, p);
        if (r.have === r.count) checkMark(p, cx - dishSize / 2 + 9, y + dishSize / 2 - 7, 10 + cheer);
        // A complete product can still open its chain during a scroll.
        if (fullyVisible(cx, stride)) hits.push({ x: cx - stride / 2, y: paperTop, w: stride, h: trayHeight,
            order, product: r.product });
    });

    const { coinX, coinY } = payout(p, x + trayWidth / 2, paperTop, order.gold, scale);
    if (canTap) return { customer, x, coinX, coinY, slots, pose };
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
        const py = y + (cy(cell) - y) * (1 - u) + inset;
        const size = boardGoodsSize(level) * (1 - t) + 19 * t;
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
        p.art('effects', fx.glow, x, inset + y, 69, 69, .72 * pulse);
        p.art('effects', fx.star, x + 13, inset + y - 11 * t, 24 * pulse);
    });
    const t = (sale.age - arrival(sale) + .08) / .43;
    if (t >= 1 || sale.guestX === undefined) return;
    const { paid, last, guestX: x } = sale, jump = Math.sin(t * Math.PI);
    const { pose } = paid;
    if (t <= 0) {
        if (last) portrait(p, paid.customer, x, inset + pose.faceY, pose.size);
        return;
    }
    const size = last ? pose.size * (1 - .06 * Math.sin(2 * Math.PI * t))
        : guestSize * (.93 + .09 * jump);
    const y = last ? Math.max(headerY + 31 + size / 2,
        inset + pose.faceY - 8 * jump + 4 * Math.sin(2 * Math.PI * t)) : inset + paid.slots[0].y + 24 - 4 * jump;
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
        if (y < this.top || y >= stripBottom(86 - this.top)) return;
        this.destination = this.offset;
        return this.offset;
    }
    drag(offset: number) {
        this.offset = this.destination = this.clamp(offset);
    }
    snap() {
        if (!this.max) return;
        // The last stop follows the preceding full-card stop by half a ticket.
        this.destination = this.offset >= this.max - pitch / 4
            ? this.max : Math.round(this.offset / pitch) * pitch;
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
        // Wave from the gap between the next trays. The final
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
            const startY = sale.last ? sale.paid.slots[0].y + 22 : sale.paid.coinY;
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
            for (const sale of this.deliveries) {
                const { paid } = sale;
                paid.slots = dishes(paid.slots.length, paid.x, paperTop);
                paid.pose = guestPose(paid.x, top, paperTop);
                if (sale.last) sale.guestX = paid.pose.face;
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
            if (left >= leftEdge + width - .01 || left + pitch <= leftEdge + .01) return [];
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
            const covered = cards.some(({ slots }) => slots.some(slot =>
                Math.abs(slot.x - guest) < (guestSize + dishSize) / 2 + 2));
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
            const bottom = stripBottom(room);
            p.clip(leftEdge, top - 9, width, bottom - top + 4, paint);
            const track = 206, x = leftEdge + (width - track) / 2;
            const thumb = track * width / (this.max + width);
            p.box(x, bottom - 7, track, 5, 2.5, '#643413');
            p.box(x + (track - thumb) * this.offset / this.max, bottom - 7, thumb, 5, 2.5, '#fff6c0');
        } else paint(p);
        for (const sale of this.deliveries) if (!sale.last) flyGoods(p, sale);
        return hits;
    }
}
