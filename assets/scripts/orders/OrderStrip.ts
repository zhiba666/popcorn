import { customerCodes } from '../Config';
import { portrait } from '../Paint';
import type { OrderFood, Paint } from '../Paint';
import type { Order } from '../Game';
import { checkMark, type BoardFeedback } from '../board/BoardFeedback';
import type { OrderPlan } from './OrderPlan';
import { action, cocoa, finish, ivory, leaf } from '../Ui';

const leftEdge = 9, width = 750 - 2 * leftEdge, pitch = width / 3, bottom = 277;
type Ticket = { x: number; y: number; w: number; h: number; order: Order; serve?: boolean };

function ticket(p: Paint, plan: OrderPlan, x: number, top: number, food: OrderFood, cheer: number,
                dish: { first: number; gap: number; y: number }, hits: Ticket[]) {
    const { order, rows, state, space } = plan;
    const ready = state === '已齐货', n = rows.length;
    const room = 86 - top, nameY = top + 47 + room * .39;
    const hasLabel = ready || !space || state === '缺少原料';
    const face = hasLabel ? x - 42 : x;
    const left = x - 95;
    if (!p.shop) {
        const paperTop = top + 36 + room * .22;
        if (ready) p.box(left - 5, paperTop - 6, 200, 271 - paperTop, 29, '#188261');
        finish(p, 'ledger', left, paperTop, 190, 256 - paperTop, 23);
    }
    const size = 91 + Math.min(hasLabel ? 27 : 54, room * .52);
    const faceY = nameY - 6 * cheer + (p.shop ? room * .08 - 3 : 0);
    finish(p, 'shadow', face - 58, nameY + size * .31, 116, 28, 14);
    portrait(p, customerCodes.indexOf(order.id[0]), face, faceY, size + 7 * cheer);
    if (cheer > 0) p.art('icons', 10, face - 38, nameY - 15 - 12 * cheer, 39 * cheer);

    // The ticket covers the visitor's paws, keeping the three dishes unobstructed.
    if (p.shop) {
        const y = 161 - room * .34;
        if (ready) p.box(left - 4, y - 4, 198, 268 - y, 17, '#52db9c');
        p.shop('ticket', left, y, 190, 261 - y);
        if (ready) checkMark(p, left + 22, y + 9, 18);
        if (!hasLabel) p.shop('clip', left + 15, y - 12, 42, 23);
    }
    if (ready) {
        const h = Math.round(57 + room * .14), y = Math.round(nameY - 19 + room * .04);
        action(p, '交付', x, y, 91, h, 'mint', 27 + room * .024);
        hits.push({ x, y: y - 10, w: 98, h: h + 20, order, serve: true });
    } else if (hasLabel) {
        const label = !space ? '腾格' : '待补';
        const y = p.shop ? 127 - room * .34 : nameY + 16;
        p.box(x + 7, y - 23, 81, 46, 18, '#ffdc84');
        p.box(x + 9, y - 21, 77, 41, 16, '#844430');
        p.text(label, x + 47, y, 24, ivory);
    }
    rows.forEach((r, j) => {
        const cx = dish.first + dish.gap * j, cy = dish.y;
        const enough = r.have === r.count;
        const w = n === 3 ? 56 : (n === 2 ? 69 : 74) + Math.min(room / 5, 16);
        food(r.product, r.level, cx, cy, w + (r.have ? 4 * cheer : 0), 1, p);
        if (r.count > 1) {
            if (n === 1) p.text(r.have + ' / ' + r.count, x + 40, cy, 24, leaf);
            else {
                p.box(cx - 39, cy - 37, 50, 29, 14, cocoa);
                p.text(r.have + '/' + r.count, cx - 14, cy - 22, 21, ivory);
            }
        }
        if (enough && !ready) checkMark(p, cx - 14, cy + 19, n === 3 ? 10 : 12);
    });
    return { x: face, y: faceY };
}

// Positions are stable in customer order.
export class OrderStrip {
    private offset = 0;
    private destination = 0;
    private top = 86;
    private max = 0;
    private lastCustomer = '';
    deliveryFace?: { x: number; y: number };
    private reactionTime = 0;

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
    visible(order: Order, plans: OrderPlan[]) {
        const i = plans.findIndex(plan => plan.order.id === order.id);
        return i >= 0 && i * pitch >= this.offset && (i + 1) * pitch <= this.offset + width;
    }
    snap() {
        if (!this.max) return;
        this.destination = this.clamp(Math.round(this.offset / pitch) * pitch);
    }
    tick(dt: number) {
        const animating = this.reactionTime > 0;
        if (animating) this.reactionTime = Math.max(0, this.reactionTime - dt);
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
        else if (r > this.offset + width) this.drag(r - width);
        this.snap();
    }
    delivered(code: string) {
        this.lastCustomer = code;
        this.reactionTime = .42;
    }
    draw(p: Paint, plans: OrderPlan[], now: number,
         feedback: BoardFeedback, food: OrderFood, room: number) {
        this.deliveryFace = undefined;
        this.layout(plans.length);
        const top = this.top = 86 - room;
        const bump = Math.sin(Math.PI * this.reactionTime / .42);
        const first = leftEdge + (this.max ? -this.offset : (width - plans.length * pitch) / 2);
        const hits: Ticket[] = [];
        const visible = plans.filter((_, index) => {
            const center = first + (index + .5) * pitch;
            return center >= leftEdge && center < leftEdge + width;
        }).map(plan => plan.order.id);
        const cards = plans.flatMap((plan, i) => {
            const left = first + i * pitch;
            if (left >= leftEdge + width || left + pitch <= leftEdge) return [];
            const x = left + pitch / 2, n = plan.rows.length, gap = n === 3 ? 58 : 89;
            const dish = { first: n === 1 && plan.rows[0].count > 1 ? x - 36 : x - (n - 1) * gap / 2,
                gap, y: 215 - room * .12 };
            const cheer = feedback.react(p, plan, now, dish.first, dish.gap, dish.y, visible);
            const l = Math.max(leftEdge, left);
            hits.push({ x: l, y: top, w: Math.min(leftEdge + width, left + pitch) - l,
                h: bottom - top, order: plan.order });
            return [{ plan, x, dish, cheer: Math.max(cheer, plan.order.id[0] === this.lastCustomer ? bump : 0) }];
        });
        const paint = (canvas: Paint) => {
            for (const { plan, x, dish, cheer } of cards) {
                const face = ticket(canvas, plan, x, top, food, cheer, dish, hits);
                if (plan.order.id[0] === this.lastCustomer && face.x > leftEdge + 48 && face.x < leftEdge + width - 48)
                    this.deliveryFace = face;
            }
        };
        if (this.max) {
            p.clip(leftEdge, top - 9, width, bottom - top + 4, paint);
            const track = 288, x = leftEdge + (width - track) / 2;
            const thumb = track * width / (this.max + width);
            p.box(x, 267, track, 7, 3, '#643413');
            p.box(x + (track - thumb) * this.offset / this.max, 267, thumb, 7, 3, '#fff6c0');
        } else paint(p);
        return hits.filter(h => !h.serve || (h.x >= leftEdge && h.x + h.w <= leftEdge + width));
    }
}
