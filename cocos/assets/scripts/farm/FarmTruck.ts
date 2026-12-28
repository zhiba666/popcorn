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

for (let i = 0; i < 4; ++i) {
    truckArt['driver' + i] = { page: 'farm-controls', rect: [419 + i % 2 * 91, 1419 + (i >> 1) * 98, 82, 90] };
}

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

export type Parcel = { area: number; at: number; byHand: boolean };
export const loadingArc = .37;

export function truck(p: Brush, x: number, y: number, load: readonly Parcel[], phase: number, paidAge: number, clock: number) {
    // The empty truck reverses into the same bay after leaving the western camera margin.
    const outbound = phase < turnaround;
    const u = outbound ? Math.max(0, phase - leave) / (turnaround - leave) : (1 - phase) / (1 - turnaround);
    const distance = route * u * u;
    const cx = x - distance, axle = y + 31;
    const strike = paidAge - loadingArc;
    const suspension = strike >= 0 && strike < .28 ? 6 * Math.sin(strike * 42) * Math.exp(-strike * 12) : 0;
    const bodyY = axle - 50 + suspension;
    sprite(p, shadow, cx, axle + 21, 302, 42, .72);
    if (distance > 0) dust(p, cx, axle + 22, distance, outbound);
    sprite(p, 'truckBody', cx, bodyY, 288, 114);
    // Turn towards the bay for each sack, then check the road before
    // the wheels start rolling. The driver's paws stay on the window lip.
    const driving = phase >= leave - .042;
    const wave = !driving && paidAge > .055 && paidAge < .38;
    const blink = paidAge < .055 || clock % 4.75 > 4.6;
    const pose = driving ? 3 : wave ? 2 : blink ? 1 : 0;
    const h = (driving ? 28 : wave ? 31 : 29) + .6 * Math.sin(clock * 3.1);
    sprite(p, 'driver' + pose, cx - (outbound ? 45 : 43), bodyY - 4 - h / 2,
        wave ? 29 : 27, h, 1, wave ? .065 * Math.sin(paidAge * 29) : 0, !outbound);
    if (wave) {
        const t = (paidAge - .055) / .325, d = Math.sin(t * Math.PI) * 18;
        sprite(p, 'farm37', cx - 29, bodyY - 19 - t * 14, d, d, 1, t);
    }
    const rotation = distance ? -distance / 22 : 0;
    sprite(p, 'truckWheel', cx - 86.5, axle, 45, 45, 1, rotation);
    sprite(p, 'truckWheel', cx + 95, axle, 45, 45, 1, rotation);
    if (!outbound || !load.length) return;

    // The player lifts from the left stack. The hired loader pitches from
    // the right paw, outside the stock sign. All sacks land before departure.
    for (let i = 0; i < load.length; i++) {
        const { area, at, byHand } = load[i], age = clock - at;
        const u = Math.min(1, age / loadingArc), arc = u * (1 - u) * 4;
        const settle = Math.min(1, Math.max(0, age - loadingArc) / .12);
        const width = load.length === 1 ? 74 : 57;
        const offset = load.length === 1 || i === 2 ? 64 : i === 0 ? 33 : 95;
        const tx = cx + offset, ty = bodyY + 5 - width * .43 - (i === 2 ? 45 : 0);
        const sx = x + layout.dispatch.x - layout.truck.x + (byHand ? -203 : 150);
        const sy = y + layout.dispatch.y - layout.truck.y - (byHand ? 40 : 105);
        const drift = byHand ? -1 : 1;
        const travel = u * u * (3 - 2 * u);
        const px = sx + (tx - sx) * travel + drift * (byHand ? 30 : 44) * arc;
        const py = sy + (ty - sy) * u - (byHand ? 241 : 151) * arc - 7 * Math.sin(Math.PI * settle);
        const w = width + ((byHand ? 72 : 38) - width) * (1 - u) + 10 * arc;
        packet(p, area, px, py, w, drift * .28 * arc);
        if (settle > 0 && settle < 1) {
            const size = 21 * Math.sin(Math.PI * settle);
            sprite(p, 'farm37', tx + 27, ty - 8 - 26 * settle, size, size, 1, settle);
        }
    }
    sprite(p, 'truckRail', cx + 64, bodyY + 10.5, 144, 13);
}
