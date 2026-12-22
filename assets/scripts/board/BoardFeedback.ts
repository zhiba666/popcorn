import { cx, cy } from './BoardMotion';
import { holdDelay } from '../Config';
import type { Game, Item } from '../Game';
import type { OrderPlan } from '../orders/OrderPlan';
import { portrait } from '../Paint';
import type { Paint } from '../Paint';

// A shared badge replaces the portrait when more than one order can use a piece.
export function customerMarks(board: Game['board'], plans: OrderPlan[]) {
    const marks = new Map<Item, string>();
    for (const plan of plans) for (const row of plan.rows) {
        for (const i of row.cells) {
            const item = board[i];
            if (!item) continue;
            marks.set(item, marks.has(item) ? '*' : plan.order.id);
        }
    }
    return marks;
}

export function customerPin(p: Paint, x: number, y: number, face: number) {
    p.box(x - 18, y - 17, 36, 36, 18, '#783710');
    p.box(x - 16, y - 16, 32, 32, 16, '#ffd35a');
    p.box(x - 13, y - 13, 26, 26, 13, '#fff8cf');
    if (face >= 0) portrait(p, face, x, y - 1, 35);
    else p.art('icons', 2, x, y, 31);
}

export function checkMark(p: Paint, x: number, y: number, r = 12) {
    p.box(x - r, y - r, 2 * r, 2 * r, r, '#fffced');
    const inner = r * 5 / 6;
    p.box(x - inner, y - inner, 2 * inner, 2 * inner, inner, '#138056');
    p.text('✓', x, y, Math.round(r * 1.4), '#ffffff');
}

export function holdMeter(p: Paint, i: number, shots: number, untilFirst: number) {
    const x = cx(i), y = cy(i) - 40;
    p.box(x - 15, y - 5, 30, 11, 5, '#713918');
    const count = shots ? (shots - 1) % 4 + 1 : 0;
    if (shots) {
        for (let n = 0; n < 4; ++n)
            p.box(x - 11.5 + 6 * n, y - 2, 5, 5, 2, n < count ? '#fff07a' : '#ad693a');
    } else {
        p.box(x - 12, y - 2, Math.max(1, 24 * (1 - untilFirst / holdDelay)), 5, 2, '#ffe289');
    }
}

export const sparkleDuration = .5;

export function mergeSparkles(p: Paint, x: number, y: number, age: number, tier: number) {
    // A single merge only scatters crumbs. Add glints, then a ring, as
    // successive merges climb the five notes of the combo.
    const n = 4 + tier * 2;
    if (tier > 0) p.glints?.(x, y, 44 + tier * 5, age);
    for (let j = 0; j < n; ++j) {
        const theta = (2 * Math.PI * j) / n + 0.35 * age;
        const r = 28 + (29 + 7 * tier) * Math.sin(age * Math.PI / 2);
        const px = x + Math.sin(theta) * r, py = y + Math.cos(theta) * r + 19 * age ** 2;
        if (tier && (!(j % 2) || tier >= 3)) {
            p.art('icons', 10, px, py, (j % 2 ? 17 : 19 + 3 * tier) * (1 - age));
        } else {
            const size = (j % 2 ? 8 : 11) * (1 - age);
            p.box(px - size / 2, py - size / 2, size, size * .8, size / 3, j % 2 ? '#ffbc50' : '#fff7ce');
        }
    }
    if (tier >= 2 && age < 0.5) {
        const r = 27 + age * 80, d = 6 * (1 - age);
        for (let j = 0; j < 18; ++j) {
            const a = j * Math.PI / 9;
            p.box(x + Math.cos(a) * r - d / 2, y + Math.sin(a) * r - d / 2, d, d, d / 2, '#fff9ae');
        }
    }
}

// Break the actual lock into four pieces, then pass the light on to the
// neighbours which changed from hidden to visible on this move.
export function breakLock(p: Paint, cell: number, opened: number[], age: number) {
    const u = Math.min(1, age / .48);
    if (u < 1) {
        p.glints?.(cx(cell), cy(cell), 56, u);
        const x = cx(cell) - 27, y = cy(cell) + 24;
        const split = Math.max(0, (u - .16) / .84);
        const half = 22 + 5 * Math.sin(u * Math.PI);
        for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
            const px = x + dx * (dy < 0 ? 26 : 43) * split;
            const py = y - 19 * u - (dy < 0 ? 78 : 25) * split + 81 * split ** 2;
            p.clip(px + (dx < 0 ? -half : 0), py + (dy < 0 ? -half : 0), half, half,
                cut => cut.art('icons', 8, px, py, half * 2, half * 2, 1 - split ** 2));
        }
        for (let j = 0; j < 7; ++j) {
            const a = j * Math.PI * 2 / 7, r = 16 + 53 * split;
            p.art('icons', 10, x + Math.sin(a) * r, y - 13 + Math.cos(a) * r + 14 * split ** 2,
                (j % 2 ? 19 : 31) * Math.sin(Math.PI * u));
        }
    }
    opened.forEach((i, slot) => {
        const f = (age - .18 - slot * .045) / .39;
        if (f <= 0 || f >= 1) return;
        const r = 31 * Math.sin(Math.PI * f);
        const k = 1 - (1 - f) ** 3;
        p.art('icons', 10, cx(cell) + (cx(i) - cx(cell) + 26) * k, cy(cell) + (cy(i) - cy(cell) - 25) * k, r);
    });
}

type Credit = { orders: string[]; item: Item; cell: number; start: number };
const restockDuration = .42;

// Transient events never own input or affect inventory. An order may stop
// matching during its animation, in which case the live ticket wins.
export class BoardFeedback {
    private lastMerge = -10;
    private tier = 0;
    private credits: Credit[] = [];
    private restocks = new Map<number, { start: number; fromEmpty: boolean }>();

    restock(product: number, start: number, fromEmpty: boolean) {
        this.restocks.set(product, { start, fromEmpty });
    }

    stockPlate(p: Paint, product: number, stock: number, now: number, x: number, y: number, scale: number, sy: number) {
        const flash = this.restocks.get(product);
        p.art('stockPlate', 0, x, y, 74 * scale, 27 * scale);
        if (stock && flash && now > flash.start) {
            const pulse = Math.sin(Math.PI * (now - flash.start) / restockDuration);
            const alpha = Math.round(70 * pulse).toString(16).padStart(2, '0');
            p.box(x - 28 * scale, y - 9.5 * scale, 56 * scale, 19 * scale, 5 * scale, '#ffae30' + alpha);
            if (flash.fromEmpty) {
                const size = 20 * scale * pulse;
                for (const side of [-1, 1]) p.art('icons', 10, x + side * 32 * scale, y, size);
            }
        }
        // Center whole digits between the rivets. Follow the machine's vertical recoil.
        const digits = String(stock), step = 14 * scale;
        for (let i = 0; i < digits.length; i++)
            p.art('stockDigits', Number(digits[i]), x + (i - (digits.length - 1) / 2) * step, y,
                step, 18 * sy, stock ? 1 : .67);
    }

    merge(now: number) {
        this.tier = now - this.lastMerge <= 1.5 ? Math.min(4, this.tier + 1) : 0;
        this.lastMerge = now;
        return this.tier;
    }

    finishOrder() {
        this.lastMerge = -10;
        this.credits = [];
    }

    pickup(game: Game, cell: number, now: number) {
        const item = game.board[cell]!;
        const orders = game.current().filter(o => game.allocations(o.needs).some(row =>
            row.includes(cell))).map(o => o.id);
        if (!orders.length) return false;
        this.credits.push({ orders, item, cell, start: now });
        return true;
    }

    advance(now: number, board: Game['board']) {
        const playing = !!(this.credits.length || this.restocks.size);
        for (const [product, event] of this.restocks)
            if (now - event.start >= restockDuration) this.restocks.delete(product);
        if (this.credits.length) this.credits = this.credits.filter(event =>
            now - event.start < .82 && board[event.cell] === event.item);
        return playing;
    }

    // The mint pulse belongs to newly useful finished goods, including the
    // first of a pair. It leaves the permanent customer badge unobscured.
    highlight(p: Paint, now: number, board: Game['board']) {
        for (const { cell, item, start } of this.credits) {
            const u = (now - start) / .62;
            if (u < 0 || u >= 1 || board[cell] !== item) continue;
            const pulse = Math.sin(Math.PI * u);
            const r = 34 + 19 * pulse, x = cx(cell), y = cy(cell);
            p.box(x - r, y - r, r * 2, r * 2, r, '#35c795b3');
            p.box(x - r + 5, y - r + 5, r * 2 - 10, r * 2 - 10, r - 5, '#f4ffd8');
            for (const side of [-1, 1]) p.art('icons', 10, x + side * r, y - 23 * pulse, 30 * pulse);
        }
    }

    // Send one trail even when two customers could claim the same item.
    react(p: Paint, plan: OrderPlan, now: number, startX: number, pitch: number, y: number, visible?: string[]) {
        let cheer = 0;
        for (const event of this.credits) {
            if (!event.orders.includes(plan.order.id)) continue;
            const row = plan.rows.findIndex(r => r.cells.includes(event.cell));
            if (row < 0) continue;
            const primary = event.orders.find(id => !visible || visible.includes(id));
            if (primary === plan.order.id) this.trail(p, event, now, startX + pitch * row, y);
            const pulse = (now - event.start - .34) / .48;
            if (pulse > 0 && pulse < 1) cheer = Math.max(cheer, Math.sin(Math.PI * pulse));
        }
        return cheer;
    }

    private trail(p: Paint, event: Credit, now: number, x: number, y: number) {
        const age = now - event.start;
        if (age >= .53) return;
        for (let j = 4; j >= 0; --j) {
            const u = (age - j * .028) / .41;
            if (u <= 0 || u >= 1) continue;
            const r = 9 - 1.5 * j;
            const px = cx(event.cell) * (1 - u) + x * u + 44 * Math.sin(u * Math.PI) * (x > 375 ? -1 : 1);
            const py = cy(event.cell) * (1 - u) + y * u;
            p.box(px - r, py - r, 2 * r, 2 * r, r, j ? '#ffda51' : '#fff8ab');
            if (!j) p.art('icons', 10, px, py, 31);
        }
    }
}
