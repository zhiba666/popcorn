import { processingLevel, processingReward, processingSize, productTitles } from '../Config';
import type { Game, Item } from '../Game';
import { goodsArt, numberText, portrait } from '../Paint';
import type { Effect, Paint } from '../Paint';
import { action, button, finish, green, icon, ink, meter, tag } from '../Ui';
import { mergeSparkles, sparkleDuration } from '../board/BoardFeedback';
import { BoardMotion, held, pose } from '../board/BoardMotion';
import { frame } from './Dialog';
import type { Dialog } from './Dialog';

const height = 1030, pitch = 132;
const left = (750 - pitch * processingSize) / 2, top = (1334 - height) / 2 + 303;
const cellX = (i: number) => left + (i % processingSize + .5) * pitch;
const cellY = (i: number) => top + (Math.floor(i / processingSize) + .5) * pitch;
const merges = processingSize ** 2 - 1;

function cellAt(x: number, y: number) {
    const col = Math.floor((x - left) / pitch), row = Math.floor((y - top) / pitch);
    return col < 0 || row < 0 || col >= processingSize || row >= processingSize ? -1 : row * processingSize + col;
}

function recipe(p: Paint, product: number, y: number) {
    p.box(89, y, 572, 155, 24, '#ca8f51');
    p.box(92, y + 4, 566, 149, 21, '#f5d99b');
    p.box(96, y + 8, 558, 141, 19, '#ffefc6');
    for (let i = 0; i < processingLevel; i++) {
        const x = 151 + i * 112;
        finish(p, 'shadow', x - 38, y + 78, 76, 21, 10);
        goodsArt(p, product, i + 1, x, y + 53, 90);
        tag(p, '×' + 2 ** (processingLevel - i - 1), x, y + 118, 68, i === processingLevel - 1 ? green : ink, 23);
        if (i) p.path?.([[x - 61, y + 46], [x - 52, y + 56], [x - 61, y + 66]], '#c07a32', 6);
    }
}

type Press = { from: number; item: Item; x: number; y: number; dragStart?: number };
type Feedback = { sound: Effect; tier: number };

export class ProcessingDialog {
    private press?: Press;
    private lastTap?: { item: Item; time: number };
    private confirming = false;
    private readonly motion = new BoardMotion(cellX, cellY);
    private burst?: { cell: number; time: number; tier: number };
    private paidAt = -Infinity;
    private dealtAt = -Infinity;

    get holding() { return !!this.press; }

    cancel() {
        this.lastTap = undefined;
        this.press = undefined;
    }

    reset() {
        this.cancel();
        this.motion.clear();
        this.burst = undefined;
        this.confirming = false;
        this.paidAt = this.dealtAt = -Infinity;
    }

    advance(now: number) {
        const redraw = this.motion.playing || !!this.burst || this.holding ||
            now - this.dealtAt < .5 || now - this.paidAt < .75;
        this.motion.advance(now);
        if (this.burst && now - this.burst.time >= sparkleDuration) this.burst = undefined;
        return redraw;
    }

    down(g: Game, x: number, y: number) {
        const from = cellAt(x, y), item = g.processing.cells[from];
        if (!item || this.lastTap?.item !== item) this.lastTap = undefined;
        if (this.confirming || !item) return;
        this.motion.stop(item);
        this.press = { from, item, x, y };
    }

    move(x: number, y: number, now: number) {
        const t = this.press;
        if (!t) return;
        if (t.dragStart === undefined && Math.hypot(x - t.x, y - t.y) <= 12) return;
        t.dragStart ??= now;
        t.x = x;
        t.y = y;
    }

    up(g: Game, x: number, y: number, now: number): Feedback | undefined {
        const t = this.press;
        if (!t) return;
        this.move(x, y, now);
        this.press = undefined;
        const cells = g.processing.cells;
        let from = t.from, to = cellAt(x, y);
        if (t.dragStart === undefined) {
            if (to !== from) return;
            if (this.lastTap?.item !== t.item || now - this.lastTap.time > .45) {
                this.lastTap = { item: t.item, time: now };
                return;
            }
            this.lastTap = undefined;
            from = g.processingPartner(to);
            if (from < 0) return;
        }
        this.lastTap = undefined;
        const item = cells[from]!, target = cells[to];
        const start = held(x, y, now - (t.dragStart ?? now));
        const result = g.dragProcessing(from, to);
        if (!result) {
            this.motion.land(item, start, from, now, 'return');
            return;
        }
        if (result === 'merge') {
            const tier = cells[to]!.level - 1;
            this.motion.stop(item);
            this.motion.stop(target!);
            this.motion.merge(cells[to]!, to, now, tier);
            this.burst = { cell: to, time: now, tier };
            return { sound: 'merge', tier };
        }
        if (target) this.motion.land(target, pose(cellX(to), cellY(to)), from, now, 'swap');
        this.motion.land(item, start, to, now, 'drop');
        return { sound: 'click', tier: 0 };
    }

    private grid(p: Paint, cells: (Item | null)[], now: number) {
        const t = this.press, dragging = t?.dragStart !== undefined;
        const over = dragging ? cellAt(t.x, t.y) : -1;
        finish(p, 'frame', left - 23, top - 23, pitch * processingSize + 46, pitch * processingSize + 46, 32);
        cells.forEach((item, i) => {
            const match = i === over && item?.level === t?.item.level && i !== t?.from;
            const tile = match ? 6 : (i + Math.floor(i / processingSize)) % 2;
            p.art('tiles', tile, cellX(i), cellY(i), pitch - 1);
        });
        cells.forEach((item, i) => {
            if (!item || (dragging && t.from === i)) return;
            const delay = (i % processingSize + Math.floor(i / processingSize)) * .026;
            const phase = Math.min(1, Math.max(0, (now - this.dealtAt - delay) / .22));
            const scale = t?.from === i ? .91 : 1 - .65 * (1 - phase) ** 2 + .08 * Math.sin(Math.PI * phase);
            const at = this.motion.sample(item, now) ?? pose(cellX(i), cellY(i), scale);
            finish(p, 'shadow', at.x - 51, at.y + 21, 102, 33, 15);
            goodsArt(p, item.product, item.level, at.x, at.y - 6, 109 * at.sx, 1, 109 * at.sy);
        });
        if (this.burst) {
            const { cell, time, tier } = this.burst;
            mergeSparkles(p, cellX(cell), cellY(cell), (now - time) / sparkleDuration, tier);
        }
        if (t && t.dragStart !== undefined) {
            const at = held(t.x, t.y, now - t.dragStart);
            finish(p, 'shadow', t.x - 48, t.y + 27, 96, 27, 13);
            goodsArt(p, t.item.product, t.item.level, at.x, at.y - 8, 111 * at.sx);
        }
    }

    draw(dialog: Dialog, g: Game, now: number, changed: (sound?: Effect) => void) {
        const { p, hit } = dialog, { product, cells } = g.processing;
        const active = cells.length > 0, ready = active && g.processingProgress === merges;
        const y = frame(dialog, '来料加工', active ? height : 580);
        icon(p, 0, 110, y + 63, 43);
        p.text(numberText(g.coins), 135, y + 63, 24, ink, true, 'left', 82);
        if (now - this.paidAt < .7) p.glints?.(130, y + 62, 73, (now - this.paidAt) / .7);
        const row = y + 174;
        portrait(p, product, 151, row, 116);
        goodsArt(p, product, processingLevel, 266, row, 105);
        p.text(productTitles[product], 338, row - 25, 29, ink, true, 'left', 318);
        tag(p, processingLevel + ' 级 × 1', 402, row + 27, 121, green, 22);
        icon(p, 0, 519, row + 25, 44);
        p.text('+' + processingReward, 546, row + 26, 27, ink, true, 'left', 110);
        const buttons = y + (active ? 893 : 445);
        if (!active) {
            recipe(p, product, y + 256);
            button(p, hit, '更换', 96, buttons, 210, 82, () => {
                if (g.abandonProcessing()) changed();
            });
            button(p, hit, '接取', 331, buttons, 323, 82, () => {
                if (!g.acceptProcessing()) return;
                this.reset();
                this.dealtAt = now;
                changed('pop');
            });
            return;
        }
        meter(p, 103, y + 242, 411, g.processingProgress / merges, 15);
        p.text(g.processingProgress + ' / ' + merges, 586, y + 248, 25, green);
        this.grid(p, cells, now);
        if (this.confirming) {
            button(p, hit, '继续加工', 96, buttons, 265, 82, () => { this.confirming = false; });
            button(p, hit, '确认放弃', 389, buttons, 265, 82, () => {
                if (!g.abandonProcessing()) return;
                this.reset();
                changed();
            }, true, 26, 'danger');
            return;
        }
        button(p, hit, '放弃', 96, buttons, 210, 82, () => {
            this.cancel();
            this.confirming = true;
        }, true, 26, 'danger');
        action(p, '交付', 331, buttons, 323, 82, ready ? 'mint' : 'disabled');
        if (ready) {
            const deliver = () => {
                if (!g.deliverProcessing()) return;
                this.reset();
                this.paidAt = now;
                changed('order');
            };
            hit(331, buttons, 323, 87, deliver);
            hit(90, row - 60, 570, 114, deliver);
        }
    }
}
