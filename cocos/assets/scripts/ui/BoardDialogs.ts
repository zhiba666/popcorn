import { machineTitles } from '../BoardSupply';
import { ingredients, maxGoodsLevel, productTitles } from '../Config';
import type { Game } from '../Game';
import { goodsArt, machineArt, numberText, productInk, type Paint } from '../Paint';
import { button, divider, green, heading, icon, ink, paper, paperSlip, tag } from '../Ui';
import type { Prize } from '../orders/OrderStrip';
import { demand } from '../orders/OrderHints';
import { frame, type Dialog } from './Dialog';

export function drawProductChain(dialog: Dialog, g: Game, product: number, age = 1) {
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
            if (p.image) p.image('uiNext', a, b, 20, 20, known ? 1 : .62);
            else p.path?.([[a - 4, b - 8], [a + 4, b], [a - 4, b + 8]], '#c4823f', 5);
        }
        // Pin the gilt number tabs to the page. Settle the inlays and
        // contents together, with the last column a beat behind the first.
        const t = Math.min(1, Math.max(0, (age - i * .017) / .23));
        const crest = Math.sin(Math.PI * t);
        const down = (1 - t) ** 3;
        const lift = 6 * down - 3 * crest;
        const middle = y + size / 2 + lift;
        const final = level === maxGoodsLevel;
        if (p.image) {
            const lining = !known ? 'caseOak' : final ? 'caseRuby' :
                product < ingredients.length ? 'caseJade' : 'caseSky';
            p.image(lining, x, middle, size, size, 1 - .25 * down);
        }
        if (known) {
            if (!p.image) paperSlip(p, x - size / 2, y, size, size, true);
            const extent = size - 20 + 5 * crest - 4 * down;
            goodsArt(p, product, level, x, middle - 4 - 4 * crest, extent, 1 - .42 * down);
            if (p.image && crest > .01) {
                const shine = (final ? 46 : 34) * crest;
                p.image('uiSpark', x + 41, middle - 29 - 16 * t, shine, shine, crest, t);
            }
        } else if (p.image) {
            p.image('uiUnknown', x, middle - 6, 57, 57, .82, -.1 * crest);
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
    paperSlip(p, 86, y, 578, 148);
    machineArt(p, product, 172, y + 74, 130);
    tag(p, '获取途径', 320, y + 46, 116, green, 22);
    p.text(status, 635, y + 46, 23, ink, true, 'right', 240);
    p.text(name + '发射器', 262, y + 99, 28, ink, true, 'left', 376);
}

// Settle the objects inside each slip. Its text columns and hit box never move.
function ledgerBounce(age: number, i: number) {
    const t = Math.min(1, Math.max(0, (age - i * .026) / .23));
    return t === 1 ? 0 : Math.sin(Math.PI * t);
}

function levelTokens(p: Paint, levels: number[], x: number, y: number, age: number, row: number) {
    if (!p.image || levels.length > 8) {
        p.text(levels.join(' / '), x, y, 23, green, true, 'center', 192);
        return;
    }
    // Keep duplicate requests visible. A second line is only needed for
    // large custom orders. Never reduce a two-digit grade to a single dot.
    const two = levels.length > 4, columns = two ? Math.ceil(levels.length / 2) : levels.length;
    const pitch = two ? 44 : columns === 4 ? 48 : 52;
    for (let i = 0; i < levels.length; ++i) {
        const line = Math.floor(i / columns);
        const count = Math.min(columns, levels.length - line * columns);
        const lift = ledgerBounce(age - .015 * (i % columns), row);
        const cx = x + (i % columns - (count - 1) / 2) * pitch;
        const cy = y + (two ? line * 39 - 19 : -4 * lift);
        const d = two ? 38 : pitch - 3 + 2 * lift;
        p.image('levelChip', cx, cy, d, d);
        p.text(String(levels[i]), cx, cy, two ? 21 : 24, '#fff9dc', true, 'center', d - 9);
    }
}

export function drawDemand(dialog: Dialog, g: Game, select: (id: number) => void, age = 1) {
    const { p, hit } = dialog, list = demand(g);
    const top = frame(dialog, '今日需求', 235 + 108 * list.length);
    p.text('商品', 198, top + 147, 24, ink);
    p.text('需求等级', 435, top + 147, 24, ink);
    p.text('库存', 588, top + 147, 24, ink);
    list.forEach(({product, levels, stock}, i) => {
        const y = top + 182 + i * 108;
        paperSlip(p, 86, y, 578, 96);
        p.image?.('uiNext', 644, y + 47, 22, 22);
        const lift = ledgerBounce(age, i);
        p.image?.('servicePlate', 136, y + 48, 76, 76);
        goodsArt(p, product, levels[0], 136, y + 46 - 6 * lift, 62 + 4 * lift);
        p.text(productTitles[product], 182, y + 47, 22, ink, true, 'left', 148);
        levelTokens(p, levels, 435, y + 47, age, i);
        p.text(g.supply.info(product).open ? numberText(stock) : '未建', 588, y + 47, 23, ink, true, 'center', 84);
        hit(86, y, 578, 98, () => select(product + 2));
    });
}

function extraRewards(g: Game, day: number) {
    const r = g.reward(day), names = [];
    if (r.blueprint !== null) names.push(machineTitles[r.blueprint + 2] + '机蓝图');
    if (r.storage) names.push('仓库 +' + r.storage + ' 格');
    if (g.calendar.regions.some(a => a.day === day + 1 && a.cells.some(i => g.board[i]?.kind === 'seal')))
        names.push('棋盘新区');
    return { ...r, names };
}

export function drawCalendar(dialog: Dialog, g: Game, needs: () => void, age = 1) {
    const { p, hit } = dialog, top = frame(dialog, '经营日', 995);
    p.text('第 ' + g.day + ' 天    已交付 ' + g.done.length + ' / ' + g.orderList.length + ' 单', 107, top + 157, 25, ink, true, 'left', 341);
    button(p, hit, '需求汇总', 468, top + 124, 174, 62, needs, true, 23);
    for (let i = 0; i < 6; i++) {
        const day = g.day + i, y = top + 224 + i * 121;
        const r = extraRewards(g, day);
        paperSlip(p, 86, y, 578, 108, i === 0);
        const lift = ledgerBounce(age, i), label = '第' + day + '天';
        if (p.image) {
            const cy = y + 53 - 4 * lift;
            p.image(i ? 'futureLeaf' : 'todayLeaf', 166, cy, 118, 86);
            p.text(label, 166, cy + 9, 23, i ? ink : green, true, 'center', 97);
        } else tag(p, label, 164, y + 53, 124, i === 0 ? green : ink, 22);
        const baseline = y + (r.names.length ? 32 : 54);
        icon(p, 0, 264, baseline, 38 + 5 * lift);
        p.text('+' + numberText(r.gold), 287, baseline, 23, ink, true, 'left', 112);
        if (r.genes) {
            p.art('navigation', 1, 427, baseline, 40, 40);
            p.text('基因道具 +' + numberText(r.genes), 453, baseline, 22, green, true, 'left', 190);
        }
        if (r.names.length) p.text(r.names.join('  ·  '), 253, y + 74, 23, '#a74421', true, 'left', 392);
    }
}

function celebrate(p: Paint, y: number, age: number) {
    if (!p.image) return;
    // The illustration rises from behind the receipt. Coins and kernels
    // follow independent ballistic arcs outside the two text columns.
    if (age >= 0 && age < .66) {
        for (let n = 0; n < 14; n++) {
            const t = (age - (n % 4) * .028) / .56;
            if (t < 0 || t >= 1) continue;
            const side = n % 2 ? 1 : -1, type = n % 3;
            const dx = 161 + 16 * (n % 5) + 148 * t;
            const height = 130 + 54 * (n % 4);
            const dy = -57 - height * t * 3 + 955 * t * t;
            const size = (type === 2 ? 33 : 23) * Math.min(1, t * 9, (1 - t) * 5);
            if (size > 0) p.image(type === 0 ? 'uiKernel' : type === 1 ? 'uiPop' : 'uiSpark',
                375 + side * dx, y + dy, size, size, 1, side * (4 * t - .5));
        }
    }
    // Their waists remain behind the receipt. A restored day (age -1)
    // goes straight to the happy resting poses without replaying the jump.
    const t = age === -1 ? 1 : Math.max(0, age);
    const hop = (start: number, duration: number) =>
        Math.sin(Math.PI * Math.min(1, Math.max(0, (t - start) / duration)));
    const bunny = t < .06 ? 0 : t < .18 ? 1 : t < .39 ? 2 : t < .72 ? 3 : 2;
    const puppy = t < .09 ? 0 : t < .21 ? 1 : t < .31 ? 2 : t < .58 ? 3 : 2;
    const leap = 22 * hop(.045, .37), cheer = 21 * hop(.115, .42) + 6 * hop(.54, .19);
    p.image('galaMail' + bunny, 247, y - 72 - leap, 200, 206);
    p.image('galaDog' + puppy, 510, y - 72 - cheer, 204, 204);
    p.image('galaGold', 180, y - 9, 113, 50);
    p.image('galaTall', 565, y - 15, 117, 59);
    p.image('feast', 376, y - 54, 175, 140);
    for (const x of [155, 545, 341]) {
        const flash = hop(x === 155 ? .13 : x === 545 ? .35 : .54, .38);
        if (flash > .01) p.image('uiSpark', x, y - (x === 341 ? 105 : 38),
            32 * flash, 32 * flash, flash, 1.7 * t);
    }
}

export function drawSettlement({p, hit}: Dialog, g: Game, confirm: (rows: Prize[]) => void, age = -1) {
    const rows: Prize[] = [];
    const r = extraRewards(g, g.day), base = r.genes ? 3 : 2;
    const h = 375 + (base + r.names.length) * 64, y = Math.round((1334 - h) / 2);
    celebrate(p, y, age);
    paper(p, 51, y, 648, h);
    heading(p, '第 ' + g.day + ' 天结算', y + 63, 37);
    p.text('已交付 ' + g.done.length + ' 单', 375, y + 149, 28, green);
    p.image?.('uiDone', 375 - Math.min(220, 113 + 9 * String(g.done.length).length), y + 149, 42, 42);
    paperSlip(p, 98, y + 193, 554, h - 360);
    const line = (n: number, label: string, amount: string, kind?: Prize['kind']) => {
        const b = y + 245 + 64 * n;
        p.text(label, 137, b, 25, ink, true, 'left', 298);
        const beat = Math.sin(Math.PI * Math.max(0, Math.min(1, (age - .1 - n * .078) / .29)));
        const d = 39 + beat * 9, cy = b - beat * 4;
        if (kind !== undefined) rows.push({ kind, y: cy });
        switch (kind) {
            case 'gold':
                if (p.image) p.image('uiCoins', 463, cy, d + 5, d + 5);
                else icon(p, 0, 463, cy, d);
                break;
            case 'genes': p.art('navigation', 1, 463, cy, d, d); break;
            case 'storage': case 'blueprint':
                p.image?.(kind === 'storage' ? 'uiChest' : 'uiBlueprint', 463, cy, d, d, 1, -.15 * beat);
                break;
            default:
                if (!n) icon(p, 0, 463, cy, d);
                else p.image?.('lockOpen', 463, cy, d * .84, d, 1, .13 * beat);
        }
        p.text(amount, 615, b, 26, green, true, 'right', 128);
    };
    line(0, '订单金币 · 已入账', numberText(g.orderGold));
    line(1, '结算金币', '+' + numberText(r.gold), 'gold');
    if (r.genes) line(2, '基因改造道具', '+' + numberText(r.genes), 'genes');
    r.names.forEach((label, i) => {
        if (i === 0 && r.blueprint !== null) line(base + i, label, '× 1', 'blueprint');
        else if (r.storage && i === Number(r.blueprint !== null)) line(base + i, label, '扩容', 'storage');
        else line(base + i, label, '开放');
    });
    button(p, hit, '领取并进入第 ' + (g.day + 1) + ' 天', 122, y + h - 127, 506, 81, () => confirm(rows), true, 30);
}
