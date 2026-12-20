import type { Game } from '../Game';
import { numberText, type Paint } from '../Paint';
import { cream, finish, icon, ink, type Hit } from '../Ui';
import { coinX, H, headerY, type Viewport } from '../Viewport';
import { souvenirArt } from '../collections/SouvenirArt';

export type MainPage = 'board' | 'factory' | 'farm';
type MenuRow = Viewport['menuRow'];
type Wallet = Pick<Game, 'coins' | 'canCollect'>;
export const goldHint = '取货、合成和交付都能赚金币';

export function goldRight(g: Wallet, row?: MenuRow) {
    return 37 + (row ? Math.min(row.settingsX - 99, Math.max(194, 66 + numberText(g.coins).length * 17))
        : g.canCollect ? 171 : 209);
}

export function goldBounds(g: Wallet, row?: MenuRow) {
    const x = row ? 20 : 22, y = row?.hitTop ?? 2;
    return { x, y, w: goldRight(g, row) + 6 - x, h: 86 - y };
}

export function drawGold(p: Paint, g: Wallet, row?: MenuRow) {
    const w = goldRight(g, row) - 37, h = row ? Math.min(52, 2 * row.radius - 6) : 52;
    finish(p, 'ledger', 37, headerY - h / 2, w, h, h / 2);
    icon(p, 0, coinX, row ? headerY : headerY - 2, row ? row.radius * 2 : g.canCollect ? 63 : 71);
    p.text(numberText(g.coins), 37 + w / 2 + 19, headerY, 29, ink, true, 'center', w - 59);
}

interface HeaderActions {
    explainGold(): void;
    settings(): void;
    depot(): void;
    book(): void;
    album(): void;
}

export function drawHeader(p: Paint, g: Pick<Game, 'coins' | 'canCollect' | 'storedMaterials' | 'done' | 'orderList'>,
                           page: MainPage, row: Viewport['menuRow'], hit: Hit, actions: HeaderActions, shared: Paint = p) {
    const bleed = row?.bleed ?? 0, y = headerY;
    if (page === 'factory') finish(p, 'rail', 0, -10 - bleed, 750, 104 + bleed, 0);
    const { explainGold, settings, depot, book, album: openAlbum } = actions;
    drawGold(shared, g, row);
    const gold = goldBounds(g, row);
    hit(gold.x, gold.y, gold.w, gold.h, explainGold);
    if (row) {
        const {settingsX, radius, hitTop} = row;
        finish(p, 'ledger', settingsX - radius, y - radius, 2 * radius, 2 * radius, radius);
        icon(p, 3, settingsX, y, radius * 1.72);
        hit(settingsX - 42, hitTop, 84, 86 - hitTop, settings);
        return;
    }
    const album = g.canCollect;
    const pill = (x: number, w: number, i: number, s: string, run: () => void) => {
        finish(p, 'ledger', x, y - 26, w, 52, 26);
        icon(p, i, x + 18, y - 2, album ? 63 : 71);
        p.text(s, x + w / 2 + 19, y, 29, ink, true, 'center', w - 59);
        hit(x - 15, 2, w + 21, 84, run);
    };
    const bx = album ? 232 : 285;
    finish(p, 'ledger', bx, y - 26, album ? 96 : 121, 52, 26);
    p.art('harvest', 79, bx + 17, y, 53);
    p.text(String(g.storedMaterials), bx + (album ? 65 : 78), y, 26, ink, true, 'center', 55);
    hit(bx - 10, 2, album ? 111 : 139, 84, depot);
    pill(album ? 351 : 448, album ? 138 : 170, 2, g.done.length + (album ? '/' : ' / ') + g.orderList.length, book);
    if (album) {
        finish(p, 'ledger', 510, y - 26, 113, 52, 26);
        if (p.shop) p.shop('chest', 501, y - 25, 60, 49);
        else souvenirArt(p, 0, 7, 532, y, 55);
        p.text('珍藏', 584, y, 24, '#77415b');
        hit(497, 3, 136, 82, openAlbum);
    }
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
    cue?: { label: string; run: () => void };
}

export function drawTabs(p: Paint, { page, extra, row, hasFarm, select, cue }: Tabs, hit?: Hit) {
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
    if (cue) {
        const w = Math.max(148, Math.min(206, 32 + cue.label.length * 22));
        finish(p, 'gold', 742 - w, top - 41, w, 48, 21);
        p.text(cue.label, 742 - w / 2, top - 17, 22, ink, true, 'center', w - 14);
        hit?.(742 - w, top - 49, w + 6, 57, cue.run);
    }
}
