import type { SkinAtlas } from '../Decor';
import { handoffSeconds, workerStep, type Worker } from './Farm';
import { drawCargo } from './FarmCargo';
import { layout } from './FarmMap';
import { produce, shadow, sprite, type Brush } from './FarmSprites';

const page = 'bear-crew';
export const crewArt: SkinAtlas = {};
for (let i = 0; i < 12; i++) {
    crewArt['farmWorker' + i] = {
        page, rect: [4 + i % 4 * 168, 4 + Math.floor(i / 4) * 168, 160, 160],
    };
}
for (const [i, pose] of [0, 5, 8].entries()) {
    crewArt['farmWorker' + pose + 'Map'] = { page, rect: [4 + i * 32, 508, 24, 24] };
}

const walk = [1, 2, 3, 2];
const size = 73;

export function drawWorker(p: Brush, w: Worker, area: number, x: number, y: number,
                           clock: number, overview: boolean, steps: number, moving: boolean, capacity: number) {
    const loaded = w.bag > 0;
    const picking = !w.returning && w.actionTime > 0;
    const handing = w.returning && loaded && w.actionTime > 0;
    if (overview) {
        const pose = picking ? 5 : loaded ? 8 : 0;
        sprite(p, 'farmWorker' + pose + 'Map', x, y - 35, size, size, 1, 0, !w.right);
        return;
    }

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
    let pose = 0;
    if (handing) pose = handoff < .28 ? 6 : 7;
    else if (picking) pose = remaining > .19 ? 4 : 5;
    else if (walking) pose = loaded ? 8 + step : walk[step];
    else if (loaded) pose = 6;

    sprite(p, shadow, x, y, 64 - lift, 17, .82);
    if (loaded) {
        const layers = Math.min(3, Math.ceil(w.bag * 3 / capacity));
        const backY = pose === 5 ? 20 : pose === 4 ? 24 : 27;
        drawCargo(p, area, false, x - side * (25 + sway), y - backY - lift,
            30, layers, side * (picking ? .23 : .045 * sway));
    }
    sprite(p, 'farmWorker' + pose, x, y - 35 - lift, size, size, 1, 0, side < 0);

    if (handing) {
        // Side intakes mirror with the line. The central mills receive loads from above.
        const reach = Math.min(1, handoff / .28);
        const t = Math.max(0, (handoff - .28) / .72);
        const dx = side * (10 + reach * 19), dy = -20 - reach * 10;
        produce(p, area, x + dx * (1 - t) + (mill.x - intake.x) * t,
            y + dy * (1 - t) + (mill.y - intake.y - 82) * t - 86 * t * (1 - t), 22);
    }
}
