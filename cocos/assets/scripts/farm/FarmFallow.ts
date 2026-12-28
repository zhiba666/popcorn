import type { SkinAtlas } from '../Decor';
import type { Field } from './Farm';
import type { Brush } from './FarmSprites';

type Rect = SkinAtlas[string]['rect'];
const page = 'fallow';
export const fallowArt: SkinAtlas = {};

function frame(id: string, rect: Rect) {
    fallowArt[id] = { page, rect };
    return id;
}
const meadow = frame('fallowMeadow', [8, 8, 340, 472]);
const straw = frame('fallowStraw', [356, 8, 340, 472]);
const marsh = frame('fallowMarsh', [8, 488, 688, 272]);
const lock = frame('fallowLock', [988, 556, 184, 212]);
const opened = frame('fallowOpen', [1260, 692, 84, 100]);
const grass = frame('fallowGrass', [1260, 556, 180, 126]);
const props = {
    corn: 'fallowRake',
    milk: frame('fallowTrough', [712, 8, 264, 203]),
    cane: frame('fallowFlume', [986, 8, 264, 259]),
    berry: frame('fallowBasket', [1260, 8, 264, 229]),
    rice: frame('fallowPond', [712, 282, 264, 254]),
    nut: frame('fallowStump', [986, 282, 264, 197]),
    wheat: frame('fallowRake', [1260, 282, 264, 242]),
    cocoa: frame('fallowCrate', [712, 556, 264, 220]),
};

// The meadow is also drawn over a newly planted field during reclamation.
// Keep all props in the ground layer, so a departing player always stays in front.
export function fallow(p: Brush, field: Field, ox: number, oy: number, age = 0, time = 0) {
    const { kind, width: w, height: h, gap, x, y } = field.plot;
    if (age >= .92) return;
    const cx = x + ox, cy = y + oy, side = field.gate.y > y ? 1 : -1;
    const next = !field.open && field.canUnlock();
    const ground = kind === 'corn' || kind === 'wheat' || kind === 'nut' ? straw : meadow;
    const prop = props[kind];
    // Sweep away old ground from the gate. Use a fixed set of atlas slices,
    // not a different source rectangle at every frame of the opening.
    const fade = (fraction: number) => Math.max(0, Math.min(1, 1 - (age - .53 * fraction) / .37));
    const surface = (id: string, dx: number, width: number, flip: boolean) => {
        const height = h + 24;
        if (!field.open) {
            if (id === marsh) p.image(id, cx + dx, cy, height, width, 1, Math.PI/2, flip);
            else p.image(id, cx + dx, cy, width, height, 1, 0, flip);
            return;
        }
        const [, , sw, sh] = fallowArt[id].rect;
        const n = 8;
        for (let j = 0; j < n; j++) {
            const u = (j + .5) / n, opacity = fade(side < 0 ? u : 1 - u);
            if (opacity <= 0) continue;
            const y = cy + (u - .5) * height;
            if (id === marsh) {
                const col = flip ? n - j - 1 : j;
                const l = Math.round(sw * col / n), r = Math.round(sw * (col + 1) / n);
                p.image(id, cx + dx, y, height / n + .25, width, opacity, Math.PI/2,
                    flip, undefined, [l, 0, r - l, sh]);
            } else {
                const t = Math.round(sh * j / n), b = Math.round(sh * (j + 1) / n);
                p.image(id, cx + dx, y, width, height / n + .25, opacity, 0, flip, undefined, [0, t, sw, b - t]);
            }
        }
    };
    const draw = (id: string, dx: number, dy: number, width: number, opacity: number, flip = false) => {
        const [, , sw, sh] = fallowArt[id].rect;
        const alpha = field.open ? fade(.5 - side * dy / h) : 1;
        if (!alpha) return;
        const lift = field.open ? (1 - alpha) * 48 : 0;
        p.image(id, cx + dx, cy + dy - lift, width, width * sh / sw, opacity * alpha,
            side * lift * .008, flip);
    };

    // Keep the central path of both staple fields passable before planting.
    if (gap) {
        const bed = (w - gap) / 2;
        for (const dir of [-1, 1]) {
            const offset = dir * (bed + gap) / 2;
            surface(kind==='rice'?marsh:ground, offset, bed, dir > 0);
            draw(grass, offset + bed * .16, -dir * h * .33, bed * .5, .86, dir < 0);
            draw(grass, offset - bed * .15, dir * h * .31, bed * .4, .79, dir > 0);
        }
        draw(prop, (bed + gap) / 2, 0, bed * .81, .92);
    } else {
        surface(ground, 0, w + 26, side < 0);
        draw(grass, -side * w * .29, -h * .31, Math.min(94, w * .25), .85);
        draw(grass, side * w * .31, h * .28, Math.min(85, w * .2), .84, true);
        const width = Math.min(172, w * .42, h * .6), dx = -side * w * .19, dy = h * .075;
        const [, , sw, sh] = fallowArt[prop].rect;
        p.image('farm32', cx + dx, cy + dy + width * sh / sw * .37, width, width * .23, .58 * fade(.55));
        draw(prop, dx, dy, width, next ? 1 : .86);
    }
    const size = Math.min(next || field.open ? 107 : 86, w * .34, h * .42);
    const dx = gap ? -(w + gap) / 4 : side * w * .21, dy = gap ? 0 : -h * .065;
    if (field.open) {
        if (age >= .38) return;
        const u = age / .38, shine = Math.sin(u * Math.PI);
        const width = size * (1 + .15 * shine - u ** 3), id = u < .12 ? lock : opened;
        const [, , sw, sh] = fallowArt[id].rect;
        p.image(id, cx + dx, cy + dy - 82 * u, width, width * sh / sw, 1 - u * u, side * u * .4);
        if (shine > 0) {
            const glint = size * .73 * shine;
            p.image('farm37', cx + dx + width * .38, cy + dy - 71 * u - width * .21, glint, glint, shine);
        }
        return;
    }
    // Only the next purchasable lock beckons. Answer its glint at the
    // gate a beat later. The remaining plots stay still and less prominent.
    const phase = (time % 3.4) / 3.4;
    const wave = (delay: number) => Math.sin(Math.min(1, Math.max(0, (phase - delay) / .21)) * Math.PI) ** 2;
    const lift = next ? wave(0) : 0;
    p.image('farm32', cx + dx, cy + dy + size * .6, size * (1.22 - lift * .16), size * .27, .54 - lift * .12);
    if (!next) return draw(lock, dx, dy, size, .8);
    const lockY = cy + dy - lift * size * .073;
    const [, , lw, lh] = fallowArt[lock].rect;
    p.image(lock, cx + dx, lockY, size, size * lh / lw, 1, .074 * lift * Math.sin(phase * 30));
    const echo = wave(.14);
    const glint = size * (.33 + .2 * lift), glow = size * (.32 + .22 * echo);
    p.image('farm37', cx + dx - size * .4, lockY - size * .29, glint, glint, .68 + lift * .32, lift * .62);
    const rim = Math.max(81, (gap + size * .54) / 2 + 2);
    p.image('farm37', field.gate.x + ox - side * rim, field.gate.y + oy - 39, glow, glow, .67 + echo * .33, -echo * .71);
}
