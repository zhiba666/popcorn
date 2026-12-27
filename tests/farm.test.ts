import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import { Farm, farmToSupply, newWorker, flightSeconds, gateRadius, harvestKinds, loaderStation, ringDepth,
    stationVisible } from '../cocos/assets/scripts/farm/Farm';
import { construction, harvest, startingCoins, startingCash } from '../cocos/assets/scripts/farm/FarmGrowth';
import { distance, fields, gridIndex, layout, onRoad, roads } from '../cocos/assets/scripts/farm/FarmMap';
import { recipe } from '../cocos/assets/scripts/farm/FarmLine';
import { cropSizes, sceneSlots } from '../cocos/assets/scripts/farm/FarmData';
import type { FarmStation, Field } from '../cocos/assets/scripts/farm/Farm';
import { Game, offlineLimit } from '../cocos/assets/scripts/Game';
import { FarmScreen } from '../cocos/assets/scripts/farm/FarmScreen';
import { crops, harvestEffects } from '../cocos/assets/scripts/farm/FarmHarvest';
import type { Brush } from '../cocos/assets/scripts/farm/FarmSprites';
import { farmArt } from '../cocos/assets/scripts/farm/FarmView';
import { H, W, Viewport } from '../cocos/assets/scripts/Viewport';
import type { Drawing } from '../cocos/assets/scripts/Decor';

import { tabTop } from '../cocos/assets/scripts/ui/Navigation';
import { Play } from '../cocos/assets/scripts/Play';
import { cues, type GameCue } from '../cocos/assets/scripts/SoundDesign';
import { recorder, resourcesArt } from './cocosDrawing';

import { defaultFarmScale, extraFarmPages } from '../cocos/assets/scripts/farm/FarmFieldArt';

function gameScreen(v:Viewport,save=(s:string)=>{}) {
    return new Play({save,sound(){},music(){}},undefined,v);
}
function advance(g:Game, seconds:number, dx=0,dy=0,fps=30) {
    for(let i=0;i<Math.round(seconds*fps);i++){
        g.farm.control(1/fps,dx,dy);
        g.advance(1/fps,true);
    }
}
function host(save=(s:string)=>{}, saved?:string) {
    const game = new Game(saved); return {game, cue(){}, selectPage(){}, persist(){save(game.save())}};
}
function stand(f:Farm,i:number,action:FarmStation['action']|'unload'|'pickup'|'dispatch') {
    const {pickup,intake}=layout.fields[i];
    const point=action==='unload'?intake:action==='pickup'?pickup:
        action==='dispatch'?layout.dispatch:action==='loader'?layout.loader:
        f.fields[i].stations.find(s=>s.action===action)!;
    f.player.x=point.x;
    f.player.y=point.y;
}

function onGround(field:Field) {
    return field.plants.reduce((sum,plant)=>sum+plant.ground,0);
}

function drawFarm(demo:FarmScreen) {
    const images=new Map<string,number[]>(),labels:string[]=[],arcs:number[][][]=[];
    demo.render({
        image(id:string,x:number,y:number,w:number) {
            if(id!=='farm36'||w>=2*gateRadius*defaultFarmScale)images.set(id,[x,y]);
        },
        text(label:string) { labels.push(label); },
        path(points:number[][],color:string) { if(color==='#144737')arcs.push(points); },
        art(sheet:string,index:number,x:number,y:number) { images.set(sheet+index,[x,y]); },
        box(){},
    } as unknown as Drawing);
    return {images,labels,arc:arcs[0]};
}


function openAll(g: Game) {
    for (const field of g.farm.fields) field.open = true;
}
function automate(g: Game) {
    openAll(g);
    for (const field of g.farm.fields) {
        field.line.mill = true;
        field.workers = construction.worker.map((_, i) => newWorker(field, i));
    }
}

test('all eight fields pulse on each hit and play their harvest sound only when crops drop',async()=>{
    deepStrictEqual(harvestKinds,['corn','milk','cane','berry','rice','nut','wheat','cocoa']);
    for(const [i,kind] of harvestKinds.entries()){
        const heard:GameCue[]=[];
        let pulses=0;
        const play={game:new Game(),cue(event:GameCue){heard.push(event)},persist(){},selectPage(){}};
        const demo=new FarmScreen(new Viewport(),play,async()=>{},()=>pulses++),f=play.game.farm,field=f.fields[i];
        openAll(play.game);
        field.line.mill=true;
        const plant=field.plants[0];
        Object.assign(f.player,{x:plant.x,y:plant.y});
        await demo.enter();
        demo.tick(.05);
        ok(f.durability(plant)>0&&f.durability(plant)<1);
        equal(pulses,1,kind);
        equal(f.pack,0);
        equal(f.toolKind,kind);
        const {images}=drawFarm(demo);
        const usesBlade=['corn','cane','rice','wheat'].includes(kind);
        equal(images.has('farm48'),usesBlade,kind);
        for(let tick=0;tick<11;tick++)demo.tick(1/30);
        equal(pulses,2,kind);
        equal(heard.length,0,kind);
        for(let tick=0;tick<50&&!f.pack;tick++)demo.tick(1/30);
        ok(f.pack>0,kind);
        equal(pulses,3,kind);
        equal(f.pack,field.gathered);
        equal(field.gathered,field.plants.filter(p=>p.readyAt>f.clock).length,kind);
        ok(f.rewards.every(r=>r.amount===1),kind);
        deepStrictEqual(heard,[usesBlade?'reap':kind==='milk'?'drop':'pluck'],kind);
        equal(play.game.coins,startingCoins);
        equal(play.game.cash,startingCash);
    }
});

test('each harvest cue references multiple MP3 takes in the audio bundle', () => {
    for (const event of ['reap', 'pluck', 'drop'] as const) {
        const { takes } = cues[event];
        ok(new Set(takes).size >= 2, event);
        for (const name of takes) {
            const clip = readFileSync('cocos/assets/audio/foley/' + name + '.mp3');
            // Skip the optional ID3 tag. Its length uses seven bits per byte.
            const start = clip.toString('ascii', 0, 3) === 'ID3'
                ? 10 + clip.subarray(6, 10).reduce((size, byte) => size * 128 + byte, 0) : 0;
            ok(clip.length > start + 4, name);
            equal(clip.readUInt16BE(start) & 0xffe6, 0xffe2, name); // MPEG sync and Layer III.
            const info = clip.indexOf('Info', start);
            if (info >= 0 && (clip.readUInt32BE(info + 4) & 3) === 3) {
                ok(clip.readUInt32BE(info + 8) > 0, name);
                equal(clip.readUInt32BE(info + 12), clip.length - start, name);
            }
        }
    }
});

test('one pulse per swing even for multiple plants, uneven frames and a simultaneous dispatch',async()=>{
    const play=host(),f=play.game.farm,field=f.fields[0],line=field.line;
    let pulses=0;
    const demo=new FarmScreen(new Viewport(),play,async()=>{},()=>pulses++);
    const {x,y}=field.plants[0];
    Object.assign(f.player,{x,y});
    f.skills.swing=5;
    line.mill=f.loader=true;
    stand(f,0,'dispatch');f.goods[0]=2;f.control(.01);
    Object.assign(f.player,{x,y});
    play.game.advance(.99);
    await demo.enter();
    demo.tick(.01);
    equal(f.shipped[0],1);
    ok(field.plants.filter(a=>a.damage>0).length>1);
    equal(pulses,1);
    demo.tick(.25);
    ok(field.gathered>1);
    equal(pulses,2);
    play.game.advance(.65);
    demo.tick(.1);
    equal(f.shipped[0],2);
    equal(pulses,2);
    demo.tick(.25);
    equal(pulses,2);
});

test('picking up loose crops and worker hits do not pulse',async()=>{
    const play=host(),f=play.game.farm,field=f.fields[0],plant=field.plants[0];
    let pulses=0;
    const demo=new FarmScreen(new Viewport(),play,async()=>{},()=>pulses++);
    field.line.mill=true;
    for(const a of field.plants)a.readyAt=25;
    plant.ground=1;
    Object.assign(f.player,{x:plant.x,y:plant.y});
    await demo.enter();
    demo.tick(.05);
    equal(f.pack,1);
    Object.assign(f.player,layout.spawn);
    plant.readyAt=0;
    field.workers.push({...newWorker(field,0),x:plant.x,y:plant.y});
    demo.tick(2);
    ok(field.gathered>0);
    equal(pulses,0);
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
            if(id==='farm50'||id==='farm55'||(id==='caneChip'&&angle))parts.add(id);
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
            ok(parts.has(fields[i].crop.cut));
            equal(motion.length,1);
            ok(at(.19)[0].y>start[0].y);
            // The pod swings with its branch before dropping. The first nut drops immediately.
            if(kind==='cocoa')ok(at(.06)[0].y<start[0].y);
            else ok(at(.06)[0].y>start[0].y);
        }else ok(parts.has(kind==='cane'?'caneChip':kind==='corn'?'farm55':'farm50'),kind);
        const left=at(.38,150),right=at(.38,500);
        equal(left.length,1);
        ok(right[0].x>left[0].x);
        equal(at(flightSeconds+.01).length,0);
    }
});

function buy(f:Farm,area:number,action:FarmStation['action']){
    stand(f,area,action);
    const station=f.station!;
    equal(station.action,action);
    ok(f.purchase(station));
    return station;
}

function completeField(f:Farm, area=0) {
    const field=f.fields[area];
    field.line.mill=true;
    field.workers=construction.worker.map((_,i)=>newWorker(field,i));
    for(const s of field.stations)for(const {key,max} of f.options(s))
        Object.assign(s.action==='worker'?field.training:field.line,{[key]:max});
}

test('each farm gate requires a full crew, training, facilities and every previous line upgrade',()=>{
    const g=new Game(),f=g.farm;
    deepStrictEqual(f.fields.map(a=>a.open),[true,false,false,false,false,false,false,false]);
    deepStrictEqual(f.fields.map(a=>a.plants.length),[528,48,280,150,528,40,264,35]);
    equal(f.coins,startingCoins);
    equal(f.station,undefined);
    const field=f.fields[0];
    equal(stationVisible(field,'worker'),false);
    equal(stationVisible(field,'loader'),false);
    stand(f,0,'loader');equal(f.station,undefined);
    stand(f,0,'mill');
    equal(f.control(1.4).completed,undefined);
    f.interruptDwell();
    equal(f.control(.2).completed,undefined);
    const mill=f.control(1.31).completed!;
    equal(mill.action,'mill');
    equal(f.control(1).completed,undefined);
    equal(f.coins,startingCoins);
    ok(f.purchase(mill));
    ok(!f.purchase(mill));
    equal(stationVisible(field,'worker'),true);
    equal(g.coins,startingCoins);
    equal(g.cash,startingCash-construction.mill);
    equal(stationVisible(field,'loader'),true);
    equal(f.loader,false);
    stand(f,2,'unlock');equal(f.station,undefined);
    g.cash=1e6;
    for(let i=1;i<8;i++){
        const previous=f.fields[i-1],gate=f.fields[i].stations.find(s=>s.action==='unlock')!;
        stand(f,i,'unlock');
        const locked=()=>{
            equal(f.station,undefined);
            equal(f.price(gate),undefined);
            ok(!f.purchase(gate));
            ok(!f.fields[i].open);
        };
        locked();
        completeField(f,i-1);
        previous.line.mill=false;
        locked();
        previous.line.mill=true;
        const worker=previous.workers.pop()!;
        locked();
        previous.workers.push(worker);
        for(const s of previous.stations)for(const {key,max} of f.options(s)){
            const target=s.action==='worker'?previous.training:previous.line;
            Object.assign(target,{[key]:max-1});
            locked();
            Object.assign(target,{[key]:max});
        }
        equal(stationVisible(f.fields[i],'unlock'),true);
        const before=f.cash,station=buy(f,i,'unlock');
        equal(stationVisible(f.fields[i],'unlock'),false);
        equal(f.cash,before-construction.unlock[i]);
        equal(f.fields[i].line.mill,false);
        ok(!f.purchase(station));
    }
    ok(g.supply.state.genes.every(n=>n===1));
    ok(Object.values(f.skills).every(n=>n===0));
    ok(!new Game(g.save()).loadFailed);
});

test('after loading, the latest field gates new expansion',()=>{
    const game=new Game();
    completeField(game.farm);
    game.cash+=construction.unlock[1];
    buy(game.farm,1,'unlock');
    const restored=new Game(game.save());
    ok(!restored.loadFailed);
    const f=restored.farm;
    ok(f.fields[1].open && f.fields[0].line.mill);
    ok(!f.fields[2].canUnlock());
    completeField(f,1);
    ok(f.fields[2].canUnlock());
    restored.cash+=construction.unlock[2];
    buy(f,2,'unlock');
});

test('individual plants recover gradually after a pause and can accumulate more drops while the bag is full',()=>{
    const g=new Game(),f=g.farm,field=f.fields[0];
    const a=field.plants[0];
    Object.assign(f.player,{x:a.x,y:a.y});
    advance(g,.2);
    const hp=f.durability(a);
    ok(hp>0&&hp<1);
    equal(f.durability(field.plants[20]),1);
    g.advance(2);
    equal(f.durability(a),hp);
    g.advance(2);
    ok(f.durability(a)>hp&&f.durability(a)<1);
    g.advance(3);
    equal(f.durability(a),1);
    advance(g,1.2);
    equal(a.ground,field.plot.units);
    equal(f.pack,0);
    g.advance(field.plot.grow);
    advance(g,1.2);
    equal(a.ground,field.plot.units*2);
    field.line.mill=true;
    f.bags[0]=f.capacity-1;
    advance(g,.1);
    equal(f.pack,f.capacity);
    equal(a.ground,field.plot.units*2-1);
    g.advance(field.plot.grow);
    advance(g,1.2);
    equal(a.ground,field.plot.units*3-1);
    equal(onGround(field)+1,field.gathered);
    const restored=Farm.load(f.snapshot());
    equal(restored.pack,restored.capacity);
    equal(restored.fields[0].plants[0].ground,field.plot.units*3-1);
});

test('hand-loaded corn feeds the factory but cannot bypass the dairy gate', () => {
    const g = new Game(), f = g.farm, field = f.fields[0];
    const milk = g.supplies[2];
    buy(f, 0, 'mill');

    for (const plant of field.plants) {
        if(f.pack>=recipe.capacity)break;
        if (plant.readyAt > f.clock) continue;
        Object.assign(f.player, { x: plant.x, y: plant.y });
        advance(g, 1.2);
    }
    ok(f.pack>=recipe.capacity);
    stand(f, 0, 'unload');
    advance(g, 2);
    g.advance(20);
    stand(f, 0, 'pickup');
    advance(g, .1);
    equal(f.goods[0],recipe.capacity);
    stand(f,0,'dispatch');
    advance(g,recipe.capacity);
    equal(g.supplies[0],recipe.capacity);
    equal(g.supplies[2],milk);
    equal(g.cash,startingCash-construction.mill+field.line.unitPrice*recipe.capacity);
    stand(f, 1, 'unlock');
    equal(f.station, undefined);
    ok(!f.fields[1].open);
    equal(g.coins, startingCoins);
    ok(g.build(0));
    equal(g.supplies[0], recipe.capacity - 1);
    g.advance(30);
    equal(g.supplies[0], 0);
    equal(g.supplies[8], recipe.capacity);
    equal(g.factory.totalStock, 0);
    ok(!new Game(g.save()).loadFailed);
});

test('the first paid harvest is reachable from spawn using only movement and dwell',async()=>{
    const play=host(),g=play.game,f=g.farm;
    const screen=new FarmScreen(new Viewport(),play,async()=>{});
    await screen.enter();
    function step(seconds:number){
        for(let i=0;i<Math.round(seconds*60);i++)screen.tick(1/60);
    }
    function walk(axis:'x'|'y',to:number){
        const sign=Math.sign(to-f.player[axis]);
        const key=axis==='x'?(sign<0?'a':'d'):(sign<0?'w':'s');
        screen.key(key,true);
        for(let i=0;i<360&&sign*(to-f.player[axis])>4;i++)step(1/60);
        screen.key(key,false);
        ok(Math.abs(f.player[axis]-to)<8,axis+' '+to);
        ok(!screen.upgradeOpen);
    }
    const field=f.fields[0],site=layout.fields[0],pad=field.stations.find(s=>s.action==='mill')!;
    step(1.6);
    equal(field.gathered,0);
    walk('x',pad.x);walk('y',pad.y);step(1.6);
    ok(field.line.mill);
    equal(g.cash,startingCash-construction.mill);
    walk('y',1100);walk('x',910);step(1.25);
    ok(f.bags[0]>0);
    walk('x',site.intake.x);walk('y',site.intake.y);step(2);
    equal(f.bags[0],0);ok(field.line.output>0);
    walk('x',730);walk('y',site.pickup.y);walk('x',site.pickup.x);step(1.1);
    const carried=f.goods[0];
    ok(carried>1);
    walk('x',665);walk('y',layout.dispatch.y);walk('x',layout.dispatch.x);
    equal(f.waiting,carried);equal(f.pack,0);equal(g.supplies[0],0);
    step(1.3);
    equal(f.waiting,carried-1);equal(g.supplies[0],1);
    equal(g.cash,startingCash-construction.mill+field.line.unitPrice);
    ok(!new Game(g.save()).loadFailed);
});

test('one raw unit yields one product which must be walked to the dock before payment',()=>{
    const g=new Game(),f=g.farm,line=f.fields[0].line;
    buy(f,0,'mill');
    const start=g.cash;
    f.bags[0]=1;
    stand(f,0,'unload');
    f.control(.6);
    equal(line.input,1);
    g.advance(3600);
    equal(line.output,1);
    equal(line.input,0);
    equal(g.cash,start);
    stand(f,0,'pickup');f.control(.01);
    equal(f.goods[0],1);
    equal(line.output,0);
    g.advance(3600);
    equal(f.goods[0],1);
    equal(g.supplies[0],0);
    stand(f,0,'dispatch');f.control(.01);
    equal(f.pack,0);equal(f.waiting,1);
    g.advance(.75,true);
    equal(g.cash,start);
    Object.assign(f.player,layout.spawn);
    g.advance(300,true);
    equal(f.loadProgress,.75);equal(f.waiting,1);
    stand(f,0,'dispatch');g.advance(.25,true);
    equal(g.cash,start+line.unitPrice);
    equal(g.supplies[0],1);
    equal(f.waiting,0);equal(f.loadProgress,0);
});

test('only the field-facing hatch accepts raw cargo and only the aisle releases goods',()=>{
    const g=new Game(),f=g.farm;
    openAll(g);
    for(const [area,field] of f.fields.entries()){
        const {line}=field;
        line.mill=true;
        f.bags[area]=9;
        line.output=3;
        Object.assign(f.player,{x:layout.fields[area].mill.x,y:layout.dispatch.y});
        f.control(2);
        equal(f.goods[area],0);equal(f.bags[area],9);
        stand(f,area,'pickup');f.control(2);
        equal(f.goods[area],3);equal(f.bags[area],9);
        line.output=4;
        stand(f,area,'unload');f.control(2);
        equal(f.bags[area],0);equal(line.input,9);equal(line.output,4);
    }
    equal(f.pack,24);
    f.bags[0]=104;
    stand(f,1,'pickup');f.control(.1);
    equal(f.goods[1],3);
    stand(f,0,'dispatch');f.control(.1);
    equal(f.pack,104);
    equal(f.bags[0],104);
    deepStrictEqual(f.pending,Array(8).fill(3));
    equal(f.waiting,24);
    g.advance(3600);
    equal(f.waiting,24);
    g.advance(24,true);
    equal(f.waiting,0);
    deepStrictEqual(g.supplies.slice(0,8),[3,3,13,3,3,3,3,3]);
});

test('running down either aisle collects only that side and leaves the middle free',()=>{
    for(const side of [0,4]){
        const g=new Game(),f=g.farm;
        openAll(g);
        for(const field of f.fields)Object.assign(field.line,{mill:true,output:5});
        Object.assign(f.player,{x:2850,y:1920});
        advance(g,4.7,-1,0);
        equal(f.pack,0);
        Object.assign(f.player,{x:2850,y:layout.fields[side].pickup.y});
        advance(g,4.7,-1,0);
        equal(f.pack,20);
        deepStrictEqual(f.goods.slice(side,side+4),[5,5,5,5]);
        ok(!f.dwell);
    }
});

test('shared loader upgrades preserve fractional work, stack with player effort and never collect mill stock',()=>{
    const g=new Game(),f=g.farm;
    g.cash=10000;
    buy(f,0,'mill');
    const line=f.fields[0].line;
    line.output=8;
    f.goods[0]=10;
    stand(f,0,'dispatch');f.control(.01);
    g.advance(.5,true);
    equal(f.loadProgress,.5);
    const station=buy(f,0,'loader');
    ok(!f.purchase(station));
    ok(f.upgrade(station,'loadLevel'));
    const before=g.cash;
    g.advance(.4);
    equal(f.waiting,9);
    equal(g.cash,before+line.unitPrice);
    stand(f,0,'dispatch');
    g.advance(.8,true);
    equal(f.waiting,7);
    g.advance(600);
    equal(f.waiting,0);
    equal(f.shipped[0],10);
    equal(line.output,8);
    equal(g.cash,before+10*line.unitPrice);
});

test('each paid upgrade is local to its station and worker training is shared',()=>{
    const g=new Game(),f=g.farm;
    openAll(g);
    g.cash=100000;
    const keys=['speed','bag','swing','reach'];
    const m=buy(f,0,'mill');
    equal(f.options(m).length,2);
    ok(f.upgrade(m,'priceLevel'));ok(f.upgrade(m,'millLevel'));
    const w=buy(f,0,'worker');
    for(const key of keys)ok(f.upgrade(w,key));
    ok(f.purchase(w));ok(f.purchase(w));ok(!f.purchase(w));
    equal(f.fields[0].workers.length,3);
    equal(f.fields[0].training.bag,1);equal(f.fields[1].training.bag,0);
    const b=buy(f,0,'loader');
    equal(f.options(b).length,1);
    ok(!f.upgrade(b,'priceLevel'));
    while(f.upgrade(b,'loadLevel')){}
    equal(f.options(b)[0].cost,0);
    const balance=g.cash;
    ok(!f.upgrade(b,'loadLevel'));equal(g.cash,balance);
    equal(f.fields[0].line.unitPrice,3);
    equal(f.fields[1].line.unitPrice,3);
});

test('a full worker returns directly to its mill and transfers raw crops without paying out',()=>{
    const g=new Game(),farm=g.farm,field=farm.fields[0];
    g.cash=construction.mill+construction.worker[0];
    buy(farm,0,'mill');buy(farm,0,'worker');
    const w=field.workers[0];
    field.plants[0].ground=41;
    for(let j=0;j<60&&!w.returning;j++)g.advance(.25);
    equal(w.bag,32);
    equal(field.plants[0].ground,9);
    ok(w.returning);
    for(let j=0;j<60&&!w.actionTime;j++)g.advance(.25);
    deepStrictEqual({x:w.x,y:w.y},layout.fields[0].intake);
    equal(field.line.input,0);
    for(let j=0;j<2&&w.bag;j++)g.advance(.25);
    equal(w.bag,0);equal(field.line.input,32);
    equal(field.gathered,0);
    equal(g.cash,0);equal(g.supplies[0],0);
});

test('efficiency reduces the number and spacing of hits while reach and pickup remain independent',()=>{
    const g=new Game(),farm=g.farm,field=farm.fields[0];
    const a=field.plants[0],b=field.plants[3];
    farm.skills.swing=3;
    const pickup=farm.pickupReach;
    farm.skills.reach=5;
    equal(farm.pickupReach,pickup);
    ok(farm.reach>pickup);
    field.line.mill=true;
    Object.assign(farm.player,{x:a.x-45,y:a.y});
    advance(g,.35);
    ok(a.readyAt>0 && b.readyAt>0);
    equal(a.ground,0);
    equal(b.ground,field.plot.units);
});

test('the spawn, west exit and all active stations stay in the same walkable region',()=>{
    const g=new Game(),f=g.farm;
    for(const full of [false,true]){
        if(full)automate(g);
        const step=24,width=Math.ceil(layout.width/step)+1;
        const visited=new Set<number>(),queue:number[]=[];
        const visit=(x:number,y:number)=>{
            const key=y*width+x;
            if(!visited.has(key)&&f.canWalk(x*step,y*step)){
                visited.add(key);
                queue.push(key);
            }
        };
        visit(Math.round(f.player.x/step),Math.round(f.player.y/step));
        for(let i=0;i<queue.length;i++){
            const x=queue[i]%width,y=Math.floor(queue[i]/width);
            visit(x+1,y);visit(x-1,y);visit(x,y+1);visit(x,y-1);
        }
        const pads=f.fields.flatMap(field=>field.stations.filter(s=>stationVisible(field,s.action)));
        for(const point of [...pads,{x:72,y:layout.dispatch.y},layout.dispatch,layout.loader]){
            ok(visited.has(Math.round(point.y/step)*width+Math.round(point.x/step)),JSON.stringify(point));
        }
    }
});

test('a partial crew bag returns when nothing remains, with a shared last hit paying out just once',()=>{
    const g=new Game(),f=g.farm,field=f.fields[0],a=field.plants[0];
    g.cash=1000;
    buy(f,0,'mill');buy(f,0,'worker');
    for(const b of field.plants)b.readyAt=25;
    a.readyAt=0;
    Object.assign(f.player,{x:a.x,y:a.y});
    const w=field.workers[0];w.x=a.x;w.y=a.y;
    f.control(.1);
    ok(a.damage>0);
    g.advance(.5);
    ok(a.damage>50);
    g.advance(.5);
    equal(field.gathered,field.plot.units);
    equal(w.bag,field.plot.units);
    equal(a.ground,0);
    g.advance(10);
    equal(w.bag,0);equal(field.line.input+field.line.output,field.plot.units);
    equal(field.gathered,field.plot.units);
});

test('the two rows of four fields have usable gates, paths and working grids',()=>{
    const g=new Game(),f=g.farm;
    equal(layout.width,3200);equal(layout.height,3840);
    deepStrictEqual(layout.dispatch,{x:410,y:1920});
    deepStrictEqual(roads[0].points,[[0,1536],[430,1536]]);
    for(const [i,s] of layout.fields.entries()){
        const {left,top,width,height}=s.plot;
        equal(s.mill.x,930+i%4*560);
        equal(s.mill.y,i<4?1600:2240);
        ok(Math.abs(s.pickup.y-1920)<Math.abs(s.intake.y-1920));
        if(i===0||i===4){
            ok(s.plot.gap>0);
            ok(onRoad(s.plot.x,s.plot.y));
            ok(f.canWalk(s.plot.x,s.plot.y));
            ok(f.fields[i].plants.every(a=>Math.abs(a.x-s.plot.x)>s.plot.gap/2));
        }

        const field=f.fields[i];
        field.plants.forEach((a,j)=>{
            deepStrictEqual(gridIndex(i,a.x,a.y),{row:Math.floor(j/field.plot.cols),col:j%field.plot.cols});
            ok(a.x>left&&a.x<left+width&&a.y>top&&a.y<top+height);
        });
    }
    for(const [i,s] of layout.fields.entries()){
        ok(f.canWalk(s.mill.x,s.mill.y));

        const a=f.fields[i].plants[0];
        equal(f.canWalk(a.x,a.y),!i);
    }
    automate(g);
    for(const [i,s] of layout.fields.entries()){
        ok(!f.canWalk(s.mill.x,s.mill.y));
        ok(f.canWalk(s.pickup.x,s.pickup.y));
        ok(f.canWalk(s.intake.x,s.intake.y));
        for(let j=1;j<roads[i].points.length;j++){
            const [x,y]=roads[i].points[j-1],[u,v]=roads[i].points[j];
            for(let k=0;k<=50;k++){
                const a=x+(u-x)*k/50,b=y+(v-y)*k/50;
                ok(onRoad(a,b));
                if(a>40)ok(f.canWalk(a,b));
            }
        }
        for(const pad of s.stations)ok(f.canWalk(pad.x,pad.y),i+' '+pad.action);
        for(const a of f.fields[i].plants)for(let t=0;t<=20;t++){
            ok(f.canWalk(a.x+(s.intake.x-a.x)*t/20,a.y+(s.intake.y-a.y)*t/20));
        }
    }
});

test('corn and rice crossings accelerate both the player and returning workers by half',()=>{
    for(const area of [0,4]){
        const sample=(offset:number)=>{
            const g=new Game();
            automate(g);
            const farm=g.farm,field=farm.fields[area],worker=field.workers[0];
            const start={x:field.plot.x+offset,y:field.plot.y};
            Object.assign(farm.player,start);
            Object.assign(worker,start,{bag:1,returning:true});
            farm.control(.1,1,0);
            g.advance(.25);
            return [distance(start,farm.player),distance(start,worker)];
        };
        const lane=sample(0),bed=sample(220);
        for(let i=0;i<2;i++){
            ok(bed[i]>0);
            ok(Math.abs(lane[i]/bed[i]-1.5)<1e-6);
        }
    }
});

test('new hires split rows without losing the load of a returning worker',()=>{
    const g=new Game();
    automate(g);
    for(const field of g.farm.fields){
        for(const w of field.workers)w.cursor=0;
        Object.assign(field.workers[0],{cursor:field.plants.length-1,bag:7,returning:true});
    }
    g.advance(.25);
    for(const {workers,plot} of g.farm.fields){
        equal(workers[0].bag,7);
        workers.forEach(({cursor},i)=>{
            const row=Math.floor(cursor/plot.cols);
            ok(row>=Math.floor(i*plot.rows/workers.length));
            ok(row<Math.floor((i+1)*plot.rows/workers.length));
        });
    }
});

test('all fields benefit from more workers and both staples lead with upgraded reach',()=>{
    let single:number[]=[];
    for(const [staff,reach,level] of [[1,0,0],[1,5,0],[3,0,0],[3,5,5]]){
        const g=new Game();
        automate(g);
        for(const f of g.farm.fields){
            f.workers.length=staff;
            Object.assign(f.training,{speed:level,bag:level,swing:level,reach});
            if(level)f.line.millLevel=f.line.option('millLevel').max;
        }
        g.advance(3600);
        const boxes=g.farm.fields.map(f=>f.gathered);
        const other=boxes.filter((_,i)=>i!==0&&i!==4);
        ok(Math.min(...other)>0);
        if(reach)ok(Math.min(boxes[0],boxes[4])>Math.max(...other),boxes.join(', '));
        else if(staff===1)single=boxes;
        else ok(boxes.every((n,i)=>n>single[i]),boxes.join(', '));
    }
});

test('unattended deliveries preserve queue order and use the matching sale price and factory slot',()=>{
    const g=new Game(),f=g.farm;
    automate(g);
    f.loader=true;
    stand(f,0,'dispatch');
    f.goods[4]=2;f.control(.02);
    f.goods[0]=1;f.control(.02);
    f.goods[4]=1;f.control(.02);
    const rice=f.fields[4].line.unitPrice;
    g.advance(2);
    equal(g.supplies[1],2);equal(g.supplies[0],0);
    equal(g.cash,startingCash+2*rice);
    g.advance(1);
    equal(g.supplies[0],1);
    equal(f.loadingArea,4);
    g.advance(1);
    equal(g.cash,startingCash+3*rice+f.fields[0].line.unitPrice);
    equal(f.loadingArea,-1);
});

test('a whole offline session matches online beats with full output shelves, shared training, and full ground accounting',t=>{
    let now=100000;
    t.mock.method(Date,'now',()=>now);
    const g=new Game();
    automate(g);
    for(const [i,f] of g.farm.fields.entries()){
        f.training={speed:3,swing:i%6,reach:i%6,bag:2};
        f.line.priceLevel=i%3;

        f.line.millLevel=i%4;
        f.line.input=57;
    }
    const before = g.supplies.slice();
    g.advance(4.125);
    const original=g.save();
    now+=3600*1000;
    const jobs:Generator<void>[]=[];
    const resumed=new Game(original,job=>jobs.push(job));
    equal(jobs.length,1);
    let batches=0;
    for(const _ of jobs[0])batches++;
    ok(batches>0);
    g.advance(3600,true);
    deepStrictEqual(JSON.parse(resumed.save()),JSON.parse(g.save()));
    let total=0;
    for(const [i,f] of g.farm.fields.entries()){
        const l=f.line;
        const units=g.supplies[farmToSupply[i]]-before[farmToSupply[i]];
        const left=onGround(f)+f.workers.reduce((v,w)=>v+w.bag,0)+l.input;
        equal(left+l.output*l.raw,57+f.gathered);
        equal(units,0);
        equal(l.output,recipe.capacity);
        total+=units*l.unitPrice;
    }
    equal(g.cash,startingCash+total);
});

test('offline loading caps elapsed time, retains mid-cycle inventory and never increments from player input',t=>{
    let now=100000;
    t.mock.method(Date,'now',()=>now);
    const g=new Game(),f=g.farm;
    const line=f.fields[0].line;
    line.mill=true;
    line.input=250;
    g.advance(3.25);
    const save=g.save();
    now+=2*offlineLimit*1000;
    const after=new Game(save);
    equal(after.farm.clock,offlineLimit+3.25);
    equal(after.cash,startingCash);
    equal(after.farm.fields[0].line.output,recipe.capacity);
    equal(after.farm.fields[0].line.input,250-recipe.capacity);
    const twice=new Game(after.save());
    equal(twice.cash,after.cash);equal(twice.supplies[0],0);
});

test('invalid damage, skill levels, duplicate workers and impossible cargo cannot enter a live save',()=>{
    const g=new Game();automate(g);
    for(const mutate of [
        s=>s.skills.bag=11, s=>s.fields[0].training.swing=6,
        s=>s.fields[0].damage[2]=101,s=>s.fields[0].workers[0].actionTime=1,
        s=>s.fields[1].workers.push(s.fields[1].workers[0]),s=>s.fields[0].workers[0].bag=1000,
        s=>s.goods[2]=129,s=>s.bags[1]=-1,s=>s.fields[1].line.mill=false,
    ] as ((s:ReturnType<Farm['snapshot']>)=>void)[]){
        const bad=JSON.parse(g.save());mutate(bad.farm);
        ok(new Game(JSON.stringify(bad)).loadFailed);
    }
});

test('contact unloading has no rim and the floating stick returns to bottom centre',async()=>{
    for(const h of [H,H+256,H+466]){
        const v=new Viewport();v.fitDouyin(W,h);
        const play=host(),demo=new FarmScreen(v,play,async()=>{});
        const g=play.game,f=g.farm;
        buy(f,0,'mill');
        const line=f.fields[0].line;
        stand(f,0,'unload');f.bags[0]=10;
        const stock=g.supplies.slice();
        await demo.enter();
        demo.tick(.18);
        const {images,labels,arc}=drawFarm(demo);
        const bottom=tabTop(v.extra,v.menuRow), centre=[W/2,bottom-136];
        deepStrictEqual(images.get('farm34'),centre);
        deepStrictEqual(images.get('farm35'),centre);
        ok(!labels.some(s=>/卸货|首个岗位|选择下方|金穗粮仓|雇佣/.test(s)));
        ok(!images.has('stationActive'));
        equal(arc,undefined);
        equal(f.pack,7);
        equal(line.input,3);
        equal(g.supplies[0],stock[0]);
        equal(g.cash,startingCash-construction.mill);
        demo.tick(.42);
        equal(f.pack,0);
        equal(line.input,10);
        equal(g.cash,startingCash-construction.mill);
        demo.tick(2);
        ok(!drawFarm(demo).arc);
        equal(line.output,2);
        deepStrictEqual(g.supplies,stock);
        // The former field selector is free for movement.
        const input=(y:number)=>y*H/h, startY=bottom-60;
        demo.down(345,input(startY));demo.move(425,input(startY));
        const drag=drawFarm(demo);
        deepStrictEqual(drag.images.get('farm34')!.map(Math.round),[345,startY]);
        deepStrictEqual(drag.images.get('farm35')!.map(Math.round),[407,startY]);
        demo.tick(.1);ok(f.player.x>layout.fields[0].intake.x);
        demo.up(425,input(startY));
        deepStrictEqual(drawFarm(demo).images.get('farm35'),centre);
    }
});

test('a restored worker ring restarts the timer and only auto-hires the first worker',async()=>{
    for(const hired of [false,true]){
        const g=new Game(),f=g.farm;
        buy(f,0,'mill');
        g.cash=500;
        if(hired)buy(f,0,'worker');
        g.cash=500;
        stand(f,0,'worker');f.control(1);
        const play=host(undefined,g.save()),demo=new FarmScreen(new Viewport(),play,async()=>{});
        await demo.enter();
        demo.tick(1);
        ok(!demo.upgradeOpen);
        const {arc,images}=drawFarm(demo);
        const [x,y]=images.get('stationActive')!;
        const radius=play.game.farm.station!.radius*defaultFarmScale;
        equal(arc[0][0],x);
        ok(Math.abs(arc[0][1]-(y-radius*ringDepth))<1e-6);
        ok(arc[1][0]>x);
        for(const [a,b] of arc)ok(Math.abs(Math.hypot(a-x,(b-y)/ringDepth)-radius)<1e-6);
        demo.tick(.5);
        equal(demo.upgradeOpen,hired);
        equal(play.game.cash,hired?500:500-construction.worker[0]);
        equal(play.game.farm.fields[0].workers.length,1);
    }
});

async function start(height: number, game = new Game()) {
    const viewport = new Viewport();
    let saved = '';
    viewport.fit(W, height);
    let pulses = 0;
    const screen = new FarmScreen(viewport, { game, cue() {}, selectPage() {}, persist() { saved = game.save(); } }, async () => {}, () => ++pulses);
    await screen.enter();

    // Tap the rendered label positions, including the actual phone input scaling.
    function positions(name: string) {
        const found: [number, number][] = [];
        const drawing: Brush = {
            box() {},
            image(id, x, y) {
                ok(farmArt[id] ?? resourcesArt[id], id);
                if (id === name) found.push([x, y * H / height]);
            },
            art() {},
            text(s, x, y) { if (s === name) found.push([x, y * H / height]); },
        };
        screen.render(drawing as Drawing);
        return found;
    }
    function label(name: string) {
        const found = positions(name).pop();
        ok(found, name);
        return found;
    }
    function tap(name: string) {
        const [x, y] = label(name);
        screen.down(x, y);
        screen.up(x, y);
    }
    function visit(action: FarmStation['action'], area = 0) {
        Object.assign(game.farm.player, layout.spawn);
        screen.tick(.01);
        const station = action === 'loader' ? loaderStation :
            game.farm.fields[area].stations.find(s => s.action === action)!;
        Object.assign(game.farm.player, { x: station.x, y: station.y });
        equal(game.farm.station, station);
        screen.tick(1.4);
        ok(!screen.upgradeOpen);
        screen.tick(.1);
        return station;
    }
    function open(action: FarmStation['action'], area = 0) {
        const station = visit(action, area);
        ok(screen.upgradeOpen, action);
        screen.tick(.3); // Wait for the buttons to settle above the tab rail.
        return station;
    }
    function upgrade(name: string) {
        const [, row] = label(name);
        const found = positions('升级').find(([, y]) => Math.abs(y - row) < 25);
        ok(found, 'upgrade ' + name);
        screen.down(...found);
        screen.up(...found);
    }
    return { game, screen, label, tap, positions, visit, open, upgrade, pulses: () => pulses, resume: () => new Game(saved) };
}

test('first purchases happen once on dwell, persist immediately and leave upgrades for a later visit', async () => {
    for (const height of [H, H + 466]) {
        const { game, screen, label, tap, visit, open, upgrade, pulses, resume } = await start(height);
        const { farm } = game, field = farm.fields[0];
        stand(farm, 1, 'unlock');
        screen.tick(1.6);
        ok(!screen.upgradeOpen && !farm.fields[1].open);
        equal(game.cash, startingCash);
        label('玉米田工人和设备满级后开放');
        game.cash = 0;
        visit('mill');
        label('可用钞票不足');
        ok(!screen.upgradeOpen && !field.line.mill);
        equal(pulses(), 0);
        game.cash = 10000;
        screen.tick(2);
        ok(!field.line.mill);
        for (const action of ['mill'] as const) {
            const before = game.cash, count = pulses();
            const station = visit(action);
            equal(pulses(), count + 1);
            ok(!screen.upgradeOpen);
            equal(game.cash, before - construction[action]);
            ok(field.line[action] && resume().farm.fields[0].line[action]);
            screen.tick(2);
            ok(!screen.upgradeOpen);
            open(action);
            for (const option of farm.options(station)) {
                const before = game.cash;
                upgrade(option.label);
                equal(game.cash, before - option.cost);
                equal(farm.options(station).find(o => o.key === option.key)!.level, 1);
            }
            tap('uiClose');
            screen.tick(.25);
        }
        equal(field.line.unitPrice, 3);
        equal(field.line.millLevel, 1);
        completeField(farm);
        game.cash=construction.unlock[1]-1;
        visit('unlock', 1);
        label('可用钞票不足');
        ok(!farm.fields[1].open);
        game.cash++;
        const before = game.cash;
        visit('unlock', 1);
        equal(game.cash, before - construction.unlock[1]);
        ok(!screen.upgradeOpen && farm.fields[1].open && !farm.fields[1].line.mill);
        ok(resume().farm.fields[1].open);
        deepStrictEqual(resume().farm.fields[0].line.snapshot(), field.line.snapshot());
    }
});

test('the dairy mill previews shot odds, uses the day-two reward independently of cash and saves the shared gene', async () => {
    const { game, screen, open, label, tap, pulses, resume } = await start(H);
    const field = game.farm.fields[1];
    field.open = field.line.mill = true;
    game.cash = 0;
    open('mill', 1);
    label('基因改造');
    tap('第 2 天开放');
    equal(pulses(), 0);
    tap('uiClose');
    screen.tick(.3);
    ok(game.build(0) && game.build(2));
    for(const order of game.current())ok(game.prepareTicket(order) && game.deliver(order));
    ok(game.confirmDay());
    open('mill', 1);
    label('道具 10');label('每份耗料 1 → 2');
    label('2级发射概率  0% → 10%');
    const wallet = [game.coins, game.cash];
    screen.down(...label('改造'));
    screen.cancel();
    screen.up(...label('改造'));
    equal(game.genes, 10);
    tap('改造');
    equal(game.genes, 0);
    deepStrictEqual([game.coins, game.cash], wallet);
    equal(pulses(), 1);
    label('道具 0');equal(field.line.recipeRaw,2);equal(field.line.unitPrice,3);
    label('2级发射概率  10% → 25%');
    tap('道具不足');
    equal(pulses(), 1);
    const saved = resume();
    ok(!saved.loadFailed);
    equal(saved.genes, 0);
    equal(saved.supply.info(0).rank, 2);
    equal(saved.supply.info(6).rank, 2);
    equal(saved.supply.info(1).rank, 1);
    ok(screen.upgradeOpen);
});

test('each flavour mill improves just its own pair of products and the other stations have no gene row', async () => {
    const { game, screen, open, tap, positions, pulses } = await start(H + 466, Game.preset('late'));
    const ranks = game.supply.state.genes.slice();
    for (const [area, flavour] of [-1, 0, 1, 2, -1, 3, 4, 5].entries()) {
        open('mill', area);
        equal(positions('基因改造').length, Number(flavour >= 0));
        if (flavour >= 0) {
            equal(positions('3级发射概率  10% → 25%').length, 1);
            const balance = game.genes;
            tap('改造');
            equal(game.genes, balance - 10000);
            ++ranks[flavour];
            deepStrictEqual(game.supply.state.genes, ranks);
        }
        tap('uiClose');
        screen.tick(.3);
    }
    for (const action of ['worker', 'loader'] as const) {
        open(action, 1);
        equal(positions('基因改造').length, 0);
        tap('uiClose');
        screen.tick(.3);
    }
    game.genes = 100000;
    open('mill', 7);
    equal(positions('4级发射概率  0% → 15%').length, 1);
    tap('改造');
    equal(positions('4级发射概率  15%').length, 1);
    equal(game.supply.info(11).rank, 6);
    equal(game.genes, 0);
    const before = pulses();
    tap('满级');
    equal(pulses(), before);
    equal(positions('改造').length, 0);
});

test('only the first hire is automatic and training is shared independently of the player', async () => {
    const { game, screen, tap, positions, visit, open, upgrade, resume } = await start(H + 466);
    game.cash = 50000;
    visit('mill');
    const field = game.farm.fields[0], before = game.cash;
    visit('worker');
    ok(!screen.upgradeOpen);
    equal(resume().farm.fields[0].workers.length, 1);
    screen.tick(3);
    ok(!screen.upgradeOpen);
    equal(field.workers.length, 1);
    equal(game.cash, before - construction.worker[0]);
    open('worker');
    equal(positions('升级').length, 4);
    equal(positions('拾取范围').length, 0);
    upgrade('收割效率');
    equal(field.training.swing, 1);
    equal(game.farm.skills.swing, 0);
    for (let i = 1; i < construction.worker.length; i++) {
        const before = game.cash;
        tap('雇佣');
        equal(game.cash, before - construction.worker[i]);
        equal(field.workers.length, i + 1);
        equal(field.training.swing, 1);
    }
    const cash = game.cash;
    tap('已满员');
    equal(game.cash, cash);
    equal(resume().farm.fields[0].workers.length, 3);
    equal(resume().farm.fields[0].training.swing, 1);
    tap('uiClose');
    screen.tick(2);
    ok(!screen.upgradeOpen);
    const loader = open('loader');
    equal(positions('升级').length, 1);
    const [hire]=positions('雇佣'),[upgradeButton]=positions('升级');
    screen.down(...hire);screen.up(...upgradeButton);
    equal(game.cash,cash);
    tap('雇佣');
    ok(resume().farm.loader);
    equal(game.cash,cash-construction.loader);
    const option=game.farm.options(loader)[0];
    for(let i=0;i<option.max;i++)upgrade(option.label);
    equal(game.farm.loadLevel,option.max);
    equal(positions('满级').length,1);
    const last=game.cash;
    tap('满级');tap('已雇佣');
    equal(game.cash,last);
    equal(resume().farm.loadLevel,option.max);
    equal(field.training.swing, 1);
});

test('equipment upgrades preserve mixed cargo, workers, regrowth and production progress across reloads', t => {
    t.mock.method(Date, 'now', () => 1000000);
    const game = new Game(), f = game.farm, field = f.fields[0];
    game.cash = 10000;
    for (const action of ['mill', 'worker', 'worker'] as const) {
        const station = field.stations.find(s => s.action === action)!;
        Object.assign(f.player, { x: station.x, y: station.y });
        ok(f.purchase(station));
    }
    const plant = field.plants[0], far = field.plants[field.plants.length - 1];
    plant.ground = 23;
    plant.readyAt = f.clock + 8;
    f.bags[0] = 111;
    f.goods[0] = 17;
    field.line.input = recipe.raw;
    field.line.advance(.25);
    Object.assign(field.workers[1], { x: far.x, y: far.y, bag: 32, returning: true });
    const station = field.stations.find(s => s.action === 'mill')!;
    Object.assign(f.player, { x: station.x, y: station.y });
    ok(f.upgrade(station, 'priceLevel'));
    const next = new Game(game.save());
    ok(!next.loadFailed);
    const restored = next.farm.fields[0];
    equal(restored.plants[0].ground, 23);
    equal(restored.plants[0].readyAt, next.farm.clock + 8);
    deepStrictEqual(restored.workers, field.workers);
    deepStrictEqual(restored.workers.map(w => w.bag), [0, 32]);
    ok(restored.workers[1].returning);
    equal(next.farm.pack, 128);
    equal(next.cash, game.cash);
    deepStrictEqual(next.farm.snapshot(), f.snapshot());
    const {intake}=layout.fields[0];
    Object.assign(next.farm.player, intake);
    next.farm.control(2);
    next.advance(2, true);
    equal(next.farm.pack, 17);
    equal(next.cash, game.cash);
    equal(next.supplies[0], 0);
    Object.assign(next.farm.player, layout.dispatch);
    next.farm.control(2);
    next.advance(4, true);
    equal(next.farm.pack, 0);
    equal(next.supplies[0], 4);
    equal(next.cash, game.cash + restored.line.unitPrice * 4);
});

test('the dock vibrates once for multiple payments in one frame and never for raw deposits',async()=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let pulses=0;
    const demo=new FarmScreen(v,play,async()=>{},()=>pulses++);
    for(const field of f.fields) {
        field.open=true;
        field.line.mill=true;
    }
    stand(f,0,'unload');f.bags[0]=10;
    await demo.enter();
    demo.tick(.6);equal(f.pack,0);equal(pulses,0);
    f.goods.fill(1);stand(f,0,'dispatch');
    demo.tick(.9);equal(pulses,0);
    demo.tick(.1);equal(pulses,1);
    demo.tick(7);equal(pulses,2);
    equal(f.waiting,0);
    demo.tick(1);equal(pulses,2);
});

test('pasture art preloads on unlock and never blocks the distant corn field or navigation',async()=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let finish!:()=>void, loads=0;
    const loading=new Promise<void>(resolve=>{finish=resolve});
    const demo=new FarmScreen(v,play,async()=>{},undefined,()=>{++loads;return loading});
    await demo.enter();
    equal(loads,0);
    play.game.cash+=construction.unlock[1]+construction.mill;
    stand(f,1,'unlock');
    demo.tick(.01);
    equal(loads,0);
    completeField(f);
    demo.tick(.01);
    equal(loads,1);
    buy(f,1,'unlock');
    Object.assign(f.player,layout.spawn);
    demo.tick(.01);
    equal(loads,1);
    ok(demo.ready);
    demo.view.relocate(f);
    const distant=drawFarm(demo);
    ok(distant.images.has('cornBed'));
    for(const id of distant.images.keys())if(farmArt[id])ok(!extraFarmPages.has(farmArt[id].page),id);
    stand(f,1,'mill');
    ok(f.purchase(f.station!));
    stand(f,1,'unlock');
    await demo.enter();
    ok(!demo.ready && drawFarm(demo).labels.includes('合 成'));
    finish();await loading;
    ok(demo.ready && drawFarm(demo).images.has('rgTurf'));
    equal(loads,1);
    Object.assign(f.player, f.fields[1].plants[0]);
    advance(play.game,1.2);
    ok(f.bags[1]>0);
    stand(f,1,'unload');await demo.enter();demo.tick(2);
    equal(f.pack,0);
    equal(play.game.cash,startingCash);
});

test('a slow field download preserves the first unlock animation without delaying production',async()=>{
    const play=gameScreen(new Viewport()),f=play.game.farm;
    let finish!:()=>void;
    const loading=new Promise<void>(resolve=>{finish=resolve});
    const demo=new FarmScreen(new Viewport(),play,async()=>{},undefined,()=>loading);
    await demo.enter();
    play.game.cash+=construction.unlock[1];
    completeField(f);
    buy(f,1,'unlock');
    demo.tick(.1);
    demo.tick(2);
    ok(!demo.ready);
    ok(f.clock>=2);
    finish();await loading;
    ok(demo.ready);
    demo.tick(.12);
    const reveal=drawFarm(demo).images;
    ok(reveal.has('fallowTrough') && reveal.has('rgCow') && reveal.has('farm44'));
    demo.tick(1);
    ok(!drawFarm(demo).images.has('fallowTrough'));
});

test('failed pasture download allows retry and can be left via the workshop tab',async t=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let calls=0;
    t.mock.method(console,'warn',()=>{});
    const demo=new FarmScreen(v,play,async()=>{},undefined,async()=>{
        if(++calls===1)throw Error('missing pasture');
    });
    play.game.cash+=construction.unlock[1]+construction.mill;
    completeField(f);
    buy(f,1,'unlock');
    await demo.enter();
    ok(!demo.ready);
    ok(drawFarm(demo).labels.includes('重新加载'));
    demo.down(375,H-60);demo.up(375,H-60);
    ok(!demo.active && play.inWorkshop);
    await demo.enter();
    demo.down(W/2,H/2+53);demo.up(W/2,H/2+53);
    await Promise.resolve();
    ok(demo.ready);
    equal(calls,2);
});


test('the right edge accepts movement and the farm shares board time and saves at all heights',async()=>{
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
        buy(play.game.farm,0,'mill');
        Object.assign(play.game.farm.player,{x:510,y:1080});
        demo.down(345,y(875));demo.move(245,y(875));
        for(let j=0;j<40;j++)demo.tick(.05);
        demo.cancel();
        for(let j=0;j<24;j++)demo.tick(.05);
        ok(pulses>0 && pulses<=10);
        Object.assign(play.game.farm.player,layout.spawn);
        const taps=pulses;const bag=play.game.farm.pack;
        const tap=(x:number,b:number)=>{demo.down(x,y(b));demo.up(x,y(b))};
        const bottom=tabTop(v.extra,v.menuRow);
        demo.down(658,y(bottom-170));
        deepStrictEqual(drawFarm(demo).images.get('farm34')!.map(Math.round),[658,bottom-170]);
        demo.move(658,y(H+pad-46));demo.up(658,y(H+pad-46));demo.tick(60);
        ok(demo.active);
        equal(play.game.factory.totalStock,0);
        equal(taps,pulses);
        ok(!drawFarm(demo).labels.some(label=>label.includes('地图')));
        equal(play.game.farm.pack,bag);
        stand(play.game.farm,0,'unload');demo.tick(2);
        equal(play.game.farm.pack,0);ok(bag>0);
        equal(pulses,taps);
        tap(68,39);ok(demo.active);
        ok(!drawFarm(demo).labels.some(s=>s.includes('赚金币')));
        tap(616,H+pad-60);ok(!demo.active);
        equal(play.currentPage,'board');
        const restored=new Game(saved);
        ok(!restored.loadFailed);
        equal(restored.farm.coins,play.game.farm.coins);
        const {input,output}=restored.farm.fields[0].line;
        equal(input+recipe.raw*output,bag);
        equal(restored.factory.totalStock,play.game.factory.totalStock);
    }
});

test('farm pages fit the real texture bounds, with an exit available even on load failure', async t=>{
    const dimensions = new Map<string, number[]>();
    for (const dir of ['farm', 'farm-extra', 'farm-scene']) for (const name of readdirSync('cocos/assets/'+dir)) {
        if (!/\.(png|jpg|webp)$/.test(name)) continue;
        const path = 'cocos/assets/'+dir+'/'+name;
        const page = name.split('.')[0];
        equal(dir, extraFarmPages.has(page) ? 'farm-extra' : sceneSlots[page] ? 'farm-scene' : 'farm', name);
        const meta = JSON.parse(readFileSync(path+'.meta','utf8'));
        const {width,height}=await sharp(path).metadata();
        equal(meta.subMetas['6c48a'].importer,'texture');
        if (meta.subMetas.f9941) {
            const {rawWidth,rawHeight}=meta.subMetas.f9941.userData;
            equal(width,rawWidth);
            equal(height,rawHeight);
        }
        ok(!dimensions.has(page), 'Duplicate farm texture: ' + page);
        dimensions.set(page,[width,height]);
    }
    deepStrictEqual(new Set(dimensions.keys()), new Set(Object.values(farmArt).map(frame => frame.page)));
    deepStrictEqual(dimensions.get('ring-land'), [530, 530]);
    deepStrictEqual(dimensions.get('ring-ground'), [671, 419]);
    deepStrictEqual(dimensions.get('bear-crew'), [672, 504]);
    deepStrictEqual(dimensions.get('scene-preview'), [1412, 492]);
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
    ok(labels.has('重新加载') && labels.has('合 成') && labels.has('工 厂') && labels.has('农 庄'));
    ok(!labels.has('返回'));
    fail=false;
    await demo.enter();
    demo.render(draw);
    ok(!labels.has('地图') && !labels.has('拖动摇杆，自动收割'));
    for(const id of ['rgLand','cornBed','farm16','farm34'])ok(painted.has(id),id);
    // Visit each landmark from the nearby road so off-screen objects remain culled.
    for(const [x,y,id] of [[410,1920,'harvestPlaza'],[430,1536,'rgLand'],[930,1600,'cornApron']] as const){
        Object.assign(f.player,{x,y});
        demo.view.relocate(f);
        painted.clear();demo.render(draw);
        ok(painted.has(id),id);
    }
    for(const field of f.fields) {
        field.open=true;
        Object.assign(f.player,field.gate);
        await demo.enter();painted.clear();demo.render(draw);
        if(field.plot.kind==='rice')ok(painted.has('riceBoardwalk'));
        ok(painted.has('farm16')&&painted.has('farm34')&&painted.has('rgLand'));
    }
});

test('debug speed accelerates machines and workers without shortening personal interactions',async t=>{
    t.mock.method(Date,'now',()=>100000);
    for(const rate of [1,4,16] as const){
        const play=host(),g=play.game,f=g.farm;
        const screen=new FarmScreen(new Viewport(),play,async()=>{});
        g.speed=rate;
        await screen.enter();
        stand(f,0,'mill');
        screen.tick(1.49);ok(!screen.upgradeOpen);
        ok(!f.fields[0].line.mill);
        screen.tick(.01);ok(!screen.upgradeOpen);
        ok(f.fields[0].line.mill);

        stand(f,0,'unload');
        f.bags[0]=128;
        advance(g,.25,0,0,60);
        ok(f.pack>0 && f.pack<128);
        const resumed=new Game(g.save());
        ok(!resumed.loadFailed);
        equal(resumed.farm.pack,f.pack);
        advance(g,1.5,0,0,60);ok(f.pack>0);
        advance(g,.25,0,0,60);
        equal(f.bags[0],0);
        equal(f.goods[0],0);
        equal(f.fields[0].line.output * recipe.raw + f.fields[0].line.input,128);
        equal(g.cash,startingCash-construction.mill);equal(g.supplies[0],0);
        ok(Math.abs(f.clock-3.5*rate)<1e-6);
        ok(Math.abs(f.visualClock-3.5)<1e-6);
        g.cash=construction.worker[0];
        buy(f,0,'worker');
        const field=f.fields[0];
        const simulation=Farm.load(f.snapshot());
        g.advance(15);
        for(const _ of simulation.offline(15*rate)){}
        equal(field.gathered,simulation.fields[0].gathered);
        ok(field.gathered>0);
        f.goods[0]=1;
        stand(f,0,'dispatch');
        screen.tick(.9/rate);
        equal(g.cash,0);
        screen.tick(.1/rate);
        equal(g.cash,field.line.unitPrice);
    }
});

test('only a fresh scene tap dismisses training without passing input to the player',async()=>{
    const {game,screen,positions}=await start(H);
    game.cash=1000;
    const f=game.farm;
    f.fields[0].line.mill=true;
    Object.assign(f.player,layout.loader);
    screen.down(230,400);
    screen.tick(1.5);
    f.rewards.push({x:f.player.x,y:f.player.y,age:flightSeconds-.1,angle:0,area:0});
    screen.tick(.3);
    equal(f.rewards.length,0);
    ok(Number.isFinite(f.lastCatch));
    screen.up(230,400); // Release the stick that was down when training opened.
    ok(screen.upgradeOpen);
    const [button]=positions('升级');
    screen.down(...button);
    screen.up(230,400);
    screen.down(230,400);
    screen.move(310,440);
    screen.up(230,400);
    screen.down(230,400);
    screen.cancel();
    screen.up(230,400);
    screen.key('d',true);
    screen.tick(.3);
    ok(screen.upgradeOpen);
    screen.down(230,400);
    screen.up(230,400);
    ok(!screen.upgradeOpen);
    screen.tick(.25);
    screen.tick(2);
    ok(!screen.upgradeOpen);
    deepStrictEqual(f.player,layout.loader);
    equal(game.cash,1000);
    equal(f.skills.speed,0);
});

test('switching away from farm training closes the panel without moving the player or spending',async()=>{
    const play=host(),f=play.game.farm;
    const screen=new FarmScreen(new Viewport(),play,async()=>{});
    f.fields[0].line.mill=true;
    Object.assign(f.player,layout.loader);
    await screen.enter();
    const original=drawFarm(screen).images;
    screen.tick(1.5);ok(screen.upgradeOpen);
    screen.tick(.13);
    const opening=drawFarm(screen).images;
    ok(opening.has('upgradePanel')&&opening.get('farm16')![1]<original.get('farm16')![1]);
    const pos={...f.player};
    screen.down(375,H-60);screen.up(375,H-60);
    ok(!screen.active&&!screen.upgradeOpen);
    await screen.enter();
    deepStrictEqual(drawFarm(screen).images.get('rgLand'),original.get('rgLand'));
    deepStrictEqual(f.player,pos);equal(f.coins,startingCoins);
});

test('initial and developed presets restore correctly and cap offline play at eight hours',t=>{
    let now=100000;
    t.mock.method(Date,'now',()=>now);
    for(const [i,preset] of (['start','middle','late','complete'] as const).entries()){
        const g=Game.preset(preset), start=g.save();
        const staff=g.farm.fields.reduce((count,f)=>count+f.workers.length,0);
        equal(staff,[0,5,16,24][i]);
        now+=24*3600*1000;
        const restored=new Game(start);
        ok(!restored.loadFailed);
        equal(restored.farm.clock,8*3600);
        equal(restored.cash,g.cash);
        if(staff)equal(restored.farm.fields[0].line.output,recipe.capacity);
        const again=new Game(restored.save());
        ok(!again.loadFailed);
        equal(again.farm.clock,restored.farm.clock);
        equal(again.cash,restored.cash);
        deepStrictEqual(again.supplies,restored.supplies);
    }
});
