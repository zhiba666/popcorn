import { customerNames as people, productNames as names, maxGoodsLevel } from '../Config';
import type { Game } from '../Game';
import { goodsArt, machineArt, portrait } from '../Paint';
import { button, green, ink } from '../Ui';
import { maxRank, PRODUCTS } from '../workshop/Factory';
import { celebrationPlan } from '../orders/OrderPlan';
import { frame } from './Dialog';
import type { Dialog } from './Dialog';

export function drawSupplies(dialog: Dialog, g: Game) {
    const { p } = dialog;
    const plan = celebrationPlan(g);
    const y = frame(dialog, '庆典备货清单', 856);
    p.text('按剩余订单合计，每份现货只算一次', 375, y + 130, 24, green);
    plan.rows.forEach((r, i) => {
        const top = y + 176 + i * 107;
        p.box(88, top, 574, 95, 23, '#fffdf3');
        machineArt(p, r.product, 141, top + 48, 85);
        p.text(names[r.product], 198, top + 48, 26, ink, true, 'left', 112);
        [r.nine, r.ten].forEach((part, j) => {
            const x = 387 + j * 169;
            goodsArt(p, r.product, 9 + j, x - 34, top + 46, 72, part.count ? 1 : .38);
            p.text(part.count ? part.have + '/' + part.count : '—', x + 31, top + 48, 24,
                part.missing ? '#994522' : green);
        });
    });
}

export function drawCelebration(dialog: Dialog, g: Game, workshop: () => void) {
    const { p, hit } = dialog;
    const y = frame(dialog, '街坊们的爆米花派对', 892);
    for (let j = 0; j < people.length - 1; j++) {
        const x = 137 + (j % 6) * 95;
        portrait(p, j, x, y + 176 + Math.floor(j / 6) * 111 - (j % 2) * 12, 106);
    }
    portrait(p, people.length - 1, 375, y + 413, 172);
    for (const k of PRODUCTS) goodsArt(p, k, maxGoodsLevel, 142 + k * 93, y + 553, 89);
    p.text('六种点心，' + people.length + ' 位老朋友', 375, y + 642, 31, ink);
    p.text(g.orderList.length + ' 张订单全部送达！', 375, y + 694, 26, green);
    const max = g.factory.state.products.filter(w => w.rank === maxRank).length;
    p.text('出厂满阶  ' + max + ' / ' + PRODUCTS.length + (max === PRODUCTS.length ? '  ·  全部培养完成' : '  ·  还可以继续经营'), 375, y + 739, 24, ink);
    button(p, hit, '回到工厂', 180, y + 782, 390, 70, workshop);
}
