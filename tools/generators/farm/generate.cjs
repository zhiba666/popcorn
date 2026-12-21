// The simulation (including offline workers) starts before the farm bundle is loaded.
// Compile the coordinates into the script and leave only textures in the bundle.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const strawberry = path.join(__dirname, '../../../art/farm/crops/strawberry.png');
const art = path.join(__dirname, '../../../art');
const master = path.join(art, 'farm/map');
const out = path.join(__dirname, '../../../assets/farm');
const extra = path.join(__dirname, '../../../assets/farm-extra');
const scripts = path.join(__dirname, '../../../assets/scripts/farm');
const map = require(master + '/ring-map.json');
const atlas = require(master + '/ring-atlas.json');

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

async function bakeSheets(dir, sheets) {
    // Keep full-colour PNG masters in art/. FarmFieldArt addresses the original pixel rectangles.
    for (const sheet of sheets) {
        const source = sharp(path.join(art, 'farm', sheet + '.png'));
        if (sheet === 'ui/ingredients') {
            // The HUD shows all seven crops before the berry field is available.
            const berry = await sharp(strawberry)
                .extract({ left: 432, top: 12, width: 192, height: 192 }).png().toBuffer();
            source.composite([{ input: berry, left: 576, top: 384 }]);
        }
        const image = await source
            .png({ palette: true, colours: 256, compressionLevel: 9, effort: 8, dither: .15 })
            .toBuffer();
        save(path.join(dir, path.basename(sheet) + '.png'), image);
    }
}

async function bake() {
    fs.mkdirSync(out, { recursive: true });
    fs.mkdirSync(extra, { recursive: true });
    fs.mkdirSync(scripts, { recursive: true });
    // The ingredient icon is in the base HUD. Only the plant strips go in the extra bundle.
    save(path.join(extra, 'strawberry.png'), await sharp(strawberry)
        .extract({ left: 0, top: 0, width: 420, height: 636 })
        .png({ compressionLevel: 9 }).toBuffer());
    await bakeSheets(out, ['crops/furrows', 'crops/stalks', 'ui/farm-hud', 'ui/ingredients', 'ui/stations', 'ui/workers']);
    await bakeSheets(extra, ['crops/orchard', 'crops/pasture', 'crops/strawberry-soil']);
    const original = await loadImage(path.join(art, 'shared/farm.png'));
    const canvas = createCanvas(1280, 1536), c = canvas.getContext('2d');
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
    // Keep just actors, effects and HUD sprites, with gutters between animation frames.
    grid(16,14,1120,0,2,160);
    // The ring, scythe, straw and leaf now come from stations and ingredients.
    grid(32,1,0,1120,1,160);      // shadow
    grid(34,2,320,1120,2,160);    // joystick
    grid(37,1,800,1120,1,160);    // sparkle
    grid(44,1,420,700,1,140);
    grid(49,1,840,700,1,140);
    grid(58,4,920,280,2,100);
    grid(62,4,540,466,4,94);

    // The simulation batches four plants into a logical row. Only the current
    // crop sheets contain pixels. Keep the drawing dimensions independent.
    const cropSizes = { ...map.cropSizes };
    for (const { area, plot, crop } of map.fields) {
        if (plot.dx > 100) continue;
        for (const phase of ['ripe', 'cut']) {
            const [width, height] = cropSizes[crop[phase]];
            const w = phase === 'ripe' ? crop.width : crop.cutWidth;
            cropSizes['row' + area + phase] = [3 * plot.dx + w, Math.round(w * height / width)];
        }
    }
    const png=await sharp(canvas.toBuffer('image/png'))
        .extract({left:0,top:0,width:canvas.width,height:bottom+3})
        .png({palette:true,colours:256,compressionLevel:9,dither:.55}).toBuffer();
    save(out + '/farm.png',png);
    for (const name of map.pages) {
        if (name === 'ring-land.jpg') {
            // Keep the higher-resolution master outside the mobile package. The
            // background fills the same world rectangle at every zoom level.
            const { data, info } = await sharp(path.join(master, name)).resize(2200)
                .jpeg({quality:82, mozjpeg:true}).toBuffer({resolveWithObject:true});
            atlas.rgLand.rect = [0, 0, info.width, info.height];
            save(path.join(out, name), data);
        } else save(path.join(out, name),fs.readFileSync(path.join(master,name)));
    }
    const {land,navigation,spawn,fields,bridge,approachDecor,borderDecor,pivots} = map;
    const lines = [
        '// Generated by npm run art:farm from art/farm/map.',
        "import type { SkinAtlas } from '../Decor';",
        'export const farmArt: SkinAtlas = '+format(atlas)+';',
        'export const cropSizes: Record<string, [number, number]> = '+format(cropSizes)+';',
        'export const pivots: Record<string, number[]> = '+format(pivots)+';',
        'export const terrain = '+format({land,navigation,spawn,fields,bridge,approachDecor,borderDecor})+';',
        ''
    ];
    save(path.join(scripts, 'FarmData.ts'),lines.join('\n'));
    console.log('Farm:',map.pages.length+1,'terrain and actor pages,',Object.keys(atlas).length,'frames,',fields.length,'plots');
}

bake().catch(e=>{ console.error(e); process.exitCode=1; });
