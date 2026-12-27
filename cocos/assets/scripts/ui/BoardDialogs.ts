import { machineTitles } from '../BoardSupply';
import { maxGoodsLevel, productTitles, regions } from '../Config';
import type { Game } from '../Game';
import { goodsArt, machineArt, numberText, productInk, type Paint } from '../Paint';
import { button, divider, green, heading, icon, ink, paper, tag } from '../Ui';
import { demand } from '../orders/OrderHints';
import { frame, type Dialog } from './Dialog';

function inset(p: Paint, x: number, y: number, w: number, h: number) {
    p.box(x, y + 3, w, h, 17, '#dbb27e');
    p.box(x, y, w, h, 17, '#ffebbd');
    p.box(x + 5, y + 4, w - 10, 3, 1, '#fff7df');
}

export function drawProductChain(dialog: Dialog, g: Game, product: number) {
    const { p } = dialog, levels = g.discoveredLevels(product);
    const columns = 4, size = 126, step = size + 24;
    const gridHeight = Math.ceil(maxGoodsLevel / columns) * (size + 46);
    const top = frame(dialog, '产品链图鉴', 376 + gridHeight);
    const name = productTitles[product], accent = productInk[product];
    divider(p, 103, top + 142, 124);
    divider(p, 523, top + 142, 124);
    p.text(name, 375, top + 143, 32, accent);

    // Shots can skip grades. A discovery always fills its own slot in the chain.
    for (let i = 0; i < maxGoodsLevel; i++) {
        const level = i + 1, known = levels.includes(level);
        const col = i % columns, row = Math.floor(i / columns);
        const x = 375 + (col - (columns - 1) / 2) * step;
        const y = top + 182 + row * (size + 46);
        if (col) {
            const a = x - step / 2, b = y + size / 2;
            p.path?.([[a - 4, b - 8], [a + 4, b], [a - 4, b + 8]], '#c4823f', 5);
        }
        if (known) {
            inset(p, x - size / 2, y, size, size);
            goodsArt(p, product, level, x, y + size / 2 - 5, size - 18);
        } else {
            p.box(x - size / 2, y, size, size + 3, 17, '#d7bb91');
            p.box(x - size / 2, y + 3, size, size, 17, '#edd9b4');
            p.text('?', x, y + size / 2 - 5, 65, '#a17c53');
        }
        tag(p, level + ' 级', x, y + size - 1, 82, known ? accent : '#856c50', 22);
    }

    const y = top + 182 + gridHeight;
    const { open, stock } = g.supply.info(product), source = g.board[g.sourceFor(product)];
    const status = !open ? '未建造' : source?.product !== product ? '待切换' : '库存 ' + numberText(stock);
    inset(p, 86, y, 578, 148);
    machineArt(p, product, 172, y + 74, 130);
    tag(p, '获取途径', 320, y + 46, 116, green, 22);
    p.text(status, 635, y + 46, 23, ink, true, 'right', 240);
    p.text(name + '发射器', 262, y + 99, 28, ink, true, 'left', 376);
}

export function drawDemand(dialog: Dialog, g: Game, select: (id: number) => void) {
    const { p, hit } = dialog, list = demand(g);
    const top = frame(dialog, '今日需求', 235 + 108 * list.length);
    p.text('商品', 198, top + 147, 24, ink);
    p.text('需求等级', 435, top + 147, 24, ink);
    p.text('库存', 603, top + 147, 24, ink);
    list.forEach(({product, levels, stock}, i) => {
        const y = top + 182 + i * 108;
        inset(p, 86, y, 578, 96);
        goodsArt(p, product, levels[0], 130, y + 46, 65);
        p.text(productTitles[product], 170, y + 47, 22, ink, true, 'left', 153);
        p.text(levels.join(' / '), 435, y + 47, 23, green, true, 'center', 192);
        p.text(g.supply.info(product).open ? numberText(stock) : '未建', 603, y + 47, 23, ink, true, 'center', 99);
        hit(86, y, 578, 98, () => select(product + 2));
    });
}

function extraRewards(g: Game, day: number) {
    const r = g.reward(day), names = [];
    if (r.blueprint !== null) names.push(machineTitles[r.blueprint + 2] + '机蓝图');
    if (r.storage) names.push('仓库 +' + r.storage + ' 格');
    if (regions.some(a => a.day === day + 1 && a.cells.some(i => g.board[i]?.kind === 'seal')))
        names.push('棋盘新区');
    return { ...r, names };
}

export function drawCalendar(dialog: Dialog, g: Game, needs: () => void) {
    const { p, hit } = dialog, top = frame(dialog, '经营日', 995);
    p.text('第 ' + g.day + ' 天    已交付 ' + g.done.length + ' / ' + g.orderList.length + ' 单', 107, top + 157, 25, ink, true, 'left', 341);
    button(p, hit, '需求汇总', 468, top + 124, 174, 62, needs, true, 23);
    for (let i = 0; i < 6; i++) {
        const day = g.day + i, y = top + 224 + i * 121;
        const r = extraRewards(g, day);
        inset(p, 86, y, 578, 108);
        tag(p, '第' + day + '天', 164, y + 53, 124, i === 0 ? green : ink, 22);
        const baseline = y + (r.names.length ? 32 : 54);
        icon(p, 0, 270, baseline, 38);
        p.text('+' + numberText(r.gold), 295, baseline, 23, ink, true, 'left', 114);
        if (r.genes) p.text('基因道具 +' + numberText(r.genes), 427, baseline, 22, green, true, 'left', 208);
        if (r.names.length) p.text(r.names.join('  ·  '), 253, y + 74, 23, '#a74421', true, 'left', 392);
    }
}

export function drawSettlement({p, hit}: Dialog, g: Game, confirm: () => void) {
    const r = extraRewards(g, g.day), h = 567 + r.names.length * 64, y = Math.round((1334 - h) / 2);
    paper(p, 51, y, 648, h);
    heading(p, '第 ' + g.day + ' 天结算', y + 63, 37);
    p.text('已交付 ' + g.done.length + ' 单', 375, y + 149, 28, green);
    divider(p, 121, y + 193, 508);
    const line = (n: number, label: string, amount: string, gold = false) => {
        const b = y + 245 + 64 * n;
        p.text(label, 137, b, 25, ink, true, 'left', 330);
        if (gold) icon(p, 0, 482, b, 39);
        p.text(amount, 615, b, 26, green, true, 'right', 113);
    };
    line(0, '订单金币 · 已入账', numberText(g.orderGold), true);
    line(1, '结算金币', '+' + numberText(r.gold), true);
    if (r.genes) line(2, '基因改造道具', '+' + numberText(r.genes));
    r.names.forEach((label, i) => line(3 + i, label, label === '棋盘新区' ? '开放' : label.startsWith('仓库') ? '扩容' : '× 1'));
    button(p, hit, '领取并进入第 ' + (g.day + 1) + ' 天', 122, y + h - 127, 506, 81, confirm, true, 30);
}
