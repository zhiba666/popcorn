import { ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { atlas } from '../assets/scripts/Paint';
import { decorated } from '../assets/scripts/Decor';
import type { Drawing, SkinAtlas } from '../assets/scripts/Decor';
import type { Point } from '../assets/scripts/FactoryMap';

export const index: SkinAtlas = JSON.parse(readFileSync('assets/board/atlas.json', 'utf8'));

// Exercise the actual painter installed on the Cocos stage, including masks and crop coordinates.
export function recorder() {
    let shift = 0, masks = 0;
    const labels = new Map<string, Point>(), images: string[] = [];
    const sprites: {sprite: string; x: number; y: number; width: number}[] = [];
    function record(sprite: string, x: number, y: number, width: number) {
        images.push(sprite);
        sprites.push({sprite, x, y: y + shift, width});
    }
    const stage: Drawing = {
        entry(id) { ok(index[id], id); return index[id]; },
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
        reveal(points, width, draw) { ok(points.length >= 2 && width > 0); ++masks; draw(this); },
        box() {}, path() {},
    };
    const p = decorated(stage);
    return {
        p, images, labels, sprites,
        get masks() { return masks; },
        get offset() { return shift; },
        clear() { labels.clear(); images.length = 0; sprites.length = 0; masks = 0; },
    };
}
