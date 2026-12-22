import { customerCodes, processingLevel, processingSize, warehouseCapacity } from '../Config';
import type { Item, Processing } from '../Config';
import { goodsArt, machineArt, productInk, productTint } from '../Paint';
import type { Paint } from '../Paint';
import { finish, green, icon, tag } from '../Ui';
import { souvenirArt } from '../collections/SouvenirArt';
import { customerPin } from './BoardFeedback';
import type { BoardFeedback } from './BoardFeedback';
import type { Pose } from './BoardMotion';

interface PieceView {
    readonly p: Paint;
    readonly time: number;
    readonly warehouseCount: number;
    readonly processing: Processing;
    readonly processingProgress: number;
    readonly products: readonly { readonly stock: number }[];
    readonly feedback: Pick<BoardFeedback, 'stockPlate'>;
}

export function isFacility(item?: Item | null) {
    return item?.kind === 'source' || item?.kind === 'warehouse' || item?.kind === 'processor';
}

function counter(p: Paint, x: number, y: number, sx: number, sy: number,
                 value: number, total: number, accent?: string) {
    const scale = (sx + sy) / 2, plate = y + 29 * sy;
    const width = total < 10 ? 74 : 80;
    p.art('stockPlate', 0, x, plate, width * scale, 27 * scale);
    if (accent) p.box(x - (width / 2 - 11) * scale, plate - 9 * sy, (width - 22) * scale, 18 * sy, 6 * scale, accent);
    const digits = value + '/' + total, step = total < 10 ? 12 : 11;
    for (let i = 0; i < digits.length; i++) {
        const dx = x + (i - (digits.length - 1) / 2) * step * scale;
        if (digits[i] === '/')
            p.path?.([[dx - 3 * sx, plate + 7 * sy], [dx + 3 * sx, plate - 7 * sy]], '#fff2c4', 2.5 * scale);
        else p.art('stockDigits', Number(digits[i]), dx, plate, (step + 2) * scale, 18 * sy);
    }
}

function processorArt(p: Paint, x: number, y: number, sx: number, sy: number, order: Processing, done: number) {
    const scale = (sx + sy) / 2;
    const rect = (dx: number, dy: number, w: number, h: number, r: number, color: string) =>
        p.box(x + dx * sx, y + dy * sy, w * sx, h * sy, r * scale, color);
    const total = processingSize ** 2 - 1, ready = done === total;
    // Blue enamel press, illuminated work surface and a side lever.
    rect(-35, -41, 64, 58, 15, '#532719');
    rect(-32, -38, 58, 54, 12, '#1e5384');
    rect(-31, -37, 55, 29, 11, '#55addb');
    rect(-26, -36, 42, 4, 2, '#d1f4ff');
    rect(-27, -32, 48, 46, 10, '#26364b');
    rect(-24, -29, 42, 41, 8, '#ffbe53');
    rect(-23, -26, 40, 36, 7, '#fff2c4');
    rect(24, -6, 12, 14, 5, '#67311f');
    rect(27, -3, 6, 7, 3, '#ffbc38');
    p.path?.([[x + 30 * sx, y], [x + 35 * sx, y - 22 * sy]], '#572e22', 7 * scale);
    p.path?.([[x + 30 * sx, y], [x + 35 * sx, y - 22 * sy]], '#ffda76', 3 * scale);
    rect(26, -30, 17, 17, 9, '#652c1d');
    rect(28, -28, 13, 12, 6, ready ? '#38cf79' : '#ef5440');
    rect(30, -27, 6, 4, 2, '#fff1bb');
    rect(-39, 5, 78, 15, 6, '#673016');
    rect(-36, 7, 72, 10, 4, '#d47725');
    rect(-36, 7, 72, 5, 2, '#ffdc79');
    rect(-22, 6, 38, 5, 3, '#9a451c73');
    goodsArt(p, order.product, processingLevel, x - 3 * sx, y - 11 * sy, 44 * sx, 1, 44 * sy);
    counter(p, x, y, sx, sy, done, total, ready ? green : order.cells.length ? '#1e5884' : undefined);
}

function warehouseArt(p: Paint, x: number, y: number, sx: number, sy: number, count: number) {
    const scale = (sx + sy) / 2;
    const rect = (dx: number, dy: number, w: number, h: number, r: number, color: string) =>
        p.box(x + dx * sx, y + dy * sy, w * sx, h * sy, r * scale, color);
    // A domed lid and brass fittings above the same inventory plate as the dispensers.
    rect(-33, -30, 66, 49, 9, '#522818');
    rect(-30, -26, 60, 41, 6, '#a85022');
    rect(-28, -21, 56, 32, 4, '#11534e');
    rect(-26, -14, 52, 22, 3, '#218975');
    rect(-35, -40, 70, 31, 13, '#582b18');
    rect(-32, -37, 64, 24, 11, '#127369');
    rect(-30, -36, 60, 17, 9, '#55d1a7');
    rect(-26, -34, 48, 4, 2, '#c7ffce');
    for (const dx of [-26, 15]) {
        rect(dx, -38, 11, 52, 5, '#994514');
        rect(dx + 1, -37, 8, 49, 4, '#ffb632');
        rect(dx + 2, -35, 5, 15, 2, '#ffef93');
        rect(dx + 3, 3, 4, 4, 2, '#fff4ab');
    }
    rect(-35, -19, 70, 10, 3, '#703315');
    rect(-33, -17, 66, 5, 2, '#ffcf5f');
    rect(-11, -22, 22, 25, 6, '#71331c');
    rect(-9, -20, 18, 20, 5, '#ffb52a');
    rect(-8, -19, 16, 14, 5, '#ffe57b');
    rect(-4, -16, 8, 8, 4, '#723920');
    rect(-2, -12, 4, 8, 2, '#723920');
    counter(p, x, y, sx, sy, count, warehouseCapacity, count === warehouseCapacity ? '#b24c20' : undefined);
}

export function drawPiece({ p, time, products, feedback, warehouseCount, processing, processingProgress }: PieceView, item: Item,
    { x, y, sx, sy, lift }: Pose, opacity = 1) {
    if (lift > 0) {
        const width = 60 - 0.42 * lift;
        p.box(x - width / 2, y + lift + 17, width, 13, 7, '#54280c44');
    }
    if (isFacility(item)) {
        const id = item.product;
        if (p.shop) {
            if (lift > 0) p.art('tiles', 6, x, y, 88 * sx, 88 * sy);
            finish(p, 'shadow', x - 44 * sx, y + 9 * sy, 88 * sx, 26 * sy, 12);
        } else {
            const tint = item.kind === 'warehouse' ? 1 : item.kind === 'processor' ? 4 : id;
            p.box(x - 43 * sx, y - 43 * sy, 86 * sx, 86 * sy, 13, productInk[tint]);
            p.box(x - 40 * sx, y - 40 * sy, 80 * sx, 77 * sy, 11, productTint[tint]);
        }
        if (item.kind === 'warehouse') return warehouseArt(p, x, y, sx, sy, warehouseCount);
        if (item.kind === 'processor') return processorArt(p, x, y, sx, sy, processing, processingProgress);
        // These fittings move with the dispenser, even while it is lifted off its cell.
        const { stock } = products[id];
        const scale = (sx + sy) / 2;
        machineArt(p, id, x, y - 12 * sy, 65 * sx, 65 * sy);
        icon(p, 9, x - 31 * scale, y - 30 * scale, 25 * scale, stock ? 1 : .48);
        feedback.stockPlate(p, id, stock, time, x, y + 29 * sy, scale, sy);
    } else if (item.kind === 'building') {
        p.art('harvest', 60 + item.product * 4 + item.level - 1, x, y - 4, 79 * sx, 79 * sy, opacity);
    } else if (item.kind === 'souvenir') {
        const size = Math.min(sx, sy) * 79;
        p.box(x - size / 2, y - size / 2, size, size, 16, item.level >= 5 ? '#ffe38ea8' : '#e9cdffad');
        souvenirArt(p, item.product, item.level, x, y - 4, size);
    } else {
        const sealed = item.kind === 'seal', size = sealed ? 72 : 78;
        if (sealed && !lift && opacity > 0) {
            const w = 68 * sx, h = 20 * sy * opacity;
            finish(p, 'shadow', x - w / 2, y + 25 * sy - h / 2, w, h, h / 2);
        } else if (!sealed && !lift) finish(p, 'shadow', x - 44 * sx, y + 13 * sy, 88 * sx, 32 * sy, 12);
        goodsArt(p, item.product, item.level, x, y - 6, size * sx, (sealed ? .85 : 1) * opacity, size * sy);
    }
}

export function drawBadge({ p, time }: PieceView, item: Item, x: number, y: number, order?: string, unlock = false) {
    if (isFacility(item)) return;
    if (item.kind === 'building') {
        tag(p, String(item.level), x + 25, y + 25, 34, green, 22);
    } else if (item.kind === 'souvenir') {
        icon(p, 10, x - 27, y - 27, item.level >= 5 ? 33 : 23);
    } else {
        if (item.kind === 'seal') icon(p, 8, x - 27, y + 24 - (unlock ? 7 * Math.abs(Math.sin(time * 6)) : 0), unlock ? 42 : 28);
        if (order) customerPin(p, x - 26, y - 25, customerCodes.indexOf(order[0]));
    }
}
