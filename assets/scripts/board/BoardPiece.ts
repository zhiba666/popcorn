import { customerCodes } from '../Config';
import type { Item } from '../Config';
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
    readonly products: readonly { readonly stock: number }[];
    readonly feedback: Pick<BoardFeedback, 'stockPlate'>;
}

export function drawPiece({ p, time, products, feedback }: PieceView, item: Item,
    { x, y, sx, sy, lift }: Pose, opacity = 1) {
    if (lift > 0) {
        const width = 60 - 0.42 * lift;
        p.box(x - width / 2, y + lift + 17, width, 13, 7, '#54280c44');
    }
    if (item.kind === 'source') {
        const id = item.product;
        if (p.shop) {
            if (lift > 0) p.art('tiles', 6, x, y, 88 * sx, 88 * sy);
            finish(p, 'shadow', x - 44 * sx, y + 9 * sy, 88 * sx, 26 * sy, 12);
        } else {
            p.box(x - 43 * sx, y - 43 * sy, 86 * sx, 86 * sy, 13, productInk[id]);
            p.box(x - 40 * sx, y - 40 * sy, 80 * sx, 77 * sy, 11, productTint[id]);
        }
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
    if (item.kind === 'source') return;
    if (item.kind === 'building') {
        tag(p, String(item.level), x + 25, y + 25, 34, green, 22);
    } else if (item.kind === 'souvenir') {
        icon(p, 10, x - 27, y - 27, item.level >= 5 ? 33 : 23);
    } else {
        if (item.kind === 'seal') icon(p, 8, x - 27, y + 24 - (unlock ? 7 * Math.abs(Math.sin(time * 6)) : 0), unlock ? 42 : 28);
        if (order) customerPin(p, x - 26, y - 25, customerCodes.indexOf(order[0]));
    }
}
