import type { Item } from '../Game';

export const cx = (i: number) => 375 + ((i % 7) - 3) * 92;
export const cy = (i: number) => 713 + (Math.floor(i / 7) - 4) * 92;
export const flightTime = 0.15;

// Coordinates refer to the center of the tile, including for the moving badges.
export function pose(x: number, y: number, sx = 1, sy = sx, lift = 0) {
    return { x, y, sx, sy, lift };
}
export type Pose = ReturnType<typeof pose>;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

export function held(x: number, y: number, seconds: number): Pose {
    const k = easeOut(Math.min(1, seconds / 0.08));
    const scale = 1 + 0.22 * k;
    return pose(x, y - 24 * k, scale, scale, 24 * k);
}

// Each live item owns at most one animation. A freshly merged item, even in a
// slot that was just filled, never inherits the previous occupant's transform.
export class BoardMotion {
    private active = new Map<Item, { start: number; duration: number; at: (age: number) => Pose }>();

    constructor(private readonly cellX = cx, private readonly cellY = cy) {}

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

    fire(machine: Item, from: number, goods: Item, to: number, now: number, beat = 0) {
        const x = this.cellX(from), y = this.cellY(from), tx = this.cellX(to), ty = this.cellY(to);
        this.active.set(machine, {
            start: now, duration: 0.16,
            at(age) {
                const pulse = Math.sin(Math.PI * age / 0.16);
                const kick = pulse * (1 + beat * 0.13);
                return pose(x, y - 4 * kick, 1 - 0.055 * kick, 1 + 0.1 * kick);
            },
        });
        this.active.set(goods, {
            start: now, duration: flightTime + 0.12,
            at(age) {
                if (age < flightTime) {
                    const t = age / flightTime, arc = Math.sin(Math.PI * t);
                    const lift = 24 * (1 - t) + (40 + beat * 4) * arc;
                    const scale = 0.58 + 0.42 * easeOut(t) + 0.1 * arc;
                    // Bend vertical shots sideways so the path stays visible over the machine.
                    return pose(mix(x, tx, t) + (x === tx ? (beat % 2 ? -21 : 21) * arc : 0),
                        mix(y, ty, t) - lift, scale, scale, lift);
                }
                const t = (age - flightTime) / 0.12;
                const bounce = Math.sin(2 * Math.PI * t) * (1 - t);
                return pose(tx, ty + 4 * bounce, 1 + 0.13 * bounce, 1 - 0.16 * bounce);
            },
        });
    }

    merge(result: Item, to: number, now: number, streak = 0) {
        const bounce = 0.23 + 0.035 * streak;
        const x = this.cellX(to), y = this.cellY(to);
        this.active.set(result, {
            start: now, duration: 0.26,
            at(age) {
                const scale = age < 0.11
                    ? mix(0.8, 1 + bounce, Math.sin(age / 0.11 * Math.PI / 2))
                    : 1 + bounce * Math.cos((age - 0.11) / 0.15 * Math.PI) * (0.26 - age) / 0.15;
                return pose(x, y, scale);
            },
        });
    }

    land(item: Item, start: Pose, to: number, now: number, kind: 'drop' | 'swap' | 'return') {
        const duration = kind === 'return' ? 0.17 : kind === 'swap' ? 0.15 : 0.13;
        const x = this.cellX(to), y = this.cellY(to);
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
