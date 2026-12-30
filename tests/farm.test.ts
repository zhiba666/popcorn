import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import { Farm, farmToSupply, newWorker, flightSeconds, gateRadius, harvestKinds, officeStation, workerStations, loaderStation, ringDepth, unloadSeconds,
    stationVisible } from '../cocos/assets/scripts/farm/Farm';
import { construction, harvest, loadingValues, startingCoins, startingCash } from '../cocos/assets/scripts/farm/FarmGrowth';
import { distance, gridIndex, layout, onRoad, roads } from '../cocos/assets/scripts/farm/FarmMap';
import { recipe } from '../cocos/assets/scripts/farm/FarmLine';
import { cropSizes, cropSkins, sceneFarmPages } from '../cocos/assets/scripts/farm/FarmData';
import { mapTiles } from '../cocos/assets/scripts/farm/FarmRenders';
import type { FarmStation, Field } from '../cocos/assets/scripts/farm/Farm';
import { Game, offlineLimit } from '../cocos/assets/scripts/Game';
import { ArtTask, workFarmPages } from '../cocos/assets/scripts/ArtBundles';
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
        action==='dispatch'?layout.dispatch:['worker','loader','office'].includes(action)?layout.office:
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
        for(let tick=0;tick<11;tick++)demo.tick(1/30);
        equal(f.pack,0,kind);
        equal(pulses,3,kind);
        equal(plant.damage,84);
        for(let tick=0;tick<15&&!f.pack;tick++)demo.tick(1/30);
        ok(f.pack>0,kind);
        equal(pulses,4,kind);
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
    field.open=line.mill=f.loader=true;
    stand(f,0,'dispatch');f.goods[0]=4;f.control(.6);
    Object.assign(f.player,{x,y});
    play.game.advance(loadingValues[0]-.01);
    await demo.enter();
    demo.tick(.01);
    equal(f.shipped[0],1);
    ok(field.plants.filter(a=>a.damage>0).length>1);
    equal(pulses,1);
    demo.tick(.25);
    equal(field.gathered,0);
    equal(pulses,2);
    demo.tick(.25);
    ok(field.gathered>1);
    equal(pulses,3);
    equal(f.shipped[0],3);
    demo.tick(.1);
    equal(f.shipped[0],4);
    equal(pulses,3);
    demo.tick(.25);
    equal(pulses,3);
});

test('picking up loose crops and worker hits do not pulse',async()=>{
    const play=host(),f=play.game.farm,field=f.fields[0],plant=field.plants[0];
    let pulses=0;
    const demo=new FarmScreen(new Viewport(),play,async()=>{},()=>pulses++);
    field.open=field.line.mill=true;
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
            if(angle && !crop && (id==='rgHazelBare'||id==='rgCocoaBare'))parts.add(id);
            if(id==='cowBody'||(id==='cowSmile'&&angle))parts.add(id);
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
            ok(parts.has('cowBody') && parts.has('cowSmile'));
            ok(motion[0].y<start[0].y && motion[0].w>start[0].w);
        }else if(kind==='berry'){
            equal(start.length,1);equal(motion.length,1);
            ok(motion[0].y<start[0].y && at(.17)[0].y>start[0].y);
        }else if(kind==='nut'||kind==='cocoa'){
            ok(parts.has(cropSkins[kind].cut));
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
    const station=action==='worker'?workerStations[area]:action==='loader'?loaderStation:f.station!;
    equal(station.action,action);
    ok(f.purchase(station));
    return station;
}

function openCorn(f: Farm) {
    const station=buy(f,0,'mill');
    buy(f,0,'unlock');
    return station;
}

test('all eight areas require separate mill and gate visits, with no upgrade or hiring prerequisite',()=>{
    const g=new Game(),f=g.farm;
    deepStrictEqual(f.fields.map(a=>a.open),Array(8).fill(false));
    deepStrictEqual(f.fields.map(a=>a.plants.length),[48,12,24,24,48,12,24,12]);
    equal(f.coins,startingCoins);
    equal(f.station,undefined);
    equal(f.cash,startingCash);
    for(const [area,field] of f.fields.entries()){
        if(area===1)g.cash=1e6;
        const before:number=f.cash;
        const next=f.fields[area+1];
        ok(field.canBuild()&&!field.canUnlock());
        if(next)ok(!next.canBuild()&&!next.canUnlock());
        stand(f,area,'unlock');
        equal(f.station,undefined);
        ok(!stationVisible(field,'worker'));
        const mill=buy(f,area,'mill');
        ok(!f.purchase(mill));
        equal(f.cash,before-construction.mill);
        ok(!field.open && field.canUnlock());
        ok(!stationVisible(field,'worker')&&!stationVisible(field,'mill'));
        equal(f.options(mill).length,0);
        if(next)ok(!next.canBuild());
        const gate=buy(f,area,'unlock');
        ok(field.open&&!field.canUnlock());
        ok(!f.purchase(gate));
        ok(stationVisible(field,'worker')&&stationVisible(field,'mill'));
        equal(f.cash,before-construction.mill-construction.unlock[area]);
        if(next)ok(next.canBuild());
        equal(field.workers.length,0);
        equal(field.line.priceLevel,0);
        equal(field.line.millLevel,0);
    }
    ok(!new Game(g.save()).loadFailed);
});

test('a starter with exactly the cost of a mill can open corn at zero balance',()=>{
    const game=new Game(), f=game.farm;
    game.cash=construction.mill;
    stand(f,0,'mill');
    equal(f.control(1.4).completed,undefined);
    f.interruptDwell();
    equal(f.control(.2).completed,undefined);
    equal(f.control(1.31).outcome,'constructed');
    equal(f.cash,0);
    const restored=new Game(game.save());
    ok(!restored.loadFailed);
    const farm=restored.farm;
    ok(!farm.fields[0].open&&farm.fields[0].line.mill);
    stand(farm,0,'unlock');
    equal(farm.price(farm.station!),0);
    equal(farm.control(1.49).completed,undefined);
    equal(farm.control(.01).outcome,'constructed');
    equal(farm.cash,0);
    ok(farm.fields[0].open&&farm.fields[1].canBuild());
    equal(farm.control(2).completed,undefined);
});

test('raw crops can be gathered and loose drops saved without a mill on open land',()=>{
    const game=new Game(),f=game.farm,field=f.fields[0],a=field.plants[0];
    field.open=true;
    Object.assign(f.player,{x:a.x,y:a.y});
    a.ground=1;
    f.control(.05);
    equal(f.bags[0],1);
    advance(game,1.1);
    ok(!field.line.mill&&field.gathered>0);
    equal(f.bags[0],1+field.gathered);
    const restored=new Game(game.save());
    ok(!restored.loadFailed);
    equal(restored.farm.bags[0],f.bags[0]);
    ok(!restored.farm.fields[0].line.mill);
});

test('individual plants recover gradually after a pause and can accumulate more drops while the bag is full',()=>{
    const g=new Game(),f=g.farm,field=f.fields[0];
    field.open=true;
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
    f.bags[0]=f.capacity;
    advance(g,1.5);
    equal(a.ground,field.plot.units);
    equal(f.pack,f.capacity);
    g.advance(field.plot.grow);
    advance(g,1.5);
    equal(a.ground,field.plot.units*2);
    f.bags[0]=f.capacity-1;
    advance(g,.1);
    equal(f.pack,f.capacity);
    equal(a.ground,field.plot.units*2-1);
    g.advance(field.plot.grow);
    advance(g,1.5);
    equal(a.ground,field.plot.units*3-1);
    equal(onGround(field)+1,field.gathered);
    const restored=Farm.load(f.snapshot());
    equal(restored.pack,restored.capacity);
    equal(restored.fields[0].plants[0].ground,field.plot.units*3-1);
});

test('hand-loaded corn feeds the factory but cannot bypass the dairy gate', () => {
    const g = new Game(), f = g.farm, field = f.fields[0];
    const milk = g.supplies[2];
    openCorn(f);

    for (let round=0;round<2;round++){
        if(round)g.advance(field.plot.grow);
        for (const plant of field.plants) {
            if(f.pack>=recipe.capacity)break;
            if (plant.readyAt > f.clock) continue;
            Object.assign(f.player, { x: plant.x, y: plant.y });
            advance(g, 1.5);
        }
    }
    ok(f.pack>=recipe.capacity);
    stand(f, 0, 'unload');
    advance(g, unloadSeconds(f.bags[0]));
    g.advance(recipe.capacity*field.line.millSeconds);
    stand(f, 0, 'pickup');
    advance(g, unloadSeconds(recipe.capacity));
    equal(f.goods[0],recipe.capacity);
    stand(f,0,'dispatch');
    advance(g,recipe.capacity*loadingValues[0]+unloadSeconds(recipe.capacity));
    equal(g.supplies[0],recipe.capacity);
    equal(g.supplies[2],milk);
    equal(g.cash,startingCash-construction.mill+field.line.unitPrice*recipe.capacity);
    stand(f, 1, 'unlock');
    equal(f.station, undefined);
    ok(!f.fields[1].open);
    equal(g.coins, startingCoins);
    ok(g.build(0));
    equal(g.supplies[0], recipe.capacity - 1);
    g.advance(recipe.capacity*1.5);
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
    ok(!field.open);
    walk('x',layout.spawn.x);walk('y',site.gate.y);walk('x',site.gate.x);step(1.6);
    ok(field.open);
    equal(g.cash,startingCash-construction.mill);
    const {x,y,width,oddRowShiftX}=site.plot;
    const left=-width/4+oddRowShiftX/2,right=left+width/2;
    for(const [dx,dy] of [[right,100],[right,0],[right,-100],[left,-100],[left,0],[left,100]]){
        walk('x',x+dx);walk('y',y+dy);step(1.5);
    }
    equal(f.bags[0],48);
    walk('x',site.intake.x);walk('y',site.intake.y);step(unloadSeconds(48)+field.line.millSeconds);
    equal(f.bags[0],0);ok(field.line.output>0);
    walk('x',layout.spawn.x);walk('y',layout.dispatch.y);walk('x',site.pickup.x);walk('y',site.pickup.y);step(1.1);
    ok(f.goods[0]>1);
    walk('y',layout.dispatch.y);
    const carried=f.goods[0];
    walk('x',layout.dispatch.x);
    equal(f.pack,carried);equal(f.waiting,0);
    for(let i=0;i<36&&!f.waiting;i++)step(1/60);
    ok(f.waiting>0&&f.waiting<carried);
    equal(f.waiting+f.pack,carried);equal(g.supplies[0],0);
    step(loadingValues[0]);
    equal(f.pack+f.waiting,carried-1);
    equal(g.supplies[0],1);
    equal(g.cash,startingCash-construction.mill+field.line.unitPrice);
    ok(!new Game(g.save()).loadFailed);
});

test('one raw unit yields one product which must be walked to the dock before payment',()=>{
    const g=new Game(),f=g.farm,line=f.fields[0].line;
    openCorn(f);
    const start=g.cash;
    f.bags[0]=1;
    stand(f,0,'unload');
    f.control(.6);
    equal(line.input,1);
    g.advance(3600);
    equal(line.output,1);
    equal(line.input,0);
    equal(g.cash,start);
    stand(f,0,'pickup');f.control(.44);
    equal(f.goods[0],0);equal(line.output,1);
    f.control(.01);
    equal(f.goods[0],1);
    equal(line.output,0);
    g.advance(3600);
    equal(f.goods[0],1);
    equal(g.supplies[0],0);
    stand(f,0,'dispatch');f.control(.44);
    equal(f.goods[0],1);equal(f.waiting,0);
    f.control(.01);
    equal(f.pack,0);equal(f.waiting,1);
    g.advance(loadingValues[0]*.75,true);
    equal(g.cash,start);
    Object.assign(f.player,layout.spawn);
    g.advance(300,true);
    ok(Math.abs(f.loadProgress-.75)<1e-8);equal(f.waiting,1);
    stand(f,0,'dispatch');g.advance(loadingValues[0]*.25,true);
    equal(g.cash,start+line.unitPrice);
    equal(g.supplies[0],1);
    equal(f.waiting,0);equal(f.loadProgress,0);
});

test('mill deposits, shelf pickups and dock transfers each affect only their own cargo',()=>{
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
    stand(f,1,'pickup');f.control(1);
    equal(f.goods[1],3);
    stand(f,0,'dispatch');f.control(.1);
    equal(f.waiting,0);equal(f.pack,128);
    f.control(unloadSeconds(24)-.1);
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

test('crossing the edge on foot stops new launches and turning back never duplicates the last item',()=>{
    for(const kind of ['shelf','mill','dispatch'] as const) {
        const farm=new Farm(), {mill,shelf}=layout.fields[0];
        const field=farm.fields[0], line=field.line;
        field.open=line.mill=true;
        for(const plant of field.plants)plant.readyAt=10;
        const dx=kind==='dispatch'?1:0, dy=kind==='mill'?-1:kind==='shelf'?1:0;
        if(kind==='shelf') {
            line.output=7;
            Object.assign(farm.player,{x:shelf.x,y:shelf.y+95});
        }else if(kind==='mill') {
            farm.bags[0]=7;
            Object.assign(farm.player,{x:mill.x,y:mill.y-150});
        }else{
            farm.goods[0]=7;
            Object.assign(farm.player,{x:layout.dispatch.x+111,y:layout.dispatch.y});
        }
        const source=()=>kind==='shelf'?line.output:kind==='mill'?farm.bags[0]:farm.goods[0];
        const dest=()=>kind==='shelf'?farm.goods[0]:kind==='mill'?line.input:farm.waiting;
        farm.control(.1);
        equal(farm.cargo?.target.kind,kind);
        farm.control(.05,dx,dy);
        equal(farm.cargo?.parcels.length,1);
        equal(source(),7);
        farm.control(.05,-dx,-dy);
        farm.control(.19);
        equal(dest(),0);
        farm.control(.01);
        equal(source(),6);
        equal(dest(),1);
        equal(farm.cargo,undefined);
        farm.control(1);
        equal(source(),0);
        equal(dest(),7);
    }
});

test('nearby loose crops cannot take the last two spaces promised to flying bags',()=>{
    const f=new Farm(),field=f.fields[0];
    field.open=field.line.mill=true;
    f.bags[0]=f.capacity-2;
    field.line.output=5;
    stand(f,0,'pickup');
    f.control(.2);
    const p=field.plants[0];
    p.ground=4;
    p.readyAt=10;
    Object.assign(f.player,{x:p.x,y:p.y});
    f.control(.15);
    equal(p.ground,4);
    equal(f.goods[0],0);
    f.control(.15);
    equal(f.goods[0],2);
    equal(field.line.output,3);
    equal(f.pack,f.capacity);
    equal(p.ground,4);
});

test('a slow frame cannot retroactively free a full shelf or load goods before they land',async()=>{
    for(const frames of [1,8,48]){
        const play=host(),g=play.game,f=g.farm;
        const screen=new FarmScreen(new Viewport(),play,async()=>{});
        openCorn(f);
        const line=f.fields[0].line;
        line.output=recipe.capacity;
        line.feed(5);
        stand(f,0,'pickup');
        await screen.enter();
        const duration=unloadSeconds(recipe.capacity);
        for(let i=0;i<frames;i++)screen.tick(duration/frames);
        equal(f.pack,recipe.capacity);
        const active=duration-.4;
        equal(line.output,Math.floor(active/line.millSeconds));
        ok(Math.abs(line.millProgress-active%line.millSeconds/line.millSeconds)<1e-6);
        stand(f,0,'dispatch');
        const cash=g.cash;
        for(let i=0;i<frames;i++)screen.tick(duration/frames);
        equal(f.pack,0);
        const shipped=Math.floor(active/loadingValues[0]);
        equal(f.waiting,recipe.capacity-shipped);
        ok(Math.abs(f.loadProgress-(active%loadingValues[0])/loadingValues[0])<1e-6);
        screen.tick(loadingValues[0]-active%loadingValues[0]-.01);
        equal(g.cash,cash+shipped*line.unitPrice);
        screen.tick(.01);
        equal(g.cash,cash+(shipped+1)*line.unitPrice);
        equal(f.waiting,recipe.capacity-shipped-1);
    }
});

test('the entire perimeter of each machine and shelf works and the centre lane stays free',()=>{
    const g=new Game(),f=g.farm;
    for(const a of f.fields)Object.assign(a.line,{mill:true,output:5});
    openAll(g);
    Object.assign(f.player,{x:layout.width-40,y:layout.dispatch.y});
    ok(f.canWalk(f.player.x,f.player.y));
    advance(g,4.2,-1,0);
    ok(f.player.x<layout.fields[0].mill.x);
    equal(f.pack,0);
    for(const [area,{mill,shelf,stations}] of layout.fields.entries()){
        const line=f.fields[area].line;
        const pad=stations.find(s=>s.action==='mill')!;
        equal(pad.x,mill.x);equal(Math.sign(pad.y-mill.y),area<4?1:-1);
        ok(shelf.x>mill.x && shelf.y===mill.y && !f.canWalk(shelf.x,shelf.y));
        deepStrictEqual(stations.map(s=>s.action),['mill','unlock']);
        for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
            for(const box of [mill,shelf]){
                const x=box.x+dx*(box.w/2+18),y=box.y+dy*(box.h/2+18);
                ok(f.canWalk(x,y));
                Object.assign(f.player,{x,y});
                equal(f.station,undefined);
                const input=line.input;
                if(box===mill){
                    f.bags[area]=1;f.control(.6);
                    equal(f.bags[area],0);equal(line.input,input+1);
                    equal(f.goods[area],0);
                }else{
                    line.output=1;f.control(.44);equal(f.goods[area],0);
                    f.control(.01);equal(f.goods[area],1);equal(line.output,0);
                    equal(line.input,input);f.goods[area]=0;
                }
            }
        }
        // Standing in the shared gap delivers raw materials before collecting.
        Object.assign(f.player,{x:mill.x+130,y:mill.y});
        f.bags[area]=3;line.output=2;
        f.control(.6);equal(f.bags[area],0);equal(f.goods[area],0);
        f.control(.6);equal(f.goods[area],2);
    }
});

test('each loading tier pays for 48 queued goods on time manually, by employee or together',()=>{
    const seconds=[.2,.16,.125,.1,.075,.05];
    deepStrictEqual(loadingValues,seconds);
    for(const [level,period] of seconds.entries())for(const mode of ['player','employee','both']){
        const g=new Game(),f=g.farm;
        openCorn(f);
        f.loader=mode!=='player';
        f.loadLevel=level;
        equal(f.options(loaderStation)[0].current,period+'秒/份');
        f.goods[0]=48;
        stand(f,0,'dispatch');
        f.control(unloadSeconds(48));
        equal(f.waiting,48);
        const active=mode!=='employee',cash=g.cash;
        const duration=48*period/(mode==='both'?2:1);
        g.advance(duration-.01,active);
        equal(f.waiting,1);
        g.advance(.01,active);
        equal(f.waiting,0);
        equal(g.cash,cash+48*f.fields[0].line.unitPrice);
        equal(g.supplies[0],48);
    }
});

test('shared loader upgrades preserve fractional work, stack with player effort and never collect mill stock',()=>{
    const g=new Game(),f=g.farm;
    g.cash=10000;
    openCorn(f);
    const line=f.fields[0].line;
    line.output=8;
    f.goods[0]=10;
    stand(f,0,'dispatch');f.control(unloadSeconds(10));
    g.advance(loadingValues[0]/2,true);
    equal(f.loadProgress,.5);
    const station=buy(f,0,'loader');
    ok(!f.purchase(station));
    ok(f.upgrade(station,'loadLevel'));
    const before=g.cash;
    g.advance(loadingValues[1]/2);
    equal(f.waiting,9);
    equal(g.cash,before+line.unitPrice);
    stand(f,0,'dispatch');
    g.advance(loadingValues[1],true);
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
    const keys=['speed','bag','swing'];
    const m=buy(f,0,'mill');
    equal(f.options(m).length,2);
    ok(f.upgrade(m,'priceLevel'));ok(f.upgrade(m,'millLevel'));
    const w=buy(f,0,'worker');
    deepStrictEqual(f.options(w).map(o=>o.key),keys);
    ok(!f.upgrade(w,'reach'));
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
    equal(f.fields[0].line.unitPrice,6);
    equal(f.fields[1].line.unitPrice,6);
});

test('a full worker returns directly to its mill and transfers raw crops without paying out',()=>{
    const g=new Game(),farm=g.farm,field=farm.fields[0];
    g.cash=construction.mill+construction.worker[0];
    openCorn(farm);buy(farm,0,'worker');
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
    ok(!('reach' in farm.skills));
    equal(farm.pickupReach,pickup);
    equal(farm.reach,80);ok(farm.reach<pickup);
    field.open=field.line.mill=true;
    Object.assign(farm.player,{x:a.x-45,y:a.y});
    advance(g,.6);
    ok(a.readyAt>0 && b.readyAt===0);
    equal(a.ground,0);
    equal(b.damage,0);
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
        for(const point of [...pads,{x:72,y:layout.dispatch.y},layout.dispatch,layout.office]){
            ok(visited.has(Math.round(point.y/step)*width+Math.round(point.x/step)),JSON.stringify(point));
        }
    }
});

test('a partial crew bag returns when nothing remains, with a shared last hit paying out just once',()=>{
    const g=new Game(),f=g.farm,field=f.fields[0],a=field.plants[0];
    g.cash=1000;
    openCorn(f);buy(f,0,'worker');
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

test('the compact plots yield 60 units of each staple and 20 of each flavour per minute',()=>{
    const f=new Game().farm;
    equal(f.fields.reduce((n,a)=>n+a.plants.length,0),204);
    deepStrictEqual(f.fields.map(a=>a.plot.grow),[48,36,72,72,48,36,72,36]);
    deepStrictEqual(f.fields.map(a=>a.plot.units*a.plants.length*60/a.plot.grow),[60,20,20,20,60,20,20,20]);
    equal(f.reach,80);
    equal(f.pickupReach,160);
    equal(f.capacity,128);
    equal(recipe.capacity,60);
    for(const [i,{line,plot,plants}] of f.fields.entries()){
        line.mill=true;
        equal(line.raw,1);
        line.feed(plants.length*plot.units);
        const firstBatch=Math.min(plants.length,Math.floor(plot.grow/line.millSeconds));
        equal(line.advance(plot.grow),firstBatch,i.toString());
        equal(line.advance(plants.length*line.millSeconds),plants.length-firstBatch);
        equal(line.input,0);
        equal(line.output,plants.length);
    }
});

test('the two rows of four fields have usable gates, paths and working grids',()=>{
    const g=new Game(),f=g.farm;
    ok(layout.width*layout.height<2640*2240*.85);
    deepStrictEqual(layout.dispatch,{x:320,y:990});
    deepStrictEqual(roads[0].points,[[0,layout.truck.y],[layout.truck.x,layout.truck.y]]);
    for(const [i,s] of layout.fields.entries()){
        const {left,top,width,height}=s.plot;
        equal(s.mill.x,680+i%4*490);
        equal(s.mill.y,i<4?720:1260);
        ok(Math.abs(s.pickup.y-layout.dispatch.y)<Math.abs(s.intake.y-layout.dispatch.y));
        ok(left>=40&&top>=40&&left+width<=layout.width-40&&top+height<=layout.height-40);
        if(i%4)ok(left>layout.fields[i-1].plot.left+layout.fields[i-1].plot.width);
        if(i===0||i===4){
            ok(!onRoad(s.plot.x,s.plot.y));
            ok(!f.canWalk(s.plot.x,s.plot.y));
            equal(s.plot.width,320);
            const roots=f.fields[i].plants;
            equal(roots.length,48);
            for(let row=0;row<6;row++){
                const mid=row*8+4;
                equal(roots[mid].x-roots[mid-1].x,s.plot.dx);
            }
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
        equal(f.canWalk(a.x,a.y),false);
    }
    automate(g);
    for(const [i,s] of layout.fields.entries()){
        ok(!f.canWalk(s.mill.x,s.mill.y));
        ok(f.canWalk(s.pickup.x,s.pickup.y));
        ok(f.canWalk(s.intake.x,s.intake.y));
        const x=i%4?s.mill.x-159:layout.spawn.x;
        for(let y=layout.fields[0].gate.y;y<=layout.fields[4].gate.y;y+=5){
            Object.assign(f.player,{x,y});
            ok(f.canWalk(f.player.x,y)&&onRoad(f.player.x,y));
            equal(f.station,undefined);
        }
        for(const pad of s.stations)ok(f.canWalk(pad.x,pad.y),i+' '+pad.action);
        for(const a of f.fields[i].plants)for(let t=0;t<=20;t++){
            ok(f.canWalk(a.x+(s.intake.x-a.x)*t/20,a.y+(s.intake.y-a.y)*t/20));
        }
    }
    for(const {points} of roads)for(let j=1;j<points.length;j++){
        const [x,y]=points[j-1],[u,v]=points[j];
        for(let k=0;k<=50;k++){
            const a=x+(u-x)*k/50,b=y+(v-y)*k/50;
            ok(onRoad(a,b));
            if(a>40)ok(f.canWalk(a,b));
        }
    }
});

test('the centres of the corn and rice beds now use the same speed as the other crop columns',()=>{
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
        const lane=sample(0),bed=sample(140);
        for(let i=0;i<2;i++){
            ok(bed[i]>0);
            ok(Math.abs(lane[i]/bed[i]-1)<1e-6);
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

test('larger crews harvest the first crop faster and long runs respect each field’s regrowth limit',()=>{
    let single:number[]=[];
    for(const [staff,level] of [[1,0],[3,0],[3,5]]){
        const g=new Game();
        automate(g);
        for(const f of g.farm.fields){
            f.workers.length=staff;
            Object.assign(f.training,{speed:level,bag:level,swing:level});
            if(level)f.line.millLevel=f.line.option('millLevel').max;
        }
        g.advance(12);
        const first=g.farm.fields.map(f=>f.gathered);
        if(!level&&staff===1)single=first;
        if(!level&&staff===3)ok(first.every((n,i)=>n>single[i]),first.join(', '));
        g.advance(3600-12);
        const boxes=g.farm.fields.map(f=>f.gathered);
        const other=boxes.filter((_,i)=>i!==0&&i!==4);
        ok(Math.min(...other)>0);
        if(level)ok(Math.min(boxes[0],boxes[4])>Math.max(...other),boxes.join(', '));
        for(const [i,field] of g.farm.fields.entries()){
            const max=field.plants.length*Math.ceil(3600/field.plot.grow);
            ok(boxes[i]<=max);
            if(level)ok(boxes[i]>=max*.9);
        }
    }
});

test('unattended deliveries preserve queue order and use the matching sale price and factory slot',()=>{
    const g=new Game(),f=g.farm;
    automate(g);
    f.loader=true;
    stand(f,0,'dispatch');
    f.goods[4]=2;f.control(.6);
    f.goods[0]=1;f.control(.45);
    f.goods[4]=1;f.control(.45);
    const rice=f.fields[4].line.unitPrice;
    g.advance(2*loadingValues[0]);
    equal(g.supplies[1],2);equal(g.supplies[0],0);
    equal(g.cash,startingCash+2*rice);
    g.advance(loadingValues[0]);
    equal(g.supplies[0],1);
    equal(f.loadingArea,4);
    g.advance(loadingValues[0]);
    equal(g.cash,startingCash+3*rice+f.fields[0].line.unitPrice);
    equal(f.loadingArea,-1);
});

test('a whole offline session matches online beats with full output shelves, shared training, and full ground accounting',t=>{
    let now=100000;
    t.mock.method(Date,'now',()=>now);
    const g=new Game();
    automate(g);
    for(const [i,f] of g.farm.fields.entries()){
        f.training={speed:3,swing:i%6,bag:2};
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
    f.fields[0].open=line.mill=true;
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
        openCorn(f);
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
        equal(f.pack,10);
        equal(line.input,0);
        ok(f.cargo);
        demo.tick(.22);
        equal(f.pack,9);
        equal(line.input,1);
        equal(g.supplies[0],stock[0]);
        equal(g.cash,startingCash-construction.mill);
        demo.tick(unloadSeconds(10)-.4);
        equal(f.pack,0);
        equal(line.input,10);
        equal(g.cash,startingCash-construction.mill);
        demo.tick(2*line.millSeconds);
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

test('partial contracts survive reload and entering the office never hires a worker automatically',async()=>{
    for(const hired of [false,true]){
        const g=new Game(),f=g.farm;
        openCorn(f);g.cash=500;
        if(hired)buy(f,0,'worker');
        g.cash=500;
        stand(f,0,'office');
        equal(f.station,officeStation);
        const team=workerStations[0];
        const invested=construction.worker[Number(hired)]/2;
        const data=JSON.parse(g.save());
        data.farm.deposits=[{area:team.area,action:team.action,paid:invested}];
        data.cash-=invested;
        const play=host(undefined,JSON.stringify(data)),demo=new FarmScreen(new Viewport(),play,async()=>{});
        await demo.enter();
        equal(play.game.farm.paid(team),invested);
        demo.tick(.5);
        ok(!demo.upgradeOpen);
        const {arc,images}=drawFarm(demo);
        const [x,y]=images.get('stationActive')!;
        const radius=officeStation.radius*defaultFarmScale;
        for(const [a,b] of arc)ok(Math.abs(Math.hypot(a-x,(b-y)/ringDepth)-radius)<1e-6);
        demo.tick(1);demo.tick(.3);
        ok(demo.upgradeOpen);
        ok(drawFarm(demo).labels.includes(String(construction.worker[Number(hired)]-invested)));
        equal(play.game.cash,500-invested);
        equal(play.game.farm.fields[0].workers.length,Number(hired));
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
        const station = action === 'loader' ? loaderStation : action === 'worker' ? workerStations[area] :
            game.farm.fields[area].stations.find(s => s.action === action)!;
        Object.assign(game.farm.player, { x: station.x, y: station.y });
        equal(game.farm.station, action==='worker'||action==='loader'?officeStation:station);
        screen.tick(1.4);
        ok(!screen.upgradeOpen);
        screen.tick(.1);
        return station;
    }
    function open(action: FarmStation['action'], area = 0) {
        const station = visit(action, area);
        ok(screen.upgradeOpen, action);
        screen.tick(.3); // Wait for the buttons to settle above the tab rail.
        if(action==='loader')tap('发货区');
        else if(action==='worker')tap(game.farm.fields[area].plot.name);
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

test('crossing a paid ring never spends cash, and a partial contribution is saved when leaving',async()=>{
    const {game,screen,resume}=await start(H);
    const f=game.farm,mill=f.fields[0].stations.find(s=>s.action==='mill')!;
    Object.assign(f.player,{x:mill.x-115,y:mill.y});
    screen.key('d',true);
    for(let i=0;i<52;i++)screen.tick(1/60);
    screen.key('d',false);
    ok(f.player.x>mill.x+mill.radius);
    equal(game.cash,startingCash);
    equal(f.paid(mill),0);
    stand(f,0,'mill');
    screen.tick(.9);
    equal(f.paid(mill),construction.mill/2);
    Object.assign(f.player,layout.spawn);
    screen.tick(.01);
    const restored=resume();
    ok(!restored.loadFailed);
    equal(restored.cash,startingCash-construction.mill/2);
    const site=restored.farm.fields[0].stations.find(s=>s.action==='mill')!;
    equal(restored.farm.price(site),construction.mill/2);
    equal(restored.farm.paid(site),construction.mill/2);
});

test('first purchases happen once on dwell, persist immediately and leave upgrades for a later visit', async () => {
    for (const height of [H, H + 466]) {
        const { game, screen, label, tap, visit, open, upgrade, pulses, resume } = await start(height);
        const { farm } = game, field = farm.fields[0];
        stand(farm, 1, 'unlock');
        screen.tick(1.6);
        ok(!screen.upgradeOpen && !farm.fields[1].open);
        equal(game.cash, startingCash);
        ok(!farm.fields[1].canBuild());
        game.cash = 0;
        const first=visit('mill');
        equal(farm.price(first),construction.mill);
        equal(farm.paid(first),0);
        ok(!screen.upgradeOpen && !field.line.mill);
        equal(pulses(), 0);
        screen.tick(2);
        ok(!field.line.mill);
        game.cash = 10000;
        for (const action of ['mill'] as const) {
            const before = game.cash, count = pulses();
            const station = visit(action);
            equal(pulses(), count + 1);
            ok(!screen.upgradeOpen);
            equal(game.cash, before - construction[action]);
            ok(field.line[action] && resume().farm.fields[0].line[action]);
            screen.tick(2);
            ok(!screen.upgradeOpen);
            ok(!field.open&&!resume().farm.fields[0].open);
            label('免费');
            visit('unlock');
            ok(field.open&&resume().farm.fields[0].open);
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
        equal(field.line.unitPrice, 6);
        equal(field.line.millLevel, 1);
        visit('mill',1);
        ok(farm.fields[1].line.mill&&!farm.fields[1].open);
        game.cash=construction.unlock[1]-1;
        const gate=visit('unlock', 1);
        equal(game.cash,0);
        equal(farm.price(gate),1);
        equal(farm.paid(gate),construction.unlock[1]-1);
        const restored=resume().farm;
        equal(restored.price(restored.station!),1);
        ok(!farm.fields[1].open);
        game.cash++;
        visit('unlock', 1);
        equal(game.cash,0);
        equal(farm.paid(gate),0);
        ok(!screen.upgradeOpen && farm.fields[1].open && farm.fields[1].line.mill);
        ok(resume().farm.fields[1].open);
        deepStrictEqual(resume().farm.fields[0].line.snapshot(), field.line.snapshot());
    }
});

test('the dairy mill previews shot odds, uses the day-two reward independently of cash and saves the shared gene', async () => {
    const { game, screen, open, label, tap, pulses, resume } = await start(H);
    game.farm.fields[0].open=true;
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
    label('道具 0');equal(field.line.recipeRaw,2);equal(field.line.unitPrice,6);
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

test('hire requires a deliberate tap with enough cash and each release hires at most one employee', async () => {
    for (const action of ['worker', 'loader'] as const) {
        const { game, screen, label, open, resume } = await start(H);
        openCorn(game.farm);
        const cost = action === 'worker' ? construction.worker[0] : construction.loader;
        if (action === 'loader') {
            stand(game.farm, 0, 'dispatch');
            game.farm.goods[0] = 1;
            game.farm.control(.6);
            equal(game.farm.waiting, 1);
        }
        game.cash = cost;
        const station = open(action);
        const [x, y] = label('雇佣');
        const count = () => action === 'worker' ? game.farm.fields[0].workers.length : Number(game.farm.loader);
        screen.down(x, y);
        screen.move(x + 40, y);
        screen.up(x, y);
        screen.down(x, y);
        screen.cancel();
        screen.up(x, y);
        equal(game.cash, cost);
        equal(count(), 0);
        game.cash = cost - 1;
        screen.down(x, y);
        screen.up(x, y);
        screen.tick(2);
        equal(game.cash, cost - 1);
        equal(count(), 0);
        equal(game.farm.paid(station), 0);
        equal(game.farm.funding, undefined);
        ok(screen.upgradeOpen);
        game.cash = cost;
        screen.down(x, y);
        screen.tick(1.6);
        equal(count(), 0);
        screen.up(x, y);
        screen.up(x, y);
        equal(count(), 1);
        equal(game.cash, 0);
        equal(resume().cash, 0);
        equal(game.farm.snapshot().deposits, undefined);
        const field = game.farm.fields[0];
        if (action === 'worker') {
            screen.tick(.25);
            ok(distance(field.workers[0], field.gate) > 0);
        } else {
            screen.tick(loadingValues[0]);
            equal(game.farm.waiting, 0);
            equal(game.cash, field.line.unitPrice);
        }
        ok(screen.upgradeOpen);
    }
});

test('all hiring is explicit in the office and training is shared independently of the player', async () => {
    const { game, screen, tap, positions, visit, open, upgrade, resume } = await start(H + 466);
    game.cash = 50000;
    visit('mill');
    visit('unlock');
    const field = game.farm.fields[0], before = game.cash;
    open('worker');
    equal(game.cash,before);
    equal(field.workers.length,0);
    equal(positions('收割范围').length,0);
    tap('雇佣');
    equal(game.cash, before - construction.worker[0]);
    equal(field.workers.length, 1);
    equal(game.farm.funding, undefined);
    ok(screen.upgradeOpen);
    equal(resume().farm.fields[0].workers.length, 1);
    screen.tick(3);
    ok(screen.upgradeOpen);
    equal(field.workers.length, 1);
    equal(game.cash, before - construction.worker[0]);
    equal(positions('升级').length, 3);
    equal(positions('拾取范围').length, 0);
    upgrade('收割效率');
    equal(field.training.swing, 1);
    equal(game.farm.skills.swing, 0);
    for (let i = 1; i < construction.worker.length; i++) {
        const before = game.cash;
        tap('雇佣');
        ok(screen.upgradeOpen);
        equal(game.farm.funding, undefined);
        equal(resume().cash, before - construction.worker[i]);
        equal(game.cash, before - construction.worker[i]);
        equal(field.workers.length, i + 1);
        equal(field.training.swing, 1);
        screen.tick(.3);
        ok(screen.upgradeOpen);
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
    ok(game.farm.loader);
    equal(game.farm.funding, undefined);
    ok(resume().farm.loader);
    equal(game.cash,cash-construction.loader);
    ok(screen.upgradeOpen);
    screen.tick(.3);
    equal(positions('已雇佣').length,1);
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
    for (const action of ['mill', 'unlock', 'worker', 'worker'] as const) {
        buy(f,0,action);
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
    next.farm.control(unloadSeconds(111));
    next.advance(2, true);
    equal(next.farm.pack, 17);
    equal(next.cash, game.cash);
    equal(next.supplies[0], 0);
    Object.assign(next.farm.player, layout.dispatch);
    next.farm.control(2);
    next.advance(4 * loadingValues[0], true);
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
    demo.tick(unloadSeconds(10));equal(f.pack,0);equal(pulses,0);
    f.goods.fill(1);stand(f,0,'dispatch');
    demo.tick(.4);equal(pulses,0);
    equal(f.waiting,1);equal(f.loadProgress,0);
    demo.tick(loadingValues[0]-.1);equal(pulses,0);
    demo.tick(.1);equal(pulses,1);
    demo.tick(7*loadingValues[0]);equal(pulses,2);
    equal(f.waiting,0);
    demo.tick(1);equal(pulses,2);
});

test('fast loading groups dock vibrations without delaying individual payments',async()=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let pulses=0;
    const demo=new FarmScreen(v,play,async()=>{},()=>pulses++);
    f.applyPreset(3);
    stand(f,0,'dispatch');
    f.goods[0]=40;
    f.control(unloadSeconds(40));
    equal(f.waiting,40);
    await demo.enter();
    const initial=play.game.cash;
    for(let frame=1;frame<=120;frame++){
        demo.tick(1/120);
        equal(play.game.cash, initial+Math.floor(frame/3)*f.fields[0].line.unitPrice);
    }
    equal(pulses,5);
    equal(f.waiting,0);
});

test('a failed work preload keeps the new farm playable and the first field waits for its art', async t => {
    t.mock.method(console, 'warn', () => {});
    const v = new Viewport(), play = gameScreen(v), f = play.game.farm;
    let finish!: () => void;
    const gate = new Promise<void>(resolve => { finish = resolve; });
    const attempts: boolean[] = [];
    const work = new ArtTask(async background => {
        attempts.push(background);
        if (background) throw Error('offline');
        await gate;
    });
    const demo = new FarmScreen(v, play, async () => {}, undefined, {work});
    await demo.enter();
    ok(demo.ready);
    deepStrictEqual(attempts, []);
    await demo.warmWork();
    ok(demo.ready);
    equal(demo.warmWork(), undefined);
    buy(f, 0, 'mill');
    const cash = f.cash;
    stand(f, 0, 'unlock');
    demo.tick(3);
    ok(!demo.ready && !f.fields[0].open);
    equal(f.cash, cash);
    ok(!drawFarm(demo).labels.includes('重新加载'));
    deepStrictEqual(attempts, [true, false]);
    finish();
    await new Promise(resolve => setImmediate(resolve));
    ok(demo.ready && !f.fields[0].open);
    demo.tick(.02);
    ok(!f.fields[0].open);
    demo.tick(1.5);
    ok(f.fields[0].open && demo.ready);
    deepStrictEqual(attempts, [true, false]);
});

test('a returning player can retry both required farm bundles with a single tap', async t => {
    t.mock.method(console, 'warn', () => {});
    const play = gameScreen(new Viewport());
    openCorn(play.game.farm);
    let base = 0, work = 0;
    const screen = new FarmScreen(new Viewport(), play, async () => {
        if (++base === 1) throw Error('offline');
    }, undefined, {work: new ArtTask(async () => {
        if (++work === 1) throw Error('offline');
    })});
    await screen.enter();
    ok(!screen.ready && drawFarm(screen).labels.includes('重新加载'));
    screen.down(W / 2, H / 2 + 53);
    screen.up(W / 2, H / 2 + 53);
    await new Promise(resolve => setImmediate(resolve));
    ok(screen.ready);
    deepStrictEqual([base, work], [2, 2]);
});

test('a warning can drop speculative work and distant fields but cannot erase visible crops', async () => {
    const viewport = new Viewport(), play = gameScreen(viewport), farm = play.game.farm;
    const work = new ArtTask(async () => {}), extra = new ArtTask(async () => {});
    const screen = new FarmScreen(viewport, play, async () => {}, undefined, {work, extra});
    await screen.enter();
    await screen.warmWork();
    screen.trimOptional();
    equal(work.state, 'idle');
    ok(screen.ready);
    play.game.cash += construction.mill + construction.unlock[1];
    openCorn(farm);
    buy(farm, 1, 'mill');
    buy(farm, 1, 'unlock');
    Object.assign(farm.player, layout.spawn);
    await screen.enter();
    await extra.load();
    screen.view.relocate(farm);
    ok(drawFarm(screen).images.has('milkBed'));
    ok(!screen.view.needsExtraArt(farm));
    screen.trimOptional();
    equal(extra.state, 'ready');
    Object.assign(farm.player, farm.fields[4].gate);
    screen.view.relocate(farm);
    ok(!drawFarm(screen).images.has('milkBed'));
    screen.trimOptional();
    equal(extra.state, 'idle');
    ok(screen.ready);
    equal(work.state, 'ready');
});

test('dairy construction swaps resolutions independently of the map and can survive a trim', async () => {
    const play = host(), farm = play.game.farm;
    play.game.cash = 10000;
    openCorn(farm);
    stand(farm, 1, 'mill');
    farm.player.x -= 100; // The ring icon is hidden while standing on the pad.
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const extra = new ArtTask(background => {
        ok(background);
        return pending;
    });
    const screen = new FarmScreen(new Viewport(), play, async () => {}, undefined, { extra });
    await screen.enter();
    equal(extra.state, 'idle');
    screen.sceneReady = false;
    const site = drawFarm(screen).images;
    ok(site.has('milkSitePreview') && site.has('rgLandPreview') && site.has('cropMill1Preview'));
    stand(farm, 1, 'mill');
    screen.view.relocate(farm);
    screen.tick(.05);
    equal(extra.state, 'loading');
    screen.tick(1.5);
    screen.tick(.3);
    ok(screen.ready && farm.fields[1].line.mill && !farm.fields[1].open);
    const cuts = () => {
        const parts: {id:string; shape:number[]; crop:number[]}[] = [];
        screen.render({
            ...recorder(farmArt).stage,
            image(id, x, y, w, h, _a, _angle, _flip, _slice, crop) {
                if (id.startsWith('cropMill1') && crop) parts.push({id, shape:[x,y,w,h], crop});
            },
        });
        return parts;
    };
    const before = cuts();
    equal(before.length, 3);
    ok(before.every(part => part.id === 'cropMill1Preview'));
    deepStrictEqual(before.map(part => part.crop), [[0,98,138,40],[0,46,138,52],[0,0,138,46]]);
    finish();
    await extra.load();
    const after = cuts();
    ok(after.every(part => part.id === 'cropMill1'));
    deepStrictEqual(after.map(part => part.shape), before.map(part => part.shape));
    ok(drawFarm(screen).images.has('rgLandPreview'));
    screen.sceneReady = true;
    screen.trimOptional();
    equal(extra.state, 'idle');
    ok(drawFarm(screen).images.has('rgLandNW'));
    deepStrictEqual(cuts(), before);
});

test('a returning player can see all seven machines and cargo without the scenery or crop downloads', async () => {
    const play = host(), farm = play.game.farm;
    const extra = new ArtTask(async () => {});
    const screen = new FarmScreen(new Viewport(), play, async () => {}, undefined, {extra, canWarm: () => false});
    for (const field of farm.fields) {
        field.open = field.line.mill = true;
        field.line.input = 10;
    }
    for (let i = 1; i < farm.fields.length; i++) {
        stand(farm, i, 'mill');
        screen.sceneReady = false;
        await screen.enter();
        ok(screen.ready);
        const cold = drawFarm(screen).images;
        for (const id of cold.keys()) {
            const page = farmArt[id]?.page;
            if (page) ok(!extraFarmPages.has(page) && !sceneFarmPages.has(page), id);
        }
        await extra.load();
        screen.sceneReady = true;
        const full = drawFarm(screen).images;
        for (const id of ['cropMill' + i, 'hopperRim' + i]) {
            ok(cold.has(id + 'Preview') && full.has(id), id);
            deepStrictEqual(cold.get(id + 'Preview'), full.get(id), id);
        }
        const raw = harvestKinds[i] + 'Raw';
        ok(cold.has(raw), raw);
        deepStrictEqual(cold.get(raw), full.get(raw), raw);
        extra.drop();
    }
});

test('pasture art preloads on unlock and never blocks the distant corn field or navigation',async()=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let finish!:()=>void, loads=0;
    const loading=new Promise<void>(resolve=>{finish=resolve});
    const demo=new FarmScreen(v,play,async()=>{},undefined,{extra:new ArtTask(()=>{++loads;return loading})});
    await demo.enter();
    equal(loads,0);
    play.game.cash+=construction.unlock[1]+2*construction.mill;
    stand(f,1,'unlock');
    demo.tick(.01);
    equal(loads,0);
    openCorn(f);
    buy(f,1,'mill');
    stand(f,1,'unlock');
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
    stand(f,1,'unlock');
    await demo.enter();
    ok(!demo.ready && drawFarm(demo).labels.includes('合 成'));
    finish();await loading;
    ok(demo.ready && drawFarm(demo).images.has('milkBed'));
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
    const demo=new FarmScreen(new Viewport(),play,async()=>{},undefined,{extra:new ArtTask(()=>loading)});
    await demo.enter();
    play.game.cash+=construction.unlock[1]+2*construction.mill;
    openCorn(f);
    buy(f,1,'mill');
    buy(f,1,'unlock');
    demo.tick(.1);
    demo.tick(2);
    ok(!demo.ready);
    ok(f.clock>=2);
    finish();await loading;
    ok(demo.ready);
    demo.tick(.12);
    const reveal=drawFarm(demo).images;
    ok(reveal.has('milkLocked') && reveal.has('rgCow') && reveal.has('farm44'));
    demo.tick(1);
    ok(!drawFarm(demo).images.has('milkLocked'));
});

test('failed pasture download allows retry and can be left via the workshop tab',async t=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let calls=0;
    t.mock.method(console,'warn',()=>{});
    const demo=new FarmScreen(v,play,async()=>{},undefined,{extra:new ArtTask(async()=>{
        if(++calls===1)throw Error('missing pasture');
    })});
    play.game.cash+=construction.unlock[1]+2*construction.mill;
    openCorn(f);
    buy(f,1,'mill');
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
        openCorn(play.game.farm);
        const plot=layout.fields[0].plot;
        Object.assign(play.game.farm.player,{x:plot.x+190,y:plot.y});
        demo.down(345,y(875));demo.move(245,y(875));
        for(let j=0;j<18;j++)demo.tick(.05);
        demo.cancel();
        for(let j=0;j<32;j++)demo.tick(.05);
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
    for (const dir of ['farm', 'farm-work', 'farm-extra', 'farm-scene']) for (const name of readdirSync('cocos/assets/'+dir)) {
        if (!/\.(png|jpg|webp)$/.test(name)) continue;
        const path = 'cocos/assets/'+dir+'/'+name;
        const page = name.split('.')[0];
        equal(dir, extraFarmPages.has(page) ? 'farm-extra' : sceneFarmPages.has(page) ? 'farm-scene' :
            workFarmPages.has(page) ? 'farm-work' : 'farm', name);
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
    deepStrictEqual(dimensions.get('ring-land'), [884, 1024]);
    ok(!dimensions.has('farm-land'));
    for (const corner of ['nw','ne','sw','se'])
        deepStrictEqual(dimensions.get('farm-land-' + corner), [1088,1256]);
    deepStrictEqual(dimensions.get('bear-crew'), [672, 1176]);
    deepStrictEqual(dimensions.get('production-line'), [1540,1042]);
    deepStrictEqual(dimensions.get('mill-preview'), [1022,363]);
    deepStrictEqual(dimensions.get('corn-land'), [844,953]);
    ok(!dimensions.has('ingredients'));
    deepStrictEqual(dimensions.get('raccoon'), [800,1200]);
    deepStrictEqual(dimensions.get('stead'), [864,796]);
    deepStrictEqual(dimensions.get('district-land'), [1398,1447]);
    deepStrictEqual(dimensions.get('field-harvest'), [1558,1505]);
    deepStrictEqual(dimensions.get('fallow'), [1398,1251]);
    deepStrictEqual(dimensions.get('scene-preview'), [711,638]);
    for(const [id,{page,rect:[x,y,w,h]}] of Object.entries(farmArt)){
        const [width,height] = dimensions.get(page)!;
        ok(x>=0 && y>=0 && w>0 && h>0 && x+w<=width && y+h<=height,id);
    }
    const painted=new Set<string>(), labels=new Set<string>();
    const draw={art(){},box(){},path(){},text(label:string){labels.add(label)},
        image(id:string,x:number,y:number,w:number,h:number){
            ok((farmArt[id] || resourcesArt[id]) && Number.isFinite(x+y+w+h) && w>0 && h>0, id);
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
    ok(painted.has('sunrise'));
    for (const id of painted) ok(resourcesArt[id], 'Retry cannot depend on the farm bundle: ' + id);
    ok(labels.has('重新加载') && labels.has('合 成') && labels.has('工 厂') && labels.has('农 庄'));
    ok(!labels.has('返回'));
    fail=false;
    await demo.enter();
    demo.render(draw);
    ok(!labels.has('地图') && !labels.has('拖动摇杆，自动收割'));
    for(const id of ['rgLandNW','rgLandSW','cornLocked','farm16','farm34'])ok(painted.has(id),id);
    // Visit each landmark from the nearby road so off-screen objects remain culled.
    for(const [point,id] of [[layout.dispatch,'rgLandSW'],[layout.truck,'truckBody'],[layout.fields[0].mill,'cornSite']] as const){
        Object.assign(f.player,{x:point.x,y:point.y});
        demo.view.relocate(f);
        painted.clear();demo.render(draw);
        ok(painted.has(id),id);
    }
    for(const field of f.fields) {
        field.open=true;
        Object.assign(f.player,field.gate);
        await demo.enter();painted.clear();demo.render(draw);
        if(field.plot.kind==='rice')ok(painted.has('riceBed')&&!painted.has('riceBoardwalk'));
        ok(painted.has('farm16') && painted.has('farm34') && mapTiles.some(tile => painted.has(tile.id)));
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
        buy(f,0,'unlock');
        stand(f,0,'unload');
        f.bags[0]=128;
        const duration=unloadSeconds(128);
        advance(g,.5,0,0,60);
        equal(f.pack,126);
        const resumed=new Game(g.save());
        ok(!resumed.loadFailed);
        equal(resumed.farm.pack,122);
        equal(resumed.farm.pack+resumed.farm.fields[0].line.input+resumed.farm.fields[0].line.output,128);
        advance(g,duration-.75,0,0,60);ok(f.pack>0);
        advance(g,.25,0,0,60);
        equal(f.bags[0],0);
        equal(f.goods[0],0);
        equal(f.fields[0].line.output * recipe.raw + f.fields[0].line.input,128);
        equal(g.cash,startingCash-construction.mill);equal(g.supplies[0],0);
        ok(Math.abs(f.clock-(duration+1.5)*rate)<1e-6);
        ok(Math.abs(f.visualClock-(duration+1.5))<1e-6);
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
        screen.tick(.44);
        equal(f.waiting,0);equal(f.goods[0],1);
        screen.tick(.01);
        equal(f.waiting,1);equal(f.goods[0],0);
        screen.tick((loadingValues[0]-.1)/rate);
        equal(g.cash,0);
        screen.tick(.1/rate);
        equal(g.cash,field.line.unitPrice);
    }
});

test('only a fresh scene tap dismisses training without passing input to the player',async()=>{
    const {game,screen,positions}=await start(H);
    game.cash=1000;
    const f=game.farm;
    f.fields[0].open=f.fields[0].line.mill=true;
    Object.assign(f.player,layout.office);
    screen.down(230,270);
    screen.tick(1.5);
    f.rewards.push({x:f.player.x,y:f.player.y,age:flightSeconds-.1,angle:0,area:0});
    screen.tick(.3);
    equal(f.rewards.length,0);
    ok(Number.isFinite(f.lastCatch));
    screen.up(230,270); // Release the stick that was down when training opened.
    ok(screen.upgradeOpen);
    const [button]=positions('雇佣');
    screen.down(...button);
    screen.up(230,270);
    screen.down(230,270);
    screen.move(310,310);
    screen.up(230,270);
    screen.down(230,270);
    screen.cancel();
    screen.up(230,270);
    screen.key('d',true);
    screen.tick(.3);
    ok(screen.upgradeOpen);
    screen.down(230,270);
    screen.up(230,270);
    ok(!screen.upgradeOpen);
    screen.tick(.25);
    screen.tick(2);
    ok(!screen.upgradeOpen);
    deepStrictEqual(f.player,layout.office);
    equal(game.cash,1000);
    equal(f.skills.speed,0);
});

test('switching away from farm training closes the panel without moving the player or spending',async()=>{
    const play=host(),f=play.game.farm;
    const screen=new FarmScreen(new Viewport(),play,async()=>{});
    f.fields[0].open=f.fields[0].line.mill=true;
    Object.assign(f.player,layout.office);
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
    const restored = drawFarm(screen).images;
    ok(original.has('rgLandSW'));
    for (const tile of mapTiles) deepStrictEqual(restored.get(tile.id),original.get(tile.id));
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
