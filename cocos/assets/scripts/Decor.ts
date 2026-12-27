import type { Paint, Sheet, ShopPart, Surface } from './Paint';
import type { Point } from './workshop/FactoryMap';
import { drawWorkshop } from './workshop/WorkshopView';

type Rect = [number, number, number, number];
export type AtlasEntry = { page: string; rect: Rect; world?: Rect; corner?: number };
export type SkinAtlas = Record<string, AtlasEntry>;

// A logical grid may occupy one rectangle on a shared texture.
export function texturePages(index: SkinAtlas, grids: readonly string[] = []) {
    const pages = new Set(Object.values(index).map(entry => entry.page));
    for (const sheet of grids) if (!index[sheet]) pages.add(sheet);
    return pages;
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

const buttonId = { mint: 0, gold: 1, berry: 2, disabled: 3 };
function market(p: Drawing, kind: Surface, x: number, y: number, w: number, h: number, r: number) {
    switch (kind) {
        case 'shadow': return art(p, kind, x, y, w, h);
        case 'counter': return art(p, 'counter', x, y - 190, w, h + 190);
        case 'frame': return panel(p, 'tray', x - 6, y - 9, w + 12, h + 17, 210, 81);
        case 'paper': return panel(p, 'shop7', x - 4, y - 5, w + 8, h + 15, 34, 35);
        case 'ledger': return w <= h * 1.22 ? art(p, 'round', x, y, w, h) :
            button(p, 'shop6', x - 2, y - 3, w + 4, h + 6, 51);
        case 'rail': return button(p, 'wood4', x - 7, y - 1, w + 14, h + 5, 48);
        case 'slot': return panel(p, 'wood5', x, y, w, h, 39, Math.min(26, h * .32));
        default: {
            const corner = Math.min(r, h * .43);
            p.box(x + 1, y + 4, w - 2, h, corner, '#65300f65');
            panel(p, 'wood' + buttonId[kind], x - 2, y - 2, w + 4, h + 5, 56, corner);
        }
    }
}

function sprite(p: Drawing, key: string, x: number, y: number, w: number, h: number, contain = false) {
    const id = 'works/' + key;
    const { corner, rect } = p.entry(id);
    if (contain) {
        const ratio = Math.min(w / rect[2], h / rect[3]);
        p.image(id, x, y, rect[2] * ratio, rect[3] * ratio);
    } else if (corner) {
        p.image(id, x, y, w, h, 1, 0, false,
            [corner, corner, Math.min(w / 2 - 1, h / 2 - 1, corner * .65)]);
    } else p.image(id, x, y, w, h);
}

// Reuse the workshop's own controls, including inside clipped layers.
const controls: Partial<Record<Surface, string>> = {
    paper: 'card', ledger: 'card', gold: 'gold', mint: 'green',
    rail: 'wooden', slot: 'socket',
};

function hardware(p: Drawing, kind: Surface, x: number, y: number, w: number, h: number, r: number) {
    const key = controls[kind];
    if (!key) {
        p.box(x - 2, y - 1, w + 4, h + 4, r + 2, '#703314');
        p.box(x, y, w, h, r, '#ffda86');
        p.box(x + 2, y + 2, w - 4, h - 4, r, '#ac442a');
        return;
    }
    sprite(p, key, x + w / 2, y + h / 2, w, h);
}

function part(p: Drawing, k: ShopPart, x: number, y: number, w: number, h: number) {
    switch (k) {
        case 'ticket': return panel(p, 'shop7', x, y, w, h, 35, Math.min(23, h * .2));
        case 'ribbon': return button(p, 'book3', x, y, w, h, 149);
        case 'clip': return art(p, 'shop8', x, y, w, h);
    }
}

function star(p: Drawing, x: number, y: number, size: number, color: string) {
    const points: Point[] = [];
    for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, r = size * (i % 2 ? .15 : .5);
        points.push([x + Math.cos(a) * .72 * r, y + Math.sin(a) * r]);
    }
    p.path!(points, color, 0);
}

// The same complete painter is installed on the root and every masked subtree.
// Use bound functions so Play can switch the surface style inside the workshop.
export function decorated(p: Drawing): Paint {
    return {
        image: p.image.bind(p),
        box: p.box.bind(p), path: p.path!.bind(p), clip: p.clip.bind(p), translated: p.translated!.bind(p),
        mask: (points, draw) => p.reveal(points, 0, inner => draw(decorated(inner))),
        art(sheet, i, x, y, w, h = w, opacity = 1) {
            if (sheet === 'tiles') return p.image('tile' + i, x, y, w, h, opacity);
            p.art(sheet, i, x, y, w, h, opacity);
        },
        text(s, x, y, size, color, bold, align, maxWidth) {
            if (s === '✦') return star(p, x, y, size, color);
            if (s === '✓') return p.path!([[x - size * .32, y], [x - size * .09, y + size * .23],
                [x + size * .32, y - size * .26]], color, size * .22);
            p.text(s, x, y, size, color, bold, align, maxWidth);
        },
        shop: (...args) => part(p, ...args),
        surface: (...args) => market(p, ...args),
        factorySurface: (...args) => hardware(p, ...args),
        workshop: scene => drawWorkshop(p, scene),
        workshopArt: (key, x, y, w, h, contain) => sprite(p, key, x, y, w, h, contain),
    };
}

// Masks create a new painter. Keep factory controls on the workshop skin inside it too.
export function factoryPaint(p: Paint): Paint {
    if (!p.factorySurface) return p;
    return {
        ...p, surface: p.factorySurface, shop: undefined,
        clip: (x, y, w, h, draw) => p.clip(x, y, w, h, inside => draw(factoryPaint(inside))),
    };
}
