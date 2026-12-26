// The simulation (including offline workers) starts before the farm bundle is loaded.
// Compile the coordinates into the script and leave only textures in the bundle.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const art = path.join(__dirname, '../../../art');
const master = path.join(art, 'farm/map');
const out = path.join(__dirname, '../../../assets/farm');
const extra = path.join(__dirname, '../../../assets/farm-extra');
const scripts = path.join(__dirname, '../../../assets/scripts/farm');
const map = require(master + '/ring-map.json');
const atlas = require(path.join(master, map.atlas));

function save(file, data) {
    if (!fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(data))) fs.writeFileSync(file, data);
}

// Keep coordinate pairs and individual sprite records together in the generated file.
function format(value, indent = '') {
    const compact = JSON.stringify(value);
    if (compact.length < 126) return compact;
    const next = indent + '    ';
    const list = Array.isArray(value);
    const items = Object.entries(value).map(([k,v]) => next + (list ? '' : k + ': ') + format(v,next));
    return (list ? '[\n' : '{\n') + items.join(',\n') + '\n' + indent + (list ? ']' : '}');
}

const pngOptions = { palette: true, colours: 256, compressionLevel: 9, effort: 8, dither: .15 };

// Move the berry and rice badges into the base sheet so a saved backpack,
// unlock pad or truck can render before the other fields have loaded.
const badges = {
    'crops/rice-stalks': { left: 214, top: 450, x: 384, y: 192 },
    'crops/field-harvest': { left: 850, top: 954, x: 576, y: 384 },
};
const sheetSource = sheet => sharp(path.join(art, 'farm', sheet + '.webp'));

async function bakeSheets(dir, sheets) {
    for (const sheet of sheets) {
        const source = sheetSource(sheet);
        // Cash is shared with the other pages in resources/icons.
        const mask = sheet === 'ui/farm-controls' ? { left: 204, top: 204 } : badges[sheet];
        if (mask) {
            source.composite([{ input: { create: { width: 192, height: 192, channels: 4,
                background: '#ffffffff' } }, left: mask.left, top: mask.top, blend: 'dest-out' }]);
        }
        save(path.join(dir, path.basename(sheet) + '.png'), await source.png(pngOptions).toBuffer());
    }
}

async function bakeIngredients() {
    const { data, info: { width, height } } = await sharp(path.join(art, 'farm/ui/ingredients.png'))
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (const [sheet, { left, top, x, y }] of Object.entries(badges)) {
        const badge = await sheetSource(sheet).extract({ left, top, width: 192, height: 192 })
            .ensureAlpha().raw().toBuffer();
        for (let row = 0; row < 192; row++) {
            const start = row * 192 * 4;
            badge.copy(data, ((row + y) * width + x) * 4, start, start + 192 * 4);
        }
    }
    const png = await sharp(data, { raw: { width, height, channels: 4 } }).png(pngOptions).toBuffer();
    save(path.join(out, 'ingredients.png'), png);
}

// Source rectangles stay in the original atlas. Repack the six live frames
// with four pixels of clearance on each side, without blending transparent edges.
async function bakeGarden() {
    delete atlas.rgBasket; // The controls sheet contains the new backpack.
    const positions = {
        rgTree: [4,4], rgRail: [236,4], rgFlowers: [404,4],
        rgWhiteRail: [404,138], rgBush: [572,4], rgStone: [236,102],
    };
    const { data, info } = await sharp(path.join(master, 'ring-garden.png'))
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const raw = { width: 736, height: 244, channels: 4 };
    const pixels = Buffer.alloc(raw.width * raw.height * 4, data.subarray(0, 4));
    for (const [id, frame] of Object.entries(atlas)) {
        if (frame.page !== 'ring-garden') continue;
        const [sx, sy, w, h] = frame.rect, [x, y] = positions[id];
        for (let row = 0; row < h; row++) {
            const start = ((sy + row) * info.width + sx) * 4;
            data.copy(pixels, ((y + row) * raw.width + x) * 4, start, start + w * 4);
        }
        frame.rect = [x, y, w, h];
    }
    const png = await sharp(pixels, { raw })
        .png({ palette: true, colours: 256, quality: 100, compressionLevel: 9, effort: 8, dither: 0 }).toBuffer();
    save(path.join(out, 'ring-garden.png'), png);
}

// Repack only the working windmill, upgrade house and fence.
async function bakeScenery() {
    const houses = await loadImage(path.join(master, 'ring-houses.png'));
    const sheet = createCanvas(936, 430), pen = sheet.getContext('2d');
    function add(id, image, sx, sy, w, h, x, y) {
        pen.drawImage(image, sx, sy, w, h, x, y, w, h);
        atlas[id] = {page: 'ring-houses', rect: [x,y,w,h]};
    }
    add('rgBarn', houses, 4, 4, 308, 242, 4, 4);
    add('rgWindmill', houses, 320, 320, 293, 308, 320, 4);
    add('rgRotor', houses, 952, 320, 308, 308, 621, 4);
    add('rgBrokenRail', houses, 952, 952, 308, 92, 4, 319);
    map.pivots.rgBrokenRail = [.5, .982906];
    const png = await sharp(sheet.toBuffer('image/png'))
        .png(pngOptions).toBuffer();
    save(path.join(out, 'ring-houses.png'), png);
}

async function bake() {
    fs.mkdirSync(out, { recursive: true });
    fs.mkdirSync(extra, { recursive: true });
    fs.mkdirSync(scripts, { recursive: true });
    await bakeIngredients();
    await bakeSheets(out, [
        'crops/corn-stalks', 'crops/planting-rows',
        'map/corn-land', 'map/duck-pond', 'map/fallow', 'map/harvest-decor', 'map/harvest-plaza', 'map/valley-edge',
        'ui/farm-hud', 'ui/farm-controls', 'ui/bear-crew', 'ui/raccoon', 'ui/production-line', 'ui/farm-truck', 'ui/upgrade-panel',
    ]);
    await bakeSheets(extra, [
        'crops/field-harvest', 'crops/grove-dairy', 'crops/rice-stalks', 'map/district-land', 'map/rice-land',
    ]);
    await bakeScenery();
    const original = await loadImage(path.join(art, 'shared/farm.png'));
    const canvas = createCanvas(640, 166), c = canvas.getContext('2d');
    let x = 3, y = 3, bottom = 0;
    function add(id,w,h,draw) {
        if (x + w + 3 > canvas.width) { x = 3; y = bottom + 6; }
        bottom = Math.max(bottom,y+h);
        if (bottom + 3 > canvas.height || atlas[id]) throw Error('Farm atlas overflow or duplicate: ' + id);
        atlas[id] = {page:'farm',rect:[x,y,w,h]};
        c.save();
        c.translate(x,y);
        draw();
        c.restore();
        x += w + 6;
    }
    function grid(first,n,sx,sy,cols,size) {
        for (let i=0; i<n; ++i) {
            const u=sx+i%cols*size, v=sy+Math.floor(i/cols)*size;
            add('farm'+(first+i),size,size,()=>c.drawImage(original,u,v,size,size,0,0,size,size));
        }
    }
    // The characters and controls have dedicated sheets. Keep just the shared effects.
    grid(32,1,0,1120,1,160);
    grid(37,1,800,1120,1,160);
    grid(44,1,420,700,1,140);
    grid(49,1,840,700,1,140);

    // The simulation batches four plants into a logical row. Only the current
    // crop sheets contain pixels. Keep the drawing dimensions independent.
    const cropSizes = { ...map.cropSizes };
    for (const [source, { plot, crop }] of map.fields.entries()) {
        if (plot.dx > 100) continue;
        for (const phase of ['ripe', 'cut']) {
            const [width, height] = cropSizes[crop[phase]];
            const w = phase === 'ripe' ? crop.width : crop.cutWidth;
            cropSizes['row' + source + phase] = [3 * plot.dx + w, Math.round(w * height / width)];
        }
    }
    const png=await sharp(canvas.toBuffer('image/png'))
        .extract({left:0,top:0,width:canvas.width,height:bottom+3})
        .png({palette:true,colours:256,compressionLevel:9,dither:.55}).toBuffer();
    save(out + '/farm.png',png);
    for (const name of map.pages) {
        if (name === 'ring-garden.png') await bakeGarden();
        else if (name === 'ring-land.png') {
            const grass = await sharp(path.join(master, name)).jpeg({ quality: 94, mozjpeg: true }).toBuffer();
            save(path.join(out, 'ring-land.jpg'), grass);
        } else save(path.join(out, name), fs.readFileSync(path.join(master, name)));
    }
    const {fields,pivots} = map;
    const lines = [
        '// Generated by npm run art:farm from art/farm/map.',
        "import type { SkinAtlas } from '../Decor';",
        'export const farmArt: SkinAtlas = '+format(atlas)+';',
        'export const cropSizes: Record<string, [number, number]> = '+format(cropSizes)+';',
        'export const pivots: Record<string, number[]> = '+format(pivots)+';',
        'export const terrain = '+format({fields})+';',
        ''
    ];
    save(path.join(scripts, 'FarmData.ts'),lines.join('\n'));
    console.log('Farm:',Object.keys(atlas).length,'terrain and effect frames,',fields.length,'source plots');
}

bake().catch(e=>{ console.error(e); process.exitCode=1; });
