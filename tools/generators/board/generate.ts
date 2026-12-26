// Offline art import. No HTML, browser rendering or image decoder ships with the game.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import { frames } from './Art';
import { roundLedger, surface } from './MarketArt';
import { tileSize, tileSurface } from './BoardTiles';
import { spriteSheet } from './SpriteSheets';
import { drawEffect, effectSize } from './Effects';
import { exportIcons } from '../static-art.cjs';
import { maxGoodsLevel, productNames } from '../../../assets/scripts/Config';
import { atlas, goodsFrame } from '../../../assets/scripts/Paint';
import type { AtlasEntry } from '../../../assets/scripts/Decor';

const artRoot = 'art';
const artDir = artRoot + '/board';
const boardDir = 'assets/board';
const productionDir = 'assets/production';
const resourcesDir = 'assets/resources';
const pngOptions = { palette: true, effort: 7, colours: 256, dither: .65 };
type Canvas = ReturnType<typeof createCanvas>;

function canvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const out = createCanvas(w, h);
    const ctx = out.getContext('2d') as unknown as CanvasRenderingContext2D;
    ctx.imageSmoothingQuality = 'high';
    ctx.lineJoin = 'round';
    draw(ctx);
    return out;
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

// Isolate each crop before scaling to keep neighbouring pixels out of the border.
function cut(id: string, img: Canvas, max = Infinity) {
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.round(img.width * s), h = Math.round(img.height * s);
    add(id, canvas(w, h, c => c.drawImage(img as unknown as ImageBitmap, 0, 0, w, h)));
}

// Keep illustrated borders at their original resolution for nine-slice controls.
async function shop() {
    const load = (sheet: string) => loadImage(artDir + '/shop/' + sheet + '.png');
    for (const [sheet, entries] of Object.entries(frames)) {
        const img = await load(sheet);
        for (const [id, [x, y, w, h]] of Object.entries(entries)) {
            const frame = canvas(w, h, c => c.drawImage(img, x, y, w, h, 0, 0, w, h));
            cut(id, frame);
        }
    }
    const tray = await load('market-tray');
    const { width, height } = tray;
    const frame = canvas(width, height, c => c.drawImage(tray, 0, 0, width, height, 0, 0, width, height));
    cut('tray', frame, 1500);
    add('counter', canvas(750, 1160, c => surface(c, 'counter', 0, 190, 750, 970, 0)));
    add('round', canvas(128, 128, c => { c.scale(2, 2); roundLedger(c, 0, 0, 64, 64); }));
    add('shadow', canvas(128, 128, c => surface(c, 'shadow', 0, 0, 128, 128, 0)));
}

// Two pixels of empty gutter prevent linear filtering across neighbouring frames.
async function pack(bundle: Bundle) {
    const parts = groups[bundle], dir = 'assets/' + bundle;
    const index: Record<string, AtlasEntry> = {};
    if (bundle === 'board') {
        // Cells 0–5 are paired backgrounds. Cell 6 holds the brass feet of the machines.
        const size = tileSize;
        for (let i = 0; i < 7; ++i) {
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

// Preserve the farm sprites at frames 72–79, including the navigation basket.
async function bakeGoods() {
    const flavours = ['butter-popcorn', 'caramel-popcorn', 'strawberry-popcorn-balls',
        'nut-popcorn-bars', 'waffle-popcorn-cones', 'chocolate-popcorn-squares'];
    const [cols, rows] = atlas.harvest, size = 160, width = cols * size, height = rows * size;
    const output = Buffer.alloc(width * height * 4);
    const items = sharp(artDir + '/items/harvest-items.png');
    const { data, info } = await items.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.width !== 8 * size || info.height !== size || info.channels !== 4)
        throw Error('Expected eight 160px farm sprites in harvest-items.png');
    for (let y = 0; y < size; y++) {
        const stride = info.width * 4;
        data.copy(output, ((7 * size + y) * width + 2 * size) * 4, y * stride, (y + 1) * stride);
    }
    const basket = await loadImage(await items.extract({ left: 7 * size, top: 0, width: size, height: size })
        .png().toBuffer());
    add('harvest79', canvas(size, size, c => c.drawImage(basket, 0, 0)));

    // Rice cakes use a separate sheet with one row per flavour.
    if (flavours.length * 2 !== productNames.length) throw Error('Missing product art');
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

async function bakeRice() {
    const flavours = ['milk', 'caramel', 'strawberry', 'nut', 'wheat', 'chocolate'] as const;
    const slot = (name: typeof flavours[number], grade: number) => flavours.indexOf(name) * maxGoodsLevel + grade - 1;
    await spriteSheet(artDir, boardDir, 'riceCakes', 160, [
        ...flavours.map((name): [string, number, number] => ['products/' + name + '-rice-cakes', 4, 3]),
        ['products/rice-cake-towers', 3, 2, flavours.map(name => slot(name, 10))],
        ['products/rice-cake-specials', 2, 2, [
            slot('strawberry', 11), slot('strawberry', 12), slot('wheat', 11), slot('chocolate', 12),
        ]],
        ['products/rice-cake-boat-and-teapot', 2, 1, [slot('milk', 11), slot('caramel', 12)]],
    ], pngOptions);
    await spriteSheet(artDir, boardDir, 'dispensers', 256, [
        ['dispensers/dispensers', 3, 2], ['dispensers/rice-machines', 3, 2], ['dispensers/plain-machines', 2, 1],
    ], pngOptions);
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

async function bakeEffects() {
    const [cols, rows] = atlas.effects;
    const sheet = canvas(effectSize * cols, effectSize * rows, c => {
        for (let i = 0; i < cols * rows; i++) {
            c.save();
            c.translate((i % cols + .5) * effectSize, (Math.floor(i / cols) + .5) * effectSize);
            drawEffect(c, i);
            c.restore();
        }
    });
    // Keep the full range of alpha in the soft edges of the lights.
    await sharp(sheet.toBuffer('image/png')).png({ compressionLevel: 9 }).toFile(boardDir + '/effects.png');
}

async function bakeBoard() {
    await bakeEffects();
    const [cols, rows] = atlas.tiles;
    const base = await loadImage(artDir + '/shop/shopTiles.png');
    if (base.width !== cols * tileSize || base.height !== rows * tileSize)
        throw Error('Unexpected tile sheet dimensions');
    const tiles = canvas(base.width, base.height, c => {
        for (let i = 0; i < 7; ++i) {
            const x = i % cols * tileSize, y = Math.floor(i / cols) * tileSize;
            c.save();
            c.translate(x, y);
            c.drawImage(base, x, y, tileSize, tileSize, 0, 0, tileSize, tileSize);
            tileSurface(c, i);
            c.restore();
        }
    });
    await sharp(tiles.toBuffer('image/png')).png(pngOptions).toFile(boardDir + '/shopTiles.png');
    const chest = sharp(artDir + '/dispensers/warehouse.png');
    const meta = await chest.metadata();
    if (!meta.hasAlpha || meta.width !== meta.height * atlas.warehouse[0])
        throw Error('Expected three square transparent warehouse frames');
    await chest.resize(768, 256).png(pngOptions).toFile(boardDir + '/warehouse.png');
    await sharp(artDir + '/shop/valley.png').resize(1440, 480).jpeg({quality: 92}).toFile(boardDir + '/shop.jpg');
}

async function main() {
    mkdirSync(boardDir, {recursive:true});
    if (process.argv.includes('--stock')) return bakeStock();
    mkdirSync(productionDir, {recursive:true});
    mkdirSync(resourcesDir, {recursive:true});
    if (!process.argv.includes('--goods')) {
        await bakeBoard();
        await spriteSheet(artDir, resourcesDir, 'navigation', 192, [['shop/navigation', 3, 2]], pngOptions);
    }
    if (process.argv.includes('--board')) return;
    await bakeGoods();
    await bakeRice();
    if (process.argv.includes('--goods')) return;
    await bakeStock();
    await exportIcons(artRoot, resourcesDir);
    await sharp(artDir + '/customers/customers.png').png(pngOptions).toFile('assets/collection/customers.png');
    await shop();
    const background = await loadImage(await sharp(artDir + '/shop/shop.jpg')
        .resize(153, 102).blur(2.6).modulate({brightness: .49, saturation: .78}).png().toBuffer());
    add('backdrop', canvas(153, 102, c => c.drawImage(background, 0, 0)));
    for (const bundle of Object.keys(prefixes) as Bundle[]) await pack(bundle);
}
main().catch(err => { console.error(err); process.exitCode = 1; });
