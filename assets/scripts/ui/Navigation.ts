import type { Game } from '../Game';
import { balanceText, numberText, type Paint } from '../Paint';
import { cashIcon, cream, finish, icon, ink, leaf, type Hit } from '../Ui';
import { H, headerY, type Viewport } from '../Viewport';

export type MainPage = 'board' | 'factory' | 'farm';
type MenuRow = Viewport['menuRow'];
type Wallet = Pick<Game, 'coins' | 'cash'>;
const left = 26, gap = 20;
const width = (row?: MenuRow) => row ? Math.min(199, (row.settingsX - 52 - left - gap) / 2) : 155;

export function goldRight(_g: Wallet, row?: MenuRow) {
    return left + 2 * width(row) + gap;
}

export function goldBounds(g: Wallet, row?: MenuRow) {
    const x = 12, y = row?.hitTop ?? 2;
    return { x, y, w: goldRight(g, row) + 6 - x, h: 86 - y };
}

export function drawGold(p: Paint, g: Wallet, row?: MenuRow, hit?: Hit, notify?: (text: string) => void) {
    const y = headerY, top = row?.hitTop ?? 2, w = width(row);
    const h = row ? Math.min(52, 2 * row.radius - 6) : 52;
    const size = Math.min(60, h + 8, w * .44), inset = size * .74 + 3;
    const balance = (x: number, cash: boolean) => {
        const n = cash ? g.cash : g.coins;
        const label = balanceText(n, w - inset - 10);
        finish(p, 'ledger', x, y - h / 2, w, h, h / 2);
        if (cash) cashIcon(p, x + size / 4, y, size * .86);
        else icon(p, 0, x + size / 4, y - 2, size);
        p.text(label, x + (w + inset - 10) / 2, y, 28, cash ? leaf : ink, true, 'center', w - inset - 10);
        hit?.(x - 14, top, w + 18, 86 - top, () =>
            notify?.(numberText(n) + ' ' + (cash ? '钞票' : '金币')));
    };
    balance(left, false);
    balance(left + w + gap, true);

}

type HeaderActions = { settings(): void; depot(): void; notify(message: string): void };
export function drawHeader(p: Paint, g: Pick<Game, 'coins' | 'cash' | 'storedMaterials' | 'done' | 'orderList'>,
                           page: MainPage, row: MenuRow, hit: Hit, actions: HeaderActions, shared: Paint = p) {
    const y = headerY, top = row?.hitTop ?? 2, bleed = row?.bleed ?? 0;
    if (page === 'factory') finish(p, 'rail', 0, -10 - bleed, 750, 104 + bleed, 0);
    drawGold(shared, g, row, hit, actions.notify);
    if (!row) {
        finish(p, 'ledger', 380, y - 26, 104, 52, 26);
        p.art('harvest', 79, 396, y, 51);
        p.text(String(g.storedMaterials), 447, y, 25, ink, true, 'center', 54);
        if (page === 'board') hit(367, 2, 124, 84, actions.depot);

        finish(p, 'ledger', 509, y - 26, 121, 52, 26);
        icon(p, 2, 522, y - 2, 55);
        p.text(g.done.length + ' / ' + g.orderList.length, 586, y, 24, ink, true, 'center', 68);
    }
    const x = row?.settingsX ?? 686, radius = row?.radius ?? 32;
    finish(p, 'ledger', x - radius, y - radius, 2 * radius, 2 * radius, radius);
    icon(p, 3, x, y - 1, radius * 1.72);
    hit(x - 42, top, 84, 86 - top, actions.settings);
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

export function drawDispenserShortcut(p: Paint, hit: Hit, open: () => void) {
    finish(p, 'mint', 699, 422, 49, 161, 16);
    icon(p, 13, 724, 450, 43);
    ['发', '射', '器'].forEach((label, i) => p.text(label, 724, 491 + 33 * i, 24, cream));
    hit(698, 417, 52, 174, open);
}

export function dockRoom(extra: number, row?: MenuRow) {
    return Math.round(extra * (row ? .20 : .12));
}

export function tabTop(extra: number, row?: MenuRow) {
    return H + extra - 123 - dockRoom(extra, row);
}

const pages = ['farm', 'board', 'factory'] as const;
const labels = { farm: '农 庄', board: '合 成', factory: '工 坊' };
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
    (hasFarm ? pages : pages.slice(1)).forEach((destination, i) => {
        const x = tabX(i, hasFarm), cx = x + width / 2;
        const active = destination === page;
        finish(p, active ? 'gold' : 'slot', x, top + 17, width, 88 + room, 28);
        if (destination === 'farm') p.art('harvest', 79, cx - 50, mid, 68);
        else icon(p, destination === 'board' ? 12 : 13, cx - 49, mid, 70 + room * .35);
        p.text(labels[destination], cx + 37, mid, 30, active ? ink : cream);
        hit?.(x, top, width, 123 + room, () => select?.(destination));
    });
}
