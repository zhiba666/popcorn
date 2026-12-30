const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '../..');
const masters = path.join(root, 'Blender/FactoryRenders');
const assets = path.join(root, 'cocos/assets');
const { sprites, stages, pixelsPerMeter } = require(path.join(masters, 'atlas.json'));
const check = process.argv.includes('--check');
const base = 'workshop', extra = 'workshop-extra', late = 'workshop-late';
const floors = stages.map((_, i) => 'workshop-' + i);
const bundles = [base, extra, late, ...floors];
const files = new Map(), pages = new Map(), used = new Set();
// The hand-authored HUD must survive a clean rebuild of all generated atlases.
const hud = require('./hud.json');
const atlas = Object.fromEntries(bundles.map(name => [name, name === base ? {...hud} : {}]));
const round = x => Math.round(x * 100) / 100;
const point = xy => xy.map(round);
const worldScale = sprite => pixelsPerMeter / sprite.pixelsPerMeter;
const cellName = (id, frame) => frame === undefined ? id : id + '_' + frame;

function frame(bundle, page, id, rect, world) {
    const name = 'works/' + id;
    if (bundles.some(b=>atlas[b][name])) throw Error('重复帧 ' + name);
    atlas[bundle][name] = { page, rect, world: world.map(round) };
}

async function read(name) {
    const sprite = sprites[name];
    const image = sharp(path.join(masters, sprite.file));
    const { width, height, hasAlpha } = await image.metadata();
    const { size: [w, h], columns = 1, frames = 1, sourceFrames, positions } = sprite;
    if (w * columns !== width || h * Math.ceil(frames / columns) !== height ||
        (frames > 1 && sourceFrames.length !== frames) || (positions && positions.length !== frames) ||
        (!hasAlpha && !name.startsWith('exterior_'))) throw Error('预渲染尺寸或帧数异常 ' + name);
    used.add(name);
    return image;
}

// Exterior and walls are fixed to the same camera. Composite at the exterior's
// pixel grid. The front rail must stay separate to occlude the delivery carts.
async function hall(stage, index) {
    const outer = sprites[stage.exterior], inner = sprites[stage.hall];
    const k = worldScale(outer), ratio = worldScale(inner) / k;
    const [w, h] = inner.size.map(n => Math.round(n * ratio));
    const [left, top] = inner.at.map((v,i) =>
        Math.round((v - outer.at[i]) / k + outer.pivot[i] - inner.pivot[i] * ratio));
    const input = await (await read(stage.hall)).resize(w, h, {fit:'fill'}).png().toBuffer();
    const joined = await (await read(stage.exterior)).composite([{ input, left, top }]).raw().toBuffer({resolveWithObject:true});
    const page = 'ground' + index, bundle = floors[index];
    const {data,info:raw} = await sharp(joined.data, {raw:{width:outer.size[0],height:outer.size[1],channels:joined.info.channels}})
        .resize(index?1600:1920).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const depth=40, bytes=raw.width*3;
    const grass=await sharp(files.get(base+'/lawn.jpg')).resize(raw.width,Math.round(raw.height*.8),{fit:'fill'})
        .raw().toBuffer();
    for (let y=0;y<depth;++y) {
        const t=(1+Math.cos(Math.PI*y/depth))*.5;
        for (let x=0;x<bytes;++x) {
            const top=y*bytes+x, bottom=(raw.height-1-y)*bytes+x;
            data[top]=Math.round(data[top]*(1-t)+grass[grass.length-(y+1)*bytes+x]*t);
            data[bottom]=Math.round(data[bottom]*(1-t)+grass[top]*t);
        }
    }
    if (raw.channels!==3) throw Error('外景色彩通道异常 '+page);
    const image = await sharp(data,{raw:{width:raw.width,height:raw.height,channels:3}}).jpeg({quality:84, mozjpeg:true}).toBuffer({resolveWithObject:true});
    files.set(bundle + '/' + page + '.jpg', image.data);
    frame(bundle, page, page, [0,0,image.info.width,image.info.height],
        [...outer.at.map((v,i) => v - outer.pivot[i] * k), ...outer.size.map(v => v * k)]);
}

// Trim transparent margins independently but preserve the common origin and
// full precision of each frame's rect in projected world space.
function trim(data, stride, x, y, w, h) {
    let l=w, t=h, r=-1, b=-1;
    for (let v=0; v<h; ++v) {
        let offset = ((y+v)*stride+x)*4+3;
        for (let u=0; u<w; ++u, offset+=4) if (data[offset] > 3) {
            l=Math.min(l,u); t=Math.min(t,v); r=Math.max(r,u); b=Math.max(b,v);
        }
    }
    if (l>r || t>b) throw Error('预渲染中存在空帧');
    l=Math.max(0,l-2); t=Math.max(0,t-2);
    return [l,t,Math.min(w,r+3)-l,Math.min(h,b+3)-t];
}

async function add(bundle, page, name, id, scale, count = sprites[name].frames || 1) {
    const s = sprites[name], k = worldScale(s);
    const { size:[w,h], pivot, columns = 1, frames = 1 } = s;
    const {data,info} = await (await read(name)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    if (count > frames) throw Error('帧数不足 ' + name);
    if (!pages.has(page)) pages.set(page, {bundle, items:[]});
    const sheet = pages.get(page);
    if (sheet.bundle !== bundle) throw Error('跨分包图集 ' + page);
    for (let i=0; i<count; ++i) {
        const slot=Math.floor(i*frames/count), x=slot%columns*w, y=Math.floor(slot/columns)*h;
        const [l,t,cw,ch] = trim(data, info.width, x, y, w, h);
        const width = Math.round(cw*k*scale), height = Math.round(ch*k*scale);
        const input = await sharp(data, {raw:{width:info.width,height:info.height,channels:4}}).extract({left:x+l, top:y+t, width:cw, height:ch})
            .resize(width, height, {fit:'fill'}).raw().toBuffer();
        const world = [(l-pivot[0])*k, (t-pivot[1])*k, cw*k, ch*k];
        sheet.items.push({ id:cellName(id, count === 1 ? undefined : i), input, world, width, height });
    }
}

// Adjacent animation frames compress best on the same PNG scanlines.
// Leave four pixels between cells and one at the outer texture edge.
function pack(items, maxWidth) {
    const rows = [], cells = [];
    let width=0, height=0;
    for (const item of items) {
        const w=item.width+4, h=item.height+4;
        let row=rows.find(r => r.left+w<=maxWidth);
        if (!row) {
            row={top:height,left:0};
            height+=h;
            rows.push(row);
        }
        cells.push({item, left:row.left+1, top:row.top+1});
        row.left+=w;
        width=Math.max(row.left,width);
    }
    return {cells,width:width-2,height:height-2};
}

async function writeSheet(page, {bundle,items}) {
    let best;
    const min=Math.max(256,...items.map(i=>i.width+4));
    for (const order of [0,1,-1]) {
        items.sort((a,b)=>b.height-a.height || order*(a.width-b.width));
        for (let w=2048; w>=min; --w) {
            const trial=pack(items,w);
            if (trial.height<=2048 && (!best || trial.width*trial.height < best.width*best.height)) best=trial;
        }
    }
    if (!best) throw Error('图集超出 2048 ' + page);
    const {cells,width,height}=best;
    const layers = cells.map(({item:{width, height, world, id, input}, left, top}) => {
        frame(bundle, page, id, [left,top,width,height],world);
        return {input,left,top,raw:{width,height,channels:4}};
    });
    const create={width,height,channels:4,background:'#00000000'};
    const bytes = await sharp({create}).composite(layers)
        .png({palette:true,colours:256,dither:0,effort:7,compressionLevel:9}).toBuffer();
    files.set(bundle+'/'+page+'.png',bytes);
}

async function scene() {
    // The centre of the empty exterior is continuous grass. Use it outside
    // the vertical limits of the camera on tall phones, without mirroring trees.
    const grass=await (await read('exterior_3')).extract({left:570,top:534,width:900,height:434})
        .resize(544).jpeg({quality:83}).toBuffer({resolveWithObject:true});
    files.set(base+'/lawn.jpg',grass.data);
    frame(base,'lawn','lawn',[0,0,grass.info.width,grass.info.height],[0,0,900,434]);
    for (const [index, stage] of stages.entries()) {
        await hall(stage,index);
        const bundle = floors[index], page='tracks'+index;
        await add(bundle,page,stage.front,'front'+index,.39);
        for (const line of Object.values(stage.lines)) await add(bundle,page,line.sprite,line.sprite,.46,3);
        for (const [id,o] of Object.entries(stage.chutes)) {
            if (+id>=2 || used.has(o.sprite)) continue;
            // The last two halls share their inlets, even on a cold start.
            if (index===2) await add(late,'moving2',o.sprite,o.sprite,.62,3);
            else await add(bundle,page,o.sprite,o.sprite,.62,3);
        }
        if (stage.clockHand) await add(bundle,page,stage.clockHand,'clock',.82);
    }
    for (const [id,bundle,page] of [['02',base,'cargo0'],['04',extra,'cargo1'],['08',extra,'cargo1'],['10',late,'moving2']]) {
        const name='chute_'+id;
        await add(bundle,page,name,name,.62,3);
    }
}

async function equipment() {
    for (const [id, machine] of Object.entries(stages[3].machines)) {
        const tier = id in stages[0].machines ? 0 : id in stages[1].machines ? 1 : 2;
        const bundle = [base,extra,late][tier], page = 'moving'+tier;
        await add(bundle,page,machine.sprite,'machine'+id,.87);
        await add(bundle,page,machine.work,'run'+id,.65,12);
        if (machine.goods) await add(bundle,page,machine.goods,'food'+id,1.35);
    }
    await add(base,'storage','raw_store','granary',.85);
    await add(base,'storage','dispatch','shipping',.76);
    await add(floors[0],'tracks0','silo_single','bin0',.59,6);
    await add(extra,'moving1','silo_dual','bin1',.57,6);
    for (const job of ['supply','delivery']) await add(floors[0],'tracks0','crew_0_popcorn_'+job,job+'Start',.52);
    for (const [i,kind] of ['popcorn','rice'].entries()) {
        const bundle=i?extra:base, page='cargo'+i;
        await add(bundle,page,kind+'_tipper','tip'+i,1.1);
        await add(bundle,page,kind+'_cartoner','case'+i,.61,16);
        await add(bundle,page,'carton_'+kind,'carton'+i,.82);
        await add(bundle,page,'tray_'+kind,'tray'+i,1.1);
        for (const job of ['supply','delivery'])
            await add(extra,i?page:'moving1','crew_3_'+kind+'_'+job,job+i,.48);
    }
}

// The drawing code uses the original camera projection. Store the paths as
// polylines and leave the simulation's saved distance units alone.
function simplify(points, tolerance=1.3) {
    const a=points[0], b=points[points.length-1];
    const dx=b[0]-a[0], dy=b[1]-a[1];
    let error=tolerance, split=0;
    for (let i=1; i<points.length-1; ++i) {
        const x=points[i][0]-a[0], y=points[i][1]-a[1];
        const t=Math.max(0,Math.min(1,(dx*x+dy*y)/(dx*dx+dy*dy || 1)));
        const d=Math.hypot(x-dx*t,y-dy*t);
        if (d>error) { error=d; split=i; }
    }
    if (!split) return [point(a),point(b)];
    return [...simplify(points.slice(0,split+1),tolerance).slice(0,-1), ...simplify(points.slice(split),tolerance)];
}

function geometry() {
    const lines = [
        '// Generated by npm run factory:art from Blender/FactoryRenders.',
        "import type { Point } from './WorkshopLayout';",
        '',
        'type Placement = { sprite: string; at: Point };',
        'type Line = Placement & {',
        '    tipper: Point; cartoner: Point; inlet: Point; supply: Point[]; delivery: Point[];',
        '    paths: Record<number, Point[]>;',
        '};',
        'type Hall = {',
        '    exterior: [number,number,number,number]; front: Point; silo: Point; clock?: Point; sites: Record<number, Point>; storeScale: number;',
        '    chutes: Record<number, Placement & { receiver: Point }>; lines: Line[];',
        '};',
        'export const halls: Hall[] = [',
    ];
    const json=JSON.stringify;
    for (const stage of stages) {
        const sites=Object.entries({...stage.machines,...stage.stores}).map(([id,o]) => id+': '+json(point(o.at)));
        const outer=sprites[stage.exterior], k=worldScale(outer);
        const bounds=[...outer.at.map((v,i) => v-outer.pivot[i]*k),...outer.size.map(v => v*k)];
        lines.push('    {', '        exterior: '+json(bounds.map(round))+', front: '+json(point(sprites[stage.front].at))+', silo: '+json(point(stage.silo.at))+
            ', storeScale: '+stage.stores[18].scale+','+(stage.clockHand?' clock: '+json(point(sprites[stage.clockHand].at))+',':''),
            '        sites: { '+sites.join(', ')+' },','        chutes: {');
        for (const [id,chute] of Object.entries(stage.chutes))
            lines.push('            '+id+': '+json({sprite:chute.sprite,at:point(chute.at),receiver:point(chute.receiver)})+',');
        lines.push('        },','        lines: [');
        for (const [key,line] of Object.entries(stage.lines)) {
            const kind=+key===16?'popcorn':'rice';
            lines.push('            {', "                sprite: '"+line.sprite+"', at: "+json(point(line.at))+', inlet: '+json(point(line.packerInlet))+',',
                '                tipper: '+json(point(line.tipper.at))+', cartoner: '+json(point(line.cartoner.at))+',');
            for (const job of ['supply','delivery']) {
                const name=stage.crew.find(n=>n.endsWith(kind+'_'+job));
                const crew=sprites[name];
                if (!crew || crew.positions.length!==crew.frames) throw Error('缺少工人轨迹 '+name);
                used.add(name);
                lines.push('                '+job+': '+json(crew.positions.map(point))+',');
            }
            lines.push('                paths: {');
            for (const {from,points} of line.paths)
                lines.push('                    '+from+': '+json(simplify(points))+',');
            lines.push('                },','            },');
        }
        lines.push('        ],','    },');
    }
    lines.push('];','');
    return lines.join('\n');
}

async function run() {
    const {width, height} = await sharp(path.join(assets, base, 'hud0.png')).metadata();
    const entries = Object.entries(hud);
    if (!entries.length) throw Error('缺少工厂面板图集');
    for (const [name, {page, rect}] of entries) {
        if (/^works\/rice\d/.test(name)) throw Error('米饼等级图应由合成页和工厂共享');
        const [x, y, w, h] = rect;
        if (page !== 'hud0' || !name.startsWith('works/') || rect.length !== 4 ||
            !rect.every(Number.isInteger) || x < 0 || y < 0 || w <= 0 || h <= 0 ||
            x + w > width || y + h > height) throw Error('工厂面板图集坐标异常 ' + name);
    }
    await scene();
    await equipment();
    for (const [page, entries] of pages) await writeSheet(page,entries);
    files.set('scripts/workshop/FactoryRenders.ts', Buffer.from(geometry()));
    for (const bundle of bundles) {
        files.set(bundle+'/atlas.json', Buffer.from(JSON.stringify(atlas[bundle])+'\n'));
        // Reject leftovers, including old floor and equipment copies, before a release build.
        for (const file of fs.readdirSync(path.join(assets,bundle))) {
            const asset=file.replace(/\.meta$/,'');
            if (asset==='hud0.png' && bundle===base) continue;
            if (!files.has(bundle+'/'+asset)) throw Error('分包内有未使用的资源 '+bundle+'/'+file);
        }
    }
    for (const name in sprites) if (!used.has(name)) throw Error('未接入预渲染 '+name);
    let changed=0;
    for (const [name,bytes] of files) {
        const target=path.join(assets,name);
        if (fs.existsSync(target) && fs.readFileSync(target).equals(bytes)) continue;
        if (check) throw Error(name+' 与原始素材不一致，请运行 npm run factory:art');
        fs.writeFileSync(target,bytes);
        changed++;
    }
    console.log('工厂预渲染', bundles.reduce((n,b)=>n+Object.keys(atlas[b]).length,0)-entries.length,
        '帧，更新',changed,'个文件');
}

run().catch(error=>{console.error(error);process.exitCode=1;});
