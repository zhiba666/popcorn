import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { machineRoute } from '../cocos/assets/scripts/BoardSupply';
import { Factory } from '../cocos/assets/scripts/workshop/Factory';
import { controlsAt, FactoryCamera, screen, stations } from '../cocos/assets/scripts/workshop/FactoryMap';
import { beltPath, beltRise, benchFrame, benchKey, benchTurn, cargoHeight, cargoPath, depthScale, feedRamp,
    platformHeight, ringCenter, ringPoint, ringRadius,
    floorAspect, housingFlip, lineLayout, location, machineModel, maxLevel, projectFloor, projectSite, seriesOf, sides, stationPoint }
    from '../cocos/assets/scripts/workshop/WorkshopLayout';
import { bundleArt, workshopArt } from './cocosDrawing';

test('both series occupy permanent rectangular sites until the circular expansion', () => {
    for (let stage = 0; stage <= 3; stage++) {
        for (const series of [0, 1]) {
            const path = lineLayout(stage, series);
            equal(path.ports.filter(p => p > 0).length, sides[stage][series]);
            path.ports.forEach((distance, i) => {
                if (distance < 0) return;
                const id = 2 + 6 * series + i;
                const [x, y] = location(stage, id);
                const [u, v] = path.at(path.length - distance);
                ok(Math.hypot(x - u, y - v) < 300);
                if (stage < 3) {
                    deepStrictEqual(location(stage, id), location(2, id));
                    ok(Math.abs(u - x) < 1e-5);
                    equal(v, 518);
                } else ok(series ? x > 0 && u > 0 : x < 0 && u < 0);
            });
        }
        if (stage < 3) {
            for (const id of [0, 1, 14, 15, 18, 19]) deepStrictEqual(location(stage, id), location(2, id));
        }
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
                camera.zoomAt(bottom, 4.6, [375, 600]);
                camera.pan(2800 * side, 3100 * side, bottom);
                const close = camera.view(bottom);
                equal(close.scale, 1.6);
                ok(Math.abs(screen(close, centralX, midY)[0] - 375) > 220);
                for (let i = 0; i < 26; ++i) camera.zoomAt(bottom, .93, [375, 610]);
                const wide = camera.view(bottom);
                ok(Math.abs(wide.scale / overview.scale - .97) < 1e-6);
                ok(wide.scale > [.58, .45, .405, .405][stage]);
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

test('square floor cells project to equal 30 degree edges at every depth', () => {
    for(const y of [0,334,781,1050]) {
        const [x0,y0]=projectFloor(-350,y);
        const [x1,y1]=projectFloor(-250,y);
        const [x2,y2]=projectFloor(-350,y+65);
        ok(Math.abs(x1+x2-2*x0)<1e-8 && Math.abs(y1-y2)<1e-8);
        ok(Math.abs((y1-y0)/(x1-x0)-Math.tan(Math.PI/6))<1e-8);
        ok(Math.abs(x1-x0-100/Math.sqrt(2))<1e-8);
        equal(depthScale(y),1);
    }
    equal(floorAspect,1/Math.sqrt(3));
});

test('the rotunda and its raised gallery use the same 45 degree floor projection', () => {
    for (let i=0;i<48;i++) {
        const t=i*Math.PI/24;
        const [x,y]=projectSite(3,ringRadius*Math.cos(t),ringCenter+.65*ringRadius*Math.sin(t));
        const [u,v]=ringPoint(t+Math.PI/4);
        ok(Math.hypot(x-u,y-v)<1e-6);
    }
    for(const id of [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,18,19]) {
        const [x,y]=projectSite(3,...location(3,id));
        deepStrictEqual(stationPoint(3,id),[x,y-platformHeight(id)]);
    }
    ok(platformHeight(3)>platformHeight(5) && platformHeight(5)>platformHeight(6));
    ok(platformHeight(6)>platformHeight(7));
    const [lx,ly]=stationPoint(3,0), [rx,ry]=stationPoint(3,1);
    ok(Math.abs((ry-ly)/(rx-lx)-floorAspect)<1e-8,'kettles share a projected grid line');
    // The inner edges of the two worktops clear the central clock housing.
    ok(lx+100 < -164 && rx-100 > 164);
});

test('all outlet rollers follow the projected shipping lane without retiming saved cargo', () => {
    for(let stage=0;stage<4;stage++) for(let series=0;series<2;series++) {
        const raw=lineLayout(stage,series), belt=beltPath(stage,series);
        equal(belt.length,raw.length);
        deepStrictEqual(belt.ports,raw.ports);
        for(let d=0;d<=raw.length;d+=7) {
            const [x,y]=raw.at(d);
            if(stage===3) {
                const [px,py]=projectSite(stage,x,y);
                deepStrictEqual(belt.at(d),[px,py-beltRise(py)]);
                equal(belt.riseAt(d),beltRise(py));
            } else if(y<=578)deepStrictEqual(belt.at(d),projectSite(stage,x,y));
            else {
                // The last run must stay on the same axis as it tucks under the packer.
                const [px,py]=projectFloor(x,y), [bx,by]=belt.at(d);
                ok(bx<=px && by>=py && Math.abs(py-by+(px-bx)*floorAspect)<1e-6);
            }
        }
        const [x,y]=stationPoint(stage,14+series), [bx,by]=belt.at(belt.length);
        ok(Math.hypot(x-bx,y-by)<(stage===3?31:16));
        if(stage===3)ok(belt.riseAt(0)>30 && belt.riseAt(belt.length)===0);
        for (let slot=0;slot<6;slot++) {
            const id=2+series*6+slot;
            const [x,y]=stationPoint(stage,id);
            for(const speed of [0,2,4,6,8,10]) {
                const path=cargoPath(stage,series,speed/2,speed/2);
                const ramp=feedRamp(stage,id,speed,path);
                if(raw.ports[slot]<0) { equal(ramp,undefined);continue; }
                ok(ramp && ramp.length>0);
                const d=belt.length-raw.ports[slot];
                const [bx,by]=path.at(d);
                ok(Math.hypot(ramp.bx-bx,ramp.by-by)<1e-6);
                // Undo the vertical foreshortening before checking the right
                // angle. Use the actual rail samples, including gallery rise.
                const [ax,ay]=belt.at(d-4), [cx,cy]=belt.at(d+4);
                const tx=cx-ax, ty=(cy-ay)/floorAspect;
                const dx=bx-ramp.sx, dy=(by-ramp.sy)/floorAspect;
                const label='stage '+stage+' machine '+id+' speed '+speed;
                ok(Math.abs(tx*dx+ty*dy)<1e-6,label+' transverse feed');
                ok(Math.abs(dx*Math.cos(ramp.angle)+dy*floorAspect*Math.sin(ramp.angle))<1e-6,label+' sprite axis');
                // The feed starts close to the lip of the rotated workbench.
                const {cos,sin}=benchFrame(benchTurn(stage,id));
                const sx=ramp.sx-x, sy=(ramp.sy-y-24)/floorAspect;
                const u=Math.abs(sx*cos-sy*sin), v=Math.abs(sx*sin+sy*cos);
                const rim=Math.max(u-86,v-46);
                ok(rim>=-6.001 && rim<=18.001,label+' bench rim');
                if(stage===3 || series===1 || slot===4) {
                    equal(ramp.receiver,undefined);
                    deepStrictEqual(path.at(d),belt.at(d));
                }
                if(ramp.by<y) {
                    ok(ramp.lift && !ramp.forward);
                    ok(ramp.sy<y && Math.abs(rim)<.001,label+' rear lift mounted on the back edge');
                }
            }
        }
    }
});

test('butter and caramel slides follow their outlets and meet the rear lifts across all housing tiers', () => {
    const tiers=Array.from({length:maxLevel},(_,i)=>i);
    for(let stage=0;stage<3;stage++) for(const butter of tiers) for(const caramel of tiers) {
        const path=cargoPath(stage,0,butter,caramel), belt=beltPath(stage,0);
        equal(path.length,belt.length);
        deepStrictEqual(path.ports,belt.ports);
        for(const [slot,tier] of [butter,caramel].entries()) {
            const ramp=feedRamp(stage,slot+2,tier*2,path);
            ok(ramp?.receiver && ramp.forward && !ramp.lift);
            const [rx,ry]=ramp.receiver, mouth=ramp.sy-cargoHeight;
            const slope=-Math.tan(ramp.angle);
            ok(slope<0 && rx<ramp.sx, 'the slide slopes down to the left');
            ok(Math.abs(slope+1/floorAspect)<1e-6,'the straight slide follows the belt crossbars');
            ok(mouth<ry && ry<ramp.by-cargoHeight);
            ok(rx+ramp.width/2<=belt.points[1].x, 'receiver fits before the bend');
            for(const [x,y] of [[ramp.x,ramp.y],[rx,ry],[ramp.bx,ramp.by-cargoHeight]])
                ok(Math.abs(x-ramp.sx-(y-mouth)*slope)<1e-6);
            const [bx,by]=path.at(path.length-path.ports[slot]);
            ok(Math.hypot(ramp.bx-bx,ramp.by-by)<1e-6);
            if(stage>0) {
                const rear=feedRamp(stage,5-slot,0,path);
                ok(rear?.lift);
                deepStrictEqual([rear.bx,rear.by],[bx,by]);
                ok(Math.abs(Math.cos(rear.angle-ramp.angle)+1)<1e-6,'opposite feeds are collinear');
            }
        }
        // Undo the isometric rotation to check forward progress on both plan axes.
        const plan=(x:number,y:number)=>[y/floorAspect+x,y/floorAspect-x];
        let [x,y]=plan(...path.at(0));
        deepStrictEqual(path.at(0),belt.at(0));
        for(let d=1;d<=Math.ceil(path.length);d++) {
            const [u,v]=plan(...path.at(d));
            ok(u>=x-1e-6 && v>=y-1e-6 && (u!==x || v!==y));
            x=u; y=v;
        }
        deepStrictEqual([x,y],plan(...belt.at(belt.length)));
    }
});

test('rotated benches have usable front panels, correctly lit motors and feet inside the ring', () => {
    equal(depthScale(781),depthScale(334));
    const usedShadows=new Set<string>();
    for (let stage=0;stage<=3;stage++) {
        const view=new FactoryCamera().view(1211,stage);
        const turns=new Set<number>();
        for(let id=2;id<14;id++){
            const side=seriesOf(id);
            if((id-2)%6>=sides[stage][side])continue;
            const turn=benchTurn(stage,id), frame=benchFrame(turn);
            turns.add(turn);
            const [x,y]=stationPoint(stage,id);
            const z=depthScale(y);
            const control=controlsAt(view,{x,y,id});
            const [px,py]=frame.point(0,49,52);
            const [sx,sy]=screen(view,x+px*z,y+py*z);
            ok(Math.hypot(sx-control.panelX,sy-control.panelY)<.001);
            const page=stage ? workshopArt : bundleArt.workshop;
            ok(page['works/'+benchKey(side,turn)] && page['works/footprint'+turn]);
            const shadow= housingFlip(id,turn) ? 'works/reverseCast-' : 'works/cast-';
            for(let speed=0;speed<=10;speed+=2){
                const key=shadow+machineModel(id,speed);
                ok(page[key],key);
                usedShadows.add(key);
            }
            ok(Math.abs(Math.abs(frame.slope)-floorAspect)<1e-8);
            if(stage!==3)continue;
            for(const u of [-73,73])for(const v of [-34,34]){
                const [dx,dy]=frame.point(u,v,0);
                const footY=y+dy*z,footX=(x+dx*z)/depthScale(footY);
                const depth=(footY+platformHeight(id)-ringCenter)/floorAspect;
                ok(Math.hypot(footX,depth)<.97*ringRadius,'foot at rim on station '+id);
            }
        }
        if(stage===3)deepStrictEqual([...turns].sort(),[-4,4]);
    }
    for(const key of Object.keys(workshopArt))
        if(/^works\/(cast|reverseCast)-(machine|press)/.test(key))ok(usedShadows.has(key),key);
});

test('workshop textures preserve the Creator atlas names and fit the Douyin image format', async () => {
    const pages = new Set(Object.values(workshopArt).map(entry => entry.page));
    equal(pages.size, 10);
    ok(pages.has('ring'));
    for (const page of pages) {
        const ext = page === 'horizon' ? '.jpg' : '.png';
        const dir = Object.values(bundleArt['workshop-extra']).some(e => e.page === page) ? 'workshop-extra' : 'workshop';
        const name = 'cocos/assets/' + dir + '/' + page + ext;
        const meta = JSON.parse(readFileSync(name + '.meta', 'utf8'));
        ok(meta.files.includes(ext));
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

async function frameAlpha(key: string) {
    const { page, rect: [left, top, width, height] } = workshopArt[key];
    const dir = bundleArt.workshop[key] ? 'workshop' : 'workshop-extra';
    const data = await sharp(`cocos/assets/${dir}/${page}.png`).extract({ left, top, width, height })
        .ensureAlpha().extractChannel('alpha').raw().toBuffer();
    const at = (x: number, y: number) =>
        x >= 0 && x < width && y >= 0 && y < height ? data[Math.floor(y) * width + Math.floor(x)] : 0;
    return { width, height, at };
}

test('packed conveyors have a solid bed along the cargo path from roller to roller', async () => {
    // The first two halls share track0. Sample both sides of each bend and
    // the raised gallery in world space, including the two exact endpoints.
    for (const [track, stage] of [0, 2, 3].entries()) for (const side of [0, 1]) {
        const key = 'works/track' + track + (side ? 'Right' : '');
        const [cx, cy, w, h] = workshopArt[key].world!;
        const { width, height, at } = await frameAlpha(key);
        const path = beltPath(stage, side), steps = Math.ceil(path.length * 2);
        for (let i = 0; i <= steps; i++) {
            const d = path.length * i / steps;
            const [x, y] = path.at(d), [ax, ay] = path.at(d - 4), [bx, by] = path.at(d + 4);
            const angle = Math.atan2((by - ay) / floorAspect, bx - ax);
            for (const offset of [-14, 0, 14]) {
                const u = width * (.5 + (x - offset * Math.sin(angle) - cx) / w);
                const v = height * (.5 + (y + offset * floorAspect * Math.cos(angle) - cy) / h);
                ok(at(u, v) >= 240, `${key} has a gap at distance ${d}, offset ${offset}`);
            }
        }
    }
});

test('packed workbenches support the motor mount and fit inside their frame', async () => {
    for (const turn of [-4, 4]) for (const side of [0, 1]) for (const deluxe of [false, true]) {
        if (deluxe && side === 1 && turn === 4) continue; // No right-facing deluxe rice machine.
        const key = 'works/' + benchKey(side, turn, deluxe);
        const { width, height, at } = await frameAlpha(key);
        const [x, y] = benchFrame(turn).point(0, 12, 61);
        ok(at(width * (.5 + x / 226), height * (.5 + (y - 52) / 204)) >= 240, key);
        for (let i = 0; i < width; i++) ok(!at(i, 0) && !at(i, height - 1), key);
        for (let j = 0; j < height; j++) ok(!at(0, j) && !at(width - 1, j), key);
    }
});

test('each packed hall supports its workstations and meets its foreground rail', async () => {
    const { floorOutline } = await import('../cocos/assets/scripts/workshop/WorkshopLayout');
    async function layer(key: string) {
        const { width, height, at } = await frameAlpha(key);
        const [cx, cy, w, h] = workshopArt[key].world!;
        const solid = (x: number, y: number) => at(width * (.5 + (x - cx) / w), height * (.5 + (y - cy) / h)) >= 240;
        return { width, height, at, solid, top: cy - h / 2, bottom: cy + h / 2 };
    }

    const factory = new Factory();
    for (const [stage, count] of [3, 8, 12, 14].entries()) {
        factory.expand(stage);
        for (const id of machineRoute.slice(0, count)) if (!factory.state.open[id]) ok(factory.build(id));
        const ground = await layer('works/ground' + stage), front = await layer('works/front' + stage);
        const { width, height, at, solid } = ground;
        for (let i = 0; i < width; i++) ok(!at(i, 0) && !at(i, height - 1), 'vertical crop in hall ' + stage);
        for (let j = 0; j < height; j++) ok(!at(0, j) && !at(width - 1, j), 'horizontal crop in hall ' + stage);
        for (const { id, x, y } of stations(factory)) {
            ok(solid(x, y) && solid(...projectSite(stage, ...location(stage, id))), `hall ${stage}, station ${id}`);
            if (id >= 18) continue;
            const frame = benchFrame(benchTurn(stage, id));
            for (const u of [-73, 73]) for (const v of [-34, 34]) {
                const [dx, dy] = frame.point(u, v, 0);
                ok(solid(x + dx, y + dy), `unsupported foot in hall ${stage}, station ${id}`);
            }
        }

        const outline = floorOutline(stage), opposite = outline[outline.length / 2];
        const cx = (outline[0][0] + opposite[0]) / 2, cy = (outline[0][1] + opposite[1]) / 2;
        for (const [x, y] of outline) for (const t of [0, .5, .95])
            ok(solid(cx + (x - cx) * t, cy + (y - cy) * t), 'hole in hall ' + stage);

        // The rail is tightly trimmed. Check its world anchors and the original
        // bake strip, since an opaque pixel on the trimmed edge is legitimate.
        const lip = Math.max(...outline.map(p => p[1]));
        ok(front.top > lip - 180 && front.bottom < lip + 60, 'clipped rail in hall ' + stage);
        const anchors = stage === 3 ? [ringPoint(1.446), ringPoint(Math.PI - 1.446)] : [outline[2]];
        for (const [x, y] of anchors) ok(solid(x, y) && front.solid(x, y - 8), 'misaligned rail in hall ' + stage);
    }
});
