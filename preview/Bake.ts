// Offline art import. No HTML, browser rendering or image decoder ships with the game.
// Floor parts have a common world-space origin so they can be combined in any repair state.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import { frames, sourceSheets } from './Art';
import type { SourceArt } from './Art';
import { brush, loop, plumbing, sockets, spine } from './WorkshopHardware';
import type { Brush } from './WorkshopHardware';
import { courtyard, survey } from './WorkshopProps';
import { roundLedger, surface } from './MarketArt';
import { HALF, MAKE, projected, ROW } from '../assets/scripts/FactoryMap';
import { maxGoodsLevel, productNames } from '../assets/scripts/Config';
import { atlas, goodsFrame } from '../assets/scripts/Paint';
import type { AtlasEntry } from '../assets/scripts/Decor';

const boardDir = 'assets/board', workshopDir = 'assets/workshop';
const pngOptions = { palette: true, effort: 7, colours: 256, dither: .65 };
const art = {} as SourceArt;
const index: Record<string, AtlasEntry> = {};
type Canvas = ReturnType<typeof createCanvas>;
type Bounds = [number, number, number, number];
const files = { yard: 'mill-yard', kit: 'workshop-kit', fixtures: 'fixtures', hardware: 'hardware',
    plans: 'plans', ranks: 'ranks', fittings: 'fittings', tray: 'market-tray', market: 'market-kit',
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
        const img = await loadImage('preview/art/' + files[key] + '.webp');
        const [cols, rows] = sourceSheets[key];
        const w = img.width / cols, h = img.height / rows;
        art[key] = Array.from({ length: cols * rows }, (_, i) => {
            const [x, y, a, b] = frames[key]?.[i] ?? [i % cols * w, Math.floor(i / cols) * h, w, h];
            return canvas(a, b, c => c.drawImage(img, x, y, a, b, 0, 0, a, b));
        }) as unknown as ImageBitmap[];
    }
}

const parts: { id: string; bitmap: Canvas; world?: Bounds }[] = [];
function add(id: string, bitmap: Canvas, world?: Bounds) {
    parts.push({id, bitmap, world});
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
    const tint = ['', '#e88c071b', '', '#022e301c', '', '#008ca315', '', '#41ed867d'];
    [0, 0, 1, 1, 2, 2, 3, 0].forEach((tile, i) => add('tile' + i, canvas(184, 184, c => {
        c.drawImage(art.market[tile], 0, 0, 184, 184);
        if (tint[i]) {
            c.globalCompositeOperation = 'source-atop';
            c.fillStyle = tint[i];
            c.fillRect(0, 0, 184, 184);
        }
    })));
    add('counter', canvas(750, 1160, c => surface(c, 'counter', 0, 190, 750, 970, 0)));
    add('round', canvas(128, 128, c => { c.scale(2, 2); roundLedger(c, 0, 0, 64, 64); }));
    for (const k of ['shadow', 'shade', 'sun'] as const)
        add(k, canvas(128, 128, c => surface(c, k, 0, 0, 128, 128, k === 'sun' ? 16 : 0)));
}

function effects() {
    for (const [id, stops] of Object.entries({
        contact: ['#5521089e', '#31110852', '#31110800'],
        steam: ['#fffef3', '#fff8dfa3', '#fff9ea00'],
        glow: ['#fffacfaa', '#fff16b66', '#ffce2400'],
    })) add(id, canvas(128, 128, c => {
        const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
        stops.forEach((s, i) => g.addColorStop(i / 2, s));
        c.fillStyle = g;
        c.fillRect(0, 0, 128, 128);
    }));
    art.ranks.slice(0, 8).forEach((img, i) => cut('rank' + i, img, i === 7 ? 112 : 300));
    art.fixtures.slice(0, 3).forEach((img, i) => cut('fixture' + i, img, 306));
    cut('barrier', art.kit[4], 250);
}

// A projected track is reused in every row. Scenery, tracks and sockets are
// separate sprites. Machines, cargo, installation masks and lighting stay live.
async function factory() {
    for (const side of [-1, 1]) {
        const y = side * 825;
        const img = canvas(1840, 1652, c => {
            c.translate(920, 826 - y);
            courtyard(brush(c), art);
        });
        const name = side < 0 ? 'north' : 'south';
        await sharp(img.toBuffer('image/png')).jpeg({quality: 92, chromaSubsampling: '4:4:4'}).toFile(workshopDir + '/' + name + '.jpg');
        index[name] = { page: name, rect: [0, 0, 1840, 1652], world: [0, y, 1840, 1652] };
    }
    const layer = (name: string, x: number, y: number, w: number, h: number, density: number,
        draw: (p: Brush) => void, v = 0) => {
        const [ox, oy] = projected(0, v);
        const img = canvas(Math.round(w * density), Math.round(h * density), c => {
            c.scale(density, density);
            c.translate(w / 2 - x - ox, h / 2 - y - oy);
            draw(brush(c));
        });
        add(name, img, [x, y, w, h]);
    };
    layer('spine', 0, 16, 554, 1380, 1.45, b => { plumbing(b, art); spine(b, art); });
    for (const i of [0, 1] as const) {
        const side = i ? 1 : -1;
        for (const active of [true, false]) {
            layer((active ? 'belt' : 'route') + i, side * 233, side * 48, 594, 406, 2,
                b => loop(b, art, i, active), ROW);
            layer((active ? 'base' : 'pad') + i, side * 182, side * 46, 354, 390, 1.5, b => {
                b.floor(-4, () => {
                    b.c.scale(side, 1);
                    b.c.drawImage(art.hardware[3], 68, ROW - HALF - 14, MAKE - 68, 28);
                });
                sockets(b, art, i, active);
            }, ROW);
        }
    }
    for (const i of [2, 3, 4, 5] as const) {
        const side = i % 2 ? 1 : -1;
        layer('plan' + i, i === 5 ? 230 : 280 * side, 65 * side + (i === 5 ? 25 : 0), 476, 394, 1.5,
            b => survey(b, art, i), i >= 4 ? -ROW : 0);
    }
}

// Two pixels of empty gutter prevent linear filtering across neighbouring frames.
async function pack(prefix: 'shop' | 'works') {
    const dir = prefix === 'shop' ? boardDir : workshopDir;
    const end = 2048, pad = 3;
    let n = 0;
    parts.sort((a,b) => b.bitmap.height - a.bitmap.height);
    while (parts.length) {
        const page = prefix + n++;
        let x = pad, y = pad, right = 0, bottom = 0;
        const out = createCanvas(end, end);
        const c = out.getContext('2d');
        while (parts.length) {
            const {id, bitmap, world} = parts[0];
            if (x + bitmap.width + pad > end) { x = pad; y = bottom + pad; }
            if (y + bitmap.height + pad > end) break;
            parts.shift();
            if (index[id]) throw Error('Duplicate frame ' + id);
            index[id] = { page, rect: [x, y, bitmap.width, bitmap.height], world };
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
}

// The existing harvest sheet is also the source for the four non-food rows.
// Quantize each flavour separately so repeat imports never recolour those rows.
async function bakeGoods() {
    const flavours = ['butter-popcorn', 'caramel-popcorn', 'strawberry-popcorn-balls',
        'nut-popcorn-bars', 'waffle-popcorn-cones', 'chocolate-popcorn-squares'];
    const [cols, rows] = atlas.harvest, size = 160, width = cols * size, height = rows * size;
    const path = boardDir + '/harvest.png';
    const output = Buffer.alloc(width * height * 4);
    const top = 6 * size;
    const extras = await sharp(path).extract({ left: 0, top, width, height: 4 * size })
        .ensureAlpha().raw().toBuffer();
    extras.copy(output, top * width * 4);

    if (flavours.length !== productNames.length) throw Error('Missing product art');
    for (const [p, name] of flavours.entries()) {
        const source = sharp('preview/art/' + name + '-12-levels-v4.png');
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
    writeFileSync(path, result);
    console.log('harvest', width, height, result.length);
}

async function bakeBadges() {
    const [cols, rows] = atlas.badges;
    const source = sharp('preview/art/product-level-badges-160.png');
    const meta = await source.metadata();
    if (!meta.hasAlpha || meta.width !== cols * 160 || meta.height !== rows * 160)
        throw Error('Expected one row of level badges per product');
    // The shorter filter keeps two fully transparent pixels around each 96px cell.
    const { width, height, size } = await source.resize(cols * 96, rows * 96, { kernel: 'lanczos2' })
        .png(pngOptions).toFile(boardDir + '/badges.png');
    console.log('badges', width, height, size);
}

async function bakeStock() {
    // Both masters are 12× the board size. Keep the same 4× scale for the plate and its type.
    for (const [sheet, part, w, h] of [
        ['stockPlate', 'plate', 74, 27],
        ['stockDigits', 'digits', 14, 18],
    ] as const) {
        const [cols, rows] = atlas[sheet];
        const source = sharp('preview/art/dispenser-stock-' + part + '.png');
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
    await bakeBadges();
    if (process.argv.includes('--badges')) return;
    await bakeGoods();
    if (process.argv.includes('--goods')) return;
    await bakeStock();
    mkdirSync(workshopDir, {recursive:true});
    await decode();
    await sharp('preview/art/customers.png').png(pngOptions).toFile(boardDir + '/customers.png');
    await sharp('preview/art/dispensers.png').resize(768, 512).png(pngOptions).toFile(boardDir + '/dispensers.png');
    shop();
    const background = await loadImage(await sharp(boardDir + '/shop.jpg')
        .resize(153, 102).blur(2.6).modulate({brightness: .49, saturation: .78}).png().toBuffer());
    add('backdrop', canvas(153, 102, c => c.drawImage(background, 0, 0)));
    await pack('shop');
    effects();
    await factory();
    await pack('works');
    writeFileSync(boardDir + '/atlas.json', JSON.stringify(index));
}
main().catch(err => { console.error(err); process.exitCode = 1; });
