// Offline art import. No HTML, browser rendering or image decoder ships with the game.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import { frames, sourceSheets } from './Art';
import type { SourceArt } from './Art';
import { roundLedger, surface } from './MarketArt';
import { copyTextures } from '../static-art.cjs';
import { maxGoodsLevel, productNames } from '../../../assets/scripts/Config';
import { atlas, goodsFrame } from '../../../assets/scripts/Paint';
import type { AtlasEntry } from '../../../assets/scripts/Decor';

const artRoot = 'art';
const artDir = artRoot + '/board';
const boardDir = 'assets/board';
const productionDir = 'assets/production';
const pngOptions = { palette: true, effort: 7, colours: 256, dither: .65 };
const art = {} as SourceArt;
type Canvas = ReturnType<typeof createCanvas>;
const files = { fittings: 'fittings', tray: 'market-tray', market: 'market-kit',
    joinery: 'market-joinery', album: 'market-album' };

function canvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const out = createCanvas(w, h);
    const ctx = out.getContext('2d') as unknown as CanvasRenderingContext2D;
    ctx.imageSmoothingQuality = 'high';
    ctx.lineJoin = 'round';
    draw(ctx);
    return out;
}

async function decode() {
    for (const key of Object.keys(files) as (keyof typeof files)[]) {
        const img = await loadImage(artDir + '/shop/' + files[key] + '.png');
        const [cols, rows] = sourceSheets[key];
        const w = img.width / cols, h = img.height / rows;
        art[key] = Array.from({ length: cols * rows }, (_, i) => {
            const [x, y, a, b] = frames[key]?.[i] ?? [i % cols * w, Math.floor(i / cols) * h, w, h];
            return canvas(a, b, c => c.drawImage(img, x, y, a, b, 0, 0, a, b));
        }) as unknown as ImageBitmap[];
    }
}

// Keep the wallet, tabs, retry button and screen edges available before any subpackage loads.
const navigation = new Set(['backdrop', 'shop6', 'wood0', 'wood1', 'wood4', 'wood5', 'round', 'harvest79']);
const prefixes = { resources: 'nav', board: 'shop', production: 'production' };
type Bundle = keyof typeof prefixes;
const groups: Record<Bundle, { id: string; bitmap: Canvas }[]> = { resources: [], board: [], production: [] };
function add(id: string, bitmap: Canvas) {
    const bundle = navigation.has(id) ? 'resources' : id === 'tray' || id === 'counter' ? 'board' : 'production';
    groups[bundle].push({id, bitmap});
}
function cut(id: string, img: ImageBitmap, max: number) {
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.round(img.width * s), h = Math.round(img.height * s);
    add(id, canvas(w, h, c => c.drawImage(img, 0, 0, w, h)));
}

// Keep illustrated borders at their original resolution for nine-slice controls.
function shop() {
    const copy = (prefix: string, list: ImageBitmap[], max: number, start = 0) =>
        list.forEach((img, i) => { if (i >= start) cut(prefix + i, img, max); });
    copy('wood', art.joinery, 512);
    copy('book', art.album, 700);
    copy('shop', art.market, 240, 5);
    copy('fit', art.fittings, 512);
    cut('tray', art.tray[0], 1500);
    add('counter', canvas(750, 1160, c => surface(c, 'counter', 0, 190, 750, 970, 0)));
    add('round', canvas(128, 128, c => { c.scale(2, 2); roundLedger(c, 0, 0, 64, 64); }));
    for (const k of ['shadow', 'shade', 'sun'] as const)
        add(k, canvas(128, 128, c => surface(c, k, 0, 0, 128, 128, k === 'sun' ? 16 : 0)));
}

// Two pixels of empty gutter prevent linear filtering across neighbouring frames.
async function pack(bundle: Bundle) {
    const parts = groups[bundle], dir = 'assets/' + bundle;
    const index: Record<string, AtlasEntry> = {};
    if (bundle === 'board') {
        // Keep the illustrated 4 × 2 tile sheet at its original colour depth.
        const size = 184;
        for (let i = 0; i < 8; ++i) {
            index['tile' + i] = { page: 'shopTiles', rect: [i % 4 * size, Math.floor(i / 4) * size, size, size] };
        }
    }
    const end = 2048, pad = 3;
    let n = 0;
    parts.sort((a,b) => b.bitmap.height - a.bitmap.height);
    while (parts.length) {
        const page = prefixes[bundle] + n++;
        let x = pad, y = pad, right = 0, bottom = 0;
        const out = createCanvas(end, end);
        const c = out.getContext('2d');
        while (parts.length) {
            const {id, bitmap} = parts[0];
            if (x + bitmap.width + pad > end) { x = pad; y = bottom + pad; }
            if (y + bitmap.height + pad > end) break;
            parts.shift();
            if (index[id]) throw Error('Duplicate frame ' + id);
            index[id] = { page, rect: [x, y, bitmap.width, bitmap.height] };
            c.drawImage(bitmap, x, y);
            x += bitmap.width + pad;
            bottom = Math.max(bottom, y + bitmap.height);
            right = Math.max(right, x);
        }
        if (!bottom) throw Error('Oversized frame ' + parts[0].id);
        const raw = await sharp(out.toBuffer('image/png')).extract({left:0, top:0, width:right, height:bottom+pad})
            .png(pngOptions).toBuffer();
        writeFileSync(dir + '/' + page + '.png', raw);
        console.log(page, right, bottom + pad, raw.length);
    }
    writeFileSync(dir + '/atlas.json', JSON.stringify(index));
}

// Keep the four rows of materials and farm items lossless between the product rows.
async function bakeGoods() {
    const flavours = ['butter-popcorn', 'caramel-popcorn', 'strawberry-popcorn-balls',
        'nut-popcorn-bars', 'waffle-popcorn-cones', 'chocolate-popcorn-squares'];
    const [cols, rows] = atlas.harvest, size = 160, width = cols * size, height = rows * size;
    const output = Buffer.alloc(width * height * 4);
    const { data, info } = await sharp(artDir + '/items/harvest-items.png')
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.width !== width || info.height !== 4 * size || info.channels !== 4)
        throw Error('Expected four rows of 160px items in harvest-items.png');
    data.copy(output, 6 * size * width * 4);
    // The farm tab uses cell 79 even when the full harvest texture is absent.
    const cell = 79 - 6 * cols;
    const basket = await loadImage(await sharp(data, { raw: info })
        .extract({ left: cell % cols * size, top: Math.floor(cell / cols) * size, width: size, height: size })
        .png().toBuffer());
    add('harvest79', canvas(size, size, c => c.drawImage(basket, 0, 0)));

    if (flavours.length !== productNames.length) throw Error('Missing product art');
    for (const [p, name] of flavours.entries()) {
        const source = sharp(artDir + '/products/' + name + '.png');
        const meta = await source.metadata();
        if (!meta.hasAlpha || meta.width % 4 || meta.width / 4 * 3 !== meta.height || maxGoodsLevel !== 12)
            throw Error('Expected a 4 by 3 transparent product sheet: ' + name);
        const png = await source.resize(4 * size, 3 * size).png(pngOptions).toBuffer();
        const pixels = await sharp(png).ensureAlpha().raw().toBuffer();
        for (let level = 1; level <= maxGoodsLevel; level++) {
            const frame = goodsFrame(p, level);
            const x = (level - 1) % 4 * size, y = Math.floor((level - 1) / 4) * size;
            const left = frame % cols * size, dest = Math.floor(frame / cols) * size;
            for (let line = 0; line < size; line++) {
                const start = ((y + line) * 4 * size + x) * 4;
                pixels.copy(output, ((dest + line) * width + left) * 4, start, start + size * 4);
            }
        }
    }
    const result = await sharp(output, { raw: { width, height, channels: 4 } })
        .png({ compressionLevel: 9 }).toBuffer();
    writeFileSync(productionDir + '/harvest.png', result);
    console.log('harvest', width, height, result.length);
}

async function bakeStock() {
    // Both masters are 12× the board size. Keep the same 4× scale for the plate and its type.
    for (const [sheet, part, w, h] of [
        ['stockPlate', 'plate', 74, 27],
        ['stockDigits', 'digits', 14, 18],
    ] as const) {
        const [cols, rows] = atlas[sheet];
        const source = sharp(artDir + '/dispensers/dispenser-stock-' + part + '.png');
        const meta = await source.metadata();
        if (!meta.hasAlpha || meta.width !== cols * w * 12 || meta.height !== rows * h * 12)
            throw Error('Unexpected artwork dimensions or missing alpha for ' + sheet);
        const { width, height, size } = await source.resize(cols * w * 4, rows * h * 4, { kernel: 'lanczos2' })
            .png(pngOptions).toFile(boardDir + '/' + sheet + '.png');
        console.log(sheet, width, height, size);
    }
}

async function main() {
    mkdirSync(boardDir, {recursive:true});
    if (process.argv.includes('--stock')) return bakeStock();
    mkdirSync(productionDir, {recursive:true});
    await bakeGoods();
    if (process.argv.includes('--goods')) return;
    await bakeStock();
    for (const bundle of ['board', 'resources', 'production', 'collection', 'workshop']) {
        const dir = 'assets/' + bundle;
        mkdirSync(dir, {recursive:true});
        copyTextures(bundle, artRoot, dir);
    }
    await decode();
    await sharp(artDir + '/customers/customers.png').png(pngOptions).toFile('assets/collection/customers.png');
    await sharp(artDir + '/dispensers/dispensers.png').resize(768, 512).png(pngOptions).toFile(productionDir + '/dispensers.png');
    shop();
    const background = await loadImage(await sharp(artDir + '/shop/shop.jpg')
        .resize(153, 102).blur(2.6).modulate({brightness: .49, saturation: .78}).png().toBuffer());
    add('backdrop', canvas(153, 102, c => c.drawImage(background, 0, 0)));
    for (const bundle of Object.keys(prefixes) as Bundle[]) await pack(bundle);
}
main().catch(err => { console.error(err); process.exitCode = 1; });
