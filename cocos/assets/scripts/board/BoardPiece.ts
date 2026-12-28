import { customerCodes, warehouseCapacity } from '../Config';
import type { Item } from '../Config';
import { boardGoodsSize, fx, goodsArt, machineArt, productInk, productTint } from '../Paint';
import type { Paint } from '../Paint';
import { enamel, finish, icon, ivory } from '../Ui';
import { customerPin } from './BoardFeedback';
import type { BoardFeedback } from './BoardFeedback';
import type { Pose } from './BoardMotion';

interface PieceView {
    readonly p: Paint;
    readonly time: number;
    readonly warehouseCount: number;
    readonly warehouseCapacity?: number;
    readonly warehouseReceiving?: boolean;
    readonly products: readonly { readonly stock: number; readonly open?: boolean }[];
    readonly feedback: Pick<BoardFeedback, 'stockPlate'>;
}

export function isFacility(item?: Item | null) {
    return item?.kind === 'source' || item?.kind === 'warehouse';
}

function counter(p: Paint, x: number, y: number, sx: number, sy: number,
                 value: number, total: number, accent?: 'ruby' | 'jade') {
    const scale = (sx + sy) / 2, plate = y + 29 * sy;
    const width = total < 10 ? 74 : 80;
    p.art('stockPlate', 0, x, plate, width * scale, 27 * scale);
    if (accent && p.image) enamel(p, accent, x, plate, (width - 14) * scale, 24 * sy, 1, 8 * scale);
    else if (accent) p.box(x - (width / 2 - 11) * scale, plate - 9 * sy, (width - 22) * scale,
        18 * sy, 6 * scale, accent === 'ruby' ? '#ac3920' : '#087564');
    const digits = value + '/' + total, step = total < 10 ? 14 : 11;
    for (let i = 0; i < digits.length; i++) {
        const dx = x + (i - (digits.length - 1) / 2) * step * scale;
        if (digits[i] === '/' && p.image) p.image('stockSlash', dx, plate, 10 * sx, 17 * sy);
        else if (digits[i] === '/')
            p.path?.([[dx - 3 * sx, plate + 7 * sy], [dx + 3 * sx, plate - 7 * sy]], '#fffae0', 3.8 * scale);
        else p.art('stockDigits', Number(digits[i]), dx, plate, (step + 2) * scale, 18 * sy);
    }
}

function warehouseArt(p: Paint, { x, y, sx, sy, incoming }: Pose,
                      count: number, capacity: number, receiving = false) {
    const full = count >= capacity;
    // All three frames share the same baseline, including the space above the closed lid.
    const frame = incoming ? 1 : full ? 2 : receiving ? 1 : 0;
    p.art('warehouse', frame, x, y - 11 * sy, 83 * sx, 73 * sy);
    if (incoming) {
        const { item, size } = incoming;
        const pulse = Math.sin(Math.PI * Math.min(1, size / boardGoodsSize(item.level)));
        p.art('effects', fx.mint, x, y - 15 * sy, 98, 65, pulse);
        goodsArt(p, item.product, item.level, incoming.x, incoming.y, size);
    }
    counter(p, x, y, sx, sy, count, capacity, full ? 'ruby' : receiving ? 'jade' : undefined);
}

// Pivot and resting knob centres in the 256 px dispenser frames, in product order.
const levers = [
    [200, 181, 224, 131], [188, 190, 210, 145], [194, 190, 218, 143],
    [196, 187, 217, 141], [186, 191, 208, 146], [198, 190, 223, 146],
    [188, 180, 213, 133], [187, 182, 210, 136], [188, 180, 213, 133],
    [188, 180, 214, 132], [188, 185, 210, 136], [188, 180, 213, 133],
];

function dispenser(p: Paint, id: number, x: number, y: number, w: number, h: number, pull = 0) {
    if (pull < .01 || !p.mask || !p.image) return machineArt(p, id, x, y, w, h);
    const [ax, ay, kx, ky] = levers[id];
    const u = (px: number) => x + (px - 128) * w / 256;
    const v = (py: number) => y + (py - 128) * h / 256;
    // Mask out only the painted arm during a stroke. The hub stays fixed to the chassis.
    p.mask([[u(0), v(0)], [u(256), v(0)], [u(256), v(ky - 18)], [u(kx - 17), v(ky - 18)],
        [u(kx - 17), v(ky + 4)], [u(ax), v(ay - 7)], [u(ax), v(ay + 8)],
        [u(256), v(ay + 8)], [u(256), v(256)], [u(0), v(256)]],
        inside => machineArt(inside, id, x, y, w, h));
    // The arm turns in a plane angled away from the viewer.
    const angle = Math.atan2(ay - ky, (kx - ax) / .68) - 1.12 * pull;
    const radius = Math.hypot(ay - ky, (kx - ax) / .68);
    const tipX = u(ax + radius * .68 * Math.cos(angle)), tipY = v(ay - radius * Math.sin(angle));
    const s = (w + h) / 512;
    const pivotX = u(ax), pivotY = v(ay), dx = tipX - pivotX, dy = tipY - pivotY;
    p.image('leverArm', pivotX + dx / 2, pivotY + dy / 2, 15 * s, Math.hypot(dx, dy) + 6 * s,
        1, Math.atan2(-dx, dy));
    p.image('hub', pivotX, pivotY, 21 * s, 21 * s);
    p.art('effects', fx.knob, tipX, tipY, 35 * s);
}

function switchButton(p: Paint, x: number, y: number, s: number, turn = 0, down = false) {
    const pulse = Math.sin(Math.PI * turn);
    s *= down ? .85 : 1 + .09 * pulse;
    y += down ? 2 : 0;
    if (!p.image) return p.text('⇄', x, y - s, 22 * s, ivory, true);
    // The pressed icon is physically smaller. Reset its painted highlight at rest.
    const angle = -.39 * Math.sin(2 * Math.PI * turn) * (1 - turn);
    p.image('uiSwap', x, y, 38 * s, 38 * s, 1, angle);
}

export function drawPiece({ p, time, products, feedback, warehouseCount, warehouseReceiving,
                            warehouseCapacity: capacity = warehouseCapacity }: PieceView, item: Item,
    at: Pose, opacity = 1) {
    const { x, y, sx, sy, lift } = at;
    if (at.fusion) {
        const { item, target, from } = at.fusion;
        const size = boardGoodsSize(item.level);
        finish(p, 'shadow', target.x - 42, target.y + 11, 84, 28, 12);
        for (const t of [target, from])
            goodsArt(p, item.product, item.level, t.x, t.y, size * t.sx, opacity, size * t.sy);
        return;
    }
    if (lift > 0) {
        const width = (91 - .74 * lift) * Math.min(1, sx);
        finish(p, 'shadow', x - width / 2, y + lift + 9, width, width * .3, 8);
    }
    if (isFacility(item)) {
        const id = item.product;
        if (at.blocked && p.image) p.image('rimRuby', x, y, 95 * sx, 96 * sy, at.blocked);
        else if (at.blocked) {
            const red = Math.round(145 * at.blocked).toString(16).padStart(2, '0');
            p.box(x - 42, y - 43, 84, 86, 14, '#ed4625' + red);
        }
        if (p.shop) {
            if (lift > 0) p.art('tiles', 6, x, y, 88 * sx, 88 * sy);
            finish(p, 'shadow', x - 44 * sx, y + 9 * sy, 88 * sx, 26 * sy, 12);
        } else {
            const tint = item.kind === 'warehouse' ? 1 : id;
            p.box(x - 43 * sx, y - 43 * sy, 86 * sx, 86 * sy, 13, productInk[tint]);
            p.box(x - 40 * sx, y - 40 * sy, 80 * sx, 77 * sy, 11, productTint[tint]);
        }
        if (item.kind === 'warehouse')
            return warehouseArt(p, at, warehouseCount, capacity, warehouseReceiving);
        // These fittings move with the dispenser, even while it is lifted off its cell.
        const { stock } = products[id];
        const scale = (sx + sy) / 2, paired = products[(id + 6) % 12]?.open;
        if (at.turn) {
            const glow = Math.sin(Math.PI * at.turn);
            p.art('effects', id < 6 ? fx.glow : fx.mint, x - 5, y - 19, 116, 96, glow);
            p.art('effects', fx.star, x - 30, y - 25 - 16 * at.turn, 31 * glow);
        }
        // The hopper shows the current product. Leave its top right clear for the switch.
        dispenser(p, id, paired ? x - 3 * sx : x, y - 11 * sy, 71 * sx, 71 * sy, at.lever);
        if (at.lever) p.art('effects', fx.glow, x - 5 * sx, y + 7 * sy, 44 * sx, 33 * sy, .85 * at.lever);
        if (paired) switchButton(p, x + 29 * sx, y - 28 * sy, scale, at.turn, at.switchDown);
        feedback.stockPlate(p, id, stock, time, x, y + 29 * sy, scale, sy);
    } else {
        const sealed = item.kind === 'seal', size = boardGoodsSize(item.level);
        if (sealed && !lift && opacity > 0) {
            const w = 68 * sx, h = 20 * sy * opacity;
            finish(p, 'shadow', x - w / 2, y + 25 * sy - h / 2, w, h, h / 2);
        } else if (!sealed && !lift) finish(p, 'shadow', x - 44 * sx, y + 13 * sy, 88 * sx, 32 * sy, 12);
        goodsArt(p, item.product, item.level, x, y, size * sx, (sealed ? .85 : 1) * opacity, size * sy);
    }
}

export function drawBadge({ p, time }: PieceView, item: Item, x: number, y: number, order?: string, unlock = false) {
    if (isFacility(item)) return;
    if (item.kind === 'seal') {
        const dx = x - (unlock ? 27 : 33), dy = y + (unlock ? 24 - 7 * Math.abs(Math.sin(time * 6)) : 33);
        const w = unlock ? 38 : 25;
        if (p.image) p.image(unlock ? 'lockOpen' : 'lockGold', dx, dy, w, w * 1.15, 1,
            unlock ? Math.sin(time * 7) * .12 : 0);
        else icon(p, 3, dx, dy, unlock ? 42 : 28);
    }
    if (order) customerPin(p, x - 33, y - 33, customerCodes.indexOf(order[0]));
}
