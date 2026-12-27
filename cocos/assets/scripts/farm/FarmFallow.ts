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
const lock = frame('fallowLock', [986, 556, 186, 235]);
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
export function fallow(p: Brush, field: Field, ox: number, oy: number, age = 0) {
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
        const width = size * (1 + .15 * shine - u ** 3);
        p.image(lock, cx + dx, cy + dy - 82 * u, width, width * 235 / 186, 1 - u * u, side * u * .4);
        if (shine > 0) p.image('farm37', cx + dx, cy + dy - 60 * u, size * shine, size * shine, shine);
        return;
    }
    p.image('farm32', cx + dx, cy + dy + size * .6, size * 1.22, size * .27, .54);
    draw(lock, dx, dy, size, next ? 1 : .8);
    if (next) {
        const glow = size * .43;
        p.image('farm37', cx + dx - size * .4, cy + dy - size * .29, glow, glow);
        const rim = Math.max(81, (gap + glow) / 2 + 2);
        p.image('farm37', field.gate.x + ox - side * rim, field.gate.y + oy - 39, glow, glow);
    }
}
