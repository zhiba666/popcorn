import { clamp, harvestKinds } from './Farm';
import { layout } from './FarmMap';
import { shadow, spark, sprite, type Brush } from './FarmSprites';
import { machineFrames, millSize } from './FarmRenders';

export type BuildTimes = { mill: number };
export const buildSeconds = .78;

// The built-in badges and foundations move with their respective housings.
// Both delivery paths and the shelf use this same set of sprite-local ports.
const width = 264, scale = width / millSize;
const local = (v:number) => (v - millSize/2) * scale;
export const millSkins = harvestKinds.map((kind, i) => {
    const {rim:[u,v,w,h], inlet, outlet, span} = machineFrames[kind];
    return {
        id:'cropMill' + i, site:kind + 'Site', lip:'hopperRim' + i, width, height:width,
        rimX:local(u+w/2), rimY:local(v+h/2), rimW:w*scale, rimH:h*scale,
        inletX:local(inlet[0]), inlet:local(inlet[1]), span:span*scale,
        outletX:local(outlet[0]), outlet:local(outlet[1]),
    };
});
const seams = [0, 100, 212, millSize];

function landing(age: number, delay: number) {
    const t = (age - delay) / .32;
    if (t < 0) return 1;
    if (t < 1) return 1 - t * t;
    if (t < 1.6) return .105 * Math.sin((t - 1) * Math.PI / .6);
    return 0;
}

export function glints(p: Brush, x: number, y: number, size: number, t: number) {
    if (t <= 0 || t >= 1) return;
    const glow = Math.sin(t * Math.PI);
    for (let j = 0; j < 5; j++) {
        const dx = (j % 2 ? 1 : -1) * (j + 1) * .11;
        const side = size * glow * (j % 2 ? .23 : .33);
        sprite(p, spark, x + dx * size * (.48 + t), y - size * (.12 + t * (.3 + j % 3 * .16)),
            side, side, glow, t * 1.4 + j);
    }
}

export function assemble(p: Brush, kind: keyof BuildTimes, area: number, ox: number, oy: number, times?: BuildTimes) {
    const age = times?.[kind] ?? Infinity;
    if (age >= buildSeconds || age < 0) return false;
    const { mill: origin } = layout.fields[area];
    const { id, width, height } = millSkins[area];
    const x = origin.x + ox, y = origin.y + oy;
    sprite(p, shadow, x, y + 101, width * 1.06, 45, .4 + .32 * Math.min(1, age * 3));
    for (let j = 2; j >= 0; j--) {
        const elapsed = age - (2 - j) * .1;
        if (elapsed <= 0) continue;
        const dy = landing(elapsed, 0) * (78 - 12 * j);
        const sy = seams[j], sh = seams[j + 1] - sy;
        const alpha = clamp(elapsed / .115, 0, 1);
        const cy = y - height / 2 + height * (sy + sh / 2) / seams[3] - dy;
        p.image(id, x, cy, width, height * sh / seams[3] + .35, alpha, 0, false, undefined,
            [0, sy, millSize, sh]);
    }
    const dust = (age - .32) / .35;
    if (dust > 0 && dust < 1) {
        for (const dir of [-1, 1])
            sprite(p, 'soilDust', x + dir * (72 + dust * 62), y + 98 - dust * 25, 51 + dust * 24, 37, .68 * (1 - dust));
    }
    glints(p, x, y + 45, 203, (age - .45) / .33);
    return true;
}
