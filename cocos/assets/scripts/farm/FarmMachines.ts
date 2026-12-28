import { meter } from '../Ui';
import type { SkinAtlas } from '../Decor';
import type { Field, Worker } from './Farm';
import { layout, type Spot } from './FarmMap';
import { assemble, millHeight, millSkins, millWidth, type BuildTimes } from './FarmConstruction';
import { sign } from './FarmControls';
import { balanceText } from '../Paint';
import { recipe } from './FarmLine';
import { produce, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';

const page = 'production-line';
export const machineArt: SkinAtlas = {
    linenBag: { page, rect: [692, 724, 234, 243] },
    millLight: { page, rect: [785, 55, 92, 9] },
};
millSkins.forEach(({id, lip}, i) => {
    const x = 4 + i % 3 * (millWidth + 8), y = 4 + Math.floor(i / 3) * (millHeight + 8);
    machineArt[id] = { page, rect: [x, y, millWidth, millHeight] };
    // Cut the near lip from the exact hopper the player is looking at.
    machineArt[lip] = { page, rect: [x + 72, y + 46, 192, 49] };
});

export type MachineMotion = { milled: number; fed: number };
const still: MachineMotion = { milled: Infinity, fed: Infinity };

function ease(t: number, start: number, end: number) {
    const u = Math.min(1, Math.max(0, (t - start) / (end - start)));
    return u * u * (3 - 2 * u);
}

// Carried goods, dock cargo and machine stock use the same ingredient as the original pickup.
export function packet(p: Brush, i: number, x: number, y: number, w: number, angle = 0) {
    sprite(p, 'linenBag', x, y, w, w * 1.04, 1, angle);
    produce(p, i, x - w * .21 * Math.sin(angle), y + w * .21 * Math.cos(angle), w * .5);
}

// Keep the round badge centred on the enamel body at both HUD and world sizes.
function millBody(p: Brush, i: number, x: number, y: number, w: number, h: number, alpha = 1) {
    const { id, badgeX, badgeY } = millSkins[i];
    sprite(p, id, x, y, w, h, alpha);
    produce(p, i, x + w * badgeX, y + h * badgeY, w * .226, alpha);
}

export function machineIcon(p: Brush, i: number, kind: 'mill', x: number, y: number, size: number) {
    if (kind === 'mill') millBody(p, i, x, y, size, size);
}

// The workers' rendered positions trail the simulation slightly. Check their
// current silhouettes and the player's before placing the abbreviated amount.
type Crew = Pick<WeakMap<Worker, Spot>, 'get'>;
function freeSide(pad: Spot, field: Field, player?: Spot, crew?: Crew) {
    let left = Infinity, right = Infinity;
    let farLeft = Infinity, farRight = Infinity;
    function account(person: Spot, radius: number) {
        const dx = person.x - pad.x, dy = person.y - pad.y;
        if (dy < -31 || dy > 110) return;
        farLeft = Math.min(farLeft, Math.abs(dx + 169) - radius);
        farRight = Math.min(farRight, Math.abs(dx - 169) - radius);
        if (Math.abs(dx) > 116) return;
        left = Math.min(left, Math.abs(dx + 68) - radius);
        right = Math.min(right, Math.abs(dx - 68) - radius);
    }
    if (player) account(player, 43);
    for (const worker of field.workers) account(crew?.get(worker) ?? worker, 34);
    if (left === Infinity) return 0;
    if (Math.max(left, right) < 28) return farLeft >= farRight ? -169 : 169;
    return left > right ? -68 : 68;
}

function numberColor(ink: string, alpha: number) {
    return alpha === 1 ? ink : ink + Math.round(alpha * 255).toString(16).padStart(2, '0');
}

function intake(p: Brush, x: number, y: number, {line}: Field, side: number) {
    // A full crew can occupy both ends at once. Keep material and
    // production progress together on the clear shoulder of the mill.
    const narrow = Math.abs(side) > 100, cx = narrow ? x + side : x;
    const width = narrow ? 134 : 222;
    const alpha = p.labelOpacity?.(cx, width) ?? 1;
    if (!alpha) return;
    sign(p, 'signTimber', cx, y, width, 64, alpha);
    const ink = numberColor('#fff6d9', alpha);
    if (narrow) {
        produce(p, line.area, cx - 35, y - 6, 34, alpha);
        const amount = balanceText(line.input, 60) + (line.input < line.raw ? '/' + line.raw : '');
        p.text(amount, cx + 17, y - 6, 24, ink, true, 'center', 63);
        meter(p, cx - 46, y + 11, 92, line.millProgress, 8, 'Jade', alpha);
        return;
    }
    const n = balanceText(line.input, side ? 60 : 93);
    const label = (side ? '' : '原料 ') + n + (line.input < line.raw ? '/' + line.raw : '');
    p.text(label, x + side, y - 6, 24, ink, true, 'center', side ? 59 : 169);
    meter(p, x - 83, y + 11, 166, line.millProgress, 8, 'Jade', alpha);
}

// The first few bags appear individually. Thereafter each third of the rack
// adds another bag, with the top of the pyramid reserved for full stock.
const stacks: [number,number][][] = [
    [[0,-19]],
    [[-29,-19],[29,-19]],
    [[-29,-19],[29,-19],[0,-59]],
    [[-44,-19],[44,-19],[0,-19],[0,-59]],
    [[-44,-19],[44,-19],[0,-19],[-22,-59],[22,-59]],
    [[-44,-19],[44,-19],[0,-19],[-22,-59],[22,-59],[0,-99]],
];
function shelfStack(n: number) {
    return stacks[n <= 2 ? n - 1 : 2 + Math.floor(3 * n / recipe.capacity)];
}

function bounce(age: number, seconds: number) {
    const u = ease(age, 0, Math.min(.22, seconds));
    return 4 * u * (1 - u);
}

export function topPacket({line}: Field, age: number) {
    const pile = shelfStack(Math.max(1, line.output));
    const [dx, dy] = pile[pile.length - 1];
    const {mill, shelf} = layout.fields[line.area];
    const duration = Math.min(.32, line.millSeconds * .72);
    const u = Math.max(0, Math.min(1, age / duration));
    const arc = u * (1 - u);
    const pop = age < duration ? 0 : bounce(age - duration, line.millSeconds - duration);
    // The bag leaves the slot, crosses the gap and settles on this exact
    // shelf. An immediate pickup can intercept it anywhere along the arc.
    return { x: dx + (mill.x - shelf.x - dx) * (1 - u),
        y: dy + (mill.y + 79 - shelf.y - dy) * (1 - u) - 288 * arc - 12 * pop, pop, scale: .74 + .26 * u + arc * .35 };
}

function display(p: Brush, x: number, y: number, i: number, field: Field, age: number, covered: boolean) {
    const {line, open} = field;
    const landing = topPacket(field, age);
    const settle = line.output ? landing.pop : 0;
    sprite(p, shadow, x, y + 47, 171, 33, .71);
    sprite(p, 'produceStand', x, y + 2 + 2 * settle, 161, 92 - 2 * settle);
    if (!open) return;
    const n = line.output, full = n >= recipe.capacity;
    if (n) {
        const pile = shelfStack(n), size = pile.length > 3 ? 47 : 57;
        sprite(p, shadow, x, y + 2, n > 1 ? 141 : 69, 23, .69);
        for (let j = 0; j < pile.length; j++) {
            const [dx,dy] = pile[j];
            if (j === pile.length - 1) {
                packet(p, i, x + landing.x, y + landing.y, size * landing.scale + 7 * settle);
                if (settle > 0) sprite(p, spark, x + landing.x + 22, y + landing.y - 18,
                    29 * settle, 29 * settle, settle, -.3 + settle * .7);
            } else packet(p, i, x + dx, y + dy, size);
        }
    }
    const cy = y + (covered ? -153 : 30);
    const alpha = p.labelOpacity?.(x, 153) ?? 1;
    if (!alpha) return;
    sign(p, n ? 'signTeal' : 'signFaded', x, cy, 153, 47, alpha);
    const prefix = !n ? '成品 ' : full ? '满 ' : '';
    p.text(prefix + n + '/' + recipe.capacity, x, cy, n ? 26 : 23,
        numberColor(full ? '#ffdc6c' : '#fff8dc', alpha), true, 'center', 113);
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
    sprite(p, millSkins[i].lip, x, y + 13 + (70.5 / millHeight - .5) * 223,
        249 * 192 / millWidth, 223 * 49 / millHeight);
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
                sprite(p, 'millLight', x + side * 57, y + 21 + n * 8.4 + lift, width, 4, heat * .94);
        }
        for (let plume = 0; plume < 2; ++plume) {
            const q = (t * 1.3 + i * .71 + plume * .5) % 1;
            const drift = Math.sin(q * 5 + i) * 5;
            sprite(p, 44, x - 102 - 11 * q + drift, y - 63 - 53 * q + lift, 15 + 25 * q, 17 + 23 * q,
                Math.min(1, q * 9) * (1 - q), q * .8 - .3, plume === 1);
        }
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
                         motion: MachineMotion = still, build?: BuildTimes, player?: Spot, crew?: Crew) {
    const {mill: m, intake: entry, shelf} = layout.fields[i];
    if (!field.line.mill) return ghost(p, i, m.x + ox, m.y + oy);
    if (assemble(p, 'mill', i, ox, oy, build)) return;
    mill(p, m.x + ox, m.y + oy, i, field, t, motion);
    if (field.open) intake(p, entry.x + ox, entry.y + oy, field, freeSide(entry, field, player, crew));
    const covered = !!player && player.y > shelf.y && player.y < shelf.y + 145 && Math.abs(player.x - shelf.x) < 100;
    display(p, shelf.x + ox, shelf.y + oy, i, field, motion.milled, covered);
}
