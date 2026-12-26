import { warehouseCapacity } from '../Config';
import type { Item } from '../Config';
import { goodsArt } from '../Paint';
import { action, finish, foodGrade, green, tag } from '../Ui';
import { frame } from './Dialog';
import type { Dialog } from './Dialog';

export function drawWarehouse(dialog: Dialog, items: readonly Item[], hasSpace: boolean,
                              take: (slot: number) => void, capacity = warehouseCapacity) {
    const { p, hit } = dialog;
    const top = frame(dialog, '棋盘仓库', capacity > 5 ? 540 : 342);
    const full = items.length >= capacity;
    p.art('warehouse', full ? 2 : 0, 135, top + 45, 77, 67);
    tag(p, items.length + ' / ' + capacity, 135, top + 88, 91, full ? '#a3391d' : green, 22);
    for (let i = 0; i < capacity; i++) {
        const item = items[i], x = 143 + 116 * (i % 5), y = top + 124 + 192 * Math.floor(i / 5);
        p.box(x - 54, y + 2, 108, 108, 20, '#9b581b5c');
        p.art('tiles', i % 2, x, y + 53, 106, 106, item ? 1 : .56);
        if (!item) continue;
        finish(p, 'shadow', x - 45, y + 70, 90, 28, 12);
        goodsArt(p, item.product, item.level, x, y + 49, 84);
        foodGrade(p, item, x + 46, y + 89, 23);
        action(p, '取出', x - 47, y + 121, 94, 48, hasSpace ? 'mint' : 'disabled', 24);
        if (hasSpace) hit(x - 53, y, 106, 175, () => take(i));
    }
}
