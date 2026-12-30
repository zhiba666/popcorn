import { holdDelay } from '../Config';
import type { HeldMotion } from '../board/BoardMotion';
import type { Paint } from '../Paint';
import { pressedPaint, type Hit } from '../Ui';
import { H } from '../Viewport';

type Rect = { x: number; y: number; w: number; h: number };
type Area = Rect & { control?: 'close'; machine?: number } & ({ run: () => void } | { slide: (x: number) => void });
export type Touch = {
    x: number;
    y: number;
    startX: number;
    startY: number;
    next: number;
    from: number;
    drag?: HeldMotion;
    toggle?: number;
    hover: number;
    hoverStart: number;
    repeat: boolean;
    shots: number;
    hit?: Area;
    stripStart?: number;
    scrolled?: boolean;
    onFloor?: boolean;
};
export const inside = (a: Rect, x: number, y: number) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;

type Move = 'control' | 'board' | { panX: number; panY: number } | { scroll: number };

// Hit regions are rebuilt each frame. A held pointer keeps its original
// target through animation, scrolling and release, even after clear().
export class PlayInput {
    readonly areas: Area[] = [];
    touch?: Touch;
    private pressAt = -1;
    private hitOffset = 0;
    private toggleCell = -1;

    constructor(private readonly extraHeight: () => number) {}

    get offset() { return this.hitOffset; }
    sceneY(y: number) { return y * (H + this.extraHeight()) / H; }
    clear() { this.areas.length = 0; }

    at(x: number, y: number) {
        for (let i = this.areas.length - 1; i >= 0; --i) {
            if (inside(this.areas[i], x, y)) return this.areas[i];
        }
    }

    begin(x: number, y: number, from: number, time: number, hit: Area | undefined, onFloor: boolean) {
        if (hit) this.pressAt = time;
        const touch: Touch = { x, y, startX: x, startY: y, onFloor, next: time + holdDelay, from,
            hover: -1, hoverStart: 0, repeat: false, shots: 0, hit };
        this.touch = touch;
        if (hit && 'slide' in hit) hit.slide(x);
        return touch;
    }

    beginToggle(x: number, y: number, cell: number, hit: Area) {
        this.toggleCell = cell;
        this.touch = { x, y, startX: x, startY: y, next: Infinity, from: -1, toggle: cell,
            hover: -1, hoverStart: 0, repeat: false, shots: 0, hit };
    }

    pressing(time: number, dt: number) {
        return !!this.touch?.hit && time - this.pressAt < .09 + dt;
    }

    move(x: number, y: number, inWorkshop: boolean): Move | undefined {
        const t = this.touch;
        if (!t) return;
        if (t.hit && 'slide' in t.hit) {
            t.hit.slide(x);
            return 'control';
        }
        if (t.onFloor && inWorkshop) {
            const dx = x - t.x, dy = this.sceneY(y - t.y);
            // Moving outside the housing cancels the tap even before a pan starts.
            if (t.hit?.machine !== undefined && !inside(t.hit, x, y)) t.hit = undefined;
            if (!t.scrolled && Math.hypot(dx, dy) <= 10) return;
            t.scrolled = true;
            t.x = x;
            t.y = y;
            return { panX: dx, panY: dy };
        }
        const crossed = t.hit && inside(t.hit, t.x, t.y) !== inside(t.hit, x, y);
        t.x = x;
        t.y = y;
        if (t.hit?.control === 'close') return 'control';
        if (t.toggle !== undefined && t.hit) {
            t.toggle = inside(t.hit, x, y) ? this.toggleCell : -1;
            return 'control';
        }
        if (t.stripStart !== undefined) {
            const dx = x - t.startX;
            if (t.scrolled || Math.hypot(dx, y - t.startY) > 12) {
                t.scrolled = true;
                return { scroll: t.stripStart - dx };
            }
            return crossed ? 'control' : undefined;
        }
        return crossed ? 'control' : 'board';
    }

    readonly machine = (machine: number, x: number, y: number, w: number, h: number, run: () => void) => {
        this.areas.push({ ...this.hitRect(x, y, w, h), run, machine });
    };
    readonly slide = (x: number, y: number, w: number, h: number, slide: (x: number) => void) => {
        this.areas.push({ ...this.hitRect(x, y, w, h), slide });
    };

    hitRect(x: number, y: number, w: number, h: number): Rect {
        const scale = H / (H + this.extraHeight());
        return { x, y: (y + this.hitOffset) * scale, w, h: h * scale };
    }

    pressed(p: Paint, time: number) {
        const t = this.touch, hit = t?.hit;
        if (!p.image || !t || !hit || t.scrolled || hit.control || hit.machine !== undefined ||
            !('run' in hit) || !inside(hit, t.x, t.y)) return p;
        const u = Math.min(1, Math.max(0, (time - this.pressAt) / .09));
        const depth = 1 - .82 * (1 - u) ** 3;
        return pressedPaint(p, (x, y, w, h) => {
            // Match in input space, including the panel's current slide.
            // A warehouse tray and its button share a single tall target.
            if (hit.w > w + 60 || hit.w < w * .56) return 0;
            const rect = this.hitRect(x, y, w, h);
            return inside(hit, rect.x + rect.w / 2, rect.y + rect.h / 2) ? depth : 0;
        });
    }

    get closePressed() {
        const t = this.touch;
        return t?.hit?.control === 'close' && inside(t.hit, t.x, t.y);
    }

    readonly hit: Hit = (x, y, w, h, run, control) => {
        this.areas.push({ ...this.hitRect(x, y, w, h), run, control });
    };

    translated(p: Paint, dy: number, draw: () => void) {
        if (!dy || !p.translated) return draw();
        const previous = this.hitOffset;
        this.hitOffset += dy;
        try { p.translated(dy, draw); } finally { this.hitOffset = previous; }
    }
}
