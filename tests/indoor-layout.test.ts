import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { machineRoute } from '../cocos/assets/scripts/BoardSupply';
import { Factory } from '../cocos/assets/scripts/workshop/Factory';
import { controlsAt, FactoryCamera, screen, stations } from '../cocos/assets/scripts/workshop/FactoryMap';
import { halls } from '../cocos/assets/scripts/workshop/FactoryRenders';
import { cargoPath, lineLayout, sides, stationPoint } from '../cocos/assets/scripts/workshop/WorkshopLayout';
import { decodeMiB, hallBundles } from '../cocos/assets/scripts/ArtBundles';
import { factoryBundleFor, workshopArt } from './cocosDrawing';

const master=JSON.parse(readFileSync('Blender/FactoryRenders/atlas.json','utf8'));

test('every open site, warehouse and belt uses its own Blender coordinates', () => {
    deepStrictEqual(halls.map(h=>Object.keys(h.chutes).length-h.lines.length),[2,6,10,12]);
    for (const [stage,hall] of halls.entries()) {
        const source=master.stages[stage];
        const sites={...source.machines,...source.stores};
        deepStrictEqual(Object.keys(hall.sites),Object.keys(sites));
        for (const [key,at] of Object.entries(hall.sites)) {
            const point=sites[key].at;
            ok(Math.hypot(at[0]-point[0],at[1]-point[1])<.01,'site '+key);
        }
        for (let s=0;s<2;s++) {
            const {ports}=lineLayout(stage,s), line=hall.lines[s];
            const sources=ports.flatMap((d,i)=>d<0?[]:[2+6*s+i]);
            equal(sources.length,sides[stage][s]);
            deepStrictEqual(Object.keys(line?.paths ?? {}).map(Number),sources);
            for(const id of sources) {
                const path=cargoPath(stage,id);
                const [x,y]=path.at(path.merge), [u,v]=hall.chutes[id].receiver;
                ok(Math.hypot(x-u,y-v)<22,'merge '+id);
                const [tx,ty]=path.at(0);
                ok(Math.hypot(tx-line.tipper[0],ty-line.tipper[1])<45,'tip '+id);
            }
        }
    }
});

test('both sides of a live expansion fit in the 96 MiB texture reservation', () => {
    const common=decodeMiB.resources+decodeMiB.production+decodeMiB.workshop;
    const expanded=common+decodeMiB['board-rice']+decodeMiB['workshop-extra'];
    ok(common+decodeMiB['workshop-0']<55);
    for(let i=1;i<=3;i++) {
        const floors=[i-1,i].map(j=>decodeMiB[hallBundles[j]]);
        const late=i>1 ? decodeMiB['workshop-late'] : 0;
        ok(expanded+late+floors[0]+floors[1]<=96);
    }
});

test('all stations and machine touch targets fit above the main game dock, even with a build banner', () => {
    const f = new Factory(), camera = new FactoryCamera();
    for (const [stage, count] of [3, 8, 12, 14].entries()) {
        f.expand(stage);
        for (const id of machineRoute.slice(0, count)) if (!f.state.open[id]) ok(f.build(id));
        for (const bottom of [1211, 1584, 1621]) {
            camera.reset();
            const view = camera.view(bottom, stage);
            const slots = stations(f);
            equal(slots.length, count + (stage ? 4 : 3));
            if (stage === 2) deepStrictEqual(stations(f, 7), slots);
            for (const station of slots) {
                const { x, y, w, bodyTop, bodyBottom } = controlsAt(view, station);
                ok(x > 0 && x < 750 && y > view.top && y < bottom - 134);
                if (station.id >= 18) continue;
                ok(w >= 46 && bodyBottom - bodyTop >= 46);
                ok(x >= w / 2 && x <= 750 - w / 2 && bodyTop > view.top && bodyBottom < bottom - 134);
            }
        }
    }
});

test('zoom anchors a gesture and order focus moves the camera to its machine', () => {
    const camera = new FactoryCamera();
    for (const bottom of [1211, 1621]) {
        const view = camera.view(bottom, 3);
        const point = screen(view, 0, 190);
        camera.zoomAt(bottom, 1.4, point);
        const [x, y] = screen(camera.view(bottom), 0, 190);
        ok(Math.hypot(x - point[0], y - point[1]) < .001);
        camera.focus(bottom, 3, 13);
        const [cx, cy] = screen(camera.view(bottom), ...stationPoint(3,13));
        equal(cx, 375);
        ok(cy > 94 && cy < bottom - 134);
    }
});

test('pinching out from a roof or distant corner restores all bays at the widest scale', () => {
    for (const bottom of [1211, 1474, 1677]) {
        for (let stage = 0; stage < 4; stage++) {
            for (const side of [-1, 1]) {
                const camera = new FactoryCamera();
                const overview = camera.view(bottom, stage);
                const centralX = (375 - overview.dx) / overview.scale;
                const midY = ((bottom - 10) / 2 - overview.dy) / overview.scale;
                camera.zoomAt(bottom, 8, [375, 600]);
                camera.pan(2800 * side, 3100 * side, bottom);
                const close = camera.view(bottom);
                equal(close.scale, 1.6);
                ok(Math.abs(screen(close, centralX, midY)[0] - 375) > 220);
                for (let i = 0; i < 30; ++i) camera.zoomAt(bottom, .93, [375, 610]);
                const wide = camera.view(bottom);
                ok(Math.abs(wide.scale / overview.scale - .97) < 1e-6);
                ok(wide.scale > [.38, .30, .27, .24][stage]);
                const [x, y] = screen(wide, centralX, midY);
                ok(Math.abs(x - 375) < .001 && Math.abs(y - (bottom - 10) / 2) < .001);
                for (const id of [0, 14, 18, 19]) {
                    const [a, b] = screen(wide, ...stationPoint(stage, id));
                    ok(a > 34 && a < 716 && b > wide.top + 60 && b < wide.bottom - 64);
                }
            }
        }
    }
});

test('the exterior and grass cover the viewport at both pan limits, including tall screens', () => {
    for (const stage of [0,1,2,3]) for (const bottom of [1150,1211,1677]) {
        const [left,top,w,h]=workshopArt['works/ground'+stage].world!;
        for (const z of [.01,1,1.15,1.6,2.4,8]) for (const side of [-1,1]) {
            const camera=new FactoryCamera();
            camera.view(bottom,stage);
            camera.zoomAt(bottom,z,[375,580]);
            camera.pan(8000*side,7000*side,bottom);
            const view=camera.view(bottom);
            const [x,y]=screen(view,left,top);
            ok(x<.01 && x+w*view.scale>749.99);
            ok(y-.8*h*view.scale<94 && y+1.8*h*view.scale>bottom);
        }
    }
});

test('workshop textures preserve the Creator atlas names and fit the Douyin image format', async () => {
    const pages = new Set(Object.values(workshopArt).map(entry => entry.page));
    equal(pages.size, 16);
    ok(!pages.has('ring'));
    for (const page of pages) {
        const ext = /^(ground|lawn)/.test(page) ? '.jpg' : '.png';
        const dir = factoryBundleFor(page);
        const name = 'cocos/assets/' + dir + '/' + page + ext;
        const meta = JSON.parse(readFileSync(name + '.meta', 'utf8'));
        ok(meta.files.includes(ext));
        equal(meta.subMetas['6c48a'].displayName,page);
        equal(meta.userData.hasAlpha,ext==='.png');
        const image = await sharp(name).metadata();
        ok(image.width <= 2048 && image.height <= 2048);
        const frames = Object.entries(workshopArt).filter(([, entry]) => entry.page === page);
        for (let i = 0; i < frames.length; i++) {
            const [key, entry] = frames[i];
            const [x, y, w, h] = entry.rect;
            ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= image.width && y + h <= image.height, key);
            for (let j = 0; j < i; j++) {
                const [other, neighbor] = frames[j];
                const [left, top, width, height] = neighbor.rect;
                ok(x + w + 4 <= left || left + width + 4 <= x || y + h + 4 <= top || top + height + 4 <= y,
                    `${key} and ${other} need a four-pixel gutter on ${page}`);
            }
        }
    }
});
