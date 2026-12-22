import { productNames } from '../Config';
import type { Game } from '../Game';
import { machineArt } from '../Paint';
import { button, green, ink } from '../Ui';
import { PRODUCTS, maxRank, type Product } from '../workshop/Factory';
import { frame, type Dialog } from './Dialog';

type DispenserActions = {
    locate(product: Product): void;
    workshop(product: Product, kind: 'rank' | 'repair'): void;
};

// Stock is shared with the workshop. Purchases and their confirmations stay there.
export function drawDispensers(dialog: Dialog, g: Game, actions: DispenserActions) {
    const { p, hit } = dialog;
    const y = frame(dialog, '发射器', 974);
    for (const id of PRODUCTS) {
        const top = y + 126 + id * 135;
        const d = g.factory.info(id);
        p.box(86, top, 578, 122, 20, d.open ? '#fffdf2' : '#f9e7c7');
        machineArt(p, id, 147, top + 60, 91, 91, d.open ? 1 : .5);
        const label = productNames[id] + (d.open ? '  ·  ' + d.rank + ' 级' : '');
        p.text(label, 206, top + 36, 26, ink, true, 'left', 191);
        p.text(d.open ? '库存 ' + d.stock + ' / ' + d.capacity : '未建设',
            206, top + 84, 22, d.open ? green : '#965426', true, 'left', 191);
        if (d.open) {
            hit(86, top, 308, 122, () => actions.locate(id));
            button(p, hit, '定位', 402, top + 28, 102, 66, () => actions.locate(id), true, 23);
        }
        if (!d.open && id !== g.nextProduct) continue;
        if (d.open && d.rank === maxRank) {
            p.text('已满级', 584, top + 61, 23, green);
        } else {
            button(p, hit, d.open ? '工坊升阶' : '工坊建设', 515, top + 28, 134, 66,
                () => actions.workshop(id, d.open ? 'rank' : 'repair'), true, 23);
        }
    }
}
