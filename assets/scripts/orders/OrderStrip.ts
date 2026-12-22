import { customerCodes } from '../Config';
import { numberText, portrait } from '../Paint';
import type { OrderFood, Paint } from '../Paint';
import type { Order } from '../Game';
import { checkMark, type BoardFeedback } from '../board/BoardFeedback';
import type { OrderPlan } from './OrderPlan';
import { action, cocoa, finish, icon, ivory } from '../Ui';

const leftEdge = 9, width = 750 - 2 * leftEdge, pitch = width / 3.5, bottom = 277;
const fullyVisible = (x: number) => x - 95 >= leftEdge && x + 95 <= leftEdge + width;
type Ticket = { x: number; y: number; w: number; h: number; order: Order };

// The ticket and the incoming trail must agree on the item's row and column.
function dishes(n: number, x: number, paperTop: number) {
    const columns = n <= 3 ? n : n <= 6 ? Math.ceil(n / 2) : 4;
    const rows = Math.ceil(n / columns);
    const stride = 178 / columns, line = (229 - paperTop - 5) / rows;
    const size = Math.min(84, stride - 2, line);
    return Array.from({ length: n }, (_, i) => {
        const row = Math.floor(i / columns), count = Math.min(columns, n - row * columns);
        return { x: x + (i % columns - (count - 1) / 2) * stride,
            y: paperTop + 5 + (row + .5) * line, size };
    });
}

function ticket(p: Paint, plan: OrderPlan, x: number, top: number, paperTop: number,
                food: OrderFood, cheer: number, slots: ReturnType<typeof dishes>, hits: Ticket[]) {
    const { order, rows, state } = plan;
    const ready = state === '已齐货', room = 86 - top;
    const canTap = ready && fullyVisible(x);
    const face = canTap ? x - 46 : x;
    const size = Math.min(canTap ? 98 : 144, 81 + room * .48);
    const faceY = Math.max((top + paperTop) / 2 + 5, paperTop + 5 - size / 2);
    finish(p, 'shadow', face - 52, paperTop - 8, 104, 24, 12);
    portrait(p, customerCodes.indexOf(order.id[0]), face, faceY - 6 * cheer, size + 7 * cheer);
    if (cheer > 0) p.art('icons', 10, face - 34, faceY - 15 - 12 * cheer, 39 * cheer);

    const left = x - 95;
    if (ready) p.box(left - 4, paperTop - 4, 198, 263 - paperTop, 17, p.shop ? '#52db9c' : '#188261');
    if (p.shop) p.shop('ticket', left, paperTop, 190, 255 - paperTop);
    else p.box(left, paperTop, 190, 255 - paperTop, 15, ivory);
    if (canTap) {
        const h = Math.min(64, 47 + room * .16), y = faceY - 6 - h / 2;
        action(p, '交付', x, y, 93, h, 'mint', 26);
        hits.push({ x, y: Math.max(top, y - 7), w: 98, h: h + 14, order });
    } else p.shop?.('clip', left + 14, paperTop - 9, 36, 18);

    rows.forEach((r, j) => {
        const { x: cx, y, size: w } = slots[j];
        food(r.product, r.level, cx, y, w + (r.have ? 3 * cheer : 0), 1, p);
        const font = w < 50 ? 17 : 19;
        const badge = r.level >= 10 ? font * 1.54 : font * 1.15;
        const bx = cx + w / 2 - badge / 2, by = y + w / 2 - font / 2;
        p.box(bx - badge / 2, by - font / 2 - 1, badge, font + 2, 7, cocoa);
        p.text(String(r.level), bx, by, font, ivory);
        if (r.have && !ready) checkMark(p, cx - w * .31, y - w * .26, w < 50 ? 8 : 11);
    });

    const reward = numberText(order.gold), plate = 44 + 13 * reward.length;
    p.box(x - plate / 2, 231, plate, 31, 15, cocoa);
    icon(p, 0, x - plate / 2 + 14, 246, 33);
    p.text(reward, x + 13, 246, 22, ivory, true, 'center', plate - 34);
}

export class OrderStrip {
    private offset = 0;
    private destination = 0;
    private top = 86;
    private max = 0;
    private lastCustomer = '';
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
    snap() {
        if (!this.max) return;
        // The final stop is a half step beyond the last whole card.
        this.destination = this.offset >= this.max - pitch / 4
            ? this.max : this.clamp(Math.round(this.offset / pitch) * pitch);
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
        else if (r > this.offset + width) this.drag(Math.ceil((r - width) / pitch) * pitch);
        this.snap();
    }
    delivered(code: string) {
        this.lastCustomer = code;
        this.reactionTime = .42;
    }
    draw(p: Paint, plans: OrderPlan[], now: number,
         feedback: BoardFeedback, food: OrderFood, room: number) {
        this.layout(plans.length);
        const top = this.top = 86 - room, paperTop = 146 - room * .52;
        const bump = Math.sin(Math.PI * this.reactionTime / .42);
        const first = leftEdge + (this.max ? -this.offset : (width - plans.length * pitch) / 2);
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
            return [{ plan, x, slots, cheer: Math.max(cheer, plan.order.id[0] === this.lastCustomer ? bump : 0) }];
        });
        const paint = (canvas: Paint) => {
            for (const { plan, x, slots, cheer } of cards) {
                ticket(canvas, plan, x, top, paperTop, food, cheer, slots, hits);
            }
        };
        if (this.max) {
            p.clip(leftEdge, top - 9, width, bottom - top + 4, paint);
            const track = 288, x = leftEdge + (width - track) / 2;
            const thumb = track * width / (this.max + width);
            p.box(x, 267, track, 7, 3, '#643413');
            p.box(x + (track - thumb) * this.offset / this.max, 267, thumb, 7, 3, '#fff6c0');
        } else paint(p);
        return hits;
    }
}
