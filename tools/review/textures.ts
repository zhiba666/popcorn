import { readFileSync, readdirSync } from 'node:fs';
import { join, parse } from 'node:path';
import { loadImage, type Image } from '@napi-rs/canvas';
import { grids as bundles, inlineArt, type ArtName } from '../../cocos/assets/scripts/ArtBundles';
import { texturePages, type SkinAtlas } from '../../cocos/assets/scripts/Decor';
import { atlas } from '../../cocos/assets/scripts/Paint';

// A crop may be wholly inside its parent (a hopper rim, truck rail, or
// one plant in a strip). Partial intersections mix unrelated painted pixels.
export function checkPacking(frames: SkinAtlas) {
    const pages = new Map<string, [string, number[]][]>();
    for (const [name, { page, rect }] of Object.entries(frames)) {
        const [x, y, w, h] = rect;
        let entries = pages.get(page);
        if (!entries) pages.set(page, entries = []);
        for (const [other, [l, t, width, height]] of entries) {
            const dx = Math.min(x + w, l + width) - Math.max(x, l);
            const dy = Math.min(y + h, t + height) - Math.max(y, t);
            if (dx <= 0 || dy <= 0) continue;
            if (dx * dy !== Math.min(w * h, width * height))
                throw Error(`Overlapping frames on ${page}: ${name} and ${other} (${dx}x${dy})`);
        }
        entries.push([name, rect]);
    }
}

export async function loadTextures() {
    const images: Record<string, Image> = {};
    const index: SkinAtlas = {}, frames: SkinAtlas = {};
    const grids: Record<string, number[]> = {};
    for (const name of Object.keys(bundles) as ArtName[]) {
        const dir = join('cocos/assets', name);
        const entries: SkinAtlas = inlineArt[name] ?? JSON.parse(readFileSync(join(dir, 'atlas.json'), 'utf8'));
        Object.assign(index, entries);
        const files = readdirSync(dir).filter(f => /\.(png|jpe?g)$/i.test(f));
        for (const page of texturePages(entries, bundles[name])) {
            const file = files.find(f => parse(f).name === page);
            if (!file || images[page]) throw Error('Missing or duplicate texture: ' + name + '/' + page);
            images[page] = await loadImage(join(dir, file));
        }
        // Match CocosStage.slice, including grids packed inside a larger atlas.
        for (const sheet of bundles[name]) {
            const page = entries[sheet]?.page ?? sheet;
            const [x, y, w, h] = entries[sheet]?.rect ?? [0, 0, images[page].width, images[page].height];
            const [cols, rows] = grids[sheet] = atlas[sheet];
            for (let i = 0; i < rows * cols; ++i) {
                const col = i % cols, row = Math.floor(i / cols);
                const l = Math.round(col * w / cols), t = Math.round(row * h / rows);
                frames[sheet + '#' + i] = { page, rect: [
                    x + l, y + t, Math.round((col + 1) * w / cols) - l, Math.round((row + 1) * h / rows) - t,
                ] };
            }
        }
    }
    Object.assign(frames, index);
    for (const [id, {page, rect: [x, y, w, h]}] of Object.entries(frames)) {
        const image = images[page];
        if (!image || !(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= image.width && y + h <= image.height))
            throw Error('Invalid frame: ' + id + ' in ' + page);
    }
    checkPacking(frames);
    const counts = { sprites: 0, labels: 0, clips: 0, masks: 0, backgrounds: 0, dimmers: 0,
        boxes: {} as Record<string, number>, paths: {} as Record<string, number> };
    return { images, index, grids, frames, counts };
}

export type Textures = Awaited<ReturnType<typeof loadTextures>>;
