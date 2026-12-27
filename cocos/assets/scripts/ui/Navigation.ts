import { capacityByStage } from '../workshop/WorkshopLayout';
import type { Game } from '../Game';
import { balanceText, numberText, type Paint } from '../Paint';
import { cashIcon, cream, finish, icon, ink, leaf, type Hit } from '../Ui';
import { H, headerY, type Viewport } from '../Viewport';

export type MainPage = 'board' | 'factory' | 'farm';
type MenuRow = Viewport['menuRow'];
type Wallet = Pick<Game, 'coins' | 'cash'>;
const left = 26, gap = 20;
const width = (row?: MenuRow) => row ? Math.min(199, (row.settingsX - 52 - left - gap) / 2) : 199;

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

interface HeaderActions {
    settings(): void;
    notify(message: string): void;
    calendar(): void;
    demand(): void;
}

export function headerLayout(row: Viewport['menuRow']) {
    const top = row?.hitTop ?? 2;
    const x = row?.settingsX ?? 691, radius = row?.radius ?? 32;
    const h = Math.min(54, 2 * radius - 6);
    // Reserve the settings target and the host capsule before sizing the ledgers.
    const left = 22, gap = 12, width = x - 50 - left;
    const summary = width > 410 ? Math.min(170, width * .35) : width >= 316 ? h : 0;
    const stats = width - gap - (summary ? summary + gap : 0);
    const coins = Math.min(208, Math.max(90, stats * .47));
    const mid = left + coins + gap, dayWidth = stats - coins;
    const gold = Math.min(60, 2 * radius, coins * .42), coinX = left + gold * .28;
    return { top, x, radius, h, left, gap, summary, coins, mid, dayWidth, gold, coinX };
}

export function drawBoardHeader(p: Paint, g: Game, row: Viewport['menuRow'], hit: Hit, actions: HeaderActions,
                           layout = headerLayout(row)) {
    const { top, x, radius, h, left, gap, summary, coins, mid, dayWidth, gold, coinX } = layout;
    const y = headerY;
    finish(p, 'ledger', left, y - h / 2, coins, h, h / 2);
    const valueX = coinX + gold / 2, valueWidth = left + coins - 13 - valueX;
    icon(p, 0, coinX, y, gold);
    p.text(balanceText(g.coins, valueWidth), valueX + valueWidth / 2, y, 28, ink, true, 'center', valueWidth);
    hit(6, top, coins + 20, 86 - top, () => actions.notify(numberText(g.coins) + ' 金币'));

    finish(p, 'ledger', mid, y - h / 2, dayWidth, h, h / 2);
    const progress = g.done.length + '/' + g.orderList.length;
    if (dayWidth >= 174) {
        const right = mid + dayWidth - 10, chip = Math.min(36, h - 14);
        const calendar = dayWidth >= 203 ? Math.min(42, h * .83) : 0;
        if (calendar) p.art('navigation', 2, mid + 9 + calendar / 2, y, calendar);
        const dateWidth = dayWidth - 96 - calendar;
        p.text('第 ' + g.day + ' 天', mid + 12 + calendar + dateWidth / 2, y, 25, leaf, true, 'center', dateWidth);
        p.box(right - 68, y - chip / 2, 68, chip, chip / 2, leaf);
        p.text(progress, right - 34, y, 22, cream);
    } else p.text('第' + g.day + '天 ' + progress, mid + dayWidth / 2, y, 24, leaf, true, 'center', dayWidth - 22);
    hit(mid - 4, top, dayWidth + 8, 86 - top, actions.calendar);

    if (summary) {
        const start = mid + dayWidth + gap, compact = summary === h;
        const book = compact ? h * .86 : Math.min(h, summary * .31);
        finish(p, 'ledger', start, y - h / 2, summary, h, h / 2);
        p.art('navigation', 4, start + (compact ? h / 2 : book / 2 + 2), y, book);
        if (!compact) {
            const w = summary - book - 13;
            p.text('今日需求', start + book + 2 + w / 2, y, 24, ink, true, 'center', w);
        }
        hit(start - 5, top, summary + 10, 86 - top, actions.demand);
    }
    finish(p, 'ledger', x - radius, y - radius, 2 * radius, 2 * radius, radius);
    p.art('navigation', 5, x, y, radius * 1.72);
    hit(x - 40, top, 80, 86 - top, actions.settings);
}

export function drawHeader(p: Paint, g: Game, page: MainPage, row: MenuRow, hit: Hit, actions: Pick<HeaderActions, 'settings' | 'notify'>, shared: Paint = p) {
    const y = headerY, top = row?.hitTop ?? 2, bleed = row?.bleed ?? 0;
    if (page === 'factory') finish(p, 'rail', 0, -10 - bleed, 750, 104 + bleed, 0);
    drawGold(shared, g, row, hit, actions.notify);
    if (!row) {
        const label = '深加工  ' + g.deepCount + ' / ' + capacityByStage[g.factory.state.stage];
        p.text(label, 544, y, 25, cream, true, 'center', 165);
    }
    const x = row?.settingsX ?? 686, radius = row?.radius ?? 32;
    finish(p, 'ledger', x - radius, y - radius, 2 * radius, 2 * radius, radius);
    p.art('navigation', 5, x, y, radius * 1.72);
    hit(x - 42, top, 84, 86 - top, actions.settings);
}

export function dockRoom(extra: number, row?: MenuRow) {
    return Math.round(extra * (row ? .20 : .12));
}

export function tabTop(extra: number, row?: MenuRow) {
    return H + extra - 123 - dockRoom(extra, row);
}

const pages = ['farm', 'factory', 'board'] as const;
const labels = { farm: '农 庄', factory: '工 厂', board: '合 成' };
const tabWidth = (hasFarm: boolean) => hasFarm ? 226 : 342;
const tabX = (i: number, hasFarm: boolean) => 21 + i * (hasFarm ? 241 : 366);

export function drawPageIcon(p: Paint, page: MainPage, x: number, y: number, size: number) {
    if (page === 'board') icon(p, 5, x, y, size);
    else p.art('navigation', page === 'farm' ? 3 : 0, x, y, size);
}

export function farmTabAt(x: number) {
    return pages.find((_, i) => x >= tabX(i, true) && x < tabX(i, true) + tabWidth(true));
}

interface Tabs {
    page: MainPage;
    extra: number;
    row?: MenuRow;
    hasFarm: boolean;
    buildReady?: boolean;
    select?(page: MainPage): void;
}

function noticeDot(p: Paint, x: number, y: number) {
    p.box(x - 13, y - 12, 26, 26, 13, '#753516');
    p.box(x - 12, y - 12, 24, 24, 12, '#ffdd7b');
    p.box(x - 9, y - 9, 18, 18, 9, '#ea4933');
    p.box(x - 5, y - 6, 7, 4, 2, '#ffc5a1');
}

export function drawTabs(p: Paint, { page, extra, row, hasFarm, select, buildReady }: Tabs, hit?: Hit) {
    const top = tabTop(extra, row), room = dockRoom(extra, row), height = 123 + room;
    const plateH = Math.min(53, 45 + room * .16), plateY = top + height - plateH - 7;
    const size = Math.min(116, plateY - top + 4), cy = (top + plateY) / 2 + 3;
    finish(p, 'rail', 0, top, 750, height, 0);
    const width = tabWidth(hasFarm);
    (hasFarm ? pages : pages.slice(1)).forEach((destination, i) => {
        const x = tabX(i, hasFarm), cx = x + width / 2;
        const active = destination === page;
        p.box(cx - size * .52, cy + size * .34, size * 1.04, size * .18, size * .09, '#4d220757');
        drawPageIcon(p, destination, cx, cy, size);
        finish(p, active ? 'gold' : 'slot', cx - 76, plateY, 152, plateH, 15);
        p.text(labels[destination], cx, plateY + plateH / 2, 26, active ? ink : cream);
        if (destination === 'factory' && buildReady && !active) noticeDot(p, cx + size / 2 + 13, cy - size * .24);
        hit?.(x, top, width, height, () => select?.(destination));
    });
}
