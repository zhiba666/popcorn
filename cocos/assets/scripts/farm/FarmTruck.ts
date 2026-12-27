import type { SkinAtlas } from '../Decor';
import { packet } from './FarmMachines';
import { layout } from './FarmMap';
import { shadow, sprite, type Brush } from './FarmSprites';

const page = 'farm-truck';
export const truckArt: SkinAtlas = {
    truckBody: { page, rect: [4, 4, 576, 228] },
    truckWheel: { page, rect: [4, 240, 100, 100] },
    truckDust: { page, rect: [112, 240, 196, 100] },
    // Redraw the front plank over the bases of the sacks.
    truckRail: { page, rect: [276, 126, 288, 26] },
};

const leave = .26, turnaround = .65, route = layout.truck.x + 520;
export const tripDuration = 1.65;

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

export function truck(p: Brush, x: number, y: number, load: readonly number[], phase: number, paidAge: number) {
    // The empty truck reverses into the same bay after leaving the western camera margin.
    const outbound = phase < turnaround;
    const u = outbound ? Math.max(0, phase - leave) / (turnaround - leave) : (1 - phase) / (1 - turnaround);
    const distance = route * u * u;
    const cx = x - distance, axle = y + 31;
    const suspension = paidAge < .25 ? 4 * Math.sin(paidAge * 42) * Math.exp(-paidAge * 12) : 0;
    const bodyY = axle - 50 + suspension;
    sprite(p, shadow, cx, axle + 21, 302, 42, .72);
    if (distance > 0) dust(p, cx, axle + 22, distance, outbound);
    sprite(p, 'truckBody', cx, bodyY, 288, 114);
    const rotation = distance ? -distance / 22 : 0;
    sprite(p, 'truckWheel', cx - 86.5, axle, 45, 45, 1, rotation);
    sprite(p, 'truckWheel', cx + 95, axle, 45, 45, 1, rotation);
    if (!outbound || !load.length) return;

    // Only the newest paid item pops onto the bed. Dispatch never changes stock.
    const width = load.length === 1 ? 74 : 57;
    for (let i = 0; i < load.length; i++) {
        const u = i === load.length - 1 ? Math.min(1, paidAge / .18) : 1;
        const offset = load.length === 1 || i === 2 ? 64 : i === 0 ? 33 : 95;
        const cy = bodyY + 5 - width * .43 - (i === 2 ? 45 : 0);
        packet(p, load[i], cx + offset, cy - 4 * u * (1 - u) * 30, width * (.76 + .24 * u));
    }
    sprite(p, 'truckRail', cx + 64, bodyY + 10.5, 144, 13);
}
