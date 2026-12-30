const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '../..');
const source = path.join(root, 'Blender/FarmRenders');
const assets = path.join(root, 'cocos/assets');
const check = process.argv.includes('--check');
const files = new Map();
const frames = new Map();
const palette = { palette: true, colours: 256, dither: .28, effort: 7, compressionLevel: 9 };

// Blender scene coordinates, measured from the top left of the uncropped sprites.
const mapBounds = { left: -158, top: -620, width: 2806, height: 3250, startFocusY: 820.15625 };
const mapPixels = { width: 2160, height: 2496 };
const mapTiles = [];
const boot = { y: 184, cell: 192 };
const workerBoot = { y: 149, cell: 160 };
// Anchor at the planting grid centre. The front rail is split around north
// gates, while south gates (including the offset nut grove) are on the back.
const plots = {
    corn:  { width:398, height:401, x:199, y:208, glint:[243,115], rails:[[10,336,126,60],[262,336,126,60]] },
    milk:  { width:520, height:414, x:263, y:212, glint:[373,107], rails:[[12,348,188,60],[326,348,188,60]] },
    cane:  { width:324, height:291, x:164, y:151, glint:[239,50],  rails:[[6,226,96,60],[226,226,92,60]] },
    berry: { width:458, height:373, x:230, y:192, glint:[330,89],  rails:[[6,308,162,60],[292,308,156,60]] },
    rice:  { width:396, height:409, x:198, y:208, glint:[141,111], rails:[[12,348,374,56]] },
    nut:   { width:565, height:471, x:283, y:239, glint:[192,140], rails:[[12,410,544,56]] },
    wheat: { width:313, height:325, x:158, y:166, glint:[115,70],  rails:[[9,264,298,56]] },
    cocoa: { width:619, height:488, x:309, y:247, glint:[206,149], rails:[[6,426,600,56]] },
};
// Each Blender machine has its own feed aperture, foreground mask and discharge slot.
const millSize = 300;
const machines = {
    corn:  { rim:[70,94,160,66],   inlet:[150,92],  outlet:[150,228], span:108 },
    milk:  { rim:[84,78,98,108],   inlet:[133,78],  outlet:[133,216], span:66 },
    cane:  { rim:[54,93,194,104],  inlet:[133,94],  outlet:[132,220], span:90 },
    berry: { rim:[64,114,172,110], inlet:[150,114], outlet:[150,230], span:116 },
    rice:  { rim:[46,50,208,108],  inlet:[150,53],  outlet:[150,178], span:132 },
    nut:   { rim:[75,118,150,102], inlet:[150,116], outlet:[150,202], span:112 },
    wheat: { rim:[60,22,180,136],  inlet:[150,36],  outlet:[135,199], span:62 },
    cocoa: { rim:[108,40,84,100],  inlet:[150,40],  outlet:[150,187], span:50 },
};
const kinds = Object.keys(plots);
const rail = (kind, index) => [kind + (index ? 'RailR' : 'RailL'), kind + '_fence',
    plots[kind].width, plots[kind].height, plots[kind].rails[index]];

// The loose renders are the masters. Build all pages in memory so an incomplete
// export fails before any of the playable assets or their frame table changes.
async function read(folder, name, w, h) {
    const file = path.join(source, folder, 'sprites', name + '.png');
    const image = sharp(file);
    const {width, height, hasAlpha} = await image.metadata();
    if (width !== w || height !== h || (name !== 'map' && !hasAlpha))
        throw Error(name + ' 需要 ' + w + '×' + h + (name === 'map' ? '' : ' 透明 PNG'));
    return image;
}

function frame(id, page, rect) {
    if (frames.has(id)) throw Error('重复帧 ' + id);
    frames.set(id, {page, rect});
}

async function page(bundle, name, image, jpeg) {
    const file = bundle + '/' + name + (jpeg ? '.jpg' : '.png');
    const bytes = await (jpeg ? image.jpeg({...jpeg, chromaSubsampling: '4:4:4'}) : image.png(palette)).toBuffer();
    const {width, height} = await sharp(bytes).metadata();
    if (width > 2048 || height > 2048) throw Error('贴图过大 ' + file);
    files.set(file, bytes);
}

// Resample the entire map first. Both copies of a shared JPEG block must
// start on the same 8-pixel grid and use exactly the same source pixels.
async function mapDetail(map) {
    const {width, height} = mapPixels;
    const pixels = await map.removeAlpha().resize(width, height, {fit:'fill'}).raw().toBuffer();
    const raw = {width, height, channels:3};
    const w = width / 2, h = height / 2, bleed = 8;
    if (w % 8 || h % 8) throw Error('地图分块需要对齐 JPEG 边界');
    for (const [i, corner] of ['nw', 'ne', 'sw', 'se'].entries()) {
        const col = i % 2, row = Math.floor(i / 2);
        const left = col * (w - bleed), top = row * (h - bleed);
        const pageName = 'farm-land-' + corner, id = 'rgLand' + corner.toUpperCase();
        const tile = sharp(pixels, {raw}).extract({left, top, width:w + bleed, height:h + bleed});
        // Optimise the scan order only. Trellis quantisation can encode two
        // copies of the same block differently depending on the rest of a tile.
        await page('farm-scene', pageName, tile, {quality:88, optimiseScans:true});
        // Draw four texels past each join, leaving the other four for filtering.
        // The opaque overlap covers fractional-pixel gaps between sprite quads.
        const dx = col * bleed / 2, dy = row * bleed / 2;
        frame(id, pageName, [dx, dy, w + bleed / 2, h + bleed / 2]);
        mapTiles.push({id, left:left + dx, top:top + dy});
    }
}

async function landscape() {
    const map = await read('01_map', 'map', mapBounds.width, mapBounds.height);
    if (!(await map.stats()).isOpaque) throw Error('地图存在透明区域');
    await mapDetail(map.clone());
    await page('farm', 'ring-land', map.removeAlpha().resize(884, 1024, {fit:'fill'}), {quality:84, mozjpeg:true});
    frame('rgLandPreview', 'ring-land', [0, 0, 884, 1024]);

    // The institute render also contains a long shadow and traces of the path.
    // Isolate the building so the path stays on the ground when the roof fades.
    const house = await read('01_map', 'institute', 536, 568);
    const width = 256, height = 328;
    const data = await house.extract({left:18, top:8, width, height}).ensureAlpha().raw().toBuffer();
    for (let i = 3; i < data.length; i += 4) {
        data[i] = Math.min(255, Math.max(0, (data[i] - 176) * 4));
    }
    await page('farm', 'research-institute', sharp(data, {raw:{width, height, channels:4}}));
    frame('researchInstitute', 'research-institute', [0, 0, width, height]);
}

// Rows have four transparent pixels on every side. Corn strips keep the four
// stalks contiguous, so a distant row and a single swaying stalk sample identically.
async function sheet(bundle, name, rows, group = '03_corn', scale = 1) {
    let top = 4, width = 0;
    const layers = [];
    for (const row of rows) {
        let left = 4, rowHeight = 0;
        for (const [id, sprite, w, h, crop, folder = group, foot] of row) {
            const image = await read(folder, sprite, w, h);
            let [x, y, cw, ch] = crop ?? [0, 0, w, h];
            if (foot) {
                // A common zoom about the boot anchor avoids jitter between poses.
                const width = 2 * Math.round(.575 * w), height = Math.round(1.15 * h);
                image.resize(width, height, {fit:'fill'});
                x = (width - w) / 2;
                y = Math.round(foot * height / h) - foot;
            }
            image.extract({left:x, top:y, width:cw, height:ch});
            if (scale !== 1) {
                cw = Math.round(cw * scale);
                ch = Math.round(ch * scale);
                image.resize(cw, ch, {fit:'fill'});
            }
            const input = await image.png().toBuffer();
            if (!(await sharp(input).extractChannel('alpha').raw().toBuffer()).some(Boolean)) throw Error('空白帧 ' + sprite);
            layers.push({left, top, input});
            frame(id, name, [left, top, cw, ch]);
            left += cw + 8;
            rowHeight = Math.max(rowHeight, ch);
        }
        width = Math.max(width, left - 4);
        top += rowHeight + 8;
    }
    const create = {width, height:top - 4, channels:4, background:'#00000000'};
    await page(bundle, name, sharp({create}).composite(layers));
}

async function actors() {
    const poses = (prefix, first, w, h) => Array.from({length:4}, (_, i) => {
        const id = prefix + (first + i);
        return [id, id, w, h, null, '02_hero', h === boot.cell ? boot.y : 146];
    });
    await sheet('farm', 'raccoon', [
        ...[16,20,24,58,62].map(i => poses('farm', i, boot.cell, boot.cell)),
        poses('greet', 0, boot.cell, boot.cell),
    ]);
    await sheet('farm-extra', 'picking', ['pail','berryPick','reach'].map(id => poses(id, 0, 176, 160)));
}

async function corn() {
    const {width, height} = plots.corn;
    const size = millSize;
    await sheet('farm', 'corn-land', [
        [['cornLocked', 'corn_locked', width, height], ['cornBed', 'corn_ground', width, height]],
        [['cornSite', 'corn_site', size, size], ['cropMill0', 'corn_machine', size, size],
            ['produceStand', 'stand', 180, 182, [6, 28, 168, 120]]],
        [['hopperRim0', 'corn_lip', size, size, machines.corn.rim],
            rail('corn', 0), rail('corn', 1),
            ['linenBag', 'sack', 96, 112], ['cornRaw', 'corn_raw', 96, 96],
            ['rgBasket', 'basket', 108, 108, null, '02_hero']],
        // Cargo, the pack and the dock may show any product before the fields load.
        [['farm48', 'sickle', 108, 108, null, '02_hero'],
            ...kinds.slice(1).map(k => [k + 'Raw', k + '_raw', 96, 96, null, '04_production'])],
    ]);
    const variants = [0, 1, 2];
    await sheet('farm-work', 'corn-stalks', [
        ...variants.map(i => [['row0ripe' + i, 'corn_ripe' + i, 400, 154]]),
        ...variants.map(i => [['row0cut' + i, 'corn_cut' + i, 400, 42]]),
        variants.map(i => ['cornSprout' + i, 'corn_sprout' + i, 100, 84]),
    ]);
}

// Shelf packing keeps the four-plant strips intact and pads each cell. Equal
// heights retain their input order so subsequent imports are byte-stable.
function pack(items, width) {
    const dims = item => (item[4] || item).slice(2,4);
    const rows = [];
    for (const item of items.sort((a,b) => dims(b)[1] - dims(a)[1])) {
        const w = dims(item)[0] + 8;
        let row = rows.find(r => r.free >= w);
        if (!row) {
            row = {free:width, entries:[]};
            rows.push(row);
        }
        row.free -= w;
        row.entries.push(item);
    }
    return rows.map(r => r.entries);
}

async function production() {
    const group = '04_production';
    const others = kinds.slice(1);
    const fieldRows = [['cocoa','nut'],['milk','rice','berry'],['cane','wheat']];
    const beds = (suffix, state) => fieldRows.map(row => row.map(kind =>
        [kind + suffix, kind + '_' + state, plots[kind].width, plots[kind].height]));
    await sheet('farm-scene', 'fallow', beds('Locked','locked'), group);
    await sheet('farm', 'scene-preview', beds('LockedPreview','locked'), group, .5);
    const rails = others.flatMap(k => plots[k].rails.map((_, i) => rail(k, i)));
    await sheet('farm-extra', 'district-land', [...beds('Bed','ground'), ...pack(rails, 1398)], group);

    const mill = others.flatMap((k, i) => [
        ['cropMill' + (i+1), k + '_machine', millSize, millSize],
        [k + 'Site', k + '_site', millSize, millSize],
        ['hopperRim' + (i+1), k + '_lip', millSize, millSize, machines[k].rim],
    ]);
    // The next construction site cannot appear until corn opens. Use the work
    // bundle for small icons and for distant machines while the fields load.
    await sheet('farm-extra', 'production-line', pack(mill, 1540), group);
    const thumbnails = mill.map(([id, ...sprite]) => [id + 'Preview', ...sprite]);
    await sheet('farm-work', 'mill-preview', pack(thumbnails, 7 * (millSize + 8)), group, .46);

    const crops = [];
    for (const [k, prefix, w, ripe, cut, sw, sh] of [
        ['cane','row2',496,148,48,100,100], ['berry','row3',536,140,134,134,108],
        ['rice','rice',400,110,34,100,84], ['wheat','row5',432,124,42,100,90],
    ]) {
        for (let i = 0; i < 3; ++i) {
            crops.push([prefix + (k === 'rice' ? 'Ripe' : 'ripe') + i, k + '_ripe' + i, w, ripe],
                [prefix + (k === 'rice' ? 'Cut' : 'cut') + i, k + '_cut' + i, w, cut]);
            if (k !== 'rice' || i < 2) crops.push([k + 'Sprout' + i, k + '_sprout' + i, sw, sh]);
        }
    }
    for (const [k, id, fruit] of [['nut','rgHazel','hazelCluster'], ['cocoa','rgCocoa','cacaoPod']]) {
        for (let i = 0; i < 3; ++i) {
            crops.push([id + i, k + '_full' + i, 200, 220], [id + 'Bare' + i, k + '_bare' + i, 200, 220]);
        }
        crops.push([fruit, k + '_fruit', 94, 94]);
    }
    for (const [id, w, h] of [['rgCow',160,123],['cowBody',160,123],['cowKneel',126,94],
        ['cowSit',140,97],['cowNap',138,79],['cowNibble',138,81],
        ...['cowHead','cowSleep','cowGraze','cowSmile'].map(id => [id,94,79])])
        crops.push([id,id,w,h]);
    await sheet('farm-extra', 'field-harvest', pack(crops, 1560), group);
}

async function life() {
    const group = '05_life';
    const sequence = (id, sprite, n, w, h) => Array.from({length:n}, (_, i) => [id + i, sprite + i, w, h]);
    const crew = sequence('farmWorker', 'crew', 28, workerBoot.cell, workerBoot.cell);
    await sheet('farm-work', 'bear-crew', pack(crew, 672), group);
    await sheet('farm', 'stead', pack([
        ['staffKiosk','office',280,272], ...sequence('clerk','clerk',6,118,126),
        ['millPond','pond',442,332], ...sequence('swim','swim',4,84,78),
        ['truckBody','truck',576,228], ['truckRail','truckRail',288,26],
        ['truckWheel','wheel',100,100], ...sequence('driver','driver',4,82,90),
    ], 920), group);
}

function exportTable(name, values) {
    return ['export const ' + name + ' = {', ...Object.entries(values).map(([kind, value]) =>
        '    ' + kind + ': ' + JSON.stringify(value) + ','), '} as const;'];
}

async function run() {
    await landscape();
    await actors();
    await corn();
    await production();
    await life();
    const lines = [
        '// Generated by npm run farm:art from Blender/FarmRenders.',
        "import type { SkinAtlas } from '../Decor';",
        '',
        ...Object.entries({mapBounds, mapPixels, boot, workerBoot}).map(([name, values]) =>
            'export const ' + name + ' = { ' + Object.entries(values).map(([k,v]) => k + ': ' + v).join(', ') + ' };'),
        'export const mapTiles = [',
        ...mapTiles.map(({id,left,top}) => "    { id: '" + id + "', left: " + left + ", top: " + top + " },"),
        '] as const;',
        'export const millSize = ' + millSize + ';',
        ...exportTable('plotFrames', plots),
        ...exportTable('machineFrames', machines),
        'export const renderArt: SkinAtlas = {',
        ...Array.from(frames, ([id, {page, rect}]) =>
            "    " + id + ": { page: '" + page + "', rect: [" + rect.join(', ') + "] },"),
        '};', '',
    ];
    files.set('scripts/farm/FarmRenders.ts', Buffer.from(lines.join('\n')));
    let changed = 0;
    for (const [file, bytes] of files) {
        const target = path.join(assets, file);
        if (fs.existsSync(target) && fs.readFileSync(target).equals(bytes)) continue;
        if (check) throw Error(file + ' 与原始素材不一致，请运行 npm run farm:art');
        fs.writeFileSync(target, bytes);
        changed++;
    }
    console.log('农庄预渲染', frames.size, '帧，', files.size - 1, '张贴图，更新', changed, '个文件');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
