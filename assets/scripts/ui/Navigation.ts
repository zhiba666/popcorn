import type { Game } from '../Game';
import { numberText, type Paint } from '../Paint';
import { cream, finish, icon, ink, type Hit } from '../Ui';
import { coinX, H, headerY, type Viewport } from '../Viewport';

export type MainPage = 'board' | 'factory' | 'farm';
type MenuRow = Viewport['menuRow'];
type Wallet = Pick<Game, 'coins'>;
export const goldHint = '取货、合成和交付都能赚金币';

export function goldRight(g: Wallet, row?: MenuRow) {
    return 37 + (row ? Math.min(row.settingsX - 99, Math.max(194, 66 + numberText(g.coins).length * 17))
        : 209);
}

export function goldBounds(g: Wallet, row?: MenuRow) {
    const x = row ? 20 : 22, y = row?.hitTop ?? 2;
    return { x, y, w: goldRight(g, row) + 6 - x, h: 86 - y };
}

export function drawGold(p: Paint, g: Wallet, row?: MenuRow) {
    const w = goldRight(g, row) - 37, h = row ? Math.min(52, 2 * row.radius - 6) : 52;
    finish(p, 'ledger', 37, headerY - h / 2, w, h, h / 2);
    icon(p, 0, coinX, row ? headerY : headerY - 2, row ? row.radius * 2 : 71);
    p.text(numberText(g.coins), 37 + w / 2 + 19, headerY, 29, ink, true, 'center', w - 59);
}

interface HeaderActions {
    explainGold?(): void;
    settings(): void;
    depot(): void;
    book(): void;
}

export function drawHeader(p: Paint, g: Pick<Game, 'coins' | 'storedMaterials' | 'done' | 'orderList'>,
                           page: MainPage, row: Viewport['menuRow'], hit: Hit, actions: HeaderActions, shared: Paint = p) {
    const bleed = row?.bleed ?? 0, y = headerY;
    if (page === 'factory') finish(p, 'rail', 0, -10 - bleed, 750, 104 + bleed, 0);
    const { explainGold, settings, depot, book } = actions;
    drawGold(shared, g, row);
    if (explainGold) {
        const gold = goldBounds(g, row);
        hit(gold.x, gold.y, gold.w, gold.h, explainGold);
    }
    if (row) {
        const {settingsX, radius, hitTop} = row;
        finish(p, 'ledger', settingsX - radius, y - radius, 2 * radius, 2 * radius, radius);
        icon(p, 3, settingsX, y, radius * 1.72);
        hit(settingsX - 42, hitTop, 84, 86 - hitTop, settings);
        return;
    }
    const pill = (x: number, w: number, i: number, s: string, run: () => void) => {
        finish(p, 'ledger', x, y - 26, w, 52, 26);
        icon(p, i, x + 18, y - 2, 71);
        p.text(s, x + w / 2 + 19, y, 29, ink, true, 'center', w - 59);
        hit(x - 15, 2, w + 21, 84, run);
    };
    const bx = 285;
    finish(p, 'ledger', bx, y - 26, 121, 52, 26);
    p.art('harvest', 79, bx + 17, y, 53);
    p.text(String(g.storedMaterials), bx + 78, y, 26, ink, true, 'center', 55);
    hit(bx - 10, 2, 139, 84, depot);
    pill(448, 170, 2, g.done.length + ' / ' + g.orderList.length, book);
    finish(p, 'ledger', 654, y - 32, 64, 64, 32);
    icon(p, 3, 686, y - 1, 55);
    hit(637, 1, 102, 85, settings);
}

// On devices with a menu capsule the depot moves from the top bar to the board edge.
export function drawDepotShortcut(p: Paint, hit: Hit, storedMaterials: number, open: () => void) {
    finish(p, 'mint', 2, 422, 49, 161, 16);
    p.art('harvest', 79, 26, 450, 46);
    p.text('建', 26, 491, 24, cream);
    p.text('材', 26, 524, 24, cream);
    p.text(String(storedMaterials), 26, 557, 21, cream, true, 'center', 46);
    hit(0, 417, 52, 174, open);
}

export function dockRoom(extra: number, row?: MenuRow) {
    return Math.round(extra * (row ? .20 : .12));
}

export function tabTop(extra: number, row?: MenuRow) {
    return H + extra - 123 - dockRoom(extra, row);
}

const pages = ['board', 'factory', 'farm'] as const;
const labels = ['合 成', '工 厂', '农 庄'];
const tabWidth = (hasFarm: boolean) => hasFarm ? 226 : 342;
const tabX = (i: number, hasFarm: boolean) => 21 + i * (hasFarm ? 241 : 366);

export function farmTabAt(x: number) {
    return pages.find((_, i) => x >= tabX(i, true) && x < tabX(i, true) + tabWidth(true));
}

interface Tabs {
    page: MainPage;
    extra: number;
    row?: MenuRow;
    hasFarm: boolean;
    select?(page: MainPage): void;
}

export function drawTabs(p: Paint, { page, extra, row, hasFarm, select }: Tabs, hit?: Hit) {
    const room = dockRoom(extra, row), top = tabTop(extra, row), mid = top + 62 + room / 2;
    finish(p, 'rail', 0, top, 750, 123 + room, 0);
    const width = tabWidth(hasFarm);
    pages.forEach((destination, i) => {
        if (!hasFarm && destination === 'farm') return;
        const x = tabX(i, hasFarm), cx = x + width / 2;
        const active = destination === page;
        finish(p, active ? 'gold' : 'slot', x, top + 17, width, 88 + room, 28);
        if (destination === 'farm') p.art('harvest', 79, cx - 50, mid, 68);
        else icon(p, 12 + i, cx - 49, mid, 70 + room * .35);
        p.text(labels[i], cx + 37, mid, 30, active ? ink : cream);
        hit?.(x, top, width, 123 + room, () => select?.(destination));
    });
}
