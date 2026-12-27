import type { SkinAtlas } from '../Decor';
import type { Field } from './Farm';
import { layout, type Spot } from './FarmMap';
import { assemble, type BuildTimes } from './FarmConstruction';
import { sign } from './FarmControls';
import { balanceText } from '../Paint';
import { recipe } from './FarmLine';
import { produce, shadow, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';

const page = 'production-line';
export const machineArt: SkinAtlas = {
    cropMill: { page, rect: [84, 15, 468, 489] },
    linenBag: { page, rect: [630, 510, 234, 243] },
    // Fixed cuts keep the sprite cache bounded at every production speed.
    hopperRim: { page, rect: [193, 74, 254, 73] },
};

export type MachineMotion = { milled: number; fed: number };
const still: MachineMotion = { milled: Infinity, fed: Infinity };

function ease(t: number, start: number, end: number) {
    const u = Math.min(1, Math.max(0, (t - start) / (end - start)));
    return u * u * (3 - 2 * u);
}

// Carried goods, dock cargo and machine stock use the same ingredient as the original pickup.
export function packet(p: Brush, i: number, x: number, y: number, w: number) {
    sprite(p, 'linenBag', x, y, w, w * 1.04);
    produce(p, i, x, y + w * .21, w * .5);
}

// Keep the round badge centred on the enamel body at both HUD and world sizes.
function millBody(p: Brush, i: number, x: number, y: number, w: number, h: number, alpha = 1) {
    sprite(p, 'cropMill', x, y, w, h, alpha);
    produce(p, i, x - w * .006, y + h * .026, w * .226, alpha);
}

export function machineIcon(p: Brush, i: number, kind: 'mill', x: number, y: number, size: number) {
    if (kind === 'mill') millBody(p, i, x, y, size, size);
}

// Stay on the same pad when the farmer steps onto it. Put the quantity on the
// exposed end of the sign, opposite the farmer's body and basket.
function freeSide(pad: Spot, player?: Spot) {
    if (!player || player.y < pad.y - 31 || player.y > pad.y + 110 || Math.abs(player.x - pad.x) > 116) return 0;
    return player.x > pad.x ? -1 : 1;
}

function intake(p: Brush, x: number, y: number, {line}: Field, dir: number, side: number) {
    const n = balanceText(line.input, side ? 64 : 93);
    const label = (side ? '' : '原料 ') + n + (line.input < line.raw ? '/' + line.raw : '');
    sign(p, 'signTimber', x, y, 222, 64);
    sprite(p, 'compassArrow', x - (side || 1) * 74, y - 4, 34, 34, 1, dir * Math.PI / 2);
    p.text(label, x + (side ? side * 64 : 16), y - 6, 24, '#fff6d9', true, 'center', side ? 59 : 137);
    p.box(x - 84, y + 10, 168, 10, 5, '#361d0c');
    const w = 166 * line.millProgress;
    if (w > 0) p.box(x - 83, y + 11, w, 8, Math.min(4, w / 2), '#8bec82');
}

function outlet(p: Brush, x: number, y: number, i: number, {line}: Field, age: number, side: number) {
    const n = line.output, full = n >= recipe.capacity;
    const count = n + '/' + recipe.capacity;
    sign(p, n ? 'signTeal' : 'signFaded', x, y, 212, 59);
    if (n) {
        const u = ease(age, 0, Math.min(.22, line.millSeconds));
        const pop = 4 * u * (1 - u);
        packet(p, i, x - 61 * (side || 1), y - 6 - pop * 11, 55 + pop * 8);
    }
    const prefix = side ? '' : !n ? '成品 ' : full ? '满 ' : '';
    const dx = side ? 62 * side : n ? 26 : 0;
    p.text(prefix + count, x + dx, y, side ? 23 : 26, full ? '#ffdc6c' : '#fff8dc', true, 'center', side ? 57 : 132);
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
              motion: MachineMotion) {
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
}

function ghost(p: Brush, area: number, x: number, y: number) {
    sprite(p, shadow, x, y + 115, 248, 43, .36);
    millBody(p, area, x, y + 12, 249, 222, .53);
    sign(p, 'signTimber', x, y + 92, 130, 51);
    p.text('加工机', x, y + 92, 25, '#fff7c7');
}

export function machines(p: Brush, field: Field, i: number, ox: number, oy: number, t: number,
                         motion: MachineMotion = still, build?: BuildTimes, player?: Spot) {
    const {mill: m, intake: entry, pickup} = layout.fields[i];
    if (!field.line.mill) return ghost(p, i, m.x + ox, m.y + oy);
    if (assemble(p, 'mill', i, ox, oy, build)) return;
    mill(p, m.x + ox, m.y + oy, i, field, t, motion);
    intake(p, entry.x + ox, entry.y + oy, field, Math.sign(m.y - entry.y), freeSide(entry, player));
    outlet(p, pickup.x + ox, pickup.y + oy, i, field, motion.milled, freeSide(pickup, player));
}
