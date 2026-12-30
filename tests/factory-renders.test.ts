import {test} from 'node:test';
import {deepStrictEqual, equal, ok} from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {Factory, capacity, maxSpeed, type Parcel} from '../cocos/assets/scripts/workshop/Factory';
import {FactoryCamera, screen, stations, type Point, type Scenery} from '../cocos/assets/scripts/workshop/FactoryMap';
import {halls} from '../cocos/assets/scripts/workshop/FactoryRenders';
import {cargoPath, flavour, lineLayout, machineModel, seriesOf} from '../cocos/assets/scripts/workshop/WorkshopLayout';
import {PackingFeedback} from '../cocos/assets/scripts/workshop/PackingFeedback';
import {WorkshopMotion} from '../cocos/assets/scripts/workshop/WorkshopMotion';
import {trays} from '../cocos/assets/scripts/workshop/FactoryCargo';
import {factoryBundleFor, recorder, workshopArt} from './cocosDrawing';

const masters=JSON.parse(readFileSync('Blender/FactoryRenders/atlas.json','utf8'));
const near=(a:number,b:number,tol=1e-6)=>ok(Math.abs(a-b)<tol,a+' vs '+b);

test('the generated workshop atlas contains exactly the separately authored HUD frames',()=>{
    const hud=JSON.parse(readFileSync('tools/factory/hud.json','utf8'));
    const published=Object.fromEntries(Object.entries(workshopArt).filter(([,frame])=>frame.page==='hud0'));
    equal(Object.keys(hud).length,26);
    deepStrictEqual(published,hud);
});

function sceneAt(stage:number, all=true):Scenery {
    const factory=new Factory();
    factory.expand(stage);
    if (all) for (let id=0;id<14;id++) factory.build(id);
    return {factory,view:new FactoryCamera().view(1211,stage),time:0,stations:stations(factory),
        motion:new WorkshopMotion(),packing:new PackingFeedback(),beltTravel:[0,0]};
}

test('the 16 installed models each have one idle portrait and twelve registered working poses',()=>{
    const scene=sceneAt(3), r=recorder();
    const keys=Object.keys(workshopArt);
    equal(keys.filter(k=>/^works\/machine\d+$/.test(k)).length,16);
    equal(keys.filter(k=>/^works\/run\d+_\d+$/.test(k)).length,16*12);
    ok(!keys.some(k=>/Deluxe|^works\/(?:press|machine)\d+-/.test(k)));
    for (let i=-1;i<12;i++) {
        const {units}=scene.factory.state;
        for (let id=0;id<16;id++) {
            units[id].job=i<0 ? undefined : {id:id<14?id:id===14?2:8,rank:1,progress:.2};
            scene.motion.turns[id]=(i+.5)/12;
        }
        r.clear();
        r.p.workshop!(scene);
        for (const st of scene.stations.filter(s=>s.id<16)) {
            const key='works/'+(i<0 ? machineModel(st.id) : 'run'+st.id+'_'+i);
            const sprite=r.sprites.filter(s=>s.sprite===key);
            equal(sprite.length,1,key);
            const [dx,dy,w,h]=workshopArt[key].world!;
            const [x,y]=screen(scene.view,st.x+dx+w/2,st.y+dy+h/2);
            near(sprite[0].x,x);
            near(sprite[0].y,y);
            near(sprite[0].width,w*scene.view.scale);
            const machine=masters.stages[3].machines[st.id];
            const source=masters.sprites[i<0?machine.sprite:machine.work];
            const k=source.pixelsPerMeter/masters.pixelsPerMeter;
            for (const n of [dx*k+source.pivot[0],dy*k+source.pivot[1],w*k,h*k])
                near(n,Math.round(n),.01);
        }
    }
});

test('ground colors survive alpha compositing and the original exterior stays visible through the windows',async()=>{
    for (const [stage,hall] of halls.entries()) {
        const bundle='workshop-'+stage;
        const name='cocos/assets/'+bundle+'/ground'+stage+'.jpg';
        const {data,info}=await sharp(name).raw().toBuffer({resolveWithObject:true});
        equal(info.channels,3);
        deepStrictEqual(hall.exterior,workshopArt['works/ground'+stage].world);
        const source=masters.sprites[masters.stages[stage].exterior];
        const base=await sharp('Blender/FactoryRenders/'+source.file).resize(info.width,info.height,{fit:'fill'}).raw().toBuffer();
        let outdoor=0, wood=0;
        for (let i=0;i<data.length;i+=3*37) {
            const [r,g,b]=[data[i],data[i+1],data[i+2]];
            if (g>r && g>b && Math.abs(r-base[i])+Math.abs(g-base[i+1])+Math.abs(b-base[i+2])<30) ++outdoor;
            if (r>150 && r>g && g>b+15 && g<235) ++wood;
        }
        const samples=info.width*info.height/37;
        ok(outdoor>samples*.18 && wood>samples*.20,'ground'+stage);
    }
});

async function alphaSheet(page:string) {
    const dir=factoryBundleFor(page);
    const {data,info}=await sharp('cocos/assets/'+dir+'/'+page+'.png').extractChannel('alpha').raw()
        .toBuffer({resolveWithObject:true});
    return (key:string,at:Point,x:number,y:number)=>{
        const entry=workshopArt['works/'+key];
        equal(entry.page,page);
        const [left,top,w,h]=entry.rect, [dx,dy,width,height]=entry.world!;
        const px=Math.floor((x-at[0]-dx)*w/width), py=Math.floor((y-at[1]-dy)*h/height);
        let peak=0;
        for(let u=Math.max(0,px-1);u<=Math.min(w-1,px+1);u++)
            for(let v=Math.max(0,py-1);v<=Math.min(h-1,py+1);v++)
                peak=Math.max(peak,data[(top+v)*info.width+left+u]);
        return peak;
    };
}

test('every chute and main belt supports its trays up to the tipping arm on all three slat frames',async()=>{
    const early=await alphaSheet('cargo0'),late=await alphaSheet('cargo1'),last=await alphaSheet('moving2');
    for (const [stage,h] of halls.entries()) {
        const belt=await alphaSheet('tracks'+stage);
        for(const line of h.lines) for (const key of Object.keys(line.paths)) {
            const chute=h.chutes[+key], path=cargoPath(stage,+key);
            const branch=chute.sprite==='chute_02'?early:chute.sprite==='chute_10'?last:late;
            for(let i=0;i<3;i++) for(let d=40;d<path.length;d+=5) {
                const [x,y]=path.at(d);
                const a=branch(chute.sprite+'_'+i,chute.at,x,y+5);
                const b=belt(line.sprite+'_'+i,line.at,x,y+5);
                ok(Math.max(a,b)>127,'unsupported tray '+stage+'/'+key+' at '+d);
            }
        }
    }
});

test('a blocked tray stays at its source, leaves once and passes over the packaging arm',()=>{
    const r=recorder();
    for (let stage=0;stage<4;stage++) {
        const scene=sceneAt(stage), {factory,packing}=scene;
        for (const [s,line] of halls[stage].lines.entries()) for(const key of Object.keys(line.paths)) {
            const id=+key, path=cargoPath(stage,id), food='works/food'+id;
            const unit=factory.state.units[id];
            unit.job={id,rank:1,progress:1};
            scene.time=0;
            r.clear();
            r.p.workshop!(scene);
            const held=r.sprites.filter(item=>item.sprite===food);
            equal(held.length,1);
            unit.job=undefined;
            const item={id,rank:1,distance:lineLayout(stage,s).ports[flavour(id)]};
            factory.state.lanes[s].push(item);
            packing.events(0).release(item);
            r.clear();
            r.p.workshop!(scene);
            deepStrictEqual(r.sprites.filter(item=>item.sprite===food),held);
            const start=trays(scene,s)[0].at;
            near(start[0],path.points[0][0]);
            near(start[1],path.points[0][1]);
            scene.time=2;
            item.distance=38;
            const tip=trays(scene,s)[0];
            ok(tip.tip>0);
            r.clear();
            r.p.workshop!(scene);
            const machine=r.images.indexOf('works/machine'+(14+s));
            const arm=r.images.findIndex(k=>k.startsWith('works/tip'+s+'_'));
            ok(machine>=0 && machine<arm && arm<r.images.indexOf(food));
            factory.state.lanes[s].pop();
        }
    }
});

test('1x, 4x and 16x carry each real parcel into the packer and deposit exactly once',()=>{
    for (let stage=0;stage<4;stage++) for(const speed of [1,4,16]) {
        for (const key of Object.keys(halls[stage].sites)) {
            const id=+key;
            if (id<2 || id>=14) continue;
            const scene=sceneAt(stage), {factory,packing}=scene, s=seriesOf(id);
            factory.state.units[id].job={id,rank:1,progress:.99};
            ok(packing.boost(factory,id,0));
            const start=trays(scene,s)[0];
            let moved=false,packed=false;
            for(let i=0;i<1200 && !factory.totalStock;i++) {
                scene.time+=1/60;
                factory.advance(speed/60,packing.events(scene.time));
                const cargo=trays(scene,s);
                equal(cargo.length,factory.state.lanes[s].length);
                if (cargo.length) {
                    const [x,y]=cargo[0].at;
                    if(Math.hypot(start.at[0]-x,start.at[1]-y)>15)moved=true;
                }
                if(factory.state.units[14+s].job?.id===id)packed=true;
            }
            ok(moved && packed,'missing handoff '+id+' at '+speed);
            equal(factory.totalStock,1);
            equal(factory.state.stock[id][0],1);
            equal(packing.packed(14+s,scene.time),0);
            equal(packing.trip(14+s,scene.time),undefined);
            ok(packing.trip(14+s,scene.time+1.8)!>.45);
            near(packing.door(19,scene.time+1.8),1);
            equal(packing.trip(14+s,scene.time+3.5),undefined);
            equal(packing.door(19,scene.time+3.5),0);
            factory.advance(30);
            equal(factory.totalStock,1);
        }
    }
});

test('two minutes at maximum legacy output never teleport or stack a whole queue on a merge',()=>{
    for (let stage=0;stage<4;stage++) {
        const scene=sceneAt(stage,false), {factory,packing}=scene;
        factory.state.supplies.fill(9999);
        for(let id=2;id<14;id++) if(factory.build(id)) {
            factory.state.units[id].speed=maxSpeed;
            ok(factory.fill(id,capacity));
        }
        const previous=new WeakMap<Parcel,Point>();
        let peak=0;
        for (let i=0;i<3600;i++) {
            scene.time+=1/30;
            factory.advance(1/30,packing.events(scene.time));
            for (const s of [0,1]) {
                const lane=factory.state.lanes[s], items=trays(scene,s);
                equal(items.length,lane.length);
                peak=Math.max(peak,lane.length);
                for (let j=0;j<items.length;j++) {
                    const {id,at,scale}=items[j], last=previous.get(lane[j]);
                    equal(id,lane[j].id);
                    if(last)ok(Math.hypot(at[0]-last[0],at[1]-last[1])<90,'jump at '+stage+'/'+id);
                    previous.set(lane[j],at);
                    for(let k=0;k<j;k++) {
                        const other=items[k];
                        ok(Math.hypot(at[0]-other.at[0],at[1]-other.at[1])>=24*Math.min(scale,other.scale));
                    }
                }
            }
        }
        ok(peak>=[10,10,15,27][stage]);
        factory.advance(3600);
        equal(factory.totalStock,capacity*(stage===0?2:stage===1?6:stage===2?10:12));
    }
});

test('each mixer can call a supply cart independently and changing jobs never interrupts its return',()=>{
    for (let stage=0;stage<4;stage++) for (const key of Object.keys(halls[stage].sites)) {
        const id=+key, s=seriesOf(id);
        if (id<2 || id>13) continue;
        const scene=sceneAt(stage), {factory,motion,view}=scene, r=recorder();
        const {units}=factory.state;
        units[id].job={id,rank:1,progress:.1};
        let visited=false,returned=false;
        const [x,y]=screen(view,...halls[stage].sites[id]);
        for (let i=0;i<100;i++) {
            motion.advance(factory,.1,1);
            const worker=motion.supply[s];
            if (!worker || worker.id!==id) { returned=true; break; }
            if (worker.phase<11 || worker.phase>13 || visited) continue;
            r.p.workshop!(scene);
            const carts=r.sprites.filter(a=>a.sprite.startsWith('works/supply'));
            equal(carts.length,1,key);
            ok(Math.abs(carts[0].x-x)<180*view.scale && Math.abs(carts[0].y-y)<240*view.scale,key);
            units[id].job=undefined;
            const neighbour=2+s*6+(flavour(id)===0?1:0);
            units[neighbour].job={id:neighbour,rank:1,progress:.2};
            visited=true;
        }
        ok(visited && returned,key);
        equal(motion.supply[s]?.id,2+s*6+(flavour(id)===0?1:0));
    }
});

test('a burst of real deposits has one uninterrupted trip and a single waiting load per line',()=>{
    const scene=sceneAt(3), {factory,packing}=scene, r=recorder();
    for (const id of [14,15]) {
        const s=id-14, source=2+s*6;
        for (const at of [0,1.2,2.4]) {
            factory.state.units[id].job={id:source,rank:1,progress:.97};
            ok(packing.boost(factory,id,at));
        }
        equal(factory.state.stock[source][0],3);
        const draw=(time:number)=>{
            scene.time=time;
            r.clear();
            r.p.workshop!(scene);
            return r.images.filter(k=>k==='works/carton'+s).length;
        };
        equal(draw(1.53),0);
        equal(draw(2.78),0);
        ok(packing.waiting(id,2.78));
        near(packing.trip(id,2.78)!,(2.78-.17)/3.2);
        equal(draw(3.53),1);
        ok(!packing.waiting(id,3.53));
        equal(draw(3.53),1);
        equal(draw(7),0);
        equal(packing.trip(id,7),undefined);
        equal(factory.state.stock[source][0],3);
    }
    packing.clear();
    equal(packing.trip(14,1),undefined);
    equal(packing.handoff(15,.29),undefined);
});
