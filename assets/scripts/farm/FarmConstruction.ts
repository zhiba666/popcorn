import { clamp } from './Farm';
import { layout } from './FarmMap';
import { produce, shadow, spark, sprite, type Brush } from './FarmSprites';

export type BuildTimes = { mill: number; packer: number; belt: number };
export const buildSeconds = .78;

// Cut only on the existing housing seams. All crops are fixed so Creator can
// cache a handful of frames regardless of the player's zoom and frame rate.
const parts = {
    mill: { id: 'cropMill', width: 249, height: 223, sw: 468, seams: [0, 112, 324, 489] },
    packer: { id: 'boxPress', width: 228, height: 219, sw: 489, seams: [0, 147, 329, 492] },
};

function landing(age: number, delay: number) {
    const t = (age - delay) / .32;
    if (t < 0) return 1;
    if (t < 1) return 1 - t * t;
    if (t < 1.6) return .105 * Math.sin((t - 1) * Math.PI / .6);
    return 0;
}

export function glints(p: Brush, x: number, y: number, size: number, t: number, overview: boolean) {
    if (t <= 0 || t >= 1) return;
    const glow = Math.sin(t * Math.PI);
    const count = overview ? 1 : 5;
    for (let j = 0; j < count; j++) {
        const dx = (j % 2 ? 1 : -1) * (j + 1) * .11;
        const side = size * glow * (j % 2 ? .23 : .33);
        sprite(p, spark, x + dx * size * (.48 + t), y - size * (.12 + t * (.3 + j % 3 * .16)),
            side, side, glow, t * 1.4 + j);
    }
}

export function assemble(p: Brush, kind: keyof BuildTimes, area: number, ox: number, oy: number,
                         overview: boolean, times?: BuildTimes) {
    const age = times?.[kind] ?? Infinity;
    if (age >= buildSeconds || age < 0) return false;
    const { mill, packer } = layout.fields[area];
    if (kind === 'belt') {
        const x = (mill.x + packer.x) / 2 + ox, y = mill.y + oy;
        const w = Math.abs(packer.x - mill.x) - (mill.w + packer.w) / 2 + 88;
        if (!overview) sprite(p, shadow, x, y + 76, w - 8, 36, .58);
        for (let j = 0; j < 3; j++) {
            const t = age - (j === 1 ? 0 : .12);
            if (t <= 0) continue;
            p.image('conveyor', x + (j - 1) * w / 3, y + 39 - 65 * landing(t, 0),
                w / 3 + .35, 87, Math.min(1, t * 9), 0, false, undefined, [j * 199, 0, 199, 165]);
        }
        glints(p, x, y + 42, 142, (age - .42) / .36, overview);
        return true;
    }

    const origin = kind === 'mill' ? mill : packer;
    const { id, width, height, sw, seams } = parts[kind];
    const x = origin.x + ox, y = origin.y + oy + (kind === 'mill' ? 13 : 12);
    sprite(p, shadow, x, y + 101, width * 1.06, 45, .4 + .32 * Math.min(1, age * 3));
    for (let j = 2; j >= 0; j--) {
        const elapsed = age - (2 - j) * .1;
        if (elapsed <= 0) continue;
        const dy = landing(elapsed, 0) * (78 - 12 * j);
        const sy = seams[j], sh = seams[j + 1] - sy;
        const alpha = clamp(elapsed / .115, 0, 1);
        const cy = y - height / 2 + height * (sy + sh / 2) / seams[3] - dy;
        p.image(id, x, cy, width, height * sh / seams[3] + .35, alpha, 0, false, undefined, [0, sy, sw, sh]);
        if (kind === 'mill' && j === 1)
            produce(p, area, x - width * .006, y + height * .026 - dy, width * .226, alpha);
    }
    const dust = (age - .32) / .35;
    if (!overview && dust > 0 && dust < 1) {
        for (const dir of [-1, 1])
            sprite(p, 44, x + dir * (72 + dust * 62), y + 98 - dust * 25, 51 + dust * 24, 37, .68 * (1 - dust));
    }
    glints(p, x, y + 45, 203, (age - .45) / .33, overview);
    return true;
}
