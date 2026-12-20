import type { Item } from '../Game';
import { productNames as names } from '../Config';
import type { Paint } from '../Paint';
import { goodsArt } from '../Paint';
import { button, closeButton, heading, ink, paper } from '../Ui';
import type { Hit } from '../Ui';

export interface Dialog {
    p: Paint;
    hit: Hit;
    close: () => void;
}

export function frame({ p, hit, close }: Dialog, title: string, height: number, journal = false) {
    const y = Math.round((1334 - height) / 2);
    if (journal && p.shop) p.shop('journal', 51, y, 648, height);
    else paper(p, 51, y, 648, height);
    heading(p, title, y + 62, 37);
    closeButton(p, 642, y + 63);
    hit(598, y + 21, 90, 90, close);
    return y;
}

export function confirmDiscard(dialog: Dialog, item: Item, confirm: () => void) {
    const { p, hit, close } = dialog;
    const y = frame(dialog, '丢弃商品', 472);
    goodsArt(p, item.product, item.level, 375, y + 193, 136);
    p.text(names[item.product] + ' ' + item.level + ' 级，丢弃后无法找回', 375, y + 303, 27, ink);
    button(p, hit, '保留', 116, y + 356, 236, 69, close);
    button(p, hit, '确认丢弃', 392, y + 356, 236, 69, confirm);
}
