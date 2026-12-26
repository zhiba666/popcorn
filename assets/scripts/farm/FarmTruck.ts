import type { SkinAtlas } from '../Decor';
import { parcel } from './FarmMachines';
import { layout } from './FarmMap';
import { shadow, sprite, type Brush } from './FarmSprites';

const page = 'farm-truck';
export const truckArt: SkinAtlas = {
    truckBody: { page, rect: [4, 4, 576, 228] },
    truckWheel: { page, rect: [4, 240, 100, 100] },
    truckDust: { page, rect: [112, 240, 196, 100] },
    // Redraw the front plank over the bottom of the cartons.
    truckRail: { page, rect: [276, 126, 288, 26] },
};

const leave = .26, turnaround = .65, route = layout.dispatch.x + 520;
const landing = .18, stagger = .02;

function dust(p: Brush, x: number, y: number, distance: number, outbound: boolean) {
    // Space the puffs along the road rather than emitting one per frame.
    const trail = (outbound ? distance : route - distance) - 24;
    const dir = outbound ? 1 : -1;
    for (let i = Math.floor(trail / 180); i >= 0; i--) {
        const age = (trail - i * 180) / 270;
        if (age >= 1) break;
        const size = 34 + 38 * age;
        const alpha = .6 * Math.sin(age * Math.PI) * Math.min(1, distance / 140);
        sprite(p, 'truckDust', x + dir * (94 + 236 * age), y - 7 - 10 * age,
            size, size * .51, alpha, 0, !outbound);
    }
}

export function truck(p: Brush, x: number, y: number, area: number, phase: number,
                      overview = false, extras: readonly number[] = []) {
    // The empty truck reverses into the same bay after leaving the western camera margin.
    const outbound = phase < turnaround;
    const u = outbound ? Math.max(0, phase - leave) / (turnaround - leave) : (1 - phase) / (1 - turnaround);
    const distance = route * u * u;
    const cx = x - distance, axle = y + 31;
    const count = overview ? 1 : 1 + Math.min(2, extras.length);
    let suspension = 0;
    if (!overview && outbound) {
        for (let i = 0; i < count; i++) {
            const time = phase - landing - stagger * i;
            if (time > 0) suspension += 3.8 * Math.sin(time * 104) * Math.exp(-time * 33);
        }
    }
    const bodyY = axle - 50 + suspension;
    if (!overview) {
        sprite(p, shadow, cx, axle + 21, 302, 42, .72);
        if (distance > 0) dust(p, cx, axle + 22, distance, outbound);
    }
    sprite(p, 'truckBody', cx, bodyY, 288, 114);
    const rotation = overview || !distance ? 0 : -distance / 22;
    sprite(p, 'truckWheel', cx - 86.5, axle, 45, 45, 1, rotation);
    sprite(p, 'truckWheel', cx + 95, axle, 45, 45, 1, rotation);
    if (!outbound) return;

    // The incoming parcel starts at dispatch. A pair sits side by side, with
    // the third centred on their lids. All three then move with the suspension.
    const width = count === 1 ? 78 : 60;
    for (let i = 0; i < count; i++) {
        const t = Math.min(1, Math.max(0, (phase - i * stagger) / landing));
        const offset = count === 1 || i === 2 ? 64 : i === 0 ? 33 : 95;
        const base = bodyY + 5 - width * .32 - (i === 2 ? width * .77 : 0);
        const cy = y + (base - y) * t - 4 * t * (1 - t) * (i === 2 ? 62 : 44);
        parcel(p, i === 0 ? area : extras[i - 1], cx + offset * t, cy, 70 + (width - 70) * t);
    }
    if (phase >= .15) sprite(p, 'truckRail', cx + 64, bodyY + 10.5, 144, 13);
}
