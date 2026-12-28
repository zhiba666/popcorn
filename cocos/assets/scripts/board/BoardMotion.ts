import { columns, holdInterval } from '../Config';
import type { Item } from '../Game';
import { boardGoodsSize } from '../Paint';
import { W } from '../Viewport';

// Grow up from the lower edge. Touch, flight paths, and the frame share this grid.
export const tileSize = 96, rows = 9;
export const boardWidth = columns * tileSize, boardHeight = rows * tileSize;
export const tileLeft = (W - boardWidth) / 2, tileTop = 1183 - boardHeight;
export const cx = (i: number) => tileLeft + (i % columns + .5) * tileSize;
export const cy = (i: number) => tileTop + (Math.floor(i / columns) + .5) * tileSize;
export function cellAt(x: number, y: number) {
    const c = Math.floor((x - tileLeft) / tileSize), r = Math.floor((y - tileTop) / tileSize);
    return c < 0 || c >= columns || r < 0 || r >= rows ? -1 : r * columns + c;
}
export const flightTime = 0.15;
export const mergeContact = .075;
export const locateDuration = 2.6;

// Coordinates refer to the center of the tile, including for the moving badges.
export function pose(x: number, y: number, sx = 1, sy = sx, lift = 0) {
    return { x, y, sx, sy, lift };
}
type Transform = ReturnType<typeof pose>;
export type Pose = Transform & {
    lever?: number;
    switchDown?: boolean;
    turn?: number;
    blocked?: number;
    transfer?: number;
    incoming?: { item: Item; x: number; y: number; size: number };
    fusion?: { item: Item; from: Transform; target: Transform };
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const spring = (t: number) => Math.sin(2 * Math.PI * t) * (1 - t);
const hoverDuration = .09;

// Visual attraction only. Drop tests always use the original tile.
export function attracted(cell: number, x: number, y: number, seconds: number): Pose {
    const hover = Math.min(1, Math.max(0, seconds / hoverDuration));
    return pose(mix(cx(cell), x, .16 * hover), mix(cy(cell), y - 18, .16 * hover), 1 + .14 * hover);
}

export function held(x: number, y: number, seconds: number, chest = -1, hoverTime = 0): Pose {
    const k = easeOut(Math.min(1, seconds / 0.08));
    const scale = 1 + 0.22 * k;
    if (chest >= 0) {
        // Keep the mouth of the chest and its inventory visible beneath the snack.
        const t = easeOut(Math.min(1, hoverTime / hoverDuration));
        const size = mix(scale, .66, t);
        return pose(mix(x, cx(chest), t), mix(y - 24 * k, cy(chest) - 53, t), size, size, mix(24 * k, 53, t));
    }
    return pose(x, y - 24 * k, scale, scale, 24 * k);
}

export class HeldMotion {
    private start: number;
    private chest = -1;
    private changed = 0;
    private offset?: Transform;

    constructor(startTime: number) { this.start = startTime; }

    hover(x: number, y: number, chest: number, now: number) {
        if (chest === this.chest) return;
        // Keep only the current difference from a free drag. Crossing the lip again
        // mid-transition carries this pose forward without queuing earlier moves.
        const at = this.sample(x, y, now), free = held(x, y, now - this.start);
        this.offset = pose(at.x - free.x, at.y - free.y, at.sx - free.sx, at.sy - free.sy, at.lift - free.lift);
        this.chest = chest;
        this.changed = now;
    }

    sample(x: number, y: number, now: number): Pose {
        const elapsed = now - this.changed;
        const at = held(x, y, now - this.start, this.chest, elapsed);
        if (this.offset && elapsed < hoverDuration) {
            const weight = (1 - elapsed / hoverDuration) ** 3;
            at.x += this.offset.x * weight;
            at.y += this.offset.y * weight;
            at.sx += this.offset.sx * weight;
            at.sy += this.offset.sy * weight;
            at.lift += this.offset.lift * weight;
        }
        return at;
    }
}

// Each live item owns at most one animation. A freshly merged item, even in a
// slot that was just filled, never inherits the previous occupant's transform.
export class BoardMotion {
    private active = new Map<Item, { start: number; duration: number; at: (age: number) => Pose }>();

    get playing() { return this.active.size > 0; }

    advance(now: number) {
        for (const [item, motion] of this.active) {
            if (now - motion.start >= motion.duration) this.active.delete(item);
        }
    }

    clear() { this.active.clear(); }
    stop(item: Item) { this.active.delete(item); }

    sample(item: Item, now: number) {
        const motion = this.active.get(item);
        return motion?.at(now - motion.start);
    }

    // Game state changes on the tap. Sampling first allows an immediate undo
    // to catch the same piece in flight, even across several rapid reversals.
    discard(item: Item, cell: number, now: number, binY: number, undo = false) {
        const home = pose(cx(cell), cy(cell)), bin = pose(606, binY, .18);
        const from = this.sample(item, now) ?? (undo ? bin : home);
        const to = undo ? home : bin;
        const distance = Math.hypot(to.x - from.x, to.y - from.y);
        const travel = .12 + Math.min(.22, distance * .00025);
        const settle = .14;
        const bend = Math.min(42, distance * .12) * (home.x > 560 ? -1 : 1);
        const rise = Math.min(52, distance * .16);
        this.active.set(item, {
            start: now, duration: travel + (undo ? settle : 0),
            at(age) {
                if (age >= travel) {
                    if (!undo) return bin;
                    const bounce = spring(Math.min(1, (age - travel) / settle));
                    return pose(to.x, to.y + 6 * bounce, 1 + .15 * bounce, 1 - .18 * bounce);
                }
                const u = Math.max(0, age / travel);
                const t = u * u * (3 - 2 * u), arc = 4 * t * (1 - t);
                const size = undo ? easeOut(t) : t * t;
                const at: Pose = pose(mix(from.x, to.x, t) + bend * arc, mix(from.y, to.y, t) - rise * arc,
                    mix(from.sx, to.sx, size) * (1 - .09 * arc),
                    mix(from.sy, to.sy, size) * (1 + .05 * arc), mix(from.lift, to.lift, t) + rise * arc);
                at.transfer = arc;
                return at;
            },
        });
    }

    respond(item: Item, cell: number, now: number, kind: 'turn' | 'blocked') {
        const x = cx(cell), y = cy(cell);
        const duration = kind === 'turn' ? .32 : .24;
        const previous = this.sample(item, now);
        this.active.set(item, {
            start: now, duration,
            at(age) {
                const t = Math.min(1, age / duration), k = easeOut(t);
                const at: Pose = pose(mix(previous?.x ?? x, x, k), mix(previous?.y ?? y, y, k),
                    mix(previous?.sx ?? 1, 1, k), mix(previous?.sy ?? 1, 1, k));
                if (kind === 'blocked') {
                    at.x += 6 * Math.sin(t * 4 * Math.PI) * (1 - t);
                    at.blocked = Math.sin(Math.PI * t);
                } else {
                    at.turn = t;
                    const pop = spring(t);
                    at.sx -= .06 * pop;
                    at.sy += .11 * pop;
                    at.y -= 3 * pop;
                }
                return at;
            },
        });
    }

    fire(machine: Item, from: number, goods: Item, to: number, now: number, beat = 0, repeating = false) {
        const x = cx(from), y = cy(from), tx = cx(to), ty = cy(to);
        const dispenser = machine.kind === 'source';
        const recoil = repeating ? holdInterval : .17;
        const settle = repeating ? .095 : .135;
        // A repeat can arrive a fraction of a frame early. Carry that last bit of recoil into the new stroke.
        const previous = repeating ? this.sample(machine, now) : undefined;
        this.active.set(machine, {
            start: now, duration: recoil,
            at(age) {
                const t = Math.min(1, age / recoil);
                const compression = Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t)
                    * (repeating ? .075 + .004 * beat : .11);
                const squash = compression + (1 - (previous?.sy ?? 1)) * (1 - t) ** 3;
                const at: Pose = pose(x, y + 29 * squash, 1 + .62 * squash, 1 - squash);
                if (dispenser) {
                    const pull = t >= .67 ? 0 : Math.sin(Math.PI * t / .67) ** 2;
                    at.lever = mix((previous?.lever ?? 0) * (1 - t) ** 3, 1, pull);
                }
                return at;
            },
        });
        // Launch from the brass spout or the chest lid.
        const outletX = dispenser ? x - 5 : x, outletY = dispenser ? y + 9 : y - 14;
        this.active.set(goods, {
            start: now, duration: flightTime + settle,
            at(age) {
                if (age < flightTime) {
                    const t = age / flightTime, arc = 4 * t * (1 - t);
                    const lift = (repeating ? 35 + 2 * beat : 44) * arc;
                    const scale = mix(.23, 1, easeOut(t)) + .08 * arc;
                    const bend = x === tx ? (beat % 2 ? -24 : 24) * arc : 0;
                    return pose(mix(outletX, tx, t) + bend, mix(outletY, ty, t) - lift,
                        scale * (1 - .065 * arc), scale * (1 + .065 * arc), lift);
                }
                const bounce = spring((age - flightTime) / settle);
                return pose(tx, ty + 5 * bounce, 1 + .14 * bounce, 1 - .17 * bounce);
            },
        });
    }

    store(chest: Item, goods: Item, from: Pose, to: number, now: number) {
        // The inventory has already changed. Bind the remaining flight to the
        // chest so moving it again immediately cancels both parts of the motion.
        const x = cx(to), y = cy(to);
        this.active.set(chest, {
            start: now, duration: .29,
            at(age) {
                if (age < .13) {
                    const t = age / .13;
                    // A quick release may happen before the hover animation has raised the piece.
                    const arc = Math.max(0, from.y - y + 53) * .6 * Math.sin(Math.PI * t);
                    return { ...pose(x, y), incoming: { item: goods, x: mix(from.x, x, easeOut(t)),
                        y: mix(from.y, y - 12, t * t) - arc, size: boardGoodsSize(goods.level) * from.sx * (1 - t * t) } };
                }
                const bounce = spring((age - .13) / .16);
                return pose(x, y + 4 * bounce, 1 + .09 * bounce, 1 - .12 * bounce);
            },
        });
    }

    merge(result: Item, to: number, now: number, streak = 0, from?: Pose, ingredient?: Item, targetStart?: Pose) {
        const x = cx(to), y = cy(to);
        const contact = from && ingredient ? mergeContact : 0;
        const target = targetStart ?? pose(x, y);
        const dx = (from?.x ?? x) - target.x, dy = (from?.y ?? y) - target.y;
        // Wind up along the approach axis. Nearly coincident pieces need less separation.
        const spread = 10 / Math.max(16, Math.hypot(dx, dy));
        const bounce = .3 + .034 * streak;
        this.active.set(result, {
            start: now, duration: .26,
            at(age) {
                // Only the new item owns the animation. Both old images use plain transforms
                // so a second drag or a chain merge can interrupt this one immediately.
                if (age < contact && from && ingredient) {
                    const t = age / contact, k = t * t * (3 - 2 * t);
                    const pull = spread * Math.sin(Math.PI * t);
                    return { ...pose(x, y, 1, 1, 8), fusion: {
                        item: ingredient,
                        from: pose(mix(from.x, x, k) + dx * pull, mix(from.y, y + 5, k) + dy * pull,
                            mix(from.sx, .9, k), mix(from.sy, .65, k), from.lift * (1 - k)),
                        target: pose(mix(target.x, x, k) - dx * pull, mix(target.y, y + 5, k) - dy * pull,
                            mix(target.sx, .9, k), mix(target.sy, .65, k), target.lift * (1 - k)),
                    } };
                }
                const t = (age - contact) / (.26 - contact);
                const rise = easeOut(Math.min(1, t / .4)), pop = spring(t) * (1 - t);
                return pose(x, y + 5 * (1 - rise) - 5 * pop,
                    mix(.9, 1, rise) + bounce * pop, mix(.65, 1, rise) + (bounce + .09) * pop);
            },
        });
    }

    land(item: Item, start: Pose, to: number, now: number, kind: 'drop' | 'swap' | 'return') {
        const duration = kind === 'return' ? 0.17 : kind === 'swap' ? 0.15 : 0.13;
        const x = cx(to), y = cy(to);
        const dx = x - start.x, dy = y - start.y;
        const bend = kind === 'swap' ? 22 / Math.max(1, Math.hypot(dx, dy)) : 0;
        this.active.set(item, {
            start: now, duration,
            at(age) {
                const t = age / duration, k = easeOut(t);
                const arc = Math.sin(Math.PI * t) * bend;
                const squash = 0.1 * Math.sin(Math.PI * Math.max(0, (t - 0.4) / 0.6));
                return pose(start.x + dx * k - dy * arc, start.y + dy * k + dx * arc + 28 * squash,
                    mix(start.sx, 1, k) + squash, mix(start.sy, 1, k) - squash, start.lift * (1 - k));
            },
        });
    }
}
