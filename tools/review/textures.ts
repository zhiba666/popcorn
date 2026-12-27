import { readFileSync, readdirSync } from 'node:fs';
import { join, parse } from 'node:path';
import { loadImage, type Image } from '@napi-rs/canvas';
import { grids as bundles, inlineArt, type ArtName } from '../../cocos/assets/scripts/ArtBundles';
import { texturePages, type SkinAtlas } from '../../cocos/assets/scripts/Decor';
import { atlas } from '../../cocos/assets/scripts/Paint';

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
    return { images, index, grids, frames };
}

export type Textures = Awaited<ReturnType<typeof loadTextures>>;
