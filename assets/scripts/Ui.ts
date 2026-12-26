import { ingredients, type Item } from './Config';
import type { Paint, Surface } from './Paint';

export const cocoa = '#59301d', leaf = '#10634f', caramel = '#89471e', ivory = '#fff8df';
export const ink = '#64361e', honey = '#ffcb56', cream = '#fff6d7', green = '#187765';
export type Hit = (x: number, y: number, w: number, h: number, run: () => void) => void;

export function cashIcon(p: Pick<Paint, 'art'>, x: number, y: number, size: number) {
    p.art('icons', 1, x, y, size);
}

const base: Record<Surface, string> = {
    paper: '#fff7df', gold: '#ffca50', mint: '#178267', berry: '#bc4431',
    disabled: '#dec8a2', ledger: '#fff3ce', frame: '#e39a4b', counter: '#a65d31', rail: '#803d21',
    slot: '#66301b', shadow: '#67321436', seal: '#cb6639',
};

export function finish(p: Paint, kind: Surface, x: number, y: number, w: number, h: number, r: number) {
    if (p.surface) return p.surface(kind, x, y, w, h, r);
    const raised = kind === 'mint' || kind === 'gold' || kind === 'berry' || kind === 'ledger' ||
        kind === 'frame' || kind === 'paper' || kind === 'seal';
    if (raised) {
        p.box(x - 2, y - 2, w + 4, h + 9, r + 2, kind === 'mint' ? '#125846' : '#783817');
        p.box(x, y + 4, w, h, r, kind === 'mint' ? '#16664d' : '#d48537');
    }
    p.box(x, y, w, h, r, base[kind]);
    if (raised) p.box(x + r / 2, y + 3, w - r, 4, 2, '#ffffff5c');
}

export function action(p: Paint, text: string, x: number, y: number, w: number, h: number,
                       tone: 'mint' | 'gold' | 'berry' | 'disabled' = 'mint', size = 29) {
    finish(p, tone, x, y, w, h, Math.min(27, h / 2));
    if (p.shop && (tone === 'mint' || tone === 'berry'))
        p.text(text, x + w / 2, y + h / 2 + 2, size, tone === 'mint' ? '#125538' : '#992c11', true, 'center', w - 20);
    p.text(text, x + w / 2, y + h / 2, size, tone === 'gold' || tone === 'disabled' ? cocoa : '#fffef0',
        true, 'center', w - 20);
}

// The on/off switches use the disabled colour for the off state and stay tappable.
export function button(p: Paint, hit: Hit, label: string, x: number, y: number, w: number, h: number,
                       run: () => void, enabled = true, size = 26, style?: 'danger') {
    action(p, label, x, y, w, h, !enabled ? 'disabled' : style === 'danger' ? 'berry' : 'mint', size);
    hit(x, y, w, h + 5, run);
}

export function icon(p: Paint, i: number, x: number, y: number, w: number, opacity = 1) {
    p.art('icons', i, x, y, w, w, opacity);
}

// Match each family on the tray, receipts and warehouse shelves, even at ticket size.
export function foodGrade(p: Paint, item: Pick<Item, 'product' | 'level'>, right: number, y: number,
                          size: number, opacity = 1) {
    const rice = item.product >= ingredients.length;
    const w = size * (item.level >= 10 ? 1.54 : 1.15), h = size + 2;
    const r = rice ? h / 2 : size * .37;
    const alpha = opacity >= 1 ? '' : Math.round(opacity * 255).toString(16).padStart(2, '0');
    p.box(right - w - 1.5, y - h / 2 - 1.5, w + 3, h + 3, r + 1.5, '#ffe6ad' + alpha);
    p.box(right - w, y - h / 2, w, h, r, (rice ? '#204b73' : cocoa) + alpha);
    p.text(String(item.level), right - w / 2, y, Math.round(size), ivory + alpha);
}

export function tag(p: Paint, label: string, x: number, y: number, w: number, fill = ink, size = 21) {
    if (p.shop) {
        p.box(x - w / 2 - 2, y - 16, w + 4, 34, 16, '#5926078c');
        p.box(x - w / 2 - 1, y - 16, w + 2, 32, 15, '#fff3be');
    }
    p.box(x - w / 2, y - 15, w, 30, 14, fill);
    p.text(label, x, y + 1, size, '#fff9e3');
}

export function paper(p: Paint, x: number, y: number, w: number, h: number) {
    finish(p, 'paper', x, y, w, h, 40);
    if (p.shop) return;
    // Two little brass tacks hold the cream paper to its wooden backing.
    for (const side of [x + 26, x + w - 26]) {
        p.box(side - 6, y + h - 33, 12, 13, 6, '#e3a555');
        p.box(side - 4, y + h - 32, 8, 7, 4, '#ffdf91');
    }
}

export function heading(p: Paint, title: string, y: number, size: number) {
    const w = Math.max(310, Math.min(461, title.length * size * 1.36 + 77));
    p.shop?.('ribbon', 375 - w / 2, y - 36, w, 80);
    p.text(title, 375, y, size, p.shop ? '#fff5cb' : cocoa, true, 'center', p.shop ? w * .7 : 441);
}

export function orderPaper(p: Paint, x: number, y: number, w: number, h: number) {
    if (!p.shop) return finish(p, 'ledger', x, y, w, h, 32);
    p.shop('ticket', x, y, w, h);
    p.shop('clip', x + w / 2 - 33, y - 18, 66, 37);
}

export function closeButton(p: Paint, x: number, y: number, back = false) {
    finish(p, back ? 'gold' : 'seal', x - 30, y - 30, 60, 60, 30);
    p.text(back ? '‹' : '×', x, y - 2, back ? 56 : 45, back ? cocoa : '#fffbe9');
}

export function meter(p: Paint, x: number, y: number, w: number, fraction: number, h = 16) {
    const filled = Math.min(1, Math.max(0, fraction)) * w;
    p.box(x - 2, y - 2, w + 4, h + 5, h / 2 + 2, '#cc8a43');
    p.box(x, y, w, h, h / 2, '#63301c');
    if (filled > 0) p.box(x, y, filled, h, Math.min(filled, h) / 2, '#18a47d');
    if (filled > 12) p.box(x + 4, y + 2, filled - 8, 3, 1.5, '#85ebae');
}

export function divider(p: Paint, x: number, y: number, width: number) {
    p.box(x, y, width, 2, 1, '#ebcf9d');
    p.box(x, y + 2, width, 2, 1, '#fffced');
}
