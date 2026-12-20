import { materials } from '../Config';
import { button, green, ink } from '../Ui';
import { frame } from './Dialog';
import type { Dialog } from './Dialog';

export function drawMaterials(dialog: Dialog, depot: number[][], hasBuildings: boolean,
                              withdraw: (row: number, level: number) => void,
                              toBoard: () => void, stowAll: () => void) {
    const { p, hit } = dialog;
    const y = frame(dialog, '建材库', 925);
    p.text('订单奖励存到这里 · 点选一份放到棋盘', 375, y + 133, 25, green);
    materials.forEach((row, i) => {
        const top = y + 170 + i * 193;
        row.forEach((title, k) => {
            const x = 151 + k * 149, n = depot[i][k];
            p.box(x - 67, top, 134, 175, 18, n ? '#ffe29c' : '#ecdfc5');
            p.art('harvest', 60 + i * 4 + k, x, top + 51, 94, 94, n ? 1 : .55);
            p.text(title, x, top + 108, 23, ink);
            p.text(n ? '取出 ×' + n : '暂无', x, top + 145, 22, n ? green : '#927861');
            if (n) hit(x - 67, top, 134, 175, () => withdraw(i, k + 1));
        });
    });
    p.text('同级拖合 · 轻点收回', 375, y + 762, 22, ink, true, 'center', 574);
    button(p, hit, '回棋盘合成', 106, y + 801, 248, 73, toBoard);
    button(p, hit, '收回全部建材', 376, y + 801, 265, 73, stowAll, hasBuildings, 24);
}
