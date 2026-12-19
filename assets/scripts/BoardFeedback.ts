import { cx, cy, pose } from './BoardMotion';
import type { Game, Item, Order } from './Game';
import type { OrderPlan } from './OrderPlan';
import { portrait } from './Paint';
import type { Paint } from './Paint';

// These badges describe the goods an order could use, not a reservation.
// Each order scans the same goods in the same order as Game.match.
export function customerMarks(board: Game['board'], plans: OrderPlan[], target?: Order) {
    const marks = new Map<Item, string>();
    for (const plan of plans) for (const row of plan.rows) {
        for (const i of row.cells) {
            const item = board[i];
            if (!item) continue;
            const id = plan.order.id, previous = marks.get(item);
            if (!previous || id === target?.id) marks.set(item, id);
            else if (previous !== target?.id) marks.set(item, '*');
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
    // Keep the four beats in the gap between the bolt and the output grade.
    const x = cx(i) - 3, y = cy(i) - 40;
    p.box(x - 15, y - 5, 30, 11, 5, '#713918');
    const count = shots ? (shots - 1) % 4 + 1 : 0;
    if (shots) {
        for (let n = 0; n < 4; ++n)
            p.box(x - 11.5 + 6 * n, y - 2, 5, 5, 2, n < count ? '#fff07a' : '#ad693a');
    } else {
        p.box(x - 12, y - 2, Math.max(1, 24 * (1 - untilFirst / 0.36)), 5, 2, '#ffe289');
    }
}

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
    private chain = 0;
    private gold = 0;
    private debut?: { item: Item; cell: number; start: number };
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

    merge(item: Item, cell: number, now: number, first: boolean, earned: number) {
        const connected = now - this.lastMerge <= 1.5;
        this.chain = connected ? this.chain + 1 : 1;
        this.gold = connected ? this.gold + earned : earned;
        this.tier = Math.min(4, this.chain - 1);
        this.lastMerge = now;
        if (first) this.debut = { item, cell, start: now };
        return this.tier;
    }

    streak(now: number) {
        if (this.chain >= 2 && now - this.lastMerge <= 1.5) return { count: this.chain, gold: this.gold };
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

    interrupt() {
        this.debut = undefined;
    }

    advance(now: number, board: Game['board']) {
        const playing = !!(this.debut || this.credits.length || this.restocks.size);
        for (const [product, event] of this.restocks)
            if (now - event.start >= restockDuration) this.restocks.delete(product);
        if (this.debut && (now - this.debut.start >= 0.78 || board[this.debut.cell] !== this.debut.item))
            this.debut = undefined;
        if (this.credits.length) this.credits = this.credits.filter(event =>
            now - event.start < .82 && board[event.cell] === event.item);
        return playing;
    }

    get focus() { return this.debut?.item; }

    // The mint pulse belongs to newly useful finished goods, including the
    // first of a pair. It leaves the permanent customer badge unobscured.
    highlight(p: Paint, now: number, board: Game['board']) {
        for (const { cell, item, start } of this.credits) {
            const u = (now - start) / .62;
            if (u < 0 || u >= 1 || board[cell] !== item || item === this.focus) continue;
            const pulse = Math.sin(Math.PI * u);
            const r = 34 + 19 * pulse, x = cx(cell), y = cy(cell);
            p.box(x - r, y - r, r * 2, r * 2, r, '#35c795b3');
            p.box(x - r + 5, y - r + 5, r * 2 - 10, r * 2 - 10, r - 5, '#f4ffd8');
            for (const side of [-1, 1]) p.art('icons', 10, x + side * r, y - 23 * pulse, 30 * pulse);
        }
    }

    feature(p: Paint, now: number) {
        if (!this.debut) return;
        const { cell, start, item } = this.debut;
        const u = Math.max(0, Math.min(1, (now - start) / .78));
        const peak = Math.sin(Math.PI * u) ** 0.7;
        const x = cx(cell), y = cy(cell) - peak * 18, r = 37 + 28 * peak;
        p.box(x - r - 10 * peak, y - r - 10 * peak, 2 * r + 20 * peak, 2 * r + 20 * peak,
            r + 10 * peak, '#fff2a462');
        p.box(x - r, y - r, 2 * r, 2 * r, r, '#ffe96172');
        p.box(x - r + 7, y - r + 7, 2 * r - 14, 2 * r - 14, r - 7, '#fff7cdb0');
        p.glints?.(x, y, 81, u);
        for (let i = 0; i < 10; i++) {
            const a = Math.PI * (i / 5 + u / 3);
            const radius = r + (i % 2 ? 16 : 4) * peak;
            p.art('icons', 10, x + Math.cos(a) * radius, y + Math.sin(a) * radius,
                (i % 2 ? 16 : 30 + item.level) * peak);
        }
        // The order trail crosses the title on the first rabbit delivery.
        // Return its position so the board can paint the text above all particles.
        const title = u > .1 && u < .9
            ? { x: Math.max(111, Math.min(639, x)), y: y + (cell < 7 ? 79 : -78) } : undefined;
        return { item, at: pose(x, y, 1 + 0.5 * peak), title };
    }

    // Send one trail even when two customers could claim the same item.
    react(p: Paint, plan: OrderPlan, now: number, startX: number, pitch: number, y: number, target?: Order,
          visible?: string[]) {
        let cheer = 0;
        for (const event of this.credits) {
            if (!event.orders.includes(plan.order.id)) continue;
            const row = plan.rows.findIndex(r => r.cells.includes(event.cell));
            if (row < 0) continue;
            const canSee = (id: string) => !visible || visible.includes(id);
            const primary = target && event.orders.includes(target.id) && canSee(target.id) ?
                target.id : event.orders.find(canSee);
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
