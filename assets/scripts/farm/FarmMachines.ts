import type { SkinAtlas } from '../Decor';
import type { Field } from './Farm';
import { layout } from './FarmMap';
import { assemble, type BuildTimes } from './FarmConstruction';
import { sign } from './FarmControls';
import { recipe } from './FarmLine';
import { produce, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';

const page = 'production-line';
export const machineArt: SkinAtlas = {
    cropMill: { page, rect: [84, 15, 468, 489] },
    boxPress: { page, rect: [603, 6, 489, 492] },
    conveyor: { page, rect: [21, 576, 597, 165] },
    linenBag: { page, rect: [630, 510, 234, 243] },
    carton: { page, rect: [885, 540, 246, 207] },
    // Fixed cuts keep the sprite cache bounded at every production speed.
    hopperRim: { page, rect: [193, 74, 254, 73] },
    beltSlats: { page, rect: [112, 598, 412, 51] },
    pressBay: { page, rect: [730, 251, 234, 73] },
    pressShaft: { page, rect: [810, 179, 77, 12] },
    pressJaw: { page, rect: [739, 175, 219, 75] },
    cartonTray: { page, rect: [885, 646, 246, 101] },
    cartonFlap: { page, rect: [885, 540, 94, 106] },
    cartonSeal: { page, rect: [979, 540, 56, 106] },
};

export type MachineMotion = { milled: number; fed: number; packed: number };
const still: MachineMotion = { milled: Infinity, fed: Infinity, packed: Infinity };

function ease(t: number, start: number, end: number) {
    const u = Math.min(1, Math.max(0, (t - start) / (end - start)));
    return u * u * (3 - 2 * u);
}

// Carried goods, belt cargo and machine stock use the same ingredient as the original pickup.
export function packet(p: Brush, i: number, x: number, y: number, w: number) {
    sprite(p, 'linenBag', x, y, w, w * 1.04);
    produce(p, i, x, y + w * .21, w * .5);
}

export function parcel(p: Brush, i: number, x: number, y: number, w = 70) {
    sprite(p, 'carton', x, y, w, w * .84);
    produce(p, i, x, y + w * .15, w * .28);
}

type Equipment = 'mill' | 'packer' | 'belt';

// Keep the round badge centred on the enamel body at both HUD and world sizes.
function millBody(p: Brush, i: number, x: number, y: number, w: number, h: number, alpha = 1) {
    sprite(p, 'cropMill', x, y, w, h, alpha);
    produce(p, i, x - w * .006, y + h * .026, w * .226, alpha);
}

export function machineIcon(p: Brush, i: number, kind: Equipment, x: number, y: number, size: number) {
    if (kind === 'mill') millBody(p, i, x, y, size, size);
    else if (kind === 'packer') {
        sprite(p, 'boxPress', x, y, size);
        parcel(p, i, x, y + size * .18, size * .36);
    } else {
        sprite(p, 'conveyor', x, y + size * .19, size * 1.15, size * .37);
        packet(p, i, x, y - size * .11, size * .57);
    }
}

function meter(p: Brush, x: number, y: number, label: string, progress: number, full = false) {
    sprite(p, full ? 'farmWood' : 'farmToast', x, y, 220, 62);
    p.text(label, x, y - 7, 26, full ? '#ffe38c' : '#fff9de', true, 'center', 184);
    p.box(x - 90, y + 9, 180, 10, 5, '#30190e');
    if (full || progress > 0) {
        const w = 178 * (full ? 1 : progress);
        p.box(x - 89, y + 10, w, 8, Math.min(4, w / 2), full ? '#ff9942' : '#8bec82');
    }
}

function hopper(p: Brush, x: number, y: number, i: number, {line}: Field, fed: number) {
    // The simulation keeps the active batch in input until the mill finishes.
    // Refill a visible slot only from stock in excess of that batch.
    const count = Math.min(4, line.input);
    if (!count) return;
    for (let n = 0; n < count; n++) {
        const start = .08 + n * .12;
        const fall = ease(line.millProgress, start, start + .29);
        const refill = n < line.input - line.raw && fall === 1;
        if (fall === 1 && !refill) continue;
        // Continuous unloading can refresh fed on every frame. Keep stock visible.
        const entry = refill ? ease(line.millProgress, start + .29, start + .50)
            : n === count - 1 ? .72 + .28 * ease(fed, 0, .16) : 1;
        const drop = refill ? 0 : fall;
        const dx = (n - (count - 1) / 2) * 30;
        const cy = y - 83 - n % 2 * 3 + 28 * drop - 12 * (1 - entry);
        produce(p, i, x + dx * (1 - drop * .34), cy, (31 + 11 * entry) * (1 - .42 * drop), entry);
    }
    sprite(p, 'hopperRim', x + 1, y - 55, 135, 33.3);
}

function mill(p: Brush, x: number, y: number, i: number, field: Field, t: number,
              motion: MachineMotion, dir: number) {
    const {line} = field;
    const full = line.output === recipe.capacity;
    const working = !full && line.millProgress > 0;
    const lift = working ? Math.sin(t * 24) * 1.5 : 0;
    sprite(p, shadow, x, y + 115, 266, 47, .74);
    millBody(p, i, x, y + 13 + lift, 249, 223);
    if (working) {
        // The light travels through the three ventilation slots on each side.
        for (let n = 0; n < 3; n++) {
            const heat = Math.sin(t * 12 - n * 2);
            if (heat <= 0) continue;
            const width = 9 + heat * 13;
            for (const side of [-1, 1])
                p.box(x - 1 + side * 57 - width / 2, y + 23 + n * 8.7 + lift,
                    width, 4, 2, heat > .65 ? '#fff69e' : '#e38c35');
        }
        const q = t * 1.6 % 1;
        sprite(p, 44, x - 102 - 11 * q, y - 54 - 44 * q, 21 + 18 * q, 26 + 18 * q, 1 - q);
    }
    hopper(p, x, y + lift, i, field, motion.fed);
    const stock = '原料 ' + line.input + (line.input < line.raw ? ' / ' + line.raw : '');
    meter(p, x, y - 149, full ? '出料已满' : stock, line.millProgress, full);
    if (!line.output) return;
    // Pop the newest real bag out of the hatch. If a belt took it immediately,
    // only the occupied belt slot draws that bag.
    const count = Math.min(3, line.output);
    for (let n = 0; n < count; n++) {
        const u = n === count - 1 ? ease(motion.milled, 0, Math.min(.24, line.millSeconds)) : 1;
        const jump = 4 * u * (1 - u);
        const dx = dir * (n - (count - 1) / 2) * 26;
        packet(p, i, x - 1 + dx * u, y + 77 + 14 * u - 11 * jump, 25 + 24 * u + 7 * jump);
    }
    sprite(p, full ? 'farmWood' : 'farmToast', x - dir * 88, y + 101, 82, 44);
    p.text(line.output + '/' + recipe.capacity, x - dir * 88, y + 99, 22, '#fff6ce', true, 'center', 68);
}

// A carton occupies the bay only during its own packing cycle. Before the
// tape is applied, use the untaped left panel for both hinged sides.
function fillBox(p: Brush, x: number, y: number, i: number, {line}: Field) {
    const u = line.packProgress;
    if (u >= .94) {
        parcel(p, i, x, y, 62);
        return;
    }
    if (u < .58) {
        const count = Math.min(line.packing, 3), gather = ease(u, 0, .39);
        const sink = 4 * gather + 11 * ease(u, .39, .58);
        for (let n = 0; n < count; n++) {
            const dx = (n - (count - 1) / 2) * (27 - 15 * gather);
            packet(p, i, x + dx, y + sink, 44 - 16 * gather);
        }
    }
    if (u <= .18) return;
    const rise = ease(u, .18, .39);
    const h = 25.4 * rise;
    if (u < .5) sprite(p, 'cartonTray', x, y + 26 - h / 2, 62, h);
    else p.image('carton', x, y + 13.3, 62, h, 1, 0, false, undefined, [0, 106, 246, 101]);
    if (u < .39) return;
    produce(p, i, x, y + 9.3, 17.4);
    const fold = ease(u, .39, .62);
    for (const side of [-1, 1]) {
        const angle = side * (1 - fold) * .79;
        const dx = side * (31 - 15.5 * Math.cos(angle) - 2 * (1 - fold)) + 13 * Math.sin(angle);
        const dy = 3 * (1 - fold) - 13 * Math.cos(angle) - side * 15.5 * Math.sin(angle);
        sprite(p, 'cartonFlap', x + dx, y + dy, 31, 26.6, 1, angle, side > 0);
    }
    const tape = ease(u, .78, .94);
    if (tape > 0) sprite(p, 'cartonSeal', x - .25, y - 26 + 13.3 * tape, 14.1, 26.6 * tape);
}

function packer(p: Brush, x: number, y: number, i: number, field: Field, packed: number) {
    const {line} = field;
    sprite(p, shadow, x, y + 112, 249, 44, .72);
    sprite(p, 'boxPress', x, y + 12, 228, 219);
    const progress = line.packProgress;
    if (progress > 0) sprite(p, 'pressBay', x, y - 6, 107, 34);
    if (line.packing) fillBox(p, x, y + 54, i, field);
    if (progress > 0) {
        const travel = 19 * (ease(progress, .13, .60) - ease(progress, .67, .87));
        sprite(p, 'pressShaft', x, y - 18 + travel / 2, 36, 9 + travel);
        sprite(p, 'pressJaw', x, y - 6 + travel, 102, 33);
    }
    if (line.boxes && packed < .26) {
        const glow = 1 - ease(packed, 0, .26);
        sprite(p, spark, x, y - 87, 34 + 32 * glow, 34 + 32 * glow, glow, packed * 4);
    }
    const stock = line.packing < recipe.box ? '待装 ' + line.packing + ' / ' + recipe.box
        : '装箱 ' + recipe.box + (line.packing > recipe.box ? '  +' + (line.packing - recipe.box) : '');
    meter(p, x, y - 149, stock, progress);
}

function ghost(p: Brush, area: number, x: number, y: number, kind: 'mill' | 'packer', locked: boolean, overview: boolean) {
    const mill = kind === 'mill';
    sprite(p, shadow, x, y + 115, 248, 43, .36);
    if (mill) millBody(p, area, x, y + 12, 249, 222, .53);
    else sprite(p, 'boxPress', x, y + 12, 228, 222, locked ? .32 : .53);
    if (overview) return;
    const label = locked ? '装箱机 · 锁定' : mill ? '加工机' : '装箱机';
    sign(p, locked ? 'signFaded' : 'signTimber', x, y + 92, locked ? 208 : 130, 51);
    p.text(label, x, y + 92, 25, locked ? '#ede2c9' : '#fff7c7');
}

function conveyor(p: Brush, slots: number[], i: number, ox: number, oy: number, overview: boolean) {
    const {mill: a, packer: b} = layout.fields[i];
    const dir = Math.sign(b.x - a.x);
    const start = a.x + ox + dir * a.w / 2;
    const gap = Math.abs(b.x - a.x) - (a.w + b.w) / 2;
    const cx = start + dir * gap / 2, cy = a.y + oy;
    if (!overview) sprite(p, shadow, cx, cy + 76, gap + 80, 36, .58);
    sprite(p, 'conveyor', cx, cy + 39, gap + 88, 87);
    if (slots.length && !overview) {
        // Two slots share the same drive. Move four tread pitches per advance.
        const offset = ((slots[0] * 8) % 1 - .5) * 26;
        sprite(p, 'beltSlats', cx + dir * offset, cy + 20.5, 206, 27);
    }
}

function moveBags(p: Brush, slots: number[], i: number, ox: number, oy: number, overview: boolean) {
    const {mill: a, packer: b} = layout.fields[i];
    const dir = Math.sign(b.x - a.x);
    const start = a.x + dir * (a.w / 2 + 9), end = b.x - dir * (b.w / 2 + 6);
    for (const u of slots) {
        if (overview) {
            sprite(p, 'linenBag', ox + start + (end - start) * u, oy + a.y, 58);
            continue;
        }
        // A single occupied slot follows the whole journey from hatch to rollers.
        // The far end slips behind the side of the press before packing takes over.
        const enter = ease(u, 0, .05), leave = ease(u, .81, 1);
        const onBelt = Math.max(0, Math.min(1, (u - .05) / .76));
        const hatch = a.x + dir * 21;
        const x = hatch + (start - hatch) * enter + (end - start) * onBelt
            + (b.x - dir * 82 - end) * leave;
        const y = 91 * (1 - enter) - 92 * enter * (1 - enter) + 28 * leave;
        packet(p, i, x + ox, a.y + oy + y, 46 + 7 * enter - 25 * leave);
    }
}

export function machines(p: Brush, field: Field, i: number, ox: number, oy: number, t: number,
                         overview = false, motion: MachineMotion = still, build?: BuildTimes) {
    const {mill: a, packer: b} = layout.fields[i];
    const {line} = field;
    const slots = line.belt && !assemble(p, 'belt', i, ox, oy, overview, build) ? line.beltProgress : undefined;
    if (slots) conveyor(p, slots, i, ox, oy, overview);
    if (!line.mill) ghost(p, i, a.x + ox, a.y + oy, 'mill', false, overview);
    else if (!assemble(p, 'mill', i, ox, oy, overview, build)) {
        if (overview) millBody(p, i, a.x + ox, a.y + oy + 13, 249, 223);
        else mill(p, a.x + ox, a.y + oy, i, field, t, motion, Math.sign(b.x - a.x));
    }
    if (slots?.length) moveBags(p, slots, i, ox, oy, overview);
    if (!line.packer) ghost(p, i, b.x + ox, b.y + oy, 'packer', !line.mill, overview);
    else if (!assemble(p, 'packer', i, ox, oy, overview, build)) {
        if (overview) sprite(p, 'boxPress', b.x + ox, b.y + oy + 12, 228, 219);
        else packer(p, b.x + ox, b.y + oy, i, field, motion.packed);
    }
}
