import type { SkinAtlas } from '../Decor';
import { handoffSeconds, workerStep, type Farm, type Worker } from './Farm';
import { drawCargo } from './FarmCargo';
import { layout, type Spot } from './FarmMap';
import { produce, shadow, sprite, type Brush } from './FarmSprites';

const page = 'bear-crew';
export const crewArt: SkinAtlas = {};
for (let i = 0; i < 28; i++) {
    crewArt['farmWorker' + i] = {
        page, rect: [4 + i % 4 * 168, 4 + Math.floor(i / 4) * 168, 160, 160],
    };
}

const walk = [1, 2, 3, 2];
const size = 73;
const approaching = [12, 15, 14, 13];
type Direction = 'across' | 'away' | 'toward';
type Stride = Spot & {
    // Intrinsic coordinates are independent of the display offset in a group.
    cx: number; cy: number; offset: number; steps: number; moving: boolean;
    direction: Direction; index: number;
};

// The simulation advances workers on quarter seconds. Follow each new
// destination over one beat at a steady pace, with a shorter ease into a stop.
export class CrewMotion extends WeakMap<Worker, Stride> {
    private clock = 0;

    follow(farm: Farm, dt: number) {
        const elapsed = farm.clock - this.clock;
        this.clock = farm.clock;
        const snap = !dt || elapsed < 0 || elapsed >= workerStep;
        const phase = (farm.clock + 1e-8) % workerStep;
        const blend = snap ? 1 : 1 - Math.exp(-dt * 20);
        for (const {workers} of farm.fields) {
            for (let i = 0; i < workers.length; ++i) {
                const w = workers[i];
                let a = this.get(w);
                if (!a) {
                    a = { x: w.x, y: w.y, cx: w.x, cy: w.y, steps: 0, index: i, moving: false,
                        direction: 'across', offset: 0 };
                    this.set(w, a);
                }
                const dx = w.x - a.cx, dy = w.y - a.cy;
                const remaining = Math.max(0, (w.actionTime > 0 ? .087 : workerStep) - phase);
                const delta = elapsed || dt;
                const fraction = snap || delta >= remaining ? 1 : delta / remaining;
                const travel = Math.hypot(dx, dy) * fraction;
                a.cx += dx * fraction;
                a.cy += dy * fraction;
                a.moving = dt > 0 && travel > dt * 4;
                if (a.moving) {
                    a.steps += travel;
                    const steep = Math.abs(dy) > Math.abs(dx) * (a.direction === 'across' ? 1.22 : .86);
                    a.direction = !steep ? 'across' : dy < 0 ? 'away' : 'toward';
                }
            }
            // Up to three bears can use the same gate or hopper. Split the
            // space evenly, retaining their lane order through an exact tie.
            for (let i = 0; i < workers.length; ++i) {
                const a = this.get(workers[i])!;
                let lane = 0;
                for (let j = 0; j < workers.length; ++j) {
                    if (j === i) continue;
                    const b = this.get(workers[j])!;
                    const dx = a.cx - b.cx;
                    const gap = 56 - Math.abs(dx), near = 1 - Math.abs(a.cy - b.cy) / 68;
                    if (gap <= 0 || near <= 0) continue;
                    const left = Math.abs(dx) < 4 ? i < j : dx < 0;
                    lane += (left ? -.5 : .5) * gap * near;
                }
                a.offset += (lane - a.offset) * blend;
                a.x = a.cx + a.offset;
                a.y = a.cy;
            }
        }
    }
}

// Resting, waving and celebration poses share the same foot pivot. Reuse
// them at the dock, in the employee ledger and in the fields.
export function crewIdle(t: number) {
    const beat = t % 9;
    if (beat > 6.1 && beat < 6.86) return Math.floor((beat - 6.1) * 6) % 2 ? 22 : 21;
    return t % 3.17 > 3.03 ? 20 : 0;
}

export function staffPortrait(p: Brush, x: number, y: number, size: number, clock: number,
                              age?: number, opacity = 1) {
    const cheer = age !== undefined && age >= 0 && age < .56;
    let pose = opacity === 1 ? crewIdle(clock) : 0, lift = 0;
    if (cheer) {
        const u = (age - .083) / .29;
        pose = u < 0 ? 23 : u < 1 ? 24 : u < 1.24 ? 23 : 25;
        if (u > 0 && u < 1) lift = size * .18 * 4 * u * (1 - u);
    }
    sprite(p, 'farmWorker' + pose, x, y - lift, size, size, opacity);
}

export function drawWorker(p: Brush, w: Worker, area: number, x: number, y: number,
                           clock: number, steps: number, moving: boolean, capacity: number,
                           strideInfo?: Stride, visualClock = clock) {
    const loaded = w.bag > 0;
    const picking = !w.returning && w.actionTime > 0;
    const handing = w.returning && loaded && w.actionTime > 0;

    // Farm.work updates the remaining action time on quarter-second boundaries.
    // Interpolate the pose between beats, leaving inventory changes to the simulation.
    const remaining = Math.max(0, w.actionTime - (clock + 1e-8) % workerStep);
    const handoff = handing ? Math.max(0, 1 - remaining / handoffSeconds) : 0;
    const { mill, intake } = layout.fields[area];
    const side = handing && mill.x !== intake.x ? Math.sign(mill.x - intake.x) : w.right ? 1 : -1;
    const walking = moving && !handing && !picking;
    const stride = steps / 17;
    const step = Math.floor(stride) % 4;
    const lift = walking ? Math.sin(stride * Math.PI / 2) ** 2 * (loaded ? 1.2 : 2.4) : 0;
    const sway = walking ? Math.sin(stride * Math.PI / 2) : 0;
    const away = walking && strideInfo?.direction === 'away';
    const toward = walking && strideInfo?.direction === 'toward';
    let pose = crewIdle(visualClock + area * .39 + (strideInfo?.index ?? 0) * .68);
    if (handing) pose = handoff < .28 ? 6 : 7;
    else if (picking) pose = remaining > .19 ? 4 : 5;
    else if (away) pose = 16 + step;
    else if (toward) pose = approaching[step];
    else if (walking) pose = loaded ? 8 + step : walk[step];
    else if (loaded) pose = 6;

    sprite(p, shadow, x, y, 64 - lift, 17, .82);
    if (loaded && !away) {
        const layers = Math.min(3, Math.ceil(w.bag * 3 / capacity));
        const backY = pose === 5 ? 20 : pose === 4 ? 24 : 27;
        drawCargo(p, area, false, x - side * (25 + sway), y - backY - lift,
            30, layers, side * (picking ? .23 : .045 * sway));
    }
    sprite(p, 'farmWorker' + pose, x, y - 35 - lift, size, size, 1, 0, side < 0);

    if (loaded && away) {
        drawCargo(p, area, false, x - side * (6 + sway), y - 26 - lift, 31,
            Math.min(3, Math.ceil(w.bag * 3 / capacity)), side * sway * .07);
    }

    if (handing) {
        // The intake faces the worker’s field. The hopper stays upright on both rows.
        const reach = Math.min(1, handoff / .28);
        const t = Math.max(0, (handoff - .28) / .72);
        const dx = side * (10 + reach * 19), dy = -20 - reach * 10;
        produce(p, area, x + dx * (1 - t) + (mill.x - intake.x - (strideInfo?.offset ?? 0)) * t,
            y + dy * (1 - t) + (mill.y - intake.y - 82) * t - 86 * t * (1 - t), 22);
    }
}
