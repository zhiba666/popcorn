import { ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { atlas } from '../cocos/assets/scripts/Paint';
import { decorated } from '../cocos/assets/scripts/Decor';
import type { Drawing, SkinAtlas } from '../cocos/assets/scripts/Decor';
import { hallBundles, inlineArt } from '../cocos/assets/scripts/ArtBundles';
import type { Point } from '../cocos/assets/scripts/workshop/FactoryMap';

export const boardArt: SkinAtlas = JSON.parse(readFileSync('cocos/assets/board/atlas.json', 'utf8'));
const factoryBundles = ['workshop', 'workshop-extra', 'workshop-late', ...hallBundles] as const;
const factoryArt = Object.fromEntries(factoryBundles.map(name =>
    [name, JSON.parse(readFileSync('cocos/assets/' + name + '/atlas.json', 'utf8'))]
)) as Record<typeof factoryBundles[number], SkinAtlas>;
export const workshopArt: SkinAtlas = Object.assign({}, ...Object.values(factoryArt));
export function factoryBundleFor(page: string) {
    const owner = factoryBundles.find(name => Object.values(factoryArt[name]).some(entry => entry.page === page));
    ok(owner, page);
    return owner;
}
export const resourcesArt: SkinAtlas = JSON.parse(readFileSync('cocos/assets/resources/atlas.json', 'utf8'));
export const productionArt: SkinAtlas = JSON.parse(readFileSync('cocos/assets/production/atlas.json', 'utf8'));
export const bundleArt = { resources: resourcesArt, board: boardArt, ...factoryArt,
    'farm-scene': inlineArt['farm-scene']!, 'farm-work': inlineArt['farm-work']!, 'board-rice': inlineArt['board-rice']!,
    production: productionArt, collection: inlineArt.collection!, farm: inlineArt.farm!, 'farm-extra': inlineArt['farm-extra']! };
export const index: SkinAtlas = { ...resourcesArt, ...productionArt, ...boardArt, ...workshopArt, ...bundleArt.collection };

// Exercise the actual painter installed on the Cocos stage, including masks and crop coordinates.
export function recorder(extraArt: SkinAtlas = {}) {
    let shift = 0, masks = 0;
    const labels = new Map<string, Point>(), images: string[] = [];
    const sprites: {sprite: string; x: number; y: number; width: number}[] = [];
    function record(sprite: string, x: number, y: number, width: number) {
        images.push(sprite);
        sprites.push({sprite, x, y: y + shift, width});
    }
    const stage: Drawing = {
        entry(id) { const entry = index[id] ?? extraArt[id]; ok(entry, id); return entry; },
        image(id, x, y, w, h, alpha, angle, flip, slice, crop) {
            const [,,a,b] = this.entry(id).rect;
            ok(Number.isFinite(x + y + w + h) && w > 0 && h > 0, id);
            if (slice) ok(slice[0]*2 <= a && slice[1]*2 <= b && slice[2] > 0, id);
            if (crop) ok(crop[0] + crop[2] <= a && crop[1] + crop[3] <= b, id);
            record(id, x, y, w);
        },
        art(sheet, i, x, y, width) {
            ok(sheet !== 'tiles' && i >= 0 && i < atlas[sheet][0] * atlas[sheet][1], sheet + i);
            record(sheet + i, x, y, width);
        },
        text(s, x, y) { if (!labels.has(s)) labels.set(s, [x, y + shift]); },
        translated(dy, draw) {
            const previous = shift;
            shift += dy;
            try { draw(); } finally { shift = previous; }
        },
        clip(x, y, w, h, draw) { draw(decorated(this)); },
        reveal(points, width, draw) {
            ok(width >= 0 && points.length >= (width ? 2 : 3));
            ++masks;
            draw(this);
        },
        box() {}, path() {},
    };
    const p = decorated(stage);
    return {
        p, stage, images, labels, sprites,
        get masks() { return masks; },
        get offset() { return shift; },
        clear() { labels.clear(); images.length = 0; sprites.length = 0; masks = 0; },
    };
}
