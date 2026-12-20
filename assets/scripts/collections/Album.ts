import { action, closeButton, finish, heading, meter, paper } from '../Ui';
import { checkMark } from '../board/BoardFeedback';
import { finalUnits } from './Collections';
import { customerCodes, productNames } from '../Config';
import { PRODUCTS, SOUVENIR_BONUS } from '../workshop/Factory';
import type { Product } from '../workshop/Factory';
import type { Game } from '../Game';
import { machineArt, numberText, portrait, productInk as ribbon, productTint as tint } from '../Paint';
import type { Paint } from '../Paint';
import { souvenirArt } from './SouvenirArt';
import { bonusName, souvenirName, souvenirStory } from './Souvenirs';

type Hit = (x: number, y: number, w: number, h: number, run: () => void) => void;
type Select = (product?: Product, level?: number) => void;
const ink = '#64361e', brown = '#845029', green = '#166d57';
const hosts = ['BR', 'FL', 'NH', 'TG', 'UV', 'QJ'];

function overview(p: Paint, g: Game, hit: Hit, select: Select) {
    const total = g.collected;
    p.box(60, 88, 139, 50, 25, '#ffdc85');
    p.art('icons', 10, 86, 113, 43);
    p.text(total + ' / 18', 146, 114, 24, ink);
    p.text(total === 18 ? '十八件珍藏，记着整条老街的故事' : '发射商品有机会获得材料，同级合成，5 级起入册', 375, 171, 23, brown);
    for (const id of PRODUCTS) {
        const top = 204 + id * 166;
        const level = g.factory.stars(id);
        const info = g.factory.info(id);
        const active = info.rank >= 3;
        const completed = level === 3;
        const state = completed ? '全套已集齐' : !active ? '出厂 3 级开启' :
            g.pendingCount(id) ? '取货时补发 ' + g.pendingCount(id) + ' 件' :
            g.souvenirUnits(id) >= finalUnits ? '材料已齐，待合成' : '已入册 ' + level + ' / 3';
        p.box(52, top, 646, 155, 23, completed ? '#62ad87' : '#e8c58d');
        p.box(54, top + 2, 642, 150, 21, completed ? '#e3f5d2' : '#fff0ce');
        const name = souvenirName(id, 7);
        const w = 18 + productNames[id].length * 19;
        const x = Math.min(329 - w, 84 + 27 * name.length);
        p.text(name, 73, top + 37, 27, ink, true, 'left', x - 81);
        p.box(x, top + 19, w, 36, 18, tint[id]);
        p.text(productNames[id], x + w / 2, top + 38, 19, ribbon[id]);
        p.text(bonusName(id) + (level ? '  +' + g.factory.bonus(id) + '%' : ''),
            73, top + 81, 23, level ? green : brown, true, 'left', 254);
        if (!active) p.art('icons', 8, 88, top + 119, 31);
        p.text(state, active ? 73 : 110, top + 120, 22, active ? green : brown, true, 'left', active ? 254 : 217);
        p.text('›', 675, top + 77, 40, '#9c5929');
        const open = () => select(id, Math.min(7, 5 + level));
        hit(52, top, 299, 155, open);
        hit(657, top, 41, 155, open);
        p.shop?.('case', 338, top + 3, 325, 148);
        for (let i = 0; i < 3; ++i) {
            const cx = 402 + i * 102;
            const owned = i < level;
            if (p.shop) {
                finish(p, 'shadow', cx - 42, top + 91, 84, 22, 11);
                if (owned) p.box(cx - 37, top + 102, 74, 29, 13, '#ffe396');
            } else {
                p.box(cx - 47, top + 15, 94, 123, 18, owned ? '#e7ab43' : '#ead3a5');
                p.box(cx - 45, top + 17, 90, 119, 16, owned ? '#fff9da' : '#f8e6c4');
            }
            souvenirArt(p, id, 5 + i, cx, top + 62, 84, owned ? 1 : .54);
            if (owned) checkMark(p, cx + 33, top + 28);
            p.text((5 + i) + ' 级', cx, top + 117, 20, owned ? green : p.shop ? '#e8e5c9' : brown);
            hit(cx - 51, top, 102, 155, () => select(id, 5 + i));
        }
    }
    p.text('点藏品看故事，入册增益永久保留', 375, 1231, 22, brown);
}

function piece(p: Paint, g: Game, id: Product, level: number) {
    const tier = level - 4;
    const count = g.board.filter(c => c?.kind === 'souvenir' && c.product === id && c.level === level).length;
    const state = tier < 1 ? '合成材料' : g.factory.stars(id) >= tier ? '已入册' : '未入册';
    p.box(52, 167, 646, 375, 26, tint[id]);
    if (p.shop) p.shop('case', 243, 177, 264, 222);
    else p.box(264, 179, 222, 222, 111, '#fff9dfba');
    p.box(71, 184, 116, 42, 21, ribbon[id]);
    p.text(state, 129, 205, 22, '#fffaed');
    if (count) p.text('棋盘 × ' + count, 674, 205, 23, ink, true, 'right');
    for (let i = 0; i < 2; ++i) {
        const x = i ? 594 : 156;
        p.box(x - 49, 264, 98, 98, 49, '#fff9df');
        portrait(p, customerCodes.indexOf(hosts[id][i]), x, 313, 96);
    }
    souvenirArt(p, id, level, 375, 287, p.shop ? 193 : 215);
    p.text(level + '级 · ' + souvenirName(id, level), 375, 422, 31, ink);
    p.text(souvenirStory(id, level), 375, 467, 24, ink, false, 'center', 598);
    const description = tier > 0
        ? '本件新增  ' + bonusName(id) + ' +' + (SOUVENIR_BONUS[tier] - SOUVENIR_BONUS[tier - 1]) + '%'
        : '两份' + souvenirName(id, level) + '  →  ' + souvenirName(id, level + 1);
    p.text(description, 375, 509, 23, green);
}

function route(p: Paint, g: Game, id: Product, level: number, hit: Hit, select: Select) {
    const stars = g.factory.stars(id);
    p.text('合成路线', 64, 582, 26, ink, true, 'left');
    p.text('同类同级二合一  ·  5–7 级入册', 685, 582, 22, brown, true, 'right');
    for (let n = 1; n <= 7; ++n) {
        const x = 375 + (n - 4) * 91;
        const chosen = n === level;
        const owned = n >= 5 && n <= 4 + stars;
        p.box(x - 42, 612, 84, 118, 17, chosen ? green : n >= 5 ? '#edb94f' : '#e9cb92');
        p.box(x - 39, 615, 78, chosen ? 80 : 112, 14, n >= 5 ? '#ffecae' : '#fff2d0');
        souvenirArt(p, id, n, x, 654, 76);
        if (owned) checkMark(p, x + 30, 625);
        p.text(n + ' 级', x, 713, 21, chosen ? '#ffffed' : ink);
        hit(x - 45, 607, 90, 129, () => select(id, n));
    }
}

function benefit(p: Paint, g: Game, id: Product) {
    const stars = g.factory.stars(id);
    const complete = stars === 3;
    const units = g.souvenirUnits(id);
    const nextGoal = Math.min(finalUnits, 16 * 2 ** stars);
    p.box(52, 752, 646, 202, 23, '#f6e5bf');
    p.text('永久增益', 76, 791, 24, brown, true, 'left');
    p.text(bonusName(id) + '  +' + g.factory.bonus(id) + '%', 672, 791, 27, green, true, 'right');
    const next = complete ? '全套已入册' : '下一件  ' + souvenirName(id, 5 + stars);
    p.text(next, 76, 841, 24, ink, true, 'left');
    if (!complete) p.text('累计 +' + SOUVENIR_BONUS[stars + 1] + '%', 672, 841, 24, ink, true, 'right');
    meter(p, 77, 872, 596, units / nextGoal);
    const pending = g.pendingCount(id);
    const note = complete ? '增益永久生效，材料已集齐' :
        units >= nextGoal && !pending ? '材料已备齐，回到棋盘合成' : '材料折合 1 级  ' + units + ' / ' + nextGoal;
    p.text(note, 76, 920, 22, brown, true, 'left');
    if (pending) p.text('取货补发 ' + pending + ' 件', 674, 920, 22, green, true, 'right');
}

function production(p: Paint, g: Game, id: Product, hit: Hit, upgrade: (product: Product) => void) {
    const info = g.factory.info(id);
    const complete = g.factory.stars(id) === 3;
    const ready = g.souvenirUnits(id) >= finalUnits;
    const locked = info.rank < 3;
    const quote = g.factory.quote(id, 'chance');
    p.box(52, 976, 646, 216, 24, '#ffdf97');
    p.box(72, 999, 91, 91, 45, '#fff7db');
    machineArt(p, id, 118, 1044, 88);
    const rank = info.open ? info.rank + ' 级出厂' : '待修复';
    p.text(productNames[id] + '机 · ' + rank, 182, 1021, 26, ink, true, 'left');
    const pending = g.pendingCount(id);
    const state = complete ? '收藏完成' : pending ? '待补发 ' + pending + ' 件' :
        ready ? '暂停产出' : locked ? '未开启' : '掉落概率 ' + info.chance + '%';
    p.text(state, 182, 1067, 25, green, true, 'left');
    if (locked || ready || complete || quote.max) {
        const label = complete ? '已集齐' : ready ? (pending ? '待取货' : '待合成') : locked ? '3 级开启' : '概率已满';
        p.text(label, 574, 1046, 26, brown);
    } else {
        finish(p, 'mint', 481, 999, 193, 90, 24);
        p.text(quote.detail, 578, 1026, 23, '#fffdf2');
        p.art('icons', 0, 531, 1064, 36);
        p.text(numberText(quote.cost), 598, 1066, 23, '#fff8bd');
        hit(473, 992, 210, 110, () => upgrade(id));
    }
    p.box(77, 1111, 596, 2, 1, '#e9b768');
    const guaranteed = g.guaranteedDrops(id), level = g.nextDropLevel(id);
    const hint = complete ? '珍藏已集齐，取货时不再掉落材料' :
        pending ? '取货时优先补发已获得的材料，每次一件' :
        ready ? '材料已够合到 7 级，暂停掉落' :
        locked ? '合成机升到 3 级后，取货时有机会掉落 1 级材料' :
        '掉落 ' + level + ' 级' + souvenirName(id, level)
            + (guaranteed ? '  ·  还可必得 ' + guaranteed + ' 件' : '  ·  长按连发时逐件判定');
    p.text(hint, 375, 1151, 22, ink);
    p.text('取货前至少留两格，材料另占一格，不额外扣库存', 375, 1231, 22, brown);
}

function keepsake(p: Paint, g: Game, id: Product, level: number, hit: Hit, toggle: () => void,
    upgrade: (product: Product) => void) {
    const stars = g.factory.stars(id), tier = level - 4, owned = stars >= tier && tier > 0;
    const info = g.factory.info(id), units = g.souvenirUnits(id);
    const goal = Math.min(finalUnits, 16 * 2 ** stars);
    const next = stars >= 3 ? '全套已入册' : info.rank < 3 ? '机器升到 3 级后开启' :
        g.pendingCount(id) ? '取货时补发已获得的材料 · 剩 ' + g.pendingCount(id) + ' 件' :
        units >= goal ? '材料已齐，回棋盘合成' : '下一件  ' + souvenirName(id, 5 + stars);
    p.box(55, 358, 640, 417, 32, tint[id]);
    if (p.shop) p.shop('case', 214, 367, 322, 287);
    else p.box(228, 375, 294, 294, 147, '#ffffe69c');
    for (let i = 0; i < 2; ++i) {
        const x = i ? 594 : 156;
        p.box(x - 57, 492, 114, 115, 57, '#fffbdf');
        portrait(p, customerCodes.indexOf(hosts[id][i]), x, 543, 123);
        p.text('✦', x + (i ? -19 : 25), 432, 36, '#fffad8');
    }
    souvenirArt(p, id, level, 375, 510, p.shop ? 252 : 272);
    p.box(74, 377, 128, 46, 23, ribbon[id]);
    p.text(owned ? '已入册' : tier > 0 ? '未入册' : '合成材料', 138, 400, 23, '#fffdf5');
    p.text(level + '级 · ' + souvenirName(id, level), 375, 679, 35, ink);
    p.text(souvenirStory(id, level), 375, 730, 25, ink, false, 'center', 591);
    const bonus = tier > 0 ? bonusName(id) + '  +' + (SOUVENIR_BONUS[tier] - SOUVENIR_BONUS[tier - 1]) + '%' :
        '两份合成  ' + souvenirName(id, level + 1);
    p.text(tier > 0 ? (owned ? '已生效  ' : '入册后  ') + bonus : bonus, 375, 831, 29, green);
    p.text(next, 375, 891, 24, brown);
    meter(p, 132, 920, 486, stars >= 3 ? 1 : units / goal, 14);
    const canBuy = info.rank >= 3 && units < finalUnits && !g.factory.quote(id, 'chance').max;
    action(p, '合成与掉落', 81, 984, canBuy ? 284 : 588, 78, 'gold', 28);
    hit(81, 984, canBuy ? 284 : 588, 88, toggle);
    if (canBuy) {
        const quote = g.quote(id, 'chance');
        finish(p, 'mint', 385, 984, 284, 78, 27);
        p.text(quote.detail, 527, 1006, 23, '#ffffff');
        p.art('icons', 0, 483, 1040, 33);
        p.text(numberText(quote.cost), 553, 1040, 22, '#fff9c0');
        hit(385, 984, 284, 88, () => upgrade(id));
    }
}

export function drawAlbum(p: Paint, g: Game, selected: Product | undefined, level: number,
    hit: Hit, select: Select, upgrade: (product: Product) => void, close: () => void,
    details: boolean, toggle: () => void): void {
    const list = selected === undefined, compact = !list && !details;
    const y = compact ? 223 : 52;
    paper(p, 24, y, 702, 1334 - 2 * y);
    heading(p, list ? '老街珍藏' : productNames[selected!] + '珍藏', y + 60, 36);
    closeButton(p, 665, y + 61);
    hit(620, y + 16, 90, 90, close);
    if (selected === undefined) return overview(p, g, hit, select);
    p.box(56, y + 31, 132, 60, 26, '#f5dfae');
    p.text(details ? '‹  故事' : '‹  总览', 122, y + 61, 26, ink);
    hit(45, y + 18, 154, 85, details ? toggle : () => select());
    const shown = level >= 1 && level <= 7 ? level : Math.min(7, 5 + g.factory.stars(selected));
    if (compact) return keepsake(p, g, selected, shown, hit, toggle, upgrade);
    piece(p, g, selected, shown);
    route(p, g, selected, shown, hit, select);
    benefit(p, g, selected);
    production(p, g, selected, hit, upgrade);
}
