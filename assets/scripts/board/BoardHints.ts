import { productNames } from '../Config';
import type { Item } from '../Config';
import { goodsArt, type Paint } from '../Paint';
import { button, cream, type Hit } from '../Ui';

export const selectionY = (lower: number) => 1182 + lower * .48;

// Keep the brass ends clear of long balances and save errors, even in the short footer.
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

export function drawSelection(p: Paint, hit: Hit, item: Item | null, y: number, discard: () => void) {
    if (item?.kind !== 'goods') return;
    goodsArt(p, item.product, item.level, 71, y, 52);
    p.text(productNames[item.product] + '  ·  ' + item.level + ' 级', 223, y, 26, cream);
    button(p, hit, '丢弃', 367, y - 22, 145, 42, discard, true, 23, 'danger');
}
