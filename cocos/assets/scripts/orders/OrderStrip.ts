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

function receipt(p: Paint, x: number, y: number, ready: boolean, phase: number) {
    const left = x - trayWidth / 2, h = trayHeight;
    if (p.image) {
        finish(p, 'shadow', left - 4, y + h - 11, trayWidth + 8, 18, 9);
        p.image(ready ? 'orderReady' : 'orderSlip', x, y + h / 2, trayWidth, h);
        if (ready) {
            const pulse = Math.max(0, Math.sin(phase * 3.5));
            p.image('uiSpark', left + 12, y + 8, 17 + 7 * pulse, 17 + 7 * pulse, .65 + .35 * pulse, .32 * pulse);
        }
        return;
    }
    p.box(left - 2, y + 2, trayWidth + 4, h + 2, 11, '#42160569');
    if (ready) {
        p.box(left - 4, y - 4, trayWidth + 8, h + 8, 14, '#096449');
        p.box(left - 3, y - 3, trayWidth + 6, h + 6, 13, '#84f7af');
    }
    if (p.shop) p.shop('ticket', left, y, trayWidth, h);
    else p.box(left, y, trayWidth, h, 11, ivory);
}

// Once the rush thins out, the shopkeeper can set the cocoa and the
// service bell back on the counter. Leave the centre for the order slips.
function counter(p: Paint, count: number, y: number, now: number, age: number, ring: number) {
    if (!p.image || count < 1 || count > 2) return;
    const t = Math.min(1, Math.max(0, (age - .13) / .31));
    if (!t) return;
    const alone = count === 1, edge = (1 - t) ** 3 * 162;
    const left = (alone ? 74 : 78) - edge;
    const right = 750 - left;
    const base = y + 46;
    finish(p, 'shadow', left - 32, base - 7, 64, 14, 7);
    p.image('shopJar', left, base - 37, 68, 74);
    const x = right - (alone ? 44 : 0);
    if (alone) {
        const phase = (now * .75) % 1;
        p.image('villageSteam', right - 5 + 7 * Math.sin(phase * 4), base - 63 - 21 * phase,
            21 + 17 * phase, 19 + 15 * phase, .65 * Math.sin(Math.PI * phase), phase * .32);
        finish(p, 'shadow', right - 41, base - 6, 78, 14, 7);
        p.image('shopCocoa', right, base - 36, 79, 75);
        finish(p, 'shadow', left + 6, base + 4, 77, 13, 6);
        p.image('shopBasket', left + 44, base - 21, 77, 70);
    }
    const pulse = Math.min(1, Math.max(0, ring));
    const swing = Math.sin(now * 35) * pulse * .14;
    const by = base + (alone ? 10 : 2);
    finish(p, 'shadow', x - 28, by - 5, 56, 12, 6);
    p.image('shopBell', x + swing * 21, by - 28, 60, 56, 1, swing);
    if (pulse > .1) p.image('uiSpark', x - 20, by - 44 - 8 * pulse, 23 * pulse, 23 * pulse, pulse, -.3);
}

const guestSize = 24;
function waveX(face: number, left: number) {
    const gap = left + Math.round((face - left) / pitch) * pitch;
    if (gap < guestSize) return gap + pitch;
    if (gap > 750 - guestSize) return gap - pitch;
    return gap;
}

function payout(p: Paint, right: number, bottom: number, gold: number, scale: number) {
    const reward = numberText(gold), w = Math.min(70, 31 + 10 * reward.length), h = 25 + 4 * scale;
    const x = right - w / 2, coinX = right - w + 9, coinY = bottom - h / 2;
    p.art('stockPlate', 0, x, coinY, w, h);
    icon(p, 0, coinX, coinY, h);
    p.text(reward, x + 7, coinY, 18, ivory, true, 'center', w - 28);
    return { coinX, coinY };
}

function guestPose(x: number, top: number, paperTop: number) {
    // Centre the portrait on the tray and tuck only its base behind the paper.
    const room = 86 - top, scale = Math.min(1, room / 60), size = 72 + scale * 52;
    const faceY = Math.max(top - 7 + size / 2, paperTop - size * .38 - Math.max(0, Math.min(13, room - 60)));
    return { face: x, faceY, size, scale };
}

function ticket(p: Paint, plan: OrderPlan, x: number, top: number, paperTop: number,
                food: OrderFood, cheer: number, now: number, slots: ReturnType<typeof dishes>, hits: Ticket[],
                age: number, delay: number) {
    const { order, rows, state } = plan;
    const ready = state === '已齐货';
    const canTap = ready && fullyVisible(x);
    const pose = guestPose(x, top, paperTop);
    const { face, faceY, size, scale } = pose;
    finish(p, 'shadow', face - size * .6, paperTop - 9, size * 1.2, 22, 11);
    const customer = customerCodes.indexOf(order.id[0]);
    const phase = now + customer * .71;
    const breathe = ready ? (1 - Math.cos(phase * 3)) * 1.05 : (1 - Math.cos(phase * 2)) * .55;
    const wink = (now + customer * 1.87) % (4.92 + (customer % 5) * .25);
    const blink = wink > 2.60 && wink < 2.74;
    const expression = cheer > .45 ? 'cheer' : blink || cheer > .12 ? 'blink' : undefined;
    // Keep the payment plaque, product columns and click targets fixed.
    // A guest peeks over the edge, then the food settles onto the tray.
    const u = Math.min(1, Math.max(0, (age - delay) / .35));
    const spring = Math.sin(u * Math.PI);
    const rise = (.17 * (1 - u) ** 3 - .047 * spring) * size;
    portrait(p, customer, face, faceY + breathe - 2 * cheer + rise, size + 3 * cheer,
        .72 + .28 * Math.min(1, 3 * u), expression);
    if (cheer > 0) {
        const hx = face - size * .51, hy = faceY - size * .18 - 7 * cheer;
        if (p.image) p.image('uiHeart', hx, hy, 30 * cheer, 28 * cheer, 1, -.21);
        else icon(p, 4, hx, hy, 29 * cheer);
    }

    receipt(p, x, paperTop, ready, phase);
    if (canTap) {
        const left = x - trayWidth / 2, h = 37 + 6 * scale, y = paperTop - h - 3;
        action(p, '交付', left - 2, y, 71, h, 'mint', 22);
        // Use the available space below the header. Leave the full-height
        // product columns and the neighbouring order free for separate taps.
        const hitTop = Math.max(top, y - 20);
        hits.push({ x: left - 6, y: hitTop, w: 92, h: paperTop - 1 - hitTop, order });
    }

    rows.forEach((r, j) => {
        const { x: cx, y } = slots[j];
        const a = Math.max(0, Math.min(1, (age - delay * .5 - .02 - .018 * j) / .18));
        const arc = Math.sin(Math.PI * a), lift = 4 * arc;
        const size = Math.min(stride - 1, dishSize * (.84 + .16 * a + .14 * arc) + (r.have ? 3 * cheer : 0));
        food(r.product, r.level, cx, y - lift, size, 1, p);
        if (r.have === r.count) checkMark(p, cx - dishSize / 2 + 9, y + dishSize / 2 - 7 - lift, 10 + cheer);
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
    portrait(p, paid.customer, x, y, size, alpha, t < .15 ? 'blink' : 'cheer');
    if (p.image && jump > 0) {
        const w = (last ? 35 : 23) * jump;
        p.image('uiHeart', x + size * .43, y - size * .28 - 24 * t, w, w, alpha, .25 - .4 * t);
    }
    for (const side of [-1, 1]) p.art('effects', fx.star, x + side * size * .47, y - side * 16, 32 * jump);
}

export type Prize = { kind: 'gold' | 'genes' | 'blueprint' | 'storage'; y: number };
type Flight = Prize & { x: number; end: number };

// The day has already changed. These sprites only connect the receipt
// rows to the corresponding counters, building and board tile.
function collect(p: Paint, { kind, y: start, x: destX, end }: Flight, age: number) {
    const cash = kind === 'gold', count = cash ? 4 : 1;
    const delay = cash ? 0 : kind === 'genes' ? .045 : kind === 'blueprint' ? .08 : .115;
    const duration = cash ? .46 : .52;
    for (let i = 0; i < count; ++i) {
        const u = (age - delay - i * .045) / duration;
        if (u < 0 || u >= 1) continue;
        const t = u * u * (3 - 2 * u), arc = Math.sin(Math.PI * u);
        const bend = cash ? -85 + i * 26 : kind === 'genes' ? -68 : kind === 'storage' ? 77 : 54;
        const x = 463 + (destX - 463) * t + bend * arc;
        const y = start + (end - start) * t - (cash ? 38 : 79) * arc;
        const size = (cash ? 38 : 43) + (cash ? 9 : 16) * arc;
        p.art('effects', fx.glow, x, y, size * 1.85, size * 1.85, arc * .61);
        if (cash) p.art('icons', 0, x, y, size * (.54 + .46 * Math.cos(Math.PI * u * 2) ** 2), size);
        else if (kind === 'genes') p.art('navigation', 1, x, y, size, size);
        else p.image?.(kind === 'storage' ? 'uiChest' : 'uiBlueprint', x, y, size, size, 1, .3 * Math.sin(2 * Math.PI * u));
    }
    const reached = (age - delay - duration - (count - 1) * .045 + .055) / .21;
    if (reached <= 0 || reached >= 1) return;
    const flash = Math.sin(Math.PI * reached);
    p.art('effects', fx.glow, destX, end, 101, 101, .69 * flash);
    p.art('effects', fx.star, destX + 21, end - 17, 41 * flash);
    p.art('effects', fx.star, destX - 23, end + 9, 22 * flash);
}

export class OrderStrip {
    private prizes: Flight[] = [];
    private claimed = 0;
    private welcomeAge = Infinity;
    welcome() {
        this.welcomeAge = 0;
    }

    claim(rows: Prize[], dy: number, target: (kind: Prize['kind']) => { x: number; y: number } | undefined) {
        this.welcome();
        this.claimed = 0;
        for (const row of rows) {
            const to = target(row.kind);
            if (to) this.prizes.push({ kind: row.kind, y: row.y + dy, x: to.x, end: to.y });
        }
    }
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

    get celebrationAge() {
        const sale = this.deliveries[this.deliveries.length - 1];
        return sale?.last ? sale.age - arrival(sale) : -1;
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
        const animating = this.welcomeAge < .64 || !!(this.deliveries.length || this.prizes.length);
        if (this.welcomeAge < .64) this.welcomeAge += dt;
        if (this.prizes.length) {
            this.claimed += dt;
            if (this.claimed >= .8) this.prizes.length = 0;
        }
        for (let i = this.deliveries.length - 1; i >= 0; i--) {
            const sale = this.deliveries[i];
            sale.age += dt;
            // The last pair of guests finish cheering after the coin flash.
            const until = sale.last ? arrival(sale) + 1 : collected(sale) + .16;
            if (sale.age >= until) this.deliveries.splice(i, 1);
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
        this.prizes.length = 0;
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
        for (const prize of this.prizes) collect(p, prize, this.claimed);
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
            return [{ plan, x, slots, cheer, delay: Math.min(3, i) * .072 }];
        });
        const latest = this.deliveries[this.deliveries.length - 1];
        if (plans.length <= 2) counter(p, plans.length, paperTop, now, latest?.age ?? Infinity,
            Math.max(0, ...cards.map(card => card.cheer)));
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
            for (const { plan, x, slots, cheer, delay } of cards) {
                const paid = ticket(canvas, plan, x, top, paperTop, food, cheer, now, slots, hits, this.welcomeAge, delay);
                if (paid) this.payable.set(plan.order.id, paid);
            }
        };
        if (this.max) {
            const bottom = stripBottom(room);
            p.clip(leftEdge, top - 9, width, bottom - top + 4, paint);
            const track = 206, x = leftEdge + (width - track) / 2;
            const thumb = track * width / (this.max + width);
            const left = x + (track - thumb) * this.offset / this.max;
            if (p.image) {
                p.image('meterTrack', x+track/2, bottom-4, track+3, 9, 1, 0, false, [14,0,5]);
                p.image('meterGold', left+thumb/2, bottom-4, thumb, 5, 1, 0, false, [14,0,4]);
            } else {
                p.box(x, bottom - 7, track, 5, 2.5, '#643413');
                p.box(left, bottom - 7, thumb, 5, 2.5, '#fff6c0');
            }
        } else paint(p);
        for (const sale of this.deliveries) if (!sale.last) flyGoods(p, sale);
        return hits;
    }
}
