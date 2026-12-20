import { customerCodes as codes, customerNames as people, productNames as names } from '../Config';
import type { Game, Order, RestockUpgrade } from '../Game';
import { goodsArt, numberText, type Paint } from '../Paint';
import { button, cream, green, honey, icon, ink, type Hit } from '../Ui';
import { souvenirArt } from '../collections/SouvenirArt';
import { bonusName, souvenirName } from '../collections/Souvenirs';
import { restockHint } from '../orders/OrderHints';
import { nextBoardMove, type OrderPlan } from '../orders/OrderPlan';
import type { OrderStrip } from '../orders/OrderStrip';
import type { Product } from '../workshop/Factory';
import type { BoardFeedback } from './BoardFeedback';

const titles: Record<RestockUpgrade, string> = {
    speed: '加工提速', rank: '合成升阶', merge: '合成提速', feed: '原料转运', pack: '公共包装',
};

// The illuminated tiles and the hint below them must suggest the same move.
export function boardGuide(g: Game, plans: OrderPlan[]) {
    const ready = plans.find(q => q.state === '已齐货')?.order;
    const active = plans.length === 1 ? plans[0] : undefined;
    const short = !ready && active?.space ? active.rows.find(r => r.missing && !r.stock) : undefined;
    const move = short && active ? nextBoardMove(g, active) : undefined;
    return { plans, ready, active, short, move };
}

interface HintView {
    touch?: { shots: number; next: number; from: number };
    selected: number;
    message?: string;
    strip: Pick<OrderStrip, 'visible'>;
    chain: ReturnType<BoardFeedback['streak']>;
    discard(): void;
    showOrder(order: Order): void;
    reviewRestock(product: Product, upgrade: RestockUpgrade): void;
}

export function drawBoardHint(p: Paint, g: Game, hit: Hit, rail: number, center: number, available: number,
                              guide: ReturnType<typeof boardGuide>, view: HintView) {
    const { plans, ready, active, short, move } = guide;
    const { touch: t, message, strip, chain } = view;
    const picked = g.board[view.selected];
    if (picked?.kind === 'goods') {
        goodsArt(p, picked.product, picked.level, 71, rail, 52);
        p.text(names[picked.product] + '  ·  ' + picked.level + ' 级', 223, rail, 26, cream);
        button(p, hit, '丢弃', 367, rail - 22, 145, 42, view.discard, true, 23, 'danger');
        return;
    }

    let hint = '';
    const missing = short && active
        ? active.rows.reduce((n, r) => n + (r.product === short.product ? r.missing : 0), 0) : 0;
    const offer = short && !move ? g.restockOffer(short.product as Product, missing) : undefined;
    if (ready) hint = !strip.visible(ready, plans)
        ? people[codes.indexOf(ready.id[0])] + '可交付  ›' : '';
    else if (g.done.length === g.orderList.length) hint = '街坊的订单都送到啦';
    else if (short && move) {
        const prep = move.action === 'take' ? '先取' + names[move.product]
            : move.action === 'unseal' ? '先解封亮起的锁格' : '先合成亮起的两份商品';
        hint = names[short.product] + '还缺 ' + missing + ' 件 · ' + prep;
    }
    if (!g.factory.totalStock && !ready && plans.length && !move) hint = restockHint(g);
    if (!g.board.includes(null) && !ready && !move) hint = '棋盘已满，可合成、解封或选中商品丢弃';
    const transientHint = message !== undefined;
    if (transientHint) hint = message;
    if (t?.shots && Number.isFinite(t.next) && g.board.includes(null)) {
        const product = g.board[t.from]!.product;
        const rows = active?.rows.filter(r => r.product === product);
        if (rows?.length) {
            const remaining = rows.reduce((n, r) => n + r.shots, 0);
            hint = '已取 ' + t.shots + ' 件 · ' +
                (remaining ? '预计还需 ' + remaining + ' 件' : '这单的' + names[product] + '已够');
        }
    }
    if (short && offer && !t && !transientHint && g.board.includes(null)) {
        const product = short.product as Product;
        const seconds = g.factory.nextArrival(product);
        const restock = seconds === null ? '缺' + (g.factory.shortage(product) || '原料') :
            names[short.product] + '约 ' + Math.ceil(seconds) + ' 秒到货';
        p.text(restock, 146, rail, 23, cream, true, 'center', 239);
        button(p, hit, '查看' + titles[offer] + '效果  ›', 273, rail - 22, available - 266, 44,
            () => view.reviewRestock(product, offer), true, 23);
        return;
    }
    if (chain && !ready && !t && !transientHint && g.board.includes(null) && g.factory.totalStock) {
        icon(p, 0, 55, rail, 44);
        p.text(chain.count + ' 连合  +' + numberText(chain.gold), 88, rail, 25, '#ffdf6b', true, 'left', 189);
        if (active) p.text(hint, available - 5, rail, 23, cream, true, 'right', available - 286);
    } else if (hint) {
        p.text(hint, center, rail, 26, ready ? '#ffeb93' : '#fff7dc', true, 'center', available - 70);
        if (ready && !transientHint)
            hit(23, rail - 26, available, 55, () => view.showOrder(ready));
    } else {
        for (const dx of [-1, 1]) p.box(center + dx * 74 - 46, rail, 92, 3, 1.5, '#efb56194');
        icon(p, 14, center, rail, 44, .9);
    }
}

export type Discovery = { product: Product; level: number; start: number };

// A discovery temporarily uses the hint rail, leaving every order tappable.
export function drawDiscovery(p: Paint, g: Game, hit: Hit, y: number, x: number, time: number, discovery: Discovery,
                              open: (product: Product, level: number) => void) {
    const { level, product, start } = discovery;
    const age = time - start, final = level === 7;
    const pulse = Math.sin(Math.min(1, age / .54) * Math.PI);
    p.box(x - 257, y - 26, 514, 53, 22, final ? '#673665' : '#fff3d7');
    souvenirArt(p, product, level, x - 228, y, 56 + pulse * 10);
    p.text(final ? '全套集齐' : '首次入册', x - 153, y, 21, final ? honey : green);
    p.text(souvenirName(product, level), x - 97, y, 22, final ? '#fff4ba' : ink, true, 'left', 160);
    p.text(bonusName(product) + ' +' + g.factory.bonus(product) + '%',
        x + 222, y, 21, final ? honey : green, true, 'right', 155);
    p.text('›', x + 237, y - 2, 32, final ? cream : green);
    hit(x - 257, y - 26, 514, 53, () => open(product, level));
}
