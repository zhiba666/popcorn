import { capacityByStage } from '../workshop/WorkshopLayout';
import type { Game } from '../Game';
import { balanceText, numberText, type Paint } from '../Paint';
import { cashIcon, cream, enamel, finish, icon, ink, leaf, type Hit } from '../Ui';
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
        if (p.image) enamel(p, 'jade', right - 34, y, 72, chip + 4);
        else p.box(right - 68, y - chip / 2, 68, chip, chip / 2, leaf);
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
    if (page === 'factory') brassRail(shared, -10 - bleed, 104 + bleed);
    drawGold(shared, g, row, hit, actions.notify);
    if (!row) {
        const label = '深加工  ' + g.deepCount + ' / ' + capacityByStage[g.factory.state.stage];
        enamel(shared, 'jade', 544, y, 183, 57);
        p.text(label, 544, y, 24, cream, true, 'center', 154);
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

// Match the loading valley and the strip of sky above the shop. These
// sprites always live in the shared atlas, even during a bundle retry.
const wingBeats = [0, 1, 2, 1, 0, 1, 2, 1, 1, 1];
export function drawSky(p: Paint, horizon: number, time: number, loading = false) {
    const ceiling = 94, room = horizon - ceiling;
    if (!p.image || room < 45) return;
    const mid = ceiling + room * .49;
    const fade = Math.min(1, (room - 45) / 44);
    if (room > 128) {
        // The distant layer crosses much more slowly than the birds.
        const x = 885 - ((time / 113 + .35) % 1) * 1020;
        p.image('cloudWide', x, ceiling + room * .30, 171, 89, .89);
        const smallX = 838 - ((time / 97 + .71) % 1) * 926;
        p.image('cloudPuff', smallX, ceiling + room * .79, 108, 61, .94);
    }
    const h = room > 92 ? Math.min(loading ? 132 : 111, room * (loading ? .65 : .68)) : 0;
    const balloonX = 375 + Math.sin(time * .077 - .64) * 256;
    const balloonY = mid + Math.sin(time * 1.16) * 6;
    for (let i = 0; i < 2; i++) {
        const t = time - i * .53;
        const x = (t / 16 + .64) % 1 * 896 - 73;
        const size = (i ? 25 : 33) * Math.min(1, room / 97);
        const level = mid + room * (i ? .19 : .06) + Math.sin(t * 2.1) * 6;
        const margin = size * .58 + 3;
        // Split around the basket before the two paths meet. In a short
        // strip of sky, let a wing pass behind the balloon instead of over the face.
        const gap = Math.abs(x - balloonX) - h * .39 - margin;
        const u = h ? Math.max(0, Math.min(1, 1 - gap / 122)) : 0;
        const clear = balloonY + (i ? 1 : -1) * (h * .53 + margin);
        const y = Math.max(ceiling + margin, Math.min(horizon - margin,
            level + (clear - level) * u * u * (3 - 2 * u)));
        const beat = Math.floor((time * 12 + i * 3) % wingBeats.length);
        p.image('swallow' + wingBeats[beat], x, y, size, size * 1.077, .95 * fade, .07 * Math.cos(t * 2));
    }
    if (h) {
        const alpha = Math.min(1, (room - 92) / 40);
        p.image('skyPost', balloonX, balloonY, h * .696, h, alpha, .055 * Math.sin(time * 1.42));
    }
}

// The scene and the shared bundle use the same print. Keep the painted
// clouds, hill line and farmer at their original proportions on tall screens.
export function morningValley(p: Paint, height: number, bleed: number) {
    if (!p.image) return p.box(0, -bleed, 750, height + bleed, 0, '#255b45');
    const top = 325 - bleed, bottom = height - 674;
    p.image('sunrise', 375, 162.5 - bleed, 750, 325, 1, 0, false, undefined, [0, 0, 750, 325]);
    p.image('sunrise', 375, (top + bottom) / 2, 750, bottom - top + 2, 1, 0, false, undefined, [0, 325, 750, 335]);
    p.image('sunrise', 375, bottom + 337, 750, 674, 1, 0, false, undefined, [0, 660, 750, 674]);
}

// Only the shared bundle is guaranteed to exist on a loading or retry screen.
export function drawLoading(p: Paint, page: MainPage, height: number, bleed: number,
                            message: string, failed: boolean, t: number) {
    const center = height / 2 - (page === 'farm' ? 50 : 0);
    morningValley(p, height, bleed);
    const y = center - 160;
    drawSky(p, y - 147, t, true);
    if (!failed && p.image) {
        // Stagger the kernels. Each one pops at the top of its own arc.
        for (let i = 0; i < 5; ++i) {
            const u = (t * .62 + i / 5) % 1;
            const side = i % 2 ? -1 : 1;
            const x = 375 + side * (40 + (105 + 16 * i) * u);
            const cy = y - 8 - (390 + 44 * (i % 3)) * u * (1 - u) + u * 68;
            const size = u < .38 ? 22 : 38 + 14 * Math.max(0, 1 - (u - .38) * 8);
            p.image(u < .38 ? 'uiKernel' : 'uiPop', x, cy, size, size, Math.min(1, (1-u)*4), side*u*3);
        }
    }
    drawPageIcon(p, page, 375, y - 12 + (failed ? 0 : 5 * Math.sin(4*t)), 175);
    p.image?.('welcomeWheat', 375, y + 31, 339, 162);
    if (!failed && p.image) {
        for (const side of [-1, 1]) {
            const u = (t * .76 + side * .18 + 1) % 1;
            if (u <= 0 || u >= .35) continue;
            const amount = Math.sin(Math.PI * u / .35);
            p.image('uiSpark', 375 + side * (156 - 26 * u), y + 43 - 202 * u,
                28 * amount, 28 * amount, amount, u * 2 * side);
        }
    }
    enamel(p, 'jade', 375, center, Math.max(339, 96 + message.length * 30), 78);
    p.text(message, 375, center, 30, '#fff8df');
    if (failed) {
        const retryY = center + (page === 'farm' ? 103 : 87);
        if (p.image) enamel(p, 'honey', 375, retryY, 264, 82);
        else finish(p, 'gold', 243, retryY - 41, 264, 82, 28);
        p.text('重新加载', 375, retryY, 30, ink);
    }
}

export function farmTabAt(x: number) {
    return pages.find((_, i) => x >= tabX(i, true) && x < tabX(i, true) + tabWidth(true));
}

const transferSeconds = 1.16;

// Hold the dock at rest through loading and retries. Start its short
// bounce on the first visible frame, even if decoding took several seconds.
export class DockMotion {
    private departure = -Infinity;
    private lastBatch = -Infinity;
    private start: number | undefined = -1;
    private covered = false;
    enter(time: number) {
        this.departure = this.lastBatch = -Infinity;
        this.start = time;
        this.covered = false;
    }
    shipped(time: number) {
        // Continuous work is one delivery. Let the tab settle before the
        // truck sets off, and never queue up trips during a busy shift.
        if (this.start !== undefined && time - this.lastBatch > 1.55 && time - this.departure > 5)
            this.departure = Math.max(time, this.start + .35);
        this.lastBatch = time;
    }
    moving(time: number, dt: number) {
        return this.start === undefined || time - this.start < .45 + dt ||
            time - this.departure < transferSeconds + dt;
    }
    frame(time: number, waiting: boolean) {
        if (waiting) {
            this.start = undefined;
            this.departure = -Infinity;
            this.covered = true;
            return { age: 1, mist: 0 };
        }
        if (this.start === undefined) this.start = time;
        const age = time - this.start;
        const elapsed = time - this.departure;
        const delivery = elapsed >= 0 && elapsed < transferSeconds ? elapsed / transferSeconds : undefined;
        return { age, mist: this.covered ? age : undefined, delivery };
    }
}

interface Tabs {
    page: MainPage;
    extra: number;
    row?: MenuRow;
    hasFarm: boolean;
    buildReady?: boolean;
    time?: number;
    age?: number;
    mist?: number;
    delivery?: number;
    select?(page: MainPage): void;
}

function brassRail(p: Paint, y: number, h: number) {
    if (!p.image) return finish(p, 'rail', 0, y, 750, h, 0);
    // Preserve the end bolts as complete circles. Only the stretch of
    // uninterrupted wood between them changes aspect ratio.
    const cap = Math.min(100, Math.round((h + 6) * .47));
    p.image('mainRail', 375, y + h / 2 + 1, 758, h + 6, 1, 0, false, [47, 0, cap]);
}

function tabArrival(p: Paint, page: MainPage, x: number, y: number, size: number, age: number) {
    if (!p.image || age >= .45) return;
    const farm = page === 'farm', chimney = page === 'factory';
    for (let i = 0; i < 3; ++i) {
        const t = (age - i * .048) / .35;
        if (t <= 0 || t >= 1) continue;
        const side = (i % 2 ? 1 : -1);
        const h = Math.sin(Math.PI * t), r = size * (i === 2 ? .24 : .31) * Math.sqrt(h);
        const offset = chimney ? -.29 + (i - 1) * .39 * t : side * (.29 + (.44 + i * .09) * t);
        const rise = chimney ? .34 + .59 * t : .07 + (.51 - i * .07) * h;
        const id = farm ? (i === 1 ? 'uiKernel' : 'uiLeaf') : chimney || t > .39 ? 'uiPop' : 'uiKernel';
        p.image(id, x + size * offset, y - size * rise, r, r, Math.min(1, h * 2), side * (.25 + t * 1.9));
    }
}

function dockLayout(extra: number, row?: MenuRow) {
    const top = tabTop(extra, row), room = dockRoom(extra, row), height = 123 + room;
    const plateH = Math.min(53, 45 + room * .16), plateY = top + height - plateH - 7;
    const size = Math.min(116, plateY - top + 4), cy = (top + plateY) / 2 + 3;
    return { top, height, plateH, plateY, size, cy };
}

export function tabCenter(page: MainPage, hasFarm: boolean, extra: number, row?: MenuRow) {
    const i = pages.indexOf(page) - (hasFarm ? 0 : 1);
    return { x: tabX(i, hasFarm) + tabWidth(hasFarm) / 2, y: dockLayout(extra, row).cy };
}

function partClouds(p: Paint, top: number, time: number, age: number) {
    if (!p.image || age >= .4) return;
    // Both banks stay behind the wooden sill. The smaller wisps linger
    // after the popcorn in the foreground has passed the screen edge.
    const u = age / .4;
    const sway = Math.sin(time * 1.5);
    for (const side of [-1, 1]) {
        const x = side < 0 ? 0 : 750;
        const drift = side * 9 * sway;
        const w = side < 0 ? 276 : 295;
        const h = w * .24;
        const puff = 1 - (1 - u) ** 2;
        p.image('cloudPuff', x - side * (191 - 256 * puff + drift), top - 16 + drift * .4 + u * 19,
            124, 70, .95 * (1 - u * u), 0, side < 0);
        const shift = 274 * (1 - (1 - u) ** 3);
        p.image('popBank', x - side * (77 - shift - drift), top - h * .39 + drift * .29 + 10 * u,
            w, h, 1 - u * u, 0, side > 0);
    }
}

// Travel on the wood between adjacent landmarks. Both truck silhouettes
// and the small rotating wheel live in the common sheet, so a delivery
// never needs to load its destination. The icons hide the ends of the trip.
function courier(p: Paint, raw: boolean, a: number, b: number, y: number, size: number, phase: number) {
    if (!p.image || phase >= .89) return;
    const t = phase / .89;
    const distance = (b - a) * t * t * (3 - 2 * t);
    const x = a + distance;
    const w = Math.min(89, size * 1.08);
    const h = w * .658;
    const visible = Math.min(1, t * 5.4, (1 - t) * 5.4);
    const roll = distance / (w * .105);
    const cy = y + Math.cos(roll * .85) * 1.2;
    for (let i = 1; i <= 2; i++) {
        const puff = Math.sin(t * Math.PI) * (19 - 4 * i);
        if (puff > 1) p.image('cloudPuff', x - w * .46 - i * 11, y + h * .32 - i * 3,
            puff * 1.65, puff, visible * .77, 0, true);
    }
    p.image(raw ? 'farmCourier' : 'shopCourier', x, cy, w, h, visible);
    for (const offset of [-.309, .246])
        p.image('courierTire', x + w * offset, cy + h * .335, w * .211, w * .211, visible, roll);
}

export function drawTabs(p: Paint, { page, extra, row, hasFarm, select, buildReady, time = 0, age = 1, mist, delivery }: Tabs, hit?: Hit) {
    const { top, height, plateH, plateY, size, cy } = dockLayout(extra, row);
    if (mist !== undefined) partClouds(p, top, time, mist);
    brassRail(p, top, height);
    const width = tabWidth(hasFarm);
    const receiving = page === 'farm' ? 'factory' : page === 'factory' ? 'board' : undefined;
    if (delivery !== undefined && receiving && (hasFarm || page !== 'farm')) {
        const from = tabCenter(page, hasFarm, extra, row), to = tabCenter(receiving, hasFarm, extra, row);
        courier(p, page === 'farm', from.x, to.x, cy, size, delivery);
    }
    (hasFarm ? pages : pages.slice(1)).forEach((destination, i) => {
        const x = tabX(i, hasFarm), cx = x + width / 2;
        const active = destination === page;
        const u = Math.min(1, age / .34);
        const bounce = active ? 4 * u * (1-u) : 0;
        if (p.image) {
            p.image('uiSocket', cx, cy + 6, size * .89, size * .89, active ? .94 : .63);
            if (active) p.image('uiPearl', cx, cy + 4, size * .92, size * .92);
        }
        const arrival = destination === receiving && delivery !== undefined && delivery > .78
            ? Math.sin(Math.PI * (delivery - .78) / .22) : 0;
        const extent = size * (active ? 1.02 + .07 * bounce : .87 + .09 * arrival);
        if (active) tabArrival(p, destination, cx, cy, size, age);
        drawPageIcon(p, destination, cx, cy - 7 * bounce - 5 * arrival, extent);
        if (p.image && arrival > .02)
            p.image('uiSpark', cx - size * .42, cy - size * .31, 25 * arrival, 25 * arrival, arrival);
        if (active && p.image) {
            const twinkle = Math.max(0, Math.sin(time * 2.35 + 1.1));
            const d = 14 + 9 * twinkle;
            p.image('uiSpark', cx + size * .46, cy - size * .3, d, d, .68 + .32 * twinkle, .22 * twinkle);
            p.image('uiSpark', cx - size * .49, cy + size * .16, d * .67, d * .67);
        }
        finish(p, active ? 'gold' : 'slot', cx - 76, plateY, 152, plateH, 15);
        p.text(labels[destination], cx, plateY + plateH / 2, 26, active ? ink : cream);
        if (destination === 'factory' && buildReady && !active) {
            const d = 26 + Math.max(0, Math.sin(time * 3.8)) ** 4 * 4;
            if (p.image) p.image('uiAlert', cx + size / 2 + 8, cy - size * .24, d, d);
            else p.box(cx + size / 2 - 4, cy - size * .24 - 12, 24, 24, 12, '#ea4933');
        }
        hit?.(x, top, width, height, () => select?.(destination));
    });
}
