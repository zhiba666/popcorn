import type { Paint, Surface } from './Paint';

export const cocoa = '#59301d', leaf = '#10634f', caramel = '#89471e', ivory = '#fff8df';
export const ink = '#64361e', cream = '#fff6d7', green = '#187765';
export type Hit = (x: number, y: number, w: number, h: number, run: () => void, control?: 'close') => void;

export function cashIcon(p: Pick<Paint, 'art'>, x: number, y: number, size: number) {
    p.art('icons', 1, x, y, size);
}

export type Enamel = 'jade' | 'honey' | 'ruby' | 'stone' | 'cocoa' | 'custard';

// All six finishes use the same 272 × 80 source. Keep the lacquered lip round
// at any width, including the short day tags and the wide recipe wells.
export function enamel(p: Pick<Paint, 'image'>, id: Enamel, x: number, y: number, w: number, h: number,
                       alpha = 1, radius = 26) {
    if (!p.image || w <= 0 || h <= 0 || alpha <= 0) return;
    const cap = Math.min(radius, w * .48, h * .46);
    p.image(id, x, y, w, h, alpha, 0, false, [34, 34, cap]);
}

export function paperSlip(p: Paint, x: number, y: number, w: number, h: number, highlighted = false) {
    if (p.image) {
        const corner = Math.min(w * .45, h * .45, 26);
        p.image(highlighted ? 'paperMint' : 'paperSlip', x + w / 2, y + h / 2, w, h,
            1, 0, false, [29, 29, corner]);
    } else p.box(x, y, w, h, 17, highlighted ? '#e4efce' : '#ffebbd');
}

export function shelf(p: Paint, x: number, y: number, width: number, h = 32) {
    if (p.image) p.image('shelf', x, y, width, h, 1, 0, false, [32, 0, Math.min(width / 3, h / 2)]);
    else p.box(x - width / 2, y - h / 2, width, h, h / 4, '#995322');
}

// Settle just past the rest position without introducing a second input transform.
export function panelLift(age: number) {
    const t = Math.min(1, Math.max(0, age / .22));
    return (1 - t) ** 2 * (26 - t * 55);
}

export const dismissSeconds = .16;

// The hit list already belongs to the restored screen. Only the ink of
// the old page travels, and the next gesture can finish it immediately.
export function dismissPage(p: Paint, age: number, draw: (drop: number) => void) {
    if (!p.faded || !p.translated || age < 0 || age >= dismissSeconds) return;
    const t = age / dismissSeconds;
    const y = t * (41 * t - 7);
    p.faded(1 - t * t * (3 - 2 * t), () => draw(y));
}

const base: Record<Surface, string> = {
    paper: '#fff7df', gold: '#ffca50', mint: '#178267', berry: '#bc4431',
    disabled: '#dec8a2', ledger: '#fff3ce', frame: '#e39a4b', counter: '#a65d31', rail: '#803d21',
    slot: '#66301b', shadow: '#67321436',
};

export function finish(p: Paint, kind: Surface, x: number, y: number, w: number, h: number, r: number) {
    if (p.surface) return p.surface(kind, x, y, w, h, r);
    // The debug controls can open before any page bundle has arrived.
    if (p.image) {
        if (kind === 'paper') return p.image('ledgerPage', x + w / 2, y + h / 2, w + 18, h + 18,
            1, 0, false, [72, 72, 57]);
        const skin = { mint: 'jade', gold: 'honey', berry: 'ruby', disabled: 'stone', slot: 'cocoa' } as const;
        if (kind in skin) return enamel(p, skin[kind as keyof typeof skin], x + w / 2, y + h / 2, w, h);
    }
    const raised = kind === 'mint' || kind === 'gold' || kind === 'berry' || kind === 'ledger' ||
        kind === 'frame' || kind === 'paper';
    if (raised) {
        p.box(x - 2, y - 2, w + 4, h + 9, r + 2, kind === 'mint' ? '#125846' : '#783817');
        p.box(x, y + 4, w, h, r, kind === 'mint' ? '#16664d' : '#d48537');
    }
    p.box(x, y, w, h, r, base[kind]);
    if (raised) p.box(x + r / 2, y + 3, w - r, 4, 2, '#ffffff5c');
}

// A short travel compresses lacquered controls toward the bottom lip.
// Bounds reported to the input layer remain the unpressed rectangle.
export function buttonFace(p: Paint, x: number, y: number, w: number, h: number, enabled: boolean) {
    const depth = enabled ? p.pressDepth?.(x, y, w, h) ?? 0 : 0;
    const dy = depth * Math.min(7, h * .102);
    return { x: x + dy * .53, y: y + dy, w: w - dy * 1.06, h: h - dy * .73, drop: dy * .635 };
}

export function pressedPaint(p: Paint, pressDepth: NonNullable<Paint['pressDepth']>): Paint {
    return {
        ...p, pressDepth,
        clip: (x, y, w, h, draw) => p.clip(x, y, w, h, inside => draw(pressedPaint(inside, pressDepth))),
    };
}

export function action(p: Paint, text: string, x: number, y: number, w: number, h: number,
                       tone: 'mint' | 'gold' | 'berry' | 'disabled' = 'mint', size = 29) {
    ({ x, y, w, h } = buttonFace(p, x, y, w, h, tone !== 'disabled'));
    finish(p, tone, x, y, w, h, Math.min(27, h / 2));
    if (p.shop && (tone === 'mint' || tone === 'berry'))
        p.text(text, x + w / 2, y + h / 2 + 2, size, tone === 'mint' ? '#125538' : '#992c11', true, 'center', w - 20);
    p.text(text, x + w / 2, y + h / 2, size, tone === 'gold' || tone === 'disabled' ? cocoa : '#fffef0',
        true, 'center', w - 20);
}

export function button(p: Paint, hit: Hit, label: string, x: number, y: number, w: number, h: number,
                       run: () => void, enabled = true, size = 26, style?: 'danger') {
    action(p, label, x, y, w, h, !enabled ? 'disabled' : style === 'danger' ? 'berry' : 'mint', size);
    if (enabled) hit(x, y, w, h + 5, run);
}

export function icon(p: Paint, i: number, x: number, y: number, w: number) {
    p.art('icons', i, x, y, w, w);
}

export function tag(p: Paint, label: string, x: number, y: number, w: number, fill = ink, size = 21) {
    if (p.image) {
        const id = fill === green || fill === leaf ? 'jade' : fill === '#a3391d' ? 'ruby'
            : fill === ink ? 'cocoa' : fill === '#856c50' ? 'stone' : 'custard';
        enamel(p, id, x, y, w + 5, 37);
        const color = id === 'custard' ? fill : id === 'stone' ? cocoa : '#fff9e3';
        p.text(label, x, y, size, color, true, 'center', w - 9);
        return;
    }
    if (p.shop) {
        p.box(x - w / 2 - 2, y - 16, w + 4, 34, 16, '#5926078c');
        p.box(x - w / 2 - 1, y - 16, w + 2, 32, 15, '#fff3be');
    }
    p.box(x - w / 2, y - 15, w, 30, 14, fill);
    p.text(label, x, y + 1, size, '#fff9e3');
}

export function paper(p: Paint, x: number, y: number, w: number, h: number) {
    finish(p, 'paper', x, y, w, h, 40);
    if (p.shop || p.image) return;
    // Two little brass tacks hold the cream paper to its wooden backing.
    for (const side of [x + 26, x + w - 26]) {
        p.box(side - 6, y + h - 33, 12, 13, 6, '#e3a555');
        p.box(side - 4, y + h - 32, 8, 7, 4, '#ffdf91');
    }
}

export function heading(p: Paint, title: string, y: number, size: number) {
    const w = Math.max(310, Math.min(461, title.length * size * 1.36 + 77));
    if (!p.shop && p.image) {
        enamel(p, 'jade', 375, y, w, 73);
        p.text(title, 375, y, size, cream, true, 'center', w - 40);
        return;
    }
    p.shop?.('ribbon', 375 - w / 2, y - 36, w, 80);
    p.text(title, 375, y, size, p.shop ? '#fff5cb' : cocoa, true, 'center', p.shop ? w * .7 : 441);
}

export function closeButton(p: Pick<Paint, 'image' | 'box' | 'text'>, x: number, y: number, pressed = false) {
    const size = pressed ? 60 : 70;
    if (pressed) y += 4;
    if (p.image) return p.image('uiClose', x, y, size, size);
    const r = size / 2;
    p.box(x - r, y - r, size, size, r, '#af301e');
    p.text('×', x, y - 2, size * .7, ivory);
}

export function meter(p: Pick<Paint, 'box' | 'image'>, x: number, y: number, w: number,
                      fraction: number, h = 16, color: 'Jade' | 'Gold' | 'Coral' = 'Jade', opacity = 1) {
    if (!(w > 0 && h > 0)) return;
    const filled = Math.min(1, Math.max(0, fraction)) * w;
    if (p.image) {
        // Only stretch the middle of the rod. A nearly empty meter must be
        // allowed to get narrower than the highlights on its two round caps.
        const rim = Math.min(4, h * .22);
        const cap = Math.min(w * .45, h * .67);
        p.image('meterTrack', x+w/2, y+h/2, w+2*rim, h+2*rim, opacity, 0, false, [14,0,cap]);
        if (filled > 0) p.image('meter'+color, x+filled/2, y+h/2, filled, h,
            opacity, 0, false, [14,0,Math.min(filled*.45,h*.55)]);
        return;
    }
    p.box(x, y, w, h, h / 2, '#63301c');
    if (filled > 0) p.box(x, y, filled, h, Math.min(filled, h) / 2, '#18a47d');
}

export function divider(p: Paint, x: number, y: number, width: number) {
    if (p.image) return p.image('shelf', x + width / 2, y + 2, width, 5, .56, 0, false, [32, 0, 4]);
    p.box(x, y, width, 2, 1, '#ebcf9d');
    p.box(x, y + 2, width, 2, 1, '#fffced');
}
