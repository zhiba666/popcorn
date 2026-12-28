import { cx, cy, mergeContact, tileSize } from './BoardMotion';
import { holdDelay, ingredients, maxGoodsLevel } from '../Config';
import { enamel, meter } from '../Ui';
import type { Game, Item } from '../Game';
import type { OrderPlan } from '../orders/OrderPlan';
import { fx, portrait } from '../Paint';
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
    if (p.image) p.image('uiPearl', x, y, 31, 31);
    else p.box(x - 14, y - 14, 28, 28, 14, '#fff8cf');
    if (face >= 0) portrait(p, face, x, y - 1, 28);
    else p.art('icons', 2, x, y, 24);
}

export function checkMark(p: Paint, x: number, y: number, r = 12) {
    if (p.image) return p.image('uiDone', x, y, 2.35 * r, 2.35 * r);
    p.box(x - r, y - r, 2 * r, 2 * r, r, '#fffced');
    const inner = r * 5 / 6;
    p.box(x - inner, y - inner, 2 * inner, 2 * inner, inner, '#138056');
    p.text('✓', x, y, Math.round(r * 1.4), '#ffffff');
}

export function holdMeter(p: Paint, i: number, shots: number, untilFirst: number) {
    const x = cx(i), y = cy(i) - 40;
    const count = shots ? (shots - 1) % 4 + 1 : 0;
    if (p.image) {
        if (!shots) return meter(p, x - 21, y - 4, 42, 1 - untilFirst / holdDelay, 8);
        enamel(p, 'cocoa', x, y, 54, 17);
        for (let n = 0; n < 4; n++)
            p.image(n < count ? 'uiKernel' : 'uiSocket', x - 16.5 + 11 * n, y, 10, 10);
        return;
    }
    p.box(x - 15, y - 5, 30, 11, 5, '#713918');
    if (shots) {
        for (let n = 0; n < 4; ++n)
            p.box(x - 11.5 + 6 * n, y - 2, 5, 5, 2, n < count ? '#fff07a' : '#ad693a');
    } else {
        p.box(x - 12, y - 2, Math.max(1, 24 * (1 - untilFirst / holdDelay)), 5, 2, '#ffe289');
    }
}

type Burst = { cell: number; item: Item; start: number; power: number; duration: number };

function scatter(p: Paint, x: number, y: number, t: number, count: number, radius: number, material: 'ice' | 'corn' | 'rice') {
    const ice = material === 'ice';
    // Fixed directions keep a particle on the same trajectory across frame rates.
    const fade = Math.min(1, (1 - t) * 2.5), arc = t * (2 - t);
    for (let j = 0; j < count; j++) {
        const a = (j + .31) * Math.PI * 2 / count;
        const r = 27 + radius * arc * (j % 2 ? .76 : 1);
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r - 25 * t + 47 * t * t;
        const star = j % 3 === 0 && (ice || count > 4);
        const size = star ? 27 * Math.sin(Math.PI * t) : (ice ? 19 : 11) * (1 - t * .68);
        if (!star && material === 'rice' && p.image) {
            const crumb = size * (j % 2 ? 1.06 : 1.38);
            p.image(j % 2 ? 'ricePuff' : 'cracker', px, py, crumb, crumb, fade, a + (j % 2 ? 6 : -5) * t);
            continue;
        }
        p.art('effects', star ? fx.star : ice ? fx.ice : fx.crumb, px, py, size,
            size * (star ? 1 : .6 + .5 * Math.abs(Math.cos(a + 5 * t))), fade);
    }
}

// Let the product spring up between two ears of wheat before the crown settles.
function crown(p: Paint, x: number, y: number, t: number) {
    if (!p.image || t <= .18) return;
    const u = Math.min(1, (t - .18) / .32);
    const fade = Math.min(1, u * 3, (1 - t) * 4);
    const bounce = Math.sin(u * Math.PI);
    const size = 37 * (.54 + .46 * u + .32 * bounce);
    p.image('diadem', x, y - 26 - 7 * u - 6 * bounce, size, size * .83, fade, .24 * (1 - u));
    const glint = (t - .46) / .35;
    if (glint > 0 && glint < 1)
        p.art('effects', fx.star, x + 14, y - 42, 20 * Math.sin(Math.PI * glint));
}

// The shackle jumps first, then the body drops away. The two cuts share
// the open lock so the cut always follows the shackle.
export function breakLock(p: Paint, cell: number, opened: number[], age: number) {
    const x = cx(cell), y = cy(cell);
    if (age < .14) {
        const size = 64 + Math.min(1, age / mergeContact) * 55;
        p.art('effects', fx.cracks, x, y, size, size, Math.min(1, (.14 - age) / .065));
    }
    const t = Math.max(0, (age - mergeContact) / .4);
    if (t < 1) {
        const scale = 34 + 13 * Math.sin(Math.PI * Math.min(1, age / .2));
        for (const shackle of [true, false]) {
            const px = x - 27 + (shackle ? -18 : 22) * t;
            const py = y + 24 + (shackle ? -105 : -39) * t + 83 * t * t;
            const cut = py - .07 * scale;
            p.clip(px - scale / 2, shackle ? py - scale / 2 : cut, scale, (shackle ? .43 : .57) * scale,
                pass => pass.image
                    ? pass.image('lockOpen', px, py, scale * .87, scale, 1 - t * t)
                    : pass.art('icons', 3, px, py, scale, scale, 1 - t * t));
        }
        if (t > 0) scatter(p, x, y, t, 10, 33, 'ice');
    }
    opened.forEach((i, slot) => {
        if (i < 0) return;
        const u = (age - .18 - slot * .045) / .39;
        if (u <= 0 || u >= 1) return;
        const pulse = Math.sin(Math.PI * u), k = 1 - (1 - u) ** 3;
        p.art('effects', fx.glow, cx(i), cy(i), 116, 116, .62 * pulse);
        p.art('effects', fx.star, x + (cx(i) - x + 26) * k, y + (cy(i) - y - 25) * k, 40 * pulse);
    });
}

// A day opens the velvet panel, not the locks. Sweep a glint across the
// remaining tiles without exposing the goods behind a second row of seals.
function openPanel(p: Paint, cells: number[], age: number) {
    cells.forEach((cell, slot) => {
        const t = (age - .06 * slot) / .52;
        if (cell < 0 || t <= 0 || t >= 1) return;
        const pulse = Math.sin(Math.PI * t), x = cx(cell), y = cy(cell);
        p.art('effects', fx.mint, x, y, 110, 110, .75 * pulse);
        p.art('effects', fx.star, x - 32 + 64 * t, y - 26 - 8 * pulse, 35 * pulse);
        p.art('effects', fx.star, x + 31, y + 28 - 10 * t, 22 * pulse);
    });
}

type Opening = { origin?: number; cells: number[]; start: number; exposed?: boolean };

type Credit = { orders: string[]; item: Item; cell: number; start: number };
const restockDuration = .42;

// Transient events never own input or affect inventory. An order may stop
// matching during its animation, in which case the live ticket wins.
export class BoardFeedback {
    private lastMerge = -10;
    private tier = 0;
    private credits: Credit[] = [];
    private bursts = new Map<number, Burst>();
    private restocks = new Map<number, { start: number; fromEmpty: boolean }>();
    private openings: Opening[] = [];

    reveal(cells: number[], start: number, origin?: number) {
        this.openings.push({ origin, cells, start });
    }

    openingLight(cell: number, now: number) {
        for (const event of this.openings) {
            if (event.origin === cell || event.cells.includes(cell))
                return Math.min(1, (.72 - (now - event.start)) / .21);
        }
        return 0;
    }

    exposeTargets() {
        // A drag needs every legal target immediately. Cancelling it must not hide them again.
        for (const event of this.openings) event.exposed = true;
    }

    visibility(cell: number, now: number) {
        for (const event of this.openings) {
            const slot = event.cells.indexOf(cell);
            if (event.exposed || slot < 0) continue;
            const delay = event.origin === undefined ? slot * .06 : .22 + slot * .045;
            return Math.max(0, Math.min(1, (now - event.start - delay) / .22));
        }
        return 1;
    }

    restock(product: number, start: number, fromEmpty: boolean) {
        this.restocks.set(product, { start, fromEmpty });
    }

    stockPlate(p: Paint, product: number, stock: number, now: number, x: number, y: number, scale: number, sy: number) {
        const flash = this.restocks.get(product);
        p.art('stockPlate', 0, x, y, 74 * scale, 27 * scale);
        if (!stock && p.image) enamel(p, 'ruby', x, y, 60 * scale, 24 * sy, 1, 8 * scale);
        else if (!stock) p.box(x - 26 * scale, y - 9 * sy, 52 * scale, 18 * sy, 6 * scale, '#982f20');
        if (stock && flash && now > flash.start) {
            const pulse = Math.sin(Math.PI * Math.min(1, (now - flash.start) / restockDuration));
            if (p.image) enamel(p, 'honey', x, y, 60 * scale, 23 * sy, .45 * pulse, 8 * scale);
            else {
                const alpha = Math.round(70 * pulse).toString(16).padStart(2, '0');
                p.box(x - 28 * scale, y - 9.5 * scale, 56 * scale, 19 * scale, 5 * scale, '#ffae30' + alpha);
            }
            if (flash.fromEmpty) {
                const size = 20 * scale * pulse;
                for (const side of [-1, 1]) p.art('icons', 4, x + side * 32 * scale, y, size);
            }
        }
        // Center whole digits between the rivets. Follow the machine's vertical recoil.
        if (stock >= 10000) {
            p.text(Math.floor(stock / 1000) / 10 + '万', x, y, 16 * scale, '#fff2c4', true, 'center', 59 * scale);
            return;
        }
        const digits = String(stock), step = (stock > 999 ? 12 : 14) * scale;
        for (let i = 0; i < digits.length; i++)
            p.art('stockDigits', Number(digits[i]), x + (i - (digits.length - 1) / 2) * step, y,
                step, 18 * sy);
    }

    merge(now: number, cell: number, item: Item, unlock: boolean, credited: boolean) {
        this.tier = now - this.lastMerge <= 1.5 ? Math.min(4, this.tier + 1) : 0;
        this.lastMerge = now;
        // Sound follows the streak. A high grade also gets its full light on a single merge.
        const power = Math.max(Math.floor(item.level / 4), Math.ceil(this.tier / 2));
        if (!unlock && (!credited || item.level >= 8)) {
            this.bursts.set(cell, { cell, item, start: now + mergeContact, power, duration: item.level === maxGoodsLevel ? .78 : .31 + .065 * power });
        }
        return this.tier;
    }

    finishOrder(board: Game['board'], now: number) {
        this.lastMerge = -10;
        // Keep the reactions for other customers' goods through a quick delivery.
        this.advance(now, board);
        this.openings = this.openings.filter(e => e.origin === undefined || board[e.origin]);
    }

    interrupt(cell: number) {
        if (this.openings.length) {
            this.openings = this.openings.filter(e => e.origin !== cell);
            for (const event of this.openings) {
                const slot = event.cells.indexOf(cell);
                if (slot >= 0) event.cells[slot] = -1; // Keep the stagger of the other cells.
            }
        }
        this.bursts.delete(cell);
        if (this.credits.length) this.credits = this.credits.filter(event => event.cell !== cell);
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
        const playing = !!(this.credits.length || this.restocks.size || this.bursts.size || this.openings.length);
        if (this.openings.length) this.openings = this.openings.filter(e => now - e.start < .72);
        for (const [cell, b] of this.bursts)
            if (board[cell] !== b.item || now - b.start >= b.duration) this.bursts.delete(cell);
        for (const [product, event] of this.restocks)
            if (now - event.start >= restockDuration) this.restocks.delete(product);
        if (this.credits.length) this.credits = this.credits.filter(event =>
            now - event.start < .82 && board[event.cell] === event.item);
        return playing;
    }

    sparkles(p: Paint, now: number, board: Game['board']) {
        for (const { origin, cells, start } of this.openings) {
            if (origin === undefined) openPanel(p, cells, now - start);
            else breakLock(p, origin, cells, now - start);
        }
        for (const { cell, start, item, duration, power } of this.bursts.values()) {
            const t = (now - start) / duration;
            if (t <= 0 || t >= 1 || board[cell] !== item) continue;
            const x = cx(cell), y = cy(cell);
            scatter(p, x, y, t, 4 + 3 * power, 20 + 8 * power, item.product < ingredients.length ? 'corn' : 'rice');
            if (item.level === maxGoodsLevel) crown(p, x, y, t);
        }
    }

    // The mint pulse belongs to newly useful finished goods, including the
    // first of a pair. It leaves the permanent customer badge unobscured.
    highlight(p: Paint, now: number, board: Game['board']) {
        for (const { cell, item, start, duration, power } of this.bursts.values()) {
            const t = (now - start) / duration;
            if (t <= 0 || t >= 1 || board[cell] !== item) continue;
            const alpha = Math.sin(Math.PI * Math.sqrt(t)), size = 102 + power * 17 + t * 33;
            p.art('effects', fx.glow, cx(cell), cy(cell), size, size, alpha);
            if (item.level >= 8) p.art('effects', fx.rays, cx(cell), cy(cell), size, size, alpha);
            if (item.level >= 10 && p.image) {
                const open = 1 - (1 - Math.min(t * 2.8, 1)) ** 3;
                for (const side of [-1, 1]) {
                    const h = 25 + 34 * open;
                    p.image('laurel', cx(cell) + side * (21 + 17 * open), cy(cell) + 27 - 19 * open,
                        h * .6, h, Math.min(1, alpha * 1.7), side * .62 * (1 - open), side > 0);
                }
            }
        }
        for (const { cell, item, start } of this.credits) {
            const u = (now - start) / .62;
            if (u <= 0 || u >= 1 || board[cell] !== item) continue;
            const pulse = Math.sin(Math.PI * u);
            const size = tileSize + 43 * pulse;
            p.art('effects', fx.mint, cx(cell), cy(cell), size, size, pulse);
            for (const side of [-1, 1])
                p.art('effects', fx.star, cx(cell) + side * (tileSize / 2 - 2), cy(cell) - 23 * pulse, 30 * pulse);
        }
    }

    // Send one trail even when two customers could claim the same item.
    react(p: Paint, plan: OrderPlan, now: number, slots: { x: number; y: number }[], visible: string[]) {
        let cheer = 0;
        for (const event of this.credits) {
            if (!event.orders.includes(plan.order.id)) continue;
            const row = plan.rows.findIndex(r => r.cells.includes(event.cell));
            if (row < 0) continue;
            const primary = visible.find(id => event.orders.includes(id));
            if (primary === plan.order.id) this.trail(p, event, now, slots[row].x, slots[row].y);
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
            p.art('effects', fx.glow, px, py, r * 4);
            if (!j) p.art('effects', fx.star, px, py, 33);
        }
    }
}
