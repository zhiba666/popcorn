import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, parse } from 'node:path';
import sharp from 'sharp';
import type { Textures } from './textures';

type Scenes = Record<string, { frames: string[] }>;
type FileInfo = {
    id: number; file: string; w: number; h: number; size: number; hash: string;
    pair?: number; copy?: number;
};

// Keep IDs local to this run. Files are matched by asset UUID and content, never by index range.
async function collect() {
    const files: FileInfo[] = [];
    const first = new Map<string, number>(), uuids = new Map<string, number>();
    const pages = new Map<string, FileInfo>();
    const build = existsSync('cocos/build/cocos-douyin/game.json') ? 'cocos/build/cocos-douyin' : 'cocos/build/douyin-game';
    for (const folder of ['cocos/assets', build]) {
        if (folder.startsWith('cocos/build') && !existsSync(folder)) continue;
        const paths = readdirSync(folder, { recursive: true, encoding: 'utf8' })
            .filter(f => /\.(png|webp|jpe?g)$/i.test(f)).sort();
        for (const path of paths) {
            const file = folder + '/' + path.replaceAll('\\', '/');
            const bytes = readFileSync(file), { width, height } = await sharp(bytes).metadata();
            const hash = createHash('sha256').update(bytes).digest('hex');
            const info: FileInfo = {
                id: files.length, file, w: width, h: height, size: bytes.length, hash, copy: first.get(hash),
            };
            const name = parse(file).name;
            if (folder === 'cocos/assets') {
                const { uuid } = JSON.parse(readFileSync(file + '.meta', 'utf8'));
                if (!uuid || uuids.has(uuid) || pages.has(name)) throw Error('Ambiguous asset: ' + file);
                uuids.set(uuid, info.id);
                pages.set(name, info);
            } else if (folder.startsWith('cocos/build')) {
                info.pair = uuids.get(name);
            }
            if (info.copy === undefined) first.set(hash, info.id);
            files.push(info);
        }
    }
    return { files, pages };
}

async function contactSheets(out: string, files: FileInfo[]) {
    const unique = files.filter(f => f.copy === undefined);
    const sheets: string[] = [];
    for (let i = 0; i < unique.length; i += 12) {
        const batch = unique.slice(i, i + 12);
        const canvas = createCanvas(1440, Math.ceil(batch.length / 3) * 358);
        const c = canvas.getContext('2d');
        c.fillStyle = '#352f2b';
        c.fillRect(0, 0, canvas.width, canvas.height);
        c.font = '16px Arial';
        for (const [slot, { id, file }] of batch.entries()) {
            const tile = await sharp(file).resize(470, 320, { fit: 'contain', background: '#e6e3dc' })
                .flatten({ background: '#e6e3dc' }).png().toBuffer();
            const x = slot % 3 * 480, y = Math.floor(slot / 3) * 358;
            c.drawImage(await loadImage(tile), x, y);
            c.fillStyle = '#ffffff';
            c.fillText(id + ' ' + file, x + 4, y + 343, 460);
        }
        const name = 'sheet' + i + '.jpg';
        writeFileSync(join(out, name), canvas.toBuffer('image/jpeg', 90));
        sheets.push(name);
    }
    return sheets;
}

export async function auditFiles(out: string, { images, frames, grids }: Textures, rec: Scenes) {
    const { files, pages } = await collect();
    const metrics: Record<string, unknown> = {};
    const entries = Object.entries(frames);
    const sceneSets = Object.entries(rec).map(([name, scene]) => [name, new Set(scene.frames)] as const);
    let used = 0, empty = 0, translucent = 0;
    // Never count a grid twice. Compact fallback paintings are intentionally
    // retained in the reference sheets even on a fully decorated stage.
    const sources: string[] = [], fallback: string[] = [], reserve: string[] = [], unvisited: string[] = [];
    const keys = Object.keys(frames);
    for (const name of pages.keys()) {
        if (!entries.some(([, f]) => f.page === name)) throw Error('Unmapped texture: ' + name);
    }
    for (const page of new Set(entries.map(([, f]) => f.page))) {
        const file = pages.get(page);
        if (!file || !images[page]) throw Error('Missing texture ' + page);
        const alpha = await sharp(file.file).ensureAlpha().extractChannel('alpha').raw().toBuffer();
        for (const [key, frame] of entries) {
            if (frame.page !== page) continue;
            const [x, y, w, h] = frame.rect;
            if (!frame.rect.every(Number.isInteger)) throw Error('Non-integer pixel rect for ' + key);
            let opaque = 0, left = file.w, right = -1, maxAlpha = 0;
            let top = file.h, bottom = -1, sumX = 0, sumY = 0;
            for (let row = y; row < y + h; row++) {
                for (let col = x; col < x + w; col++) {
                    const a = alpha[row * file.w + col];
                    maxAlpha = Math.max(maxAlpha, a);
                    // Ignore faint shadows when estimating coverage, but keep translucent overlays.
                    if (a < 85) continue;
                    opaque++;
                    left = Math.min(left, col);
                    right = Math.max(right, col);
                    top = Math.min(top, row);
                    bottom = Math.max(bottom, row);
                    sumX += col - x;
                    sumY += row - y;
                }
            }
            const scenes = sceneSets.filter(([, ids]) => ids.has(key)).map(([name]) => name);
            let usage = 'scene';
            if (scenes.length) used++;
            else if (Object.hasOwn(grids, key) && keys.some(k => k.startsWith(key + '#'))) {
                sources.push(key);
                usage = 'grid';
            } else if (['dispensers#12', 'dispensers#13', 'icons#7', 'shop7'].includes(key)) {
                fallback.push(key);
                usage = 'fallback';
            } else if (['icons#6', 'wood2', 'wood3'].includes(key)) {
                reserve.push(key);
                usage = 'reserve';
            } else {
                unvisited.push(key);
                usage = 'unvisited';
            }
            if (!maxAlpha) empty++;
            else if (!opaque) translucent++;
            metrics[key] = { ...frame, file: file.id, usage, scenes, maxAlpha, cover: Math.round(100 * opaque / (w * h)),
                span: opaque ? Math.round(100 * (right - left + 1) / w) : 0,
                heightPct: opaque ? Math.round(100 * (bottom - top + 1) / h) : 0,
                centerPct: opaque ? [Math.round(100 * sumX / (opaque * w)), Math.round(100 * sumY / (opaque * h))] : null,
                marginPx: opaque ? Math.min(left - x, top - y, x + w - 1 - right, y + h - 1 - bottom) : null };
        }
    }
    writeFileSync(join(out, 'files.json'), JSON.stringify(files, null, 2));
    writeFileSync(join(out, 'metrics.json'), JSON.stringify(metrics));
    const coverage = { textures: pages.size, frames: entries.length, used, sources, fallback, reserve, unvisited };
    writeFileSync(join(out, 'coverage.json'), JSON.stringify(coverage, null, 2));
    const previews = ['products.png'];
    for (let i = 0; i < entries.length; i += 256) {
        const canvas = createCanvas(1344, 1344), c = canvas.getContext('2d');
        for (const [slot, [, { page, rect: [x, y, w, h] }]] of entries.slice(i, i + 256).entries()) {
            const scale = Math.min(78 / w, 78 / h), tx = slot % 16 * 84, ty = Math.floor(slot / 16) * 84;
            c.fillStyle = (Math.floor(slot / 16) + slot) % 2 ? '#deded7' : '#f2ede3';
            c.fillRect(tx, ty, 84, 84);
            c.drawImage(images[page], x, y, w, h, tx + (84 - w * scale) / 2, ty + (84 - h * scale) / 2,
                w * scale, h * scale);
        }
        const name = 'detail' + i + '.jpg';
        writeFileSync(join(out, name), canvas.toBuffer('image/jpeg', 93));
        previews.push(name);
    }
    previews.push(...await contactSheets(out, files));
    const built = files.filter(f => f.file.startsWith('cocos/build/'));
    let build = '未找到抖音构建纹理，已跳过比对。';
    if (built.length) {
        const missing = [...pages.values()].filter(a => !built.some(b => b.pair === a.id));
        const changed = built.filter(b => b.pair === undefined || files[b.pair].hash !== b.hash);
        build = `构建纹理 ${built.length} 张，缺失 ${missing.length} 张，内容不同 ${changed.length} 张。`;
        console.log('Build audit:', built.length, 'textures,', missing.length, 'missing,', changed.length, 'different');
    }
    console.log('Atlas audit:', entries.length, 'frames,', used, 'drawn,', empty, 'empty,', translucent, 'translucent');
    console.log('Other entries:', sources.length, 'grids,', fallback.length, 'fallbacks,', reserve.length,
        'reserved,', unvisited.length, 'unvisited', unvisited.join(', '));
    return { previews, frameCount: entries.length, used, empty, translucent, build, coverage };
}
