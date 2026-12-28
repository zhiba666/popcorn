import { warehouseCapacity } from '../Config';
import type { Item } from '../Config';
import type { Paint } from '../Paint';
import { goodsArt } from '../Paint';
import { action, finish, green, shelf, tag } from '../Ui';
import { frame } from './Dialog';
import type { Dialog } from './Dialog';

function cabinetShelf(p: Paint, width: number, y: number, bottom: boolean) {
    if (!p.image) return shelf(p, 375, y, width, 25);
    if (!bottom) return p.image('stockShelf', 375, y, width, 27, 1, 0, false, [32, 0, 22]);

    // Keep the flower and the two brass caps at their painted aspect ratio.
    const side = (width - 84) / 2;
    for (const dir of [-1, 1]) {
        p.image('stockTrim', 375 + dir * (side / 2 + 42), y, side + 3, 30, 1, 0, false,
            [26, 0, 16], [dir < 0 ? 0 : 220, 0, 84, 49]);
    }
    p.image('stockTrim', 375, y, 84, 30, 1, 0, false, undefined, [84, 0, 136, 49]);
}

export function drawWarehouse(dialog: Dialog, items: readonly Item[], hasSpace: boolean,
                              take: (slot: number) => void, capacity = warehouseCapacity, age = 1) {
    const { p, hit } = dialog;
    const rows = Math.ceil(capacity / 5), columns = Math.ceil(capacity / rows);
    const occupied = Math.ceil(items.length / columns);
    const height = 150 + 192 * rows - 54 * (rows - occupied);
    const top = frame(dialog, '棋盘仓库', height);
    const full = items.length >= capacity;
    const pitch = columns === 5 ? 116 : 131;
    const spring = Math.sin(Math.PI * Math.min(1, age / .26));
    p.art('warehouse', full ? 2 : 0, 135, top + 45 - 6 * spring, 77, 67 + 4 * spring);
    tag(p, items.length + ' / ' + capacity, 135, top + 88, 91, full ? '#a3391d' : green, 22);
    for (let i = 0; i < capacity; i++) {
        const row = Math.floor(i / columns), count = Math.min(capacity - row * columns, columns);
        const item = items[i], x = 375 + (i % columns - (count - 1) / 2) * pitch;
        const y = top + 124 + 192 * row - Math.max(0, row - occupied) * 54;
        if (i % columns === 0) cabinetShelf(p, count * pitch + 14, y + 104, row === rows - 1);
        if (p.image) p.image(item ? 'linedCrate' : 'openCrate', x, y + 48, 105, 103, item ? 1 : .78);
        else p.art('tiles', i % 2, x, y + 50, 103, 103, item ? 1 : .64);
        if (!item) continue;
        // The trays and their targets stay fixed while the goods settle.
        const t = Math.min(1, Math.max(0, (age - i * .022) / .21));
        const lift = Math.sin(t * Math.PI);
        const size = 82 + 5 * lift;
        finish(p, 'shadow', x - 39 + lift * 6, y + 67, 78 - lift * 12, 23, 10);
        goodsArt(p, item.product, item.level, x, y + 49 - lift * 8, size);
        action(p, '取出', x - 47, y + 121, 94, 48, hasSpace ? 'mint' : 'disabled', 24);
        if (hasSpace) hit(x - 53, y, 106, 175, () => take(i));
    }
}
