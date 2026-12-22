import { warehouseCapacity } from '../Config';
import type { Item } from '../Config';
import { goodsArt } from '../Paint';
import { action, green, tag } from '../Ui';
import { souvenirArt } from '../collections/SouvenirArt';
import { frame } from './Dialog';
import type { Dialog } from './Dialog';

export function drawWarehouse(dialog: Dialog, items: readonly Item[], hasSpace: boolean,
                              take: (slot: number) => void) {
    const { p, hit } = dialog;
    const top = frame(dialog, '棋盘仓库', 342);
    tag(p, items.length + ' / ' + warehouseCapacity, 133, top + 63, 86, green, 23);
    for (let i = 0; i < warehouseCapacity; i++) {
        const item = items[i], x = 143 + 116 * i, y = top + 124;
        p.box(x - 53, y, 106, 108, 20, item ? '#b26c30' : '#d1b084');
        p.box(x - 50, y + 4, 100, 102, 17, item ? '#ffde91' : '#ebd6ae');
        p.box(x - 47, y + 7, 94, 96, 15, item ? '#fff3cd' : '#f4e5c5');
        if (!item) continue;
        if (item.kind === 'building')
            p.art('harvest', 60 + item.product * 4 + item.level - 1, x, y + 49, 84);
        else if (item.kind === 'souvenir') souvenirArt(p, item.product, item.level, x, y + 49, 84);
        else goodsArt(p, item.product, item.level, x, y + 49, 84);
        tag(p, String(item.level), x + 29, y + 88, 36, green, 21);
        action(p, '取出', x - 47, y + 121, 94, 48, hasSpace ? 'mint' : 'disabled', 24);
        if (hasSpace) hit(x - 53, y, 106, 175, () => take(i));
    }
}
