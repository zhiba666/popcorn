import type { SkinAtlas } from '../Decor';
import type { Field } from './Farm';
import type { Brush } from './FarmSprites';

type Rect = SkinAtlas[string]['rect'];
const page = 'fallow';
export const fallowArt: SkinAtlas = {};

// Prefilter each silhouette separately so the keyhole and thin leaves survive the estate view.
function frame(id: string, near: Rect, far: Rect) {
    fallowArt[id] = { page, rect: near };
    fallowArt[id + 'Map'] = { page, rect: far };
    return id;
}
const meadow = frame('fallowMeadow', [8, 8, 340, 472], [8, 770, 102, 144]);
const straw = frame('fallowStraw', [356, 8, 340, 472], [118, 770, 102, 144]);
const marsh = frame('fallowMarsh', [8, 488, 688, 272], [228, 770, 190, 76]);
const lock = frame('fallowLock', [986, 556, 186, 235], [1314, 832, 36, 45]);
const grass = frame('fallowGrass', [1260, 556, 180, 126], [1400, 832, 32, 22]);
const props = {
    milk: frame('fallowTrough', [712, 8, 264, 203], [712, 832, 68, 52]),
    cane: frame('fallowFlume', [986, 8, 264, 259], [798, 832, 68, 67]),
    berry: frame('fallowBasket', [1260, 8, 264, 229], [884, 832, 68, 59]),
    rice: frame('fallowPond', [712, 282, 264, 254], [970, 832, 68, 66]),
    nut: frame('fallowStump', [986, 282, 264, 197], [1056, 832, 68, 51]),
    wheat: frame('fallowRake', [1260, 282, 264, 242], [1142, 832, 68, 62]),
    cocoa: frame('fallowCrate', [712, 556, 264, 220], [1228, 832, 68, 57]),
};

// The meadow is also drawn over a newly planted field during reclamation.
// Keep all props in the ground layer, so a departing player always stays in front.
export function fallow(p: Brush, field: Field, ox: number, oy: number, overview: boolean, age = 0) {
    const { kind, width: w, height: h, gap, x, y } = field.plot;
    if (kind === 'corn' || age >= .92) return;
    const cx = x + ox, cy = y + oy, side = field.gate.x > x ? 1 : -1;
    const suffix = overview ? 'Map' : '';
    const next = !field.open && field.canUnlock();
    const ground = kind === 'wheat' || kind === 'nut' ? straw : meadow;
    const prop = props[kind];
    // Sweep away old ground from the gate. Use a fixed set of atlas slices,
    // not a different source rectangle at every frame of the opening.
    const fade = (fraction: number) => Math.max(0, Math.min(1, 1 - (age - .53 * fraction) / .37));
    const surface = (id: string, dy: number, height: number, flip: boolean) => {
        const key = id + suffix, width = w + 60;
        if (!field.open || overview) {
            p.image(key, cx, cy + dy, width, height, field.open ? fade(.42) : 1, 0, flip);
            return;
        }
        const [, , sw, sh] = fallowArt[key].rect;
        const n = 8;
        for (let j = 0; j < n; j++) {
            const u = (j + .5) / n, opacity = fade(side < 0 ? u : 1 - u);
            if (opacity <= 0) continue;
            const col = flip ? n - j - 1 : j;
            const l = Math.round(sw * col / n), r = Math.round(sw * (col + 1) / n);
            p.image(key, cx + (u - .5) * width, cy + dy, width / n + .25, height,
                opacity, 0, flip, undefined, [l, 0, r - l, sh]);
        }
    };
    const draw = (id: string, dx: number, dy: number, width: number, opacity: number, flip = false) => {
        const [, , sw, sh] = fallowArt[id].rect;
        const alpha = field.open ? fade(.5 - side * dx / w) : 1;
        if (!alpha) return;
        const lift = field.open ? (1 - alpha) * 48 : 0;
        p.image(id + suffix, cx + dx, cy + dy - lift, width, width * sh / sw, opacity * alpha,
            side * lift * .008, flip);
    };

    // Neither the ground nor the lock may close the central east–west crossing.
    if (gap) {
        const bed = (h - gap) / 2;
        for (const dir of [-1, 1]) {
            const offset = dir * (bed + gap) / 2;
            surface(marsh, offset, bed, dir > 0);
            draw(grass, -dir * w * .33, offset + 56, 158, .86, dir < 0);
            draw(grass, dir * w * .31, offset - 29, 110, .79, dir > 0);
        }
        draw(prop, 0, (bed + gap) / 2, bed * .81, .92);
    } else {
        surface(ground, 0, h + 40, side < 0);
        draw(grass, -side * w * .29, -h * .23, 131, .85);
        draw(grass, side * w * .31, h * .28, 106, .84, true);
        const width = w * .56, dx = -side * w * .055, dy = h * .137;
        const [, , sw, sh] = fallowArt[prop].rect;
        p.image('farm32', cx + dx, cy + dy + width * sh / sw * .37, width, width * .23, .58 * fade(.55));
        draw(prop, dx, dy, width, next ? 1 : .86);
    }
    const size = overview ? (next || field.open ? 178 : 134) : (next || field.open ? 137 : 107);
    const dx = gap ? 0 : side * w * .07, dy = gap ? -232 : -h * .145;
    if (field.open) {
        if (age >= .38) return;
        const u = age / .38, shine = Math.sin(u * Math.PI);
        const width = size * (1 + .15 * shine - u ** 3);
        p.image(lock + suffix, cx + dx, cy + dy - 82 * u, width, width * 235 / 186, 1 - u * u, side * u * .4);
        if (shine > 0) p.image('farm37', cx + dx, cy + dy - 60 * u, size * shine, size * shine, shine);
        return;
    }
    p.image('farm32', cx + dx, cy + dy + size * .6, size * 1.22, size * .27, .54);
    draw(lock, dx, dy, size, next ? 1 : .8);
    if (next) {
        const glow = overview ? 85 : 52;
        p.image('farm37', cx + dx - size * .4, cy + dy - size * .29, glow, glow);
        const rim = Math.max(81, (gap + glow) / 2 + 2);
        p.image('farm37', field.gate.x + ox - side * 39, field.gate.y + oy - rim, glow, glow);
    }
}
