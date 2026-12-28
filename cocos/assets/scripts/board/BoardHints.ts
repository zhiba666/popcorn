import { productTitles } from '../Config';
import type { Item } from '../Config';
import { productPin, type Paint } from '../Paint';
import { buttonFace, button, cream, enamel, finish, ink, type Hit } from '../Ui';
import { tileTop } from './BoardMotion';

// The carved edge of the board reaches 32 units above the first tile.
export const selectionY = (top: number) => (top + tileTop - 32) / 2;

// Keep the brass ends clear of long balances and save errors.
export function drawNotice(p: Paint, text: string, y: number, age: number, remaining: number) {
    const fade = Math.min(1, remaining / .16);
    const color = (ink: string) => ink + Math.round(fade * 255).toString(16).padStart(2, '0');
    const width = Math.min(700, 70 + text.length * 26);
    const half = width / 2 - 6 * (1 - Math.min(1, age / .13)) ** 2;
    if (p.image) p.image('orderDark', 375, y, 2 * half, 54, fade, 0, false, [32, 0, 25]);
    else p.box(375 - half, y - 23, half * 2, 48, 24, color('#502815'));
    p.text(text, 375, y, 25, color(cream), true, 'center', width - 54);
}

export function drawSelection(p: Paint, hit: Hit, item: Item | null | undefined, top: number,
                              details: (product: number) => void, undo: boolean, change: () => void,
                              located?: { product: number; fade: number }) {
    const y = selectionY(top), active = item?.kind === 'goods';
    const h = Math.min(66, 2 * (y - top) - 2);
    if (p.image) {
        if (!active) p.image('uiPearl', 61, y, h, h);
        p.image('uiInfo', 61, y, h, h, active ? 1 : .47);
    } else {
        finish(p, active ? 'mint' : 'disabled', 61 - h / 2, y - h / 2, h, h, h / 2);
        p.text('i', 61, y, Math.round(h / 2) + 8, active ? cream : ink);
    }
    if (active) hit(24, y - h / 2, 74, h + 5, () => details(item.product));

    finish(p, 'slot', 104, y - h / 2 - 2, 448, h + 4, 22);
    if (active) {
        p.text(productTitles[item.product], 134, y, 27, cream, true, 'left', 280);
        if (p.image) enamel(p, 'honey', 479, y, 104, 40);
        else p.box(430, y - 16, 98, 32, 16, '#ffda83');
        p.text(item.level + ' 级', 479, y, 23, ink);
    } else if (located && p.image) {
        const { product, fade } = located;
        const label = productTitles[product];
        productPin(p, 'board', product, 320 - 13 * label.length, y, Math.min(43, h * .78), 0, fade);
        p.text(label, 356, y, 26, cream + Math.round(255 * fade).toString(16).padStart(2, '0'), true, 'center', 310);
    } else p.text('未选择产品', 328, y, 23, '#e3c59d');

    if (p.image && active) {
        const face = buttonFace(p, 564, y - h / 2 - 2, 159, h + 4, true);
        const cy = y + face.drop;
        enamel(p, undo ? 'jade' : 'ruby', 643.5, cy, face.w, face.h);
        p.image(undo ? 'uiUndo' : 'uiTrash', 606, cy, 36, 36);
        p.text(undo ? '撤回' : '丢弃', 667, cy, 25, cream);
        hit(566, y - h / 2, 155, h + 5, change);
    } else button(p, hit, undo ? '撤回' : '丢弃', 566, y - h / 2, 155, h, change, active, 25, undo ? undefined : 'danger');
}
