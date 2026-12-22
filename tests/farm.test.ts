import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import { carrierCapacity, depth, distance, Farm, flightSeconds, gateRadius, harvestKinds, hirePrice, insidePlot,
    playerCapacity, playerStation, plots, ringDepth, unloadSeconds, upgradePrices, walkable } from '../assets/scripts/farm/Farm';
import { fieldRadius, playerInfo, workerSkill, workerSpeed } from '../assets/scripts/farm/FarmGrowth';
import { onBridge, onRoad } from '../assets/scripts/farm/FarmMap';
import { cropSizes, terrain } from '../assets/scripts/farm/FarmData';
import type { FarmStation, Field, Job } from '../assets/scripts/farm/Farm';
import { tabTop } from '../assets/scripts/ui/Navigation';
import { Play } from '../assets/scripts/Play';
import { recorder } from './cocosDrawing';

import { Factory, PRODUCTS } from '../assets/scripts/workshop/Factory';
import { extraFarmPages } from '../assets/scripts/farm/FarmFieldArt';
import { Game } from '../assets/scripts/Game';
import { FarmScreen } from '../assets/scripts/farm/FarmScreen';
import { crops, harvestEffects } from '../assets/scripts/farm/FarmHarvest';
import type { Brush } from '../assets/scripts/farm/FarmSprites';
import { farmArt } from '../assets/scripts/farm/FarmView';
import { H, W, Viewport } from '../assets/scripts/Viewport';
import type { Drawing } from '../assets/scripts/Decor';

function gameScreen(v:Viewport,save=(s:string)=>{}) {
    return new Play({save,sound(){},music(){}},undefined,v);
}
function advance(g:Game, seconds:number, dx=0,dy=0,fps=30) {
    for(let i=0;i<Math.round(seconds*fps);i++){
        g.farm.control(1/fps,dx,dy);
        g.advance(1/fps,undefined,true);
    }
}
function host(save=(s:string)=>{}, saved?:string) {
    const game = new Game(saved); return {game, sound(){}, selectPage(){}, persist(){save(game.save())}};
}
function stand(f:Farm,i:number,action:FarmStation['action']) {
    const point=f.fields[i].stations.find(s=>s.action===action)!;
    f.player.x=point.x;
    f.player.y=point.y;
}

function onGround(field:Field) {
    return field.plants.reduce((sum,plant)=>sum+plant.ground,0);
}

function staff(g:Game,i:number,...jobs:Job[]) {
    const field=g.farm.fields[i];
    field.level=jobs.length;
    for(const job of jobs) {
        g.coins+=hirePrice[job];
        stand(g.farm,i,job);
        ok(g.farm.hire(i,job));
    }
    return field.workers;
}

function drawFarm(demo:FarmScreen) {
    const images=new Map<string,number[]>(),labels:string[]=[],arcs:number[][][]=[];
    demo.render({
        image(id:string,x:number,y:number,w:number) {
            if(id!=='farm36'||w>=2*gateRadius)images.set(id,[x,y]);
        },
        text(label:string) { labels.push(label); },
        path(points:number[][]) { if(points.length>3)arcs.push(points); },
        art(sheet:string,index:number,x:number,y:number) { images.set(sheet+index,[x,y]); },
        box(){},
    } as unknown as Drawing);
    return {images,labels,arc:arcs[0]};
}

test('open fields go straight to their own pickup sound and only stalks use the scythe',async()=>{
    deepStrictEqual(harvestKinds,['corn','milk','cane','berry','nut','wheat','cocoa']);
    for(const [i,kind] of harvestKinds.entries()){
        const v=new Viewport(),heard:string[]=[];
        const play=new Play({save(){},sound(s){heard.push(s)},music(){}},undefined,v);
        const demo=new FarmScreen(v,play,async()=>{}),f=play.game.farm,field=f.fields[i];
        field.open=true;
        stand(f,i,'unload');
        await demo.enter();
        const [x,y]=drawFarm(demo).images.get('farm34')!;
        demo.down(x,y);demo.move(x,y+88);
        for(let tick=0;tick<50 && !f.pack;tick++){
            demo.tick(1/30);
            if(f.toolTime)equal(f.toolKind,kind);
        }
        ok(f.pack>0,kind);
        const cuts=['corn','cane','wheat'].includes(kind);
        const {images}=drawFarm(demo);
        equal(images.has('farm48'),cuts,kind);
        if(!cuts)ok(!images.has('farm49'));
        deepStrictEqual(heard,[kind]);
        const before=f.pack;
        for(let j=0;j<4;j++)demo.tick(1/30);
        equal(heard.length,1);
        play.game.sound=false;
        for(let j=0;j<36;j++)demo.tick(1/30);
        ok(f.pack>before);
        deepStrictEqual(heard,[kind]);
        equal(play.game.coins,0);
        equal(play.game.cash,0);
        equal(f.coins,play.game.coins);
        equal(field.gathered,field.plants.filter(a=>a.readyAt>f.clock).length);
        equal(f.pack,field.gathered,kind);
        demo.up(x,y+88);demo.tick(flightSeconds+.01);
        equal(f.rewards.length,0);
        const units=f.pack;
        stand(f,i,'unload');demo.tick(2);
        equal(play.game.supplies[i],units);
        equal(play.game.cash,units);
        equal(play.game.coins,0);
        const wav=readFileSync('assets/farm/audio/'+kind+'.wav');
        equal(wav.toString('ascii',8,12),'WAVE');
        equal(wav.readUInt32LE(40),wav.length-44);
    }
});

test('crop reactions use bounded atlas parts and distinct paths from the plant to a moving bag',()=>{
    const flights:{x:number;y:number;w:number}[]=[], parts=new Set<string>();
    const brush:Brush={
        text(){},box(){},
        image(id,x,y,w,h,alpha=1,angle=0,flip,slice,crop){
            const [width,height]=cropSizes[id] ?? farmArt[id].rect.slice(2);
            ok(Number.isFinite(x+y+w+h+angle+alpha) && w>0 && h>0 && alpha>=0 && alpha<=1);
            if(crop){
                const [u,v,a,b]=crop;
                ok(u>=0 && v>=0 && a>0 && b>0 && u+a<=width && v+b<=height,id);
                if(angle)parts.add(id);
            }
            if(id==='farm50'||id==='farm55')parts.add(id);
        },
        art(sheet,i,x,y,w){flights.push({x,y,w})},
    };
    for(const [i,kind] of harvestKinds.entries()){
        const f=new Farm(),field=f.fields[i],plant=field.plants[0];
        const ox=200-plant.x,oy=330-plant.y;
        plant.readyAt=field.plot.grow;
        f.clock=.1;
        parts.clear();
        crops(brush,f,field,i,ox,oy,0,H);
        const r={x:plant.x,y:plant.y,angle:0,area:i,age:0};
        f.rewards.push(r);
        const at=(age:number,bagX=400)=>{
            r.age=age;
            flights.length=0;
            harvestEffects(brush,f,ox,oy,{x:bagX,y:400},H);
            return flights.slice();
        };
        const start=at(0),motion=at(.11);
        if(kind==='milk'){
            ok(parts.has('rgCow'));
            ok(motion[0].y<start[0].y && motion[0].w>start[0].w);
        }else if(kind==='berry'){
            equal(start.length,1);equal(motion.length,1);
            ok(motion[0].y<start[0].y && at(.17)[0].y>start[0].y);
        }else if(kind==='nut'||kind==='cocoa'){
            ok(parts.has(terrain.fields[i].crop.cut));
            equal(motion.length,1);
            ok(at(.19)[0].y>start[0].y);
            // The pod swings with its branch before dropping. The first nut drops immediately.
            if(kind==='cocoa')ok(at(.06)[0].y<start[0].y);
            else ok(at(.06)[0].y>start[0].y);
        }else ok(parts.has(kind==='cane'?'rgCane':kind==='corn'?'farm55':'farm50'),kind);
        const left=at(.38,150),right=at(.38,500);
        equal(left.length,1);
        ok(right[0].x>left[0].x);
        equal(at(flightSeconds+.01).length,0);
    }
});

test('unloading has only a clockwise world-space rim and the floating stick returns to bottom centre',async()=>{
    for(const h of [H,H+256,H+466]){
        const v=new Viewport();v.fitDouyin(W,h);
        const play=host(),demo=new FarmScreen(v,play,async()=>{});
        const g=play.game,f=g.farm;
        stand(f,0,'unload');f.bags[0]=10;
        const stock=g.supplies.slice();
        await demo.enter();
        demo.tick(.15);
        const {images,labels,arc}=drawFarm(demo);
        const bottom=tabTop(v.extra,v.menuRow), centre=[W/2,bottom-136];
        deepStrictEqual(images.get('farm34'),centre);
        deepStrictEqual(images.get('farm35'),centre);
        ok(!labels.some(s=>/卸货|首个岗位|选择下方|金穗粮仓|雇佣/.test(s)));
        const [x,y]=images.get('stationActive')!;
        deepStrictEqual(arc[0],[x,y-gateRadius*ringDepth]);
        const angle=Math.PI*2*3/10;
        deepStrictEqual(arc[arc.length-1],[x+gateRadius*Math.sin(angle),y-gateRadius*ringDepth*Math.cos(angle)]);
        for(const [a,b] of arc)ok(Math.abs(Math.hypot(a-x,(b-y)/ringDepth)-gateRadius)<1e-6);
        equal(f.pack,7);
        equal(f.shipments[0].amount,3);
        equal(g.supplies[0],stock[0]);
        equal(g.cash,0);
        demo.tick(.45);
        equal(f.pack,0);
        equal(g.cash,10);
        equal(g.supplies[0],stock[0]+10);
        demo.tick(2);
        ok(!drawFarm(demo).arc);
        equal(g.supplies[0],stock[0]+10);
        // The former field selector is free for movement.
        const input=(y:number)=>y*H/h, startY=bottom-60;
        demo.down(345,input(startY));demo.move(425,input(startY));
        const drag=drawFarm(demo);
        deepStrictEqual(drag.images.get('farm34')!.map(Math.round),[345,startY]);
        deepStrictEqual(drag.images.get('farm35')!.map(Math.round),[407,startY]);
        demo.tick(.1);ok(f.player.x>f.fields[0].gate.x);
        demo.up(425,input(startY));
        deepStrictEqual(drawFarm(demo).images.get('farm35'),centre);
    }
});

test('walking away stops future batches, while released goods land exactly once even after reload',async t=>{
    let now=1000000;
    t.mock.method(Date,'now',()=>now);
    const v=new Viewport(),play=host(),demo=new FarmScreen(v,play,async()=>{});
    const g=play.game,f=g.farm,field=f.fields[0];
    await demo.enter();
    stand(f,0,'unload');demo.tick(1);
    ok(!drawFarm(demo).arc);
    const stock=g.supplies[0];
    f.bags[0]=60;
    demo.tick(.50);
    equal(f.pack,36);equal(g.supplies[0],stock+6);
    equal(g.cash,6);
    const midFlight=g.save(), saved=new Game(midFlight);
    equal(saved.farm.pack,36);equal(saved.supplies[0],stock+6);
    equal(saved.cash,6);
    deepStrictEqual(saved.farm.shipments,f.shipments);
    saved.advance(.5);
    equal(saved.supplies[0],stock+24);equal(saved.cash,24);
    now+=500;
    const away=new Game(midFlight);
    equal(away.supplies[0],stock+24);equal(away.cash,24);
    const again=new Game(away.save());
    equal(again.supplies[0],stock+24);equal(again.cash,24);
    equal(again.farm.pack,36);equal(again.farm.shipments.length,0);
    ok(f.fields.every(field=>field.open));ok(saved.farm.fields.every(field=>field.open));
    const [x,y]=drawFarm(demo).images.get('farm34')!;
    demo.down(x,y);demo.move(x,y+98);demo.tick(.25);demo.up(x,y+98);
    equal(f.gate,-1);equal(f.dwell,undefined);equal(f.pack,36);
    demo.tick(.5);equal(g.supplies[0],stock+24);
    field.level=1;f.coins=60;stand(f,0,1);ok(f.hire(0,1));
    stand(f,0,'unload');demo.tick(.5);
    ok(f.pack>0 && f.pack<36);equal(field.workers[0].bag,0);
    demo.tick(.6);equal(f.pack,0);
    equal(g.supplies[0],stock+60);
    equal(g.cash,60);equal(g.coins,0);
    ok(f.fields[1].open);
});

test('mixed loads unload only the matching ingredient, timed per station and paid on arrival',()=>{
    for(const [count,seconds] of [[1,.6],[10,.6],[30,1],[60,1.5],[100,2],[128,2]]) {
        equal(unloadSeconds(count),seconds);
        const g=new Game(),f=g.farm;

        f.bags[2]=count;f.bags[4]=playerCapacity-count;
        f.packArea=4;
        const start=f.bags.slice();
        stand(f,0,'unload');
        advance(g,2);
        equal(f.dwell,undefined);
        deepStrictEqual(f.bags,start);
        equal(f.shipments.length,0);
        equal(g.cash,0);
        stand(f,2,'unload');
        for(let i=0;i<Math.round(seconds*30);i++) {
            advance(g,1/30);
            equal(g.cash,g.supplies[2]);
            equal(g.coins,0);
            equal(f.bags[4],start[4]);equal(g.supplies[4],0);
            ok(f.shipments.every(s=>s.crop===2 && s.area===2));
            const flying=f.shipments.reduce((n,s)=>n+s.amount,0);
            equal(f.bags[2]+flying+g.supplies[2],count);
            if(i+1<Math.round(seconds*30))ok(g.supplies[2]<count);
        }
        equal(g.cash,count);equal(f.pack,start[4]);
        stand(f,4,'unload');advance(g,2);
        deepStrictEqual(g.supplies,start);equal(g.cash,playerCapacity);
        equal(f.pack,0);equal(f.shipments.length,0);
    }
});

test('all seven plots can be entered and upgraded before the first order or delivery',()=>{
    const g=new Game(),f=g.farm;
    g.coins=7*upgradePrices.house[0];
    for(const [i,field] of f.fields.entries()){
        ok(field.open);stand(f,i,'build');
        ok(g.upgrade(i,'house'));
        stand(f,i,'unload');
        ok(f.station?.action==='unload');
        advance(g,2,0,1);
        ok(f.bags[i]>0);
        f.bags.fill(0);
    }
    equal(g.cash,0);equal(g.coins,0);equal(g.done.length,0);
});

test('all expansion levels block wild land, keep existing plants and open new mature plots',()=>{
    const g=new Game(),f=g.farm;
    g.coins=100000;
    for(const [area,field] of f.fields.entries()){
        const full=plots[area];
        for(let level=0;level<4;level++){
            const {plot,plants}=field;
            equal(plants.length,g.upgradeInfo(area,'expansion').current);
            equal(plot.rows,full.rows);
            for(const side of [-1,1]){
                const edge=side<0?plot.left-plot.dx/2:plot.left+(plot.cols-.5)*plot.dx;
                Object.assign(f.player,{x:edge-side*2,y:plot.top});
                f.control(.15,side,0);
                const inside=insidePlot(plot,f.player.x,f.player.y);
                equal(inside,level<3,field.plot.name);
            }
            if(level===3)break;
            const old=new Set(plants);
            stand(f,area,'build');
            ok(g.upgrade(area,'expansion'));
            ok(field.plants.length>plants.length);
            equal(field.plants.filter(a=>old.has(a)).length,plants.length);
            ok(field.plants.every(a=>old.has(a)||(a.readyAt<=f.clock&&!a.ground)));
        }
        equal(field.plot.cols,full.cols);equal(field.plot.left,full.left);
    }
});

test('both loops, bridge and six connectors stay clear across all open fields',()=>{
    const g=new Game(),f=g.farm;
    equal(terrain.navigation.roads.length,19);
    for(const {points,width} of terrain.navigation.roads) {
        for(let j=1;j<points.length;j++) {
            const [x,y]=points[j-1],[a,b]=points[j],len=Math.hypot(a-x,b-y);
            for(let i=0;i<len;i+=12)for(const offset of [0,-width*.46,width*.46]) {
                const u=x+((a-x)*i-(b-y)*offset)/len,v=y+((b-y)*i+(a-x)*offset)/len;
                ok(onRoad(u,v) && walkable(u,v));
                ok(!plots.some(p=>insidePlot(p,u,v)));
            }
        }
    }
    Object.assign(f.player,{x:1520,y:1800});advance(g,1,0,1);
    ok(Math.abs(f.player.y-(1800+309*1.5*depth))<.001);
    advance(g,3,0,1);ok(f.player.y>3400);
    ok(f.fields.every(field=>field.open));
});

test('all upgrade rings require an uninterrupted 1.5 seconds and show progress even with no coins',async()=>{
    const play=host(),f=play.game.farm,demo=new FarmScreen(new Viewport(),play,async()=>{});
    staff(play.game,0,0,1);
    equal(f.coins,0);
    await demo.enter();
    for(const action of ['build','player',0,1] as const) {
        const enter=()=>{
            if(action==='player')Object.assign(f.player,{x:playerStation.x,y:playerStation.y});
            else stand(f,0,action);
        };
        enter();demo.tick(.75);
        ok(!demo.upgradeOpen);
        const {arc}=drawFarm(demo);
        ok(arc);
        const [x,y]=arc[0], [endX,endY]=arc[arc.length-1];
        ok(Math.abs(x-endX)<1e-6 && Math.abs(endY-y-2*f.station!.radius*ringDepth)<1e-6);
        Object.assign(f.player,terrain.spawn);demo.tick(.1);
        ok(!demo.upgradeOpen && !drawFarm(demo).arc);
        enter();demo.tick(1.49);
        ok(!demo.upgradeOpen && drawFarm(demo).arc.length>arc.length);
        demo.tick(.01);ok(demo.upgradeOpen);
        demo.down(652,237);demo.up(652,237);
        ok(!drawFarm(demo).arc);
        demo.tick(2);ok(!demo.upgradeOpen && !drawFarm(demo).arc);
        equal(f.coins,0);equal(f.fields[0].workers.length,2);
    }
});

test('a restored worker ring restarts training progress but never recruits on reload',async()=>{
    for(const hired of [false,true]){
        const g=new Game(),f=g.farm;
        if(hired)staff(g,0,1);
        f.fields[0].level=2;f.coins=500;
        stand(f,0,1);f.control(1);
        const play=host(undefined,g.save()),demo=new FarmScreen(new Viewport(),play,async()=>{});
        await demo.enter();
        demo.tick(1);
        ok(!demo.upgradeOpen);equal(!!drawFarm(demo).arc,hired);
        demo.tick(.5);equal(demo.upgradeOpen,hired);
        equal(play.game.coins,500);
        equal(play.game.farm.fields[0].workers.length,Number(hired));
    }
});

test('upgrade panel opens once per visit, requires a clean tap and persists each purchase',async()=>{
    for(const h of [H,H+466]){
        const v=new Viewport();v.fitDouyin(W,h);
        let saved='',writes=0;
        const play=host(data=>{saved=data;writes++}),demo=new FarmScreen(v,play,async()=>{});
        const g=play.game,f=g.farm,field=f.fields[0];
        const y=(row:number)=>((h-1000)/2+214+row*168)*H/h;
        const tap=(row:number)=>{demo.down(604,y(row));demo.up(604,y(row))};
        await demo.enter();
        stand(f,0,'build');demo.tick(1.5);ok(demo.upgradeOpen);
        tap(3);equal(field.level,0);equal(writes,0);
        g.coins=1000;g.depot[0][1]=1;
        demo.down(604,y(3));demo.up(604,y(4));
        demo.down(604,y(3));demo.cancel();demo.up(604,y(3));
        equal(g.coins,1000);equal(writes,0);
        const before={...f.player};
        demo.key('s',true);demo.tick(.25);deepStrictEqual(f.player,before);
        for(const row of [3,1,2,4,0])tap(row);
        equal(writes,5);
        equal(g.coins,1000-48-90-80-100-30);
        equal(g.depot[0][1],1);
        const resumed=new Game(saved);
        const a=resumed.farm.fields[0];
        deepStrictEqual([a.level,a.variety,a.expansion,a.quality,a.soil],[1,1,1,1,1]);
        equal(a.plants.length,368);
        const cy=((h-1000)/2+70)*H/h;
        demo.down(652,cy);demo.up(652,cy);demo.tick(2);
        ok(!demo.upgradeOpen);equal(field.level,1);
        stand(f,0,'unload');demo.tick(.1);stand(f,0,'build');demo.tick(1.5);
        ok(demo.upgradeOpen);
        demo.down(300,30);demo.up(300,30);ok(!demo.upgradeOpen);
        ok(!drawFarm(demo).labels.some(s=>/新增|缺少|还差/.test(s)));
    }
});

test('independent upgrades have the same prices and caps on all farms and do not change player reach',()=>{
    const g=new Game(),f=g.farm;
    g.coins=100000;g.cash=78;
    const reach=f.reach;
    for(const [area,field] of f.fields.entries()){
        stand(f,area,'build');
        equal(field.plot.grow,32);
        for(const key of ['quality','expansion','variety','soil','house'] as const){
            for(const [level,cost] of upgradePrices[key].entries()){
                const info=g.upgradeInfo(area,key);
                equal(info.level,level);equal(info.cost,cost);
                const before=g.coins;
                ok(g.upgrade(area,key));
                equal(g.coins,before-cost);
                equal(g.upgradeInfo(area,key).current,info.next);
            }
            const balance=g.coins;
            ok(!g.upgrade(area,key));equal(g.coins,balance);
        }
        equal(field.plot.units,4);equal(field.plot.grow,20);
        equal(field.quality,3);equal(field.level,4);
        equal(f.reach,reach);equal(g.cash,78);
    }
});

test('hiring still requires 1.5 seconds, free slots and enough coins at start and finish',async()=>{
    const play=host(),demo=new FarmScreen(new Viewport(),play,async()=>{});
    const g=play.game,f=g.farm,field=f.fields[0];
    await demo.enter();
    field.level=2;g.coins=47;
    stand(f,0,0);demo.tick(.4);
    const short=drawFarm(demo);
    ok(!short.arc);ok(!short.labels.some(s=>s.includes('还差')));
    g.coins=100;demo.tick(2);equal(field.workers.length,0);
    stand(f,0,'unload');demo.tick(.1);stand(f,0,0);demo.tick(.75);
    ok(drawFarm(demo).arc);
    g.coins=47;demo.tick(.75);equal(field.workers.length,0);equal(g.coins,47);
    g.coins=108;
    stand(f,0,1);demo.tick(1);stand(f,0,0);demo.tick(1.4);
    equal(field.workers.length,0);
    demo.tick(.1);equal(field.workers.length,1);equal(g.coins,60);
    demo.tick(5);equal(field.workers.length,1);
    const back=new Game(g.save()),screen=new FarmScreen(new Viewport(),{game:back,sound(){},selectPage(){},persist(){}},async()=>{});
    await screen.enter();screen.tick(5);equal(back.farm.fields[0].workers.length,1);
    stand(f,0,1);demo.tick(1.5);
    equal(field.workers[1].job,1);equal(g.coins,0);
    ok(!drawFarm(demo).labels.some(s=>s.includes('已到岗')));
});

test('harvesting, delivering and regrowth are separate, even on a slow device',()=>{
    for(const fps of [10,60]){
        const g=new Game(),f=g.farm, field=f.fields[0];
        Object.assign(f.player,{x:field.gate.x,y:field.plot.top+430});
        const radius=225, center={...f.player};
        f.player.x+=radius;
        const steps=Math.round(2*Math.PI*radius*fps/309);
        for(let j=0;j<steps;j++){
            const a=(j+.5)*Math.PI*2/steps;
            advance(g,1/fps,-Math.sin(a),Math.cos(a)*depth,fps);
        }
        equal(f.pack,playerCapacity);
        const left=onGround(field);
        equal(left,0);equal(f.pack,field.gathered);
        equal(field.plants.filter(a=>a.readyAt>f.clock).length,playerCapacity);
        for(const plant of field.plants){
            const delta=Math.abs(distance(center,plant)-radius);
            if(delta>f.reach+5)equal(plant.readyAt,0);
        }
        const carried=f.pack;
        g.advance(34);
        equal(f.pack,carried);
        equal(onGround(field),left);
        ok(field.plants.every(a=>a.readyAt<=f.clock));
        const restored=new Game(g.save());
        equal(restored.farm.pack,carried);
        equal(onGround(restored.farm.fields[0]),left);
        const corn=restored.supplies[0];
        Object.assign(restored.farm.player,field.gate);
        advance(restored,.5,0,0,fps);
        ok(restored.farm.pack>0 && restored.farm.pack<carried);
        ok(restored.supplies[0]>corn);
        advance(restored,1.5,0,0,fps);
        equal(restored.farm.pack,0);
        equal(restored.supplies[0],corn+carried);
        equal(restored.farm.coins,0);
        equal(restored.farm.cash,carried);
        equal(onGround(restored.farm.fields[0]),left);
    }
});

test('a full backpack stops manual harvesting across reload and work resumes after unloading',t=>{
    t.mock.method(Date,'now',()=>1000000);
    equal(playerCapacity,128);
    const g=new Game(),f=g.farm,field=f.fields[0],plant=field.plants[0];
    f.bags[0]=playerCapacity;
    plant.ground=2;
    Object.assign(f.player,{x:plant.x,y:plant.y});
    equal(f.control(.1,1,0).harvested,false);
    ok(f.player.x>plant.x);
    equal(f.toolTime,0);equal(f.rewards.length,0);
    equal(field.gathered,0);equal(plant.ground,2);
    ok(field.plants.every(a=>a.readyAt<=f.clock));
    const resumed=new Game(g.save());
    ok(!resumed.loadFailed);
    resumed.advance(86400);
    const farm=resumed.farm,saved=farm.fields[0];
    equal(farm.control(.1,1,0).harvested,false);
    equal(onGround(saved),2);equal(saved.gathered,0);
    equal(farm.pack,playerCapacity);
    equal(resumed.cash,0);equal(resumed.supplies[0],0);
    stand(farm,0,'unload');
    advance(resumed,2.5);
    equal(farm.pack,0);
    Object.assign(farm.player,{x:plant.x,y:plant.y});
    ok(farm.control(1/60,1,0).harvested);
    ok(saved.gathered>0);
    equal(farm.pack,saved.gathered+2);
});

test('filling the last slot mid-swing keeps excess produce, stops the blade and leaves crews working',()=>{
    const g=new Game(),f=g.farm,field=f.fields[0];
    g.coins=10000;
    stand(f,0,'build');
    for(let i=0;i<3;i++)ok(g.upgrade(0,'variety'));
    const plant=field.plants[0];
    f.skills.bag=1;
    f.bags[0]=f.capacity-1;
    Object.assign(f.player,{x:plant.x,y:plant.y});
    ok(f.control(.1,1,0).harvested);
    equal(f.pack,f.capacity);equal(field.gathered,4);
    equal(plant.ground,3);equal(onGround(field),3);
    equal(f.toolTime,0);
    equal(field.plants.filter(a=>a.readyAt>f.clock).length,1);
    staff(g,0,0);
    g.advance(30);
    ok(field.gathered>4);
    equal(f.pack,f.capacity);
});

test('standing near a stack picks up only what fits across all crops, leaving distant stacks alone',()=>{
    const g=new Game(),f=g.farm,field=f.fields[0];

    const near=field.plants[0],far=field.plants[field.plot.cols-1];
    near.ground=5;far.ground=3;
    f.bags[1]=playerCapacity-2;
    Object.assign(f.player,{x:near.x,y:near.y});
    advance(g,.5);
    equal(f.bags[1],126);equal(f.bags[0],2);
    equal(near.ground,3);equal(far.ground,3);
    equal(field.gathered,0);equal(g.cash,0);
    stand(f,1,'unload');advance(g,2);
    equal(f.pack,2);equal(g.cash,126);
    Object.assign(f.player,{x:near.x,y:near.y});
    advance(g,1/30);
    equal(f.pack,5);equal(near.ground,0);equal(far.ground,3);
    ok(f.rewards.length>0);
});

test('a harvester sweeps the first row and reverses on the second without holding any produce',()=>{
    const g=new Game(),field=g.farm.fields[0],{cols}=field.plot;
    const [worker]=staff(g,0,0);
    const seen:number[]=[];
    for(let i=0;i<300 && seen.length<2*cols;i++) {
        g.advance(.25);
        equal(worker.bag,0);
        if(field.gathered===seen.length)continue;
        const next=field.plants.findIndex((a,j)=>a.ground && !seen.includes(j));
        ok(next>=0);
        seen.push(next);
    }
    const first=Array.from({length:cols},(_,k)=>k);
    deepStrictEqual(seen,[...first,...first.map(k=>2*cols-1-k)]);
    equal(onGround(field),2*cols);
    equal(g.farm.pack,0);equal(g.cash,0);
});

test('the player gets first pick of a fresh cut even if the carrier was hired before the harvester',()=>{
    const g=new Game(),f=g.farm,field=f.fields[0],plant=field.plants[0];
    const [carrier,harvester]=staff(g,0,1,0);
    for(const actor of [f.player,carrier,harvester])Object.assign(actor,{x:plant.x,y:plant.y});
    g.advance(.25,undefined,true);
    equal(field.gathered,1);equal(plant.ground,0);
    equal(f.bags[0],1);equal(carrier.bag,0);equal(harvester.bag,0);
    equal(g.cash,0);
});

test('carriers collect nearby ground goods in their own field, never taking from the player',()=>{
    equal(carrierCapacity,32);
    const g=new Game(),f=g.farm,field=f.fields[0];

    const [worker]=staff(g,0,1);
    const middle=Math.floor(field.plot.cols/2);
    const near=field.plants[middle],adjacent=field.plants[middle+1],other=field.plants[0];
    const outside=f.fields[1].plants[0];
    outside.ground=6;
    f.bags[0]=11;
    Object.assign(f.player,{x:near.x,y:near.y});
    g.advance(10,undefined,true);
    equal(f.pack,11);equal(g.cash,0);equal(worker.bag,0);
    stand(f,0,'build');
    Object.assign(worker,{x:near.x,y:near.y});
    near.ground=35;adjacent.ground=2;other.ground=4;
    g.advance(.25,undefined,true);
    equal(worker.bag,32);equal(near.ground,3);equal(other.ground,4);
    equal(g.cash,0);equal(g.supplies[0],0);
    for(let i=0;i<24 && !g.cash;i++)g.advance(.25,undefined,true);
    equal(g.cash,32);equal(g.supplies[0],32);
    equal(worker.bag,0);equal(near.ground,3);equal(other.ground,4);
    for(let i=0;i<40 && g.cash===32;i++)g.advance(.25,undefined,true);
    equal(g.cash,37);
    equal(near.ground,0);equal(adjacent.ground,0);equal(other.ground,4);
    g.advance(30,undefined,true);
    equal(onGround(field),0);equal(g.supplies[0],41);equal(g.cash,41);
    equal(outside.ground,6);equal(g.supplies[1],0);equal(f.pack,11);
});

test('two carriers can fill separate bags from the same pile without duplicating the player share',()=>{
    const g=new Game(),f=g.farm,field=f.fields[0],plant=field.plants[0];
    const carriers=staff(g,0,1,1);
    for(const actor of [f.player,...carriers])Object.assign(actor,{x:plant.x,y:plant.y});
    f.bags[0]=playerCapacity-1;
    plant.ground=66;
    g.advance(.25,undefined,true);
    equal(f.pack,playerCapacity);
    deepStrictEqual(carriers.map(w=>w.bag),[32,32]);
    equal(plant.ground,1);
    equal(g.cash,0);
    g.advance(15,undefined,true);
    equal(f.pack,playerCapacity);
    equal(plant.ground,0);
    equal(g.cash,65);equal(g.supplies[0],65);
});

test('the bridge is traversable and all plots are accessible without walking over water or buildings',()=>{
    const g=new Game(),f=g.farm;
    for(const p of plots) {
        ok(!walkable(p.x,p.y));ok(walkable(p.x,p.y+98));
    }
    ok(!walkable(4545,1872));
    ok(!walkable(4260,1710));
    ok(onBridge(4260,1470) && walkable(4260,1470));
    Object.assign(f.player,{x:4010,y:1470});advance(g,1.2,1,0);
    ok(f.player.x>4490);
    Object.assign(f.player,{x:4260,y:1470});advance(g,1,0,1);
    ok(onBridge(f.player.x,f.player.y) && f.player.y<=1521);
    for(const [i,field] of f.fields.entries()){
        field.open=true;
        ok(field.plants.every(p=>walkable(p.x,p.y)));
        for(const a of field.stations) {
            ok(walkable(a.x,a.y),field.plot.name);
            for(const b of field.stations)if(a!==b)ok(Math.hypot(a.x-b.x,(a.y-b.y)/ringDepth)>a.radius+b.radius);
        }
        stand(f,i,'unload');advance(g,2,0,1);
        ok(f.bags[i]>0,field.plot.name);
        stand(f,i,'unload');advance(g,2);
        ok(g.supplies[i]>0);
    }
});

test('construction spends only coins and recruits workers only after payment',()=>{
    const g=new Game(),f=g.farm;
    g.depot[0][1]=1;
    stand(f,0,'build');
    ok(!g.upgrade(0,'house'));equal(g.depot[0][1],1);
    stand(f,0,'unload');
    advance(g,4,0,1);advance(g,1,1,0);
    stand(f,0,'unload');advance(g,2);
    ok(!g.upgrade(0,'house'));
    stand(f,0,'build');
    const cash=g.cash;
    ok(cash>=96);
    equal(g.coins,0);
    ok(!g.upgrade(0,'house'));
    g.coins=48;
    ok(g.upgrade(0,'house'));equal(f.fields[0].workers.length,0);
    equal(g.depot[0][1],1);equal(f.fields[0].level,1);
    stand(f,0,0);
    ok(!f.hire(0,0));
    g.coins=48;
    ok(f.hire(0,0));ok(!f.hire(0,1));
    const ground=onGround(f.fields[0]);
    g.advance(20);ok(onGround(f.fields[0])>ground);
    equal(f.fields[0].workers[0].bag,0);
    equal(g.cash,cash);
    // Construction leaves the material depot untouched.
    f.coins=1000;g.depot[1][3]=1;
    stand(f,0,'build');
    ok(g.upgrade(0,'house'));equal(g.depot[1][2],0);equal(g.depot[1][3],1);
    stand(f,0,1);ok(f.hire(0,1));
    const before=g.supplies[0];
    g.advance(120);
    ok(g.supplies[0]>before);
    equal(g.cash,cash+g.supplies[0]-before);
    const field=f.fields[0];
    equal(field.gathered,onGround(field)+field.workers[1].bag+g.supplies[0]);
});

test('soil changes the next cycle only and quality applies when stored produce arrives',()=>{
    const g=new Game(),f=g.farm,field=f.fields[0],plant=field.plants[0];
    Object.assign(f.player,plant);f.control(.02,1,0);
    equal(plant.readyAt,32);equal(plant.cycle,32);
    const carried=f.pack;
    g.advance(1);
    stand(f,0,'build');g.coins=10000;
    for(let i=0;i<5;i++)ok(g.upgrade(0,'soil'));
    for(let i=0;i<3;i++){ok(g.upgrade(0,'quality'));ok(g.upgrade(0,'variety'))}
    equal(field.plot.grow,20);equal(plant.readyAt,32);equal(plant.cycle,32);
    const loaded=Farm.load(f.snapshot());
    equal(loaded.fields[0].plants[0].readyAt,32);
    stand(f,0,'unload');advance(g,2);equal(g.cash,4*carried);equal(g.supplies[0],carried);
    g.advance(30);Object.assign(f.player,plant);
    const before=field.gathered;
    f.control(.02,1,0);equal(plant.cycle,20);
    equal(plant.readyAt,f.clock+20);
    ok(f.pack>=4);equal(field.gathered-before,f.pack);
    equal(f.pack%4,0);
});

test('expansion retains each harvester target in both directions and all new plants enter the route',()=>{
    const g=new Game(),f=g.farm;
    g.coins=100000;
    for(const [area,field] of f.fields.entries()){
        const crew=staff(g,area,0,0);
        const {cols}=field.plot;
        crew[0].cursor=1;
        crew[1].cursor=cols+1;
        const targets=()=>crew.map(w=>{
            const n=field.plot.cols,row=Math.floor(w.cursor/n);
            return field.plants[row%2?(row+1)*n-1-w.cursor%n:w.cursor];
        });
        const old=targets();
        stand(f,area,'build');
        for(let step=0;step<3;step++){
            ok(g.upgrade(area,'expansion'));
            targets().forEach((a,i)=>equal(a,old[i]));
        }
    }
    g.advance(1000);
    for(const field of f.fields)ok(field.plants.every(a=>a.ground>0),field.plot.name);
});

test('workers deliver upgraded crops at local prices on the same schedule online and offline',t=>{
    t.mock.method(Date,'now',()=>1000000);
    const g=new Game(),f=g.farm;
    g.coins=100000;
    for(const area of [0,1,2,3])staff(g,area,0,1);
    g.advance(16);
    const arrivals=()=>f.fields.map(field=>field.gathered-onGround(field)-field.workers.reduce((n,w)=>n+w.bag,0));
    const baseline=arrivals(),initial=g.cash;
    for(const area of [1,2,3]){
        stand(f,area,'build');
        for(const key of ['soil','expansion','variety','quality'] as const)
            for(let level=0;level<area;level++)ok(g.upgrade(area,key));
    }
    const offline=new Game(g.save());
    offline.advance(900);g.advance(900,undefined,true);
    deepStrictEqual(JSON.parse(offline.save()),JSON.parse(g.save()));
    let cash=initial;
    for(const area of [0,1,2,3]){
        const landed=arrivals()[area];
        ok(landed>baseline[area]);
        cash+=(landed-baseline[area])*(1+area);
        const used=area<2 ? g.factory.totalStock-8 : 0;
        equal(landed,g.supplies[area]+used);
    }
    equal(g.cash,cash);
});

test('each farm has four slots with two per trade, including after reload',async()=>{
    const v=new Viewport(),play=host(),demo=new FarmScreen(v,play,async()=>{});
    const g=play.game,f=g.farm;
    g.coins=30000;
    await demo.enter();
    for(const [i,field] of f.fields.entries()){
        field.open=true;
        g.depot[0][1]=1;g.depot[1][2]=1;
        g.depot[0][3]=1;g.depot[1][3]=1;g.depot[2][3]=2;
        const before=g.coins;
        const first=i%2?1:0,second=first?0:1;
        for(const [slot,job] of ([first,first,second,second] as const).entries()){
            stand(f,i,'build');
            ok(g.upgrade(i,'house'));
            equal(field.level,slot+1);
            if(slot>=2){
                const balance=g.coins;
                stand(f,i,first);
                equal(f.station?.action,first);
                ok(!f.hire(i,first));
                equal(g.coins,balance);
            }
            stand(f,i,job);
            ok(f.hire(i,job));
            equal(f.station?.action,job);
            ok(!f.hire(i,job));
        }
        equal(before-g.coins,upgradePrices.house.reduce<number>((a,b)=>a+b,0)+216);
        equal(field.workers.length,4);
        for(const job of [0,1])equal(field.workers.filter(w=>w.job===job).length,2);
    }
    for(const field of f.fields)deepStrictEqual(field.stations.map(s=>s.action),['unload','build',0,1]);
    stand(f,0,'unload');demo.tick(.1);
    const {labels,images}=drawFarm(demo);
    ok(!images.has('stationTeam'));
    ok(!labels.some(s=>/岗位状态|岗位 \d|在岗|空岗/.test(s)));
    const saved=new Game(g.save());
    ok(!saved.loadFailed);
    equal(saved.coins,g.coins);
    saved.advance(120);
    for(const [i,field] of saved.farm.fields.entries()){
        equal(field.level,4);
        equal(field.workers.length,4);
        ok(saved.supplies[i]>0);
    }
});

test('restored bags show an actual carried crop and reject impossible loads or wrong destinations',()=>{
    const g=new Game();
    g.farm.fields.forEach(field=>field.open=true);
    g.farm.bags[2]=50;g.farm.bags[5]=70;g.farm.packArea=5;
    const data=JSON.parse(g.save());
    equal(new Game(JSON.stringify(data)).farm.packArea,5);
    delete data.farm.packArea;
    equal(new Game(JSON.stringify(data)).farm.packArea,2);
    data.farm.bags[5]=79;
    ok(new Game(JSON.stringify(data)).loadFailed);
    stand(g.farm,2,'unload');advance(g,.2);
    const flight=JSON.parse(g.save());
    flight.farm.shipments[0].area=3;
    ok(new Game(JSON.stringify(flight)).loadFailed);
});

test('new saves reject more than two workers per occupation',()=>{
    for(const job of [0,1] as const){
        const g=new Game(),field=g.farm.fields[0];
        field.level=3;
        g.coins=10;
        g.farm.bags[0]=3;
        const data=JSON.parse(g.save());
        data.farm.fields[0].workers=[1,2,3].map(cursor=>({...field.gate,job,cursor,bag:0,right:true,
            speedLevel:0,skillLevel:0,actionTime:0}));
        const loaded=new Game(JSON.stringify(data));
        ok(loaded.loadFailed);
        equal(loaded.coins,0);
        equal(loaded.cash,0);
    }
});

test('long offline catch-up matches individual beats across fields and crew sizes',t=>{
    t.mock.method(Date,'now',()=>1000000);
    const g=new Game(), f=g.farm;
    g.coins=5000;

    const teams=[[0,1],[1,0],[0,0,1],[1,0,1],[0,1,1,0],[0],[1]] as const;
    for(const [i,jobs] of teams.entries()) {
        f.fields[i].level=jobs.length;
        for(const job of jobs) {
            stand(f,i,job);
            ok(f.hire(i,job));
        }
    }
    stand(f,0,'unload');
    g.advance(7.125);
    const slow=new Game(g.save()), duration=6*3600;
    g.advance(duration);
    for(let second=0;second<duration;second+=15)slow.advance(15,undefined,true);
    deepStrictEqual(JSON.parse(g.save()),JSON.parse(slow.save()));
    const used=g.factory.totalStock-8;
    equal(g.cash,g.supplies.reduce((a,b)=>a+b,0)+2*used);
    ok(g.supplies.slice(0,5).every(n=>n>512));
    deepStrictEqual(g.supplies.slice(5),[0,0]);
    for(const [i,field] of f.fields.entries()) {
        const held=field.workers.reduce((sum,w)=>sum+w.bag,0);
        equal(field.gathered,g.supplies[i]+held+onGround(field)+(i<2?used:0));
    }
    ok(onGround(f.fields[5])>f.fields[5].plants.length);
});

test('the player station never auto-buys and the next hire still needs a free slot and payment',async()=>{
    const v=new Viewport(),play=host();
    const demo=new FarmScreen(v,play,async()=>{});
    const g=play.game,f=g.farm,field=f.fields[0];
    await demo.enter();
    stand(f,0,'unload');
    f.coins=112;
    field.level=1;
    stand(f,0,0);demo.tick(1.5);
    g.advance(30);
    const ground=onGround(field);
    ok(ground>16);
    equal(field.workers[0].bag,0);
    Object.assign(f.player,{x:2622,y:1983});
    demo.tick(2);
    equal(f.station?.action,'player');
    ok(demo.upgradeOpen);equal(g.coins,64);
    demo.down(652,237);demo.up(652,237);
    ok(!demo.upgradeOpen);
    ok(!drawFarm(demo).labels.some(s=>s.includes('岗位状态')));
    equal(field.workers.length,1);
    equal(field.workers[0].bag,0);
    ok(onGround(field)>ground);
    stand(f,0,1);demo.tick(1.5);
    equal(field.workers.length,1);
    equal(f.coins,64);
    field.level++;
    stand(f,0,1);demo.tick(1.5);
    equal(f.coins,4);
    const saved=new Game(g.save());
    ok(!saved.loadFailed);
    deepStrictEqual(saved.farm.fields[0].workers.map(w=>w.job),[0,1]);
    saved.advance(5000);
    ok(saved.supplies[0]>512);
    const before=saved.farm.clock;
    const stock=saved.supplies[0];
    saved.advanceTime(8*3600);
    equal(saved.farm.clock,before+8*3600);
    ok(saved.supplies[0]>stock);
    equal(saved.cash,saved.supplies[0]);
    ok(!new Game(saved.save()).loadFailed);
});

test('five player upgrades persist only on confirmed taps and scale real motion and swings',async()=>{
    let save='';
    const play=host(s=>save=s),demo=new FarmScreen(new Viewport(),play,async()=>{});
    const g=play.game,f=g.farm;
    await demo.enter();
    f.coins=30000;
    ok(!f.trainPlayer('bag'));
    Object.assign(f.player,{x:playerStation.x,y:playerStation.y});
    demo.tick(1.5);
    const {labels}=drawFarm(demo);
    equal(labels.filter(label=>label==='升级').length,5);
    ok(!labels.includes('卸货速度'));
    demo.down(604,381);demo.up(604,549);
    demo.down(604,381);demo.cancel();demo.up(604,381);
    equal(g.coins,30000);
    for(const [i,key] of (['bag','speed','reach','swing','pickup'] as const).entries()){
        const y=381+168*i;
        for(let level=0;level<(i?5:10);level++) {
            const cost=playerInfo(f,key).cost,before=g.coins;
            demo.down(604,y);demo.up(604,y);
            equal(g.coins,before-cost);
            equal(f.skills[key],level+1);
            deepStrictEqual(JSON.parse(save).farm.skills,f.skills);
        }
        const before=g.coins;
        demo.down(604,y);demo.up(604,y);
        equal(g.coins,before);
    }
    const loaded=new Game(save),farm=loaded.farm;
    equal(farm.capacity,1024);equal(farm.reach,200);equal(farm.pickupReach,260);
    const base=new Farm();
    for(const model of [base,farm]) {
        Object.assign(model.player,terrain.spawn);
        model.toolTime=.2;
        model.control(1/60,1,0);
    }
    ok(Math.abs(farm.steps-1.5*base.steps)<1e-6);
    ok(Math.abs(farm.swing-1.5*base.swing)<1e-6);
});

test('legacy unloading levels are ignored without changing progress, coins or base unloading time',t=>{
    t.mock.method(Date,'now',()=>100000);
    const g=new Game(),f=g.farm;
    g.coins=127;
    f.skills.bag=10;f.skills.speed=2;
    f.bags[0]=1024;stand(f,0,'unload');
    const legacy=JSON.parse(g.save());
    legacy.farm.skills.unload=5;
    const loaded=new Game(JSON.stringify(legacy));
    ok(!loaded.loadFailed);
    deepStrictEqual(JSON.parse(loaded.save()),JSON.parse(g.save()));
    advance(loaded,1.95,0,0,60);
    ok(loaded.cash<1024);
    advance(loaded,.05,0,0,60);
    equal(loaded.cash,1024);equal(loaded.supplies[0],1024);equal(loaded.farm.pack,0);
});

test('blade reach can outgrow pickup reach and leaves harvested piles on the ground',()=>{
    const f=new Farm(),plant=f.fields[0].plants[6];
    f.skills.reach=5;
    Object.assign(f.player,{x:plant.x-185,y:plant.y});
    f.toolTime=.2;f.swing=-.25;
    f.control(1/60,1,0);
    ok(plant.readyAt>0);
    equal(plant.ground,1);
    const before=f.pack;
    f.skills.pickup=2;
    f.control(1/60);
    equal(plant.ground,0);ok(f.pack>before);
});

test('each trade opens its own training after the first hire and requires a tap to hire the second',async()=>{
    for(const job of [0,1] as const){
        const play=host(),f=play.game.farm,field=f.fields[0];
        const demo=new FarmScreen(new Viewport(),play,async()=>{});
        await demo.enter();
        const tap=(y:number)=>{demo.down(604,y);demo.up(604,y)};
        f.coins=1000;field.level=2;
        stand(f,0,job);
        ok(!f.trainField(0,job));ok(!f.trainWorker(0,job,0,'speed'));
        demo.tick(1.49);equal(field.workers.length,0);
        demo.tick(.01);demo.tick(3);
        equal(field.workers.length,1);ok(!demo.upgradeOpen);
        stand(f,0,'unload');demo.tick(.1);
        stand(f,0,job);demo.tick(1.5);
        ok(demo.upgradeOpen);
        equal(f.coins,1000-hirePrice[job]);
        ok(!f.trainField(0,job?0:1));ok(!f.trainField(1,job));
        tap(387);tap(533);tap(1051);tap(770);tap(770);
        equal(field.workers.length,2);
        equal(f.coins,1000-2*hirePrice[job]-130);
        deepStrictEqual(field.training,job?[0,1]:[1,0]);
        deepStrictEqual(field.workers.map(w=>[w.speedLevel,w.skillLevel]),[[1,1],[0,0]]);
        tap(843);
        deepStrictEqual(field.workers.map(w=>w.skillLevel),[1,1]);
        demo.down(652,237);demo.up(652,237);
        demo.tick(1.6);ok(!demo.upgradeOpen);
        stand(f,0,'unload');demo.tick(.1);
        stand(f,0,job);demo.tick(1.5);
        ok(demo.upgradeOpen);
        tap(1051);equal(field.training[job],2);
        f.coins=0;tap(387);equal(field.workers[0].speedLevel,1);
    }
});

test('circular crew harvests apply at the end of the action and skip immature plants',()=>{
    const g=new Game(),f=g.farm;
    g.coins=30000;
    for(const [i,field] of f.fields.entries()) {
        const [w]=staff(g,i,0);
        for(let n=0;n<3;n++)ok(f.trainField(i,0));
        ok(!f.trainField(i,0));
        ok(field.radii.every((r,j)=>!j||r>field.radii[j-1]));
        const plant=field.plants[0];
        field.plants[1].readyAt=10;
        w.x=plant.x-20;w.y=plant.y;
    }
    g.advance(.25);
    for(const field of f.fields) {
        equal(field.gathered,0);
        ok(field.workers[0].actionTime>0);
    }
    g.advance(.25);
    for(const field of f.fields) {
        const center=field.plants[0],r=fieldRadius(field,0);
        field.plants.forEach((a,j)=>equal(a.ground,Number(j!==1 && distance(center,a)<=r)));
    }
});

test('individual harvest speed changes the time of the first cut without improving range',()=>{
    for(const trained of [false,true]){
        const g=new Game(),f=g.farm,[w]=staff(g,0,0);
        f.coins=500;
        if(trained)for(let n=0;n<5;n++)ok(f.trainWorker(0,0,0,'skill'));
        const field=f.fields[0],plant=field.plants[0];
        w.x=plant.x-20;w.y=plant.y;
        g.advance(.25);
        equal(field.gathered,trained?1:0);
        equal(fieldRadius(field,0),0);
        g.advance(.25);
        equal(field.gathered,1);
    }
});

test('field pickup training expands direct collection without extending the search for another load',()=>{
    for(const distance of [150,210])for(const trained of [false,true]) {
        const g=new Game(),f=g.farm,[w]=staff(g,0,1);
        f.coins=1000;
        if(trained)for(let n=0;n<3;n++)ok(f.trainField(0,1));
        const plant=f.fields[0].plants[5];
        w.x=plant.x-distance;w.y=plant.y;w.bag=1;
        plant.ground=5;
        g.advance(.25);
        equal(w.bag,trained&&distance===150?6:1);
        if(distance===210)ok(w.returning);
    }
});

test('carrier capacity, speed and timed transfers survive reload without early or duplicate payment',t=>{
    t.mock.method(Date,'now',()=>100000);
    const g=new Game(),f=g.farm,[w]=staff(g,0,1);
    f.coins=3000;
    const speed=workerSpeed(w);
    for(let i=0;i<5;i++){
        ok(f.trainWorker(0,1,0,'speed'));ok(f.trainWorker(0,1,0,'skill'));
    }
    equal(workerSpeed(w),speed*1.5);equal(workerSkill(w),128);
    ok(!f.trainWorker(0,1,0,'skill'));
    const field=f.fields[0],a=field.plants[0];
    a.ground=150;w.x=a.x;w.y=a.y;
    g.advance(.25);
    equal(w.bag,128);equal(a.ground,22);equal(g.cash,0);
    w.x=field.gate.x;w.y=field.gate.y;
    g.advance(.25);
    equal(g.cash,0);ok(w.actionTime>0);
    const next=new Game(g.save());
    ok(!next.loadFailed);equal(next.cash,0);
    next.advance(.25);
    equal(next.cash,128);equal(next.supplies[0],128);
    next.advance(20);
    equal(next.cash,150);
});

test('complete farm saves retain progress and invalid training is rejected',t=>{
    t.mock.method(Date,'now',()=>100000);
    const g=new Game(),f=g.farm;
    staff(g,0,1,0);
    f.coins=500;stand(f,0,'build');
    ok(g.upgrade(0,'expansion'));ok(g.upgrade(0,'quality'));
    g.advance(65);
    const loaded=new Game(g.save());
    ok(!loaded.loadFailed);
    deepStrictEqual(JSON.parse(loaded.save()),JSON.parse(g.save()));
    for(const mutate of [
        s=>s.skills.bag=11, s=>s.fields[0].training[0]=4,
        s=>s.fields[0].workers[1].speedLevel=-1,s=>s.fields[0].workers[0].skillLevel=6,
        s=>s.fields[0].workers[0].actionTime=1,s=>s.fields[1].training[0]=1,
    ] as ((s:ReturnType<Farm['snapshot']>)=>void)[]) {
        const bad=JSON.parse(loaded.save());mutate(bad.farm);
        ok(new Game(JSON.stringify(bad)).loadFailed);
    }
});

test('resuming after an hour preserves pending deliveries, trained crews and every remaining pile',t=>{
    let now=100000;
    t.mock.method(Date,'now',()=>now);
    const g=new Game(),f=g.farm;

    for(const area of [0,2,5]){
        const team=staff(g,area,0,1,1,0);
        f.coins=30000;
        stand(f,area,'build');
        for(const key of ['expansion','variety','soil','quality'] as const)while(g.upgrade(area,key)){}
        f.fields[area].training=[3,3];
        for(const w of team)w.speedLevel=w.skillLevel=5;
    }
    f.bags[0]=128;stand(f,0,'unload');
    advance(g,.2);ok(f.shipments.length>0);
    const original=g.save();
    now+=3600*1000;
    const resumed=new Game(original);
    g.advance(3600,undefined,true);
    deepStrictEqual(JSON.parse(resumed.save()),JSON.parse(g.save()));
    ok(resumed.farm.fields.every(field=>!field.pileRows));
});

test('only the final hand-delivered batch vibrates, even after leaving the station',async()=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let pulses=0;
    const demo=new FarmScreen(v,play,async()=>{},()=>pulses++);
    await demo.enter();
    stand(f,0,'unload');
    f.bags[0]=4;f.bags[2]=6;
    demo.tick(.5);
    equal(f.pack,6);ok(f.shipments.length);equal(pulses,0);
    stand(f,2,'build');demo.tick(.1);
    equal(f.shipments.length,0);equal(pulses,1);
    demo.tick(.2);equal(pulses,1);
    stand(f,0,'unload');f.bags[0]=30;
    demo.tick(.3);stand(f,0,'build');demo.tick(1);
    ok(f.pack>0);equal(pulses,1);
    stand(f,0,'unload');demo.tick(2);
    equal(f.pack,6);equal(pulses,2);
});

test('the open pasture loads when needed without route or harvest instructions',async()=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let finish!:()=>void;
    const loading=new Promise<void>(resolve=>{finish=resolve});
    const demo=new FarmScreen(v,play,async()=>{},undefined,()=>loading);
    stand(f,0,'unload');await demo.enter();
    demo.magnify(.65);
    f.bags[0]=1;demo.tick(1);
    const distant=drawFarm(demo);
    ok(demo.ready && f.fields[1].open);
    ok(!distant.images.has('farm38') && !distant.labels.some(s => s.includes('沿路')));
    for(const id of distant.images.keys())if(farmArt[id])ok(!extraFarmPages.has(farmArt[id].page),id);
    stand(f,1,'unload');await demo.enter();
    ok(!demo.ready && drawFarm(demo).labels.includes('合 成'));
    finish();await loading;
    ok(demo.ready && drawFarm(demo).images.has('rgTurf'));
    ok(!drawFarm(demo).labels.some(s=>s.includes('向下走')));
    advance(play.game,2,0,1);ok(f.bags[1]>0);
    stand(f,1,'unload');await demo.enter();demo.tick(2);
    equal(f.pack,0);
    ok(!drawFarm(demo).images.has('farm38'));
});

test('junctions stay free of signs and direction arrows with missing supplies or a full bag',async()=>{
    const v=new Viewport(),play=gameScreen(v),demo=new FarmScreen(v,play,async()=>{});
    const g=play.game,f=g.farm;
    g.factory.state.supplies.fill(0);
    ok(g.factory.shortage(0));
    for(const amount of [0,7]) {
        f.bags[0]=amount;
        for(const [x,y] of Object.values(terrain.navigation.nodes)) {
            Object.assign(f.player,{x,y});
            await demo.enter();
            const {images,labels}=drawFarm(demo);
            ok(!images.has('rgSign') && !images.has('farm38') && !images.has('farmToast'));
            ok(!labels.some(s=>/沿路|过桥|指路|光圈/.test(s)));
        }
    }
});

test('a prepaid batch can still arrive when the ingredient stock displays zero',()=>{
    const f=new Factory();
    f.deliverSupplies([1,1,0,0,0,0,0]);
    equal(f.state.supplies[0],0);
    ok(f.nextArrival(0)!>0);
    f.advance(100);
    equal(f.info(0).stock,9);
    equal(f.nextArrival(0),null);
    ok(f.apply(0,'rank'));
    f.deliverSupplies([1,1,0,0,0,0,0]);
    equal(f.nextArrival(0),null);
    f.deliverSupplies([1,1,0,0,0,0,0]);
    ok(f.nextArrival(0)!>0);
});

test('finite paired input skips missing flavours, resumes on delivery and cannot spend corn twice',()=>{
    const f=new Factory();
    for(const p of PRODUCTS.slice(1))ok(f.apply(p,'repair'));
    f.deliverSupplies([64,0,0,0,0,0,0]);
    f.advance(2000);
    ok(f.shortage(1).includes('甘蔗'));
    equal(f.info(1).stock,8);
    f.deliverSupplies([0,0,3,0,0,0,0]);
    f.advance(200);
    equal(f.info(1).stock,11);
    f.deliverSupplies([0,0,0,100,100,100,100]);
    f.advance(3000);
    equal(f.state.supplies[0],0);
    equal(f.totalStock,6*8+64);
    equal(f.nextArrival(),null);
    const fresh=new Factory(f.state);
    fresh.deliverSupplies([4,0,0,0,0,0,0]);
    fresh.advance(200);
    for(const p of PRODUCTS.slice(2))ok(fresh.info(p).stock>f.info(p).stock);
    equal(fresh.totalStock,f.totalStock+4);
});

test('a full board can bank a delivery, reclaim space and stash a material without affecting an order',()=>{
    const g=new Game();
    g.board=g.board.map(c=>c??{kind:'goods',product:0,level:1});
    g.board[23]={kind:'goods',product:0,level:6};
    ok(g.deliver(g.current()[0]));
    equal(g.storedMaterials,0);
    g.depot[0][0]=4;
    const cell=g.withdraw(0,1);
    equal(cell,23);equal(g.withdraw(0,1),-1);equal(g.depot[0][0],3);
    ok(!g.discard(cell));ok(g.stow(cell));equal(g.depot[0][0],4);
    equal(g.fire(31),23);
    ok(!new Game(g.save()).loadFailed);
});

test('the former map button is free for movement and the farm shares board time and saves at all heights',async()=>{
    for(const pad of [0,256,466]){
        const v=new Viewport();v.fitDouyin(750,H+pad);
        let saved='',pulses=0;
        const play=gameScreen(v,s=>saved=s);
        const demo=new FarmScreen(v,play,async()=>{},()=>pulses++);
        play.openFarm=()=>{void demo.enter()};
        const r=recorder(), y=(a:number)=>a*H/(H+pad);
        play.render(r.p);
        const [x,z]=r.labels.get('农 庄')!;
        play.down(x,y(z));play.up(x,y(z));await Promise.resolve();
        ok(demo.active);
        demo.down(345,y(875));demo.move(345,y(955));
        for(let j=0;j<40;j++)demo.tick(.05);
        demo.cancel();ok(pulses>0 && pulses<=10);
        const taps=pulses;const bag=play.game.farm.pack;
        const tap=(x:number,b:number)=>{demo.down(x,y(b));demo.up(x,y(b))};
        const bottom=tabTop(v.extra,v.menuRow);
        demo.down(658,y(bottom-170));
        deepStrictEqual(drawFarm(demo).images.get('farm34')!.map(Math.round),[658,bottom-170]);
        demo.move(658,y(H+pad-46));demo.up(658,y(H+pad-46));demo.tick(60);
        ok(demo.active);
        equal(play.game.factory.totalStock,8);
        equal(taps,pulses);
        ok(!drawFarm(demo).labels.some(label=>label.includes('地图')));
        equal(play.game.farm.pack,bag);
        stand(play.game.farm,0,'unload');demo.tick(2);
        equal(play.game.farm.pack,0);ok(bag>0);
        equal(pulses,taps+1);
        tap(68,39);ok(demo.active);
        ok(!drawFarm(demo).labels.some(s=>s.includes('赚金币')));
        tap(375,H+pad-60);ok(!demo.active);
        const restored=new Game(saved);
        ok(!restored.loadFailed);
        equal(restored.farm.coins,play.game.farm.coins);
        equal(restored.factory.totalStock,play.game.factory.totalStock);
    }
});

test('farm pages fit the real texture bounds, with an exit available even on load failure', async t=>{
    const dimensions = new Map<string, number[]>();
    for (const dir of ['farm', 'farm-extra']) for (const name of readdirSync('assets/'+dir)) {
        if (!/\.(png|jpg|webp)$/.test(name)) continue;
        const path = 'assets/'+dir+'/'+name;
        const page = name.split('.')[0];
        equal(dir, extraFarmPages.has(page) ? 'farm-extra' : 'farm', name);
        const meta = JSON.parse(readFileSync(path+'.meta','utf8'));
        const {width,height}=await sharp(path).metadata();
        equal(meta.subMetas['6c48a'].importer,'texture');
        if (meta.subMetas.f9941) {
            const {rawWidth,rawHeight}=meta.subMetas.f9941.userData;
            equal(width,rawWidth);
            equal(height,rawHeight);
        }
        dimensions.set(page,[width,height]);
    }
    for(const [id,{page,rect:[x,y,w,h]}] of Object.entries(farmArt)){
        const [width,height] = dimensions.get(page)!;
        ok(x>=0 && y>=0 && w>0 && h>0 && x+w<=width && y+h<=height,id);
    }
    const painted=new Set<string>(), labels=new Set<string>();
    const draw={art(){},box(){},path(){},text(label:string){labels.add(label)},
        image(id:string,x:number,y:number,w:number,h:number){
            ok(farmArt[id] && Number.isFinite(x+y+w+h) && w>0 && h>0);
            painted.add(id);
        }} as unknown as Drawing;
    let fail=true;
    const warning=t.mock.method(console,'warn',()=>{});
    const v=new Viewport();
    const play=gameScreen(v),f=play.game.farm;
    const demo=new FarmScreen(v,play,async()=>{
        if(fail)throw Error('simulated missing texture');
    });
    await demo.enter();
    demo.render(draw);
    equal(warning.mock.calls.length,1);
    ok(labels.has('重新加载') && labels.has('合 成') && labels.has('工 坊') && labels.has('农 庄'));
    ok(!labels.has('返回'));
    fail=false;
    await demo.enter();
    demo.render(draw);
    ok(!labels.has('地图') && !labels.has('拖动摇杆，自动收割'));
    for(const id of ['rgLand','rgApron','cornSoil','rgBarnOld','row0ripe0','farm16','farm34'])ok(painted.has(id),id);
    for(const scene of terrain.fields) {
        const field=f.fields[scene.area];
        Object.assign(f.player,field.gate);
        await demo.enter();painted.clear();demo.render(draw);
        ok(painted.has(scene.building.closed.frame));
        const row='row'+scene.area+'ripe';
        const plants=()=>[...painted].filter(id=>scene.plot.dx>100
            ? id.replace(/[012]$/,'')===scene.crop.ripe : id.startsWith(row));
        ok(!painted.has('rgBrush'));
        ok(field.open && plants().length,scene.name);
        field.open=true;
        painted.clear();demo.render(draw);
        ok(!painted.has('rgBrush') && plants().length,scene.name);
        field.level=1;
        painted.clear();demo.render(draw);
        ok(painted.has(scene.building.restored.frame),scene.name);
        ok(plants().length,scene.name);
        if(scene.building.rotor)ok(painted.has(scene.building.rotor.frame));
        f.player.y=scene.plot.top;
        await demo.enter();painted.clear();demo.render(draw);
        ok(plants().some(id=>scene.plot.dx>100||id.includes('-')),scene.crop.ripe);
    }
    Object.assign(f.player,{x:4260,y:1470});
    await demo.enter();painted.clear();demo.render(draw);
    const order=[...painted];
    ok(order.includes('rgBridge') && order.indexOf('rgBridge')<order.indexOf('farm16'));
    ok(order.indexOf('rgRailFront')>order.indexOf('farm16'));
});

test('debug speed advances worker and crop time but preserves manual interactions and shipments',async t=>{
    t.mock.method(Date,'now',()=>100000);
    for(const rate of [1,4,16] as const){
        const play=host(),g=play.game,f=g.farm;
        const screen=new FarmScreen(new Viewport(),play,async()=>{});
        g.speed=rate;
        await screen.enter();
        stand(f,0,'build');
        screen.tick(1.49);ok(!screen.upgradeOpen);
        screen.tick(.01);ok(screen.upgradeOpen);
        screen.down(652,237);screen.up(652,237);
        stand(f,0,'unload');
        f.bags[0]=128;
        advance(g,.25,0,0,60);
        equal(g.cash,0);ok(f.shipments.length);
        const resumed=new Game(g.save());
        ok(!resumed.loadFailed);
        resumed.advance(.14);equal(resumed.cash,0);
        resumed.advance(.02);ok(resumed.cash>0);
        advance(g,1.5,0,0,60);ok(g.cash<128);
        advance(g,.25,0,0,60);
        equal(g.cash,128);equal(g.supplies[0],128);
        equal(f.shipments.length,0);
        ok(Math.abs(f.clock-3.5*rate)<1e-6);
        ok(Math.abs(f.visualClock-3.5)<1e-6);
        staff(g,1,0);
        const field=f.fields[1];
        const simulation=Farm.load(f.snapshot());
        g.advance(15);
        for(const _ of simulation.offline(15*rate)){}
        equal(field.gathered,simulation.fields[1].gathered);
        ok(field.gathered>0);
    }
});

test('switching away from farm training closes the panel without moving the player or spending',async()=>{
    const play=host(),f=play.game.farm;
    const screen=new FarmScreen(new Viewport(),play,async()=>{});
    Object.assign(f.player,playerStation);
    await screen.enter();
    screen.magnify(1.35);
    const original=drawFarm(screen).images.get('rgLand');
    screen.tick(1.5);ok(screen.upgradeOpen);
    const pos={...f.player};
    screen.down(375,H-60);screen.up(375,H-60);
    ok(!screen.active&&!screen.upgradeOpen);
    await screen.enter();
    deepStrictEqual(drawFarm(screen).images.get('rgLand'),original);
    deepStrictEqual(f.player,pos);equal(f.coins,0);
});

test('initial and developed presets restore correctly and cap offline play at eight hours',t=>{
    let now=100000;
    t.mock.method(Date,'now',()=>now);
    for(const [i,preset] of (['start','middle','late','complete'] as const).entries()){
        const g=Game.preset(preset), start=g.save();
        const staff=g.farm.fields.reduce((count,f)=>count+f.workers.length,0);
        equal(staff,[0,8,21,28][i]);
        now+=24*3600*1000;
        const restored=new Game(start);
        ok(!restored.loadFailed);
        equal(restored.farm.clock,8*3600);
        if(staff)ok(restored.cash>g.cash);
        const again=new Game(restored.save());
        ok(!again.loadFailed);
        equal(again.farm.clock,restored.farm.clock);
        equal(again.cash,restored.cash);
        deepStrictEqual(again.supplies,restored.supplies);
    }
});
