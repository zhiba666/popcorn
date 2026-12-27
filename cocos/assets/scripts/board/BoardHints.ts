import { productTitles } from '../Config';
import type { Item } from '../Config';
import type { Paint } from '../Paint';
import { button, cream, finish, ink, type Hit } from '../Ui';
import { tileTop } from './BoardMotion';

// The carved edge of the board reaches 32 units above the first tile.
export const selectionY = (top: number) => (top + tileTop - 32) / 2;

// Keep the brass ends clear of long balances and save errors.
export function drawNotice(p: Paint, text: string, y: number, age: number, remaining: number) {
    const fade = Math.min(1, remaining / .16);
    const color = (ink: string) => ink + Math.round(fade * 255).toString(16).padStart(2, '0');
    const width = Math.min(700, 70 + text.length * 26);
    const half = width / 2 - 6 * (1 - Math.min(1, age / .13)) ** 2;
    p.box(375 - half, y - 23, half * 2, 48, 24, color('#502815'));
    p.box(377 - half, y - 22, half * 2 - 4, 44, 22, color('#f6bf63'));
    p.box(379 - half, y - 20, half * 2 - 8, 40, 20, color('#5f321b'));
    for (const sign of [-1, 1]) {
        const x = 375 + sign * (half - 17);
        p.box(x - 4, y - 4, 8, 8, 4, color('#e3a03a'));
        p.box(x - 3, y - 3, 5, 4, 2, color('#fff0a9'));
    }
    p.text(text, 375, y, 25, color(cream), true, 'center', width - 54);
}

export function drawSelection(p: Paint, hit: Hit, item: Item | null | undefined, top: number,
                              details: (product: number) => void, undo: boolean, change: () => void) {
    const y = selectionY(top), active = item?.kind === 'goods';
    const h = Math.min(66, 2 * (y - top) - 2);
    finish(p, active ? 'mint' : 'disabled', 61 - h / 2, y - h / 2, h, h, h / 2);
    p.text('i', 61, y, Math.round(h / 2) + 8, active ? cream : ink);
    if (active) hit(24, y - h / 2, 74, h + 5, () => details(item.product));

    finish(p, 'slot', 104, y - h / 2 - 2, 448, h + 4, 22);
    if (active) {
        p.text(productTitles[item.product], 134, y, 27, cream, true, 'left', 280);
        p.box(430, y - 16, 98, 32, 16, '#ffda83');
        p.text(item.level + ' 级', 479, y, 23, ink);
    } else p.text('未选择产品', 328, y, 23, '#e3c59d');

    button(p, hit, undo ? '撤回' : '丢弃', 566, y - h / 2, 155, h, change, active, 25, undo ? undefined : 'danger');
}
