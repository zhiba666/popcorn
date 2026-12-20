import type { FactorySurface, Paint, Sheet, ShopPart, Surface } from './Paint';
import type { Point } from './workshop/FactoryMap';
import { drawWorkshop, previewChamber } from './workshop/WorkshopView';

type Rect = [number, number, number, number];
export type AtlasEntry = { page: string; rect: Rect; world?: Rect; corner?: number };
export type SkinAtlas = Record<string, AtlasEntry>;

export function texturePages(index: SkinAtlas) {
    return new Set(Object.values(index).map(entry => entry.page));
}

// A source inset and the target corner size are independent. A zero Y inset
// stretches only the middle of a ribbon. All positions refer to the design space.
export interface Drawing extends Paint {
    art(sheet: Sheet, index: number, x: number, y: number, w: number, h?: number, opacity?: number, flip?: boolean): void;
    entry(id: string): AtlasEntry;
    image(id: string, x: number, y: number, w: number, h: number, alpha?: number,
        angle?: number, flip?: boolean, slice?: [number, number, number], crop?: Rect): void;
    reveal(points: Point[], width: number, draw: (inside: Drawing) => void): void;
}

function art(p: Drawing, id: string, x: number, y: number, w: number, h: number) {
    p.image(id, x + w / 2, y + h / 2, w, h);
}

function panel(p: Drawing, id: string, x: number, y: number, w: number, h: number, inset: number, corner: number) {
    const m = Math.min(corner, w / 2 - 1, h / 2 - 1);
    p.image(id, x + w / 2, y + h / 2, w, h, 1, 0, false, [inset, inset, m]);
}

function button(p: Drawing, id: string, x: number, y: number, w: number, h: number, cap = 108) {
    if (w < h * 1.4) return art(p, id, x, y, w, h);
    const edge = Math.min(w / 2 - 1, h * cap / p.entry(id).rect[3]);
    p.image(id, x + w / 2, y + h / 2, w, h, 1, 0, false, [cap, 0, edge]);
}

const buttonId = { mint: 0, gold: 1, berry: 2, disabled: 3, seal: 2 };
function market(p: Drawing, kind: Surface, x: number, y: number, w: number, h: number, r: number) {
    switch (kind) {
        case 'shadow': case 'shade': case 'sun': return art(p, kind, x, y, w, h);
        case 'counter': return art(p, 'counter', x, y - 190, w, h + 190);
        case 'frame': return panel(p, 'tray', x - 6, y - 9, w + 12, h + 17, 210, 81);
        case 'paper': return panel(p, 'shop7', x - 4, y - 5, w + 8, h + 15, 34, 35);
        case 'ledger': return w <= h * 1.22 ? art(p, 'round', x, y, w, h) :
            button(p, 'shop6', x - 2, y - 3, w + 4, h + 6, 51);
        case 'rail': return panel(p, 'wood4', x - 7, y - 1, w + 14, h + 5, 48, Math.min(49, h * .45));
        case 'slot': return panel(p, 'wood5', x, y, w, h, 39, Math.min(26, h * .32));
        default: {
            const corner = Math.min(r, h * .43);
            p.box(x + 1, y + 4, w - 2, h, corner, '#65300f65');
            panel(p, 'wood' + buttonId[kind], x - 2, y - 2, w + 4, h + 5, 56, corner);
        }
    }
}

function hardware(p: Drawing, k: FactorySurface, x: number, y: number, w: number, h: number, r: number, tint?: string) {
    switch (k) {
        case 'stock': case 'locked': case 'ready':
            art(p, k === 'locked' ? 'fit1' : 'fit0', x, y, w, h);
            if (k === 'ready') p.box(x + 10, y + 10, w - 20, h - 20, 16, '#ffc0305e');
            if (k === 'stock' && tint) p.box(x + 10, y + 10, w - 20, h - 20, 16, tint + '38');
            return;
        case 'plate': {
            const corner = Math.min(22, h * .35), gap = corner * .31;
            panel(p, 'fit6', x, y, w, h, 77, corner);
            if (tint) p.box(x + gap, y + gap, w - gap * 2, h - gap * 2, corner * .83, tint + 'b8');
            return;
        }
        case 'rail': return panel(p, 'fit8', x - 6, y - 1, w + 12, h + 2, 68, 19);
        case 'slot': return panel(p, 'fit1', x, y, w, h, 94, 24);
        case 'ledger': case 'disabled':
            panel(p, 'fit7', x, y, w, h, 78, Math.min(21, h * .35));
            if (k === 'disabled') p.box(x + 5, y + 5, w - 10, h - 10, r * .7, '#9065492b');
            return;
        case 'paper': return panel(p, 'fit2', x, y, w, h, 65, 33);
        case 'mint': case 'gold': case 'berry': case 'seal':
            return button(p, k === 'mint' ? 'fit3' : k === 'gold' ? 'fit4' : 'fit5', x, y, w, h);
        default: return market(p, k, x, y, w, h, r);
    }
}

// Keep the four binder rings circular even on the short customer detail page.
function journal(p: Drawing, x: number, y: number, w: number, h: number) {
    const [, , width, height] = p.entry('book0').rect;
    const edge = 44, ring = 33, gap = (h - 2 * edge - 4 * ring) / 3;
    const sx = [0, 105, width - 56, width], dx = [x - 19, x + 25, x + w - 19, x + w + 5];
    const sy = [0, 61, 135, 174, 248, 289, 363, 402, 476, height], dy = [0];
    for (let i = 0; i < 4; i++) {
        const a = edge + i * (ring + gap);
        dy.push(a, a + ring);
    }
    dy.push(h);
    for (let i = 0; i < 3; ++i) for (let j = 0; j < 9; ++j) {
        const a = dx[i + 1] - dx[i] + .6, b = dy[j + 1] - dy[j] + .6;
        p.image('book0', dx[i] + a / 2, y + dy[j] + b / 2, a, b, 1, 0, false, undefined,
            [sx[i], sy[j], sx[i + 1] - sx[i], sy[j + 1] - sy[j]]);
    }
}

function part(p: Drawing, k: ShopPart, x: number, y: number, w: number, h: number) {
    switch (k) {
        case 'journal': return journal(p, x, y, w, h);
        case 'ticket': return panel(p, 'shop7', x, y, w, h, 35, Math.min(23, h * .2));
        case 'case': return panel(p, 'book1', x, y, w, h, 84, 24);
        case 'ribbon': return button(p, 'book3', x, y, w, h, 149);
        default: art(p, {clip:'shop8', chest:'shop5', cameo:'book2'}[k], x, y, w, h);
    }
}

function star(p: Drawing, x: number, y: number, size: number, color: string, angle = 0) {
    const points: Point[] = [];
    for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, r = size * (i % 2 ? .15 : .5);
        const u = Math.cos(a) * .72 * r, v = Math.sin(a) * r;
        points.push([x + u * Math.cos(angle) - v * Math.sin(angle), y + u * Math.sin(angle) + v * Math.cos(angle)]);
    }
    p.path!(points, color, 0);
}

function glints(p: Drawing, x: number, y: number, radius: number, phase: number) {
    if (phase <= 0 || phase >= 1) return;
    for (let i = 0; i < 7; i++) {
        const t = (phase - i % 3 * .065) / .87;
        if (t <= 0 || t >= 1) continue;
        const r = radius * (1.1 - .55 * (1 - t) ** 3), a = i * Math.PI * 2 / 7 + .28;
        star(p, x + Math.cos(a) * r, y + Math.sin(a) * r, (i % 2 ? .36 : .56) * radius * Math.sin(t * Math.PI),
            i % 2 ? '#ffd34a' : '#fffac2', t * .68);
    }
}

// The same complete painter is installed on the root and every masked subtree.
// Use bound functions so Play can switch the surface style inside the workshop.
export function decorated(p: Drawing): Paint {
    return {
        box: p.box.bind(p), path: p.path!.bind(p), clip: p.clip.bind(p), translated: p.translated!.bind(p),
        art(sheet, i, x, y, w, h = w, opacity = 1) {
            if (sheet === 'tiles') return p.image('tile' + i, x, y, w, h, opacity);
            // The farm tab and loading screens share one icon with the production grid.
            if (sheet === 'harvest' && i === 79) return p.image('harvest79', x, y, w, h, opacity);
            p.art(sheet, i, x, y, w, h, opacity);
        },
        text(s, x, y, size, color, bold, align, maxWidth) {
            if (s === '✦') return star(p, x, y, size, color);
            if (s === '✓') return p.path!([[x - size * .33, y], [x - size * .09, y + size * .23],
                [x + size * .35, y - size * .28]], color, size * .15);
            p.text(s, x, y, size, color, bold, align, maxWidth);
        },
        shop: (...args) => part(p, ...args),
        surface: (...args) => market(p, ...args),
        factorySurface: (...args) => hardware(p, ...args),
        glints: (...args) => glints(p, ...args),
        workshop: scene => drawWorkshop(p, scene),
        workshopArt(key, x, y, w, h) {
            const id = 'works/' + key, { corner } = p.entry(id);
            if (corner) panel(p, id, x - w / 2, y - h / 2, w, h, corner, corner * .65);
            else p.image(id, x, y, w, h);
        },
        mergerPreview: (...args) => previewChamber(p, ...args),
    };
}
