import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import { Farm, flightSeconds, gateRadius, harvestKinds, playerStation, ringDepth,
    stationVisible } from '../assets/scripts/farm/Farm';
import { construction, harvest, startingCoins } from '../assets/scripts/farm/FarmGrowth';
import { gridIndex, layout, onRoad, roads } from '../assets/scripts/farm/FarmMap';
import { recipe } from '../assets/scripts/farm/FarmLine';
import { cropSizes, terrain } from '../assets/scripts/farm/FarmData';
import type { FarmStation, Field } from '../assets/scripts/farm/Farm';
import { Game, offlineLimit } from '../assets/scripts/Game';
import { FarmScreen } from '../assets/scripts/farm/FarmScreen';
import { crops, harvestEffects } from '../assets/scripts/farm/FarmHarvest';
import type { Brush } from '../assets/scripts/farm/FarmSprites';
import { farmArt } from '../assets/scripts/farm/FarmView';
import { H, W, Viewport } from '../assets/scripts/Viewport';
import type { Drawing } from '../assets/scripts/Decor';

import { tabTop } from '../assets/scripts/ui/Navigation';
import { Play } from '../assets/scripts/Play';
import { recorder } from './cocosDrawing';

import { Factory, PRODUCTS } from '../assets/scripts/workshop/Factory';
import { extraFarmPages } from '../assets/scripts/farm/FarmFieldArt';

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
function stand(f:Farm,i:number,action:FarmStation['action']|'unload'|'pickup'|'pack') {
    const {mill,packer,intake}=layout.fields[i];
    const point=action==='unload'?intake:
        action==='pickup'?{x:mill.x,y:mill.y+mill.h/2+20}:
        action==='pack'?{x:packer.x,y:packer.y-packer.h/2-20}:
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
            if(id!=='farm36'||w>=2*gateRadius)images.set(id,[x,y]);
        },
        text(label:string) { labels.push(label); },
        path(points:number[][],color:string) { if(color==='#144737')arcs.push(points); },
        art(sheet:string,index:number,x:number,y:number) { images.set(sheet+index,[x,y]); },
        box(){},
    } as unknown as Drawing);
    return {images,labels,arc:arcs[0]};
}

test('all seven independent fields use their own tool, audio and gradual damage when standing still',async()=>{
    deepStrictEqual(harvestKinds,['corn','milk','cane','berry','nut','wheat','cocoa']);
    for(const [i,kind] of harvestKinds.entries()){
        const heard:string[]=[], v=new Viewport();
        const play=new Play({save(){},sound(s){heard.push(s)},music(){}},undefined,v);
        let pulses=0;
        const demo=new FarmScreen(v,play,async()=>{},()=>pulses++),f=play.game.farm,field=f.fields[i];
        for(const plot of f.fields)plot.open=true;
        field.line.mill=true;
        const plant=field.plants[0];
        Object.assign(f.player,{x:plant.x,y:plant.y});
        await demo.enter();
        demo.tick(.05);
        ok(f.durability(plant)>0&&f.durability(plant)<1);
        equal(f.pack,0);
        equal(f.toolKind,kind);
        const {images}=drawFarm(demo);
        const cuts=['corn','cane','wheat'].includes(kind);
        equal(images.has('farm48'),cuts,kind);
        if(!cuts)ok(!images.has('farm49'));
        for(let tick=0;tick<50&&!f.pack;tick++)demo.tick(1/30);
        ok(f.pack>0,kind);
        equal(f.pack,field.gathered);
        deepStrictEqual(heard,[kind]);
        equal(play.game.coins,startingCoins);
        equal(play.game.cash,0);
        equal(pulses,1);
        play.game.sound=false;
        const other=field.plants[field.plants.length-1];
        Object.assign(f.player,{x:other.x,y:other.y});
        const before=f.pack;
        for(let j=0;j<60;j++)demo.tick(1/30);
        ok(f.pack>before);
        equal(pulses,2);
        deepStrictEqual(heard,[kind]);
        equal(f.rewards.length,0);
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

function buy(f:Farm,area:number,action:FarmStation['action']){
    stand(f,area,action);
    const station=f.station!;
    equal(station.action,action);
    ok(f.purchase(station));
    return station;
}
test('fresh game provides a complete corn field and funds both machines, all other zones unlock in order',()=>{
    const g=new Game(),f=g.farm;
    deepStrictEqual(f.fields.map(a=>a.open),[true,false,false,false,false,false,false]);
    deepStrictEqual(f.fields.map(a=>a.plants.length),[552,56,304,238,56,360,56]);
    equal(f.coins,startingCoins);
    equal(f.station,undefined);
    const field=f.fields[0];
    equal(stationVisible(field,'worker'),false);
    equal(stationVisible(field,'belt'),false);
    stand(f,0,'packer');equal(f.station,undefined);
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
    equal(stationVisible(field,'belt'),false);
    buy(f,0,'packer');
    equal(g.coins,startingCoins-construction.mill-construction.packer);
    equal(stationVisible(field,'belt'),true);
    equal(field.line.belt,false);
    stand(f,2,'unlock');equal(f.station,undefined);
    stand(f,1,'unlock');
    g.coins=construction.unlock[1]-1;
    ok(!f.purchase(f.station!));
    g.coins=10000;
    for(let i=1;i<7;i++){
        const before=f.coins,station=buy(f,i,'unlock');
        equal(f.coins,before-construction.unlock[i]);
        equal(f.fields[i].line.mill,false);
        ok(!f.purchase(station));
    }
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
    equal(a.ground,1);
    equal(f.pack,0);
    g.advance(harvest.regrow);
    advance(g,1.2);
    equal(a.ground,2);
    field.line.mill=true;
    f.bags[0]=f.capacity-1;
    advance(g,.1);
    equal(f.pack,f.capacity);
    equal(a.ground,1);
    g.advance(harvest.regrow);
    advance(g,1.2);
    equal(a.ground,2);
    equal(onGround(field)+1,field.gathered);
    const restored=Farm.load(f.snapshot());
    equal(restored.pack,restored.capacity);
    equal(restored.fields[0].plants[0].ground,2);
});

test('manual production requires both machine purchases and a complete box before payment',()=>{
    const g=new Game(),f=g.farm,line=f.fields[0].line;
    buy(f,0,'mill');
    f.bags[0]=recipe.raw*recipe.box;
    stand(f,0,'unload');
    advance(g,.4);
    ok(f.pack>0&&f.pack<50);
    Object.assign(f.player,layout.spawn);
    advance(g,.15);
    equal(f.pack+line.input,50);
    const rest=f.pack;
    g.advance(4);
    equal(rest,f.pack);
    stand(f,0,'unload');
    advance(g,2);
    g.advance(12);
    equal(line.output,10);
    stand(f,0,'pickup');advance(g,.2);
    equal(f.pack,0);
    buy(f,0,'packer');
    stand(f,0,'pickup');advance(g,.2);
    equal(f.pack,10);
    equal(line.output,0);
    equal(g.supplies[0],0);equal(g.cash,0);
    stand(f,0,'pack');advance(g,1);
    equal(f.pack,0);equal(line.packing,10);
    ok(line.packProgress>0);
    g.advance(3);
    equal(g.cash,0);
    g.advance(.6);
    equal(g.supplies[0],10);equal(g.cash,10);
    equal(line.boxes,1);
    g.advance(20);
    equal(g.cash,10);
    ok(!f.fields[1].open);
});

test('every mill accepts raw cargo around its edges and only releases products at its visible shelf',()=>{
    const f=new Farm();
    for(const field of f.fields)field.open=field.line.mill=field.line.packer=true;
    for(const [i,{gate,mill,packer}] of layout.fields.entries()){
        const {line}=f.fields[i];
        const visit=(x:number,y:number,dt=1)=>{
            ok(f.canWalk(x,y),i+' at '+x+','+y);
            Object.assign(f.player,{x,y});
            equal(f.control(dt).completed,undefined);
            equal(f.dwell,undefined);
        };
        f.bags[i]=1;
        line.output=4;
        visit(gate.x,gate.y);
        equal(line.input,0);
        visit(mill.x,mill.y+mill.h/2+75);
        equal(line.input,0);
        for(const [dx,dy] of [[-1,0],[1,0],[0,-1]]){
            f.bags[i]=1;
            visit(mill.x+dx*(mill.w/2+15),mill.y+dy*(mill.h/2+15));
            equal(f.bags[i],0);
            equal(f.goods[i],0);
            equal(line.output,4);
        }
        equal(line.input,3);
        visit(mill.x+mill.w/2+8,mill.y+mill.h/2+8);
        equal(f.goods[i],0);
        f.bags[i]=f.capacity;
        visit(mill.x-66,mill.y+mill.h/2+18,.4);
        ok(f.bags[i]>0&&f.bags[i]<f.capacity);
        equal(f.goods[i],0);
        visit(mill.x+32,mill.y+mill.h/2+12,1.6);
        equal(line.input,3+f.capacity);
        equal(line.output,0);
        equal(f.goods[i],4);
        visit(packer.x+packer.w/2+68,packer.y);
        equal(line.packing,0);
        visit(packer.x+packer.w/2+18,packer.y);
        equal(line.packing,4);
        equal(f.pack,0);
    }
});

test('belt controls take precedence over the edge of the mill',()=>{
    const f=new Farm(), field=f.fields[0];
    field.line.mill=field.line.packer=true;
    field.line.output=2;
    f.bags[0]=5;
    const belt=field.stations.find(s=>s.action==='belt')!;
    Object.assign(f.player,{x:belt.x,y:belt.y-40});
    equal(f.control(1.5).completed,belt);
    equal(field.line.input,0);
    equal(field.line.output,2);
    equal(f.pack,5);
});

test('shared capacity across ingredients and stages, unloading only matches the local machine',()=>{
    const g=new Game(),f=g.farm;
    for (const field of g.farm.fields) field.open=true;
    for(const a of f.fields)a.line.mill=a.line.packer=true;
    f.bags[0]=80;
    f.bags[1]=42;
    f.fields[2].line.output=9;
    stand(f,2,'pickup');advance(g,.1);
    equal(f.pack,f.capacity);
    equal(f.goods[2],6);
    equal(f.fields[2].line.output,3);
    stand(f,1,'unload');advance(g,2);
    equal(f.pack,86);
    equal(f.bags[0],80);equal(f.bags[1],0);
    stand(f,0,'pack');advance(g,1);equal(f.pack,86);
    stand(f,2,'pack');advance(g,1);
    equal(f.pack,80);equal(f.fields[2].line.packing,6);
    equal(g.cash,0);
});

test('each paid upgrade is local to its station, crews share four skills and the fourth hire is blocked',()=>{
    const g=new Game(),f=g.farm;
    for (const field of g.farm.fields) field.open=true;
    g.coins=100000;
    Object.assign(f.player,layout.playerStation);
    equal(f.station,playerStation);
    const keys=['speed','bag','swing','reach'];
    deepStrictEqual(f.options(playerStation).map(o=>o.key),keys);
    ok(!f.upgrade(playerStation,'pickup'));
    for(const key of keys)ok(f.upgrade(playerStation,key));
    const m=buy(f,0,'mill');
    ok(!f.upgrade(playerStation,'bag'));
    equal(f.options(m).length,2);
    ok(f.upgrade(m,'priceLevel'));ok(f.upgrade(m,'millLevel'));
    const w=buy(f,0,'worker');
    for(const key of keys)ok(f.upgrade(w,key));
    ok(f.purchase(w));ok(f.purchase(w));ok(!f.purchase(w));
    equal(f.fields[0].workers.length,3);
    equal(f.fields[0].training.bag,1);equal(f.fields[1].training.bag,0);
    const p=buy(f,0,'packer');
    ok(!f.upgrade(p,'priceLevel'));
    ok(f.upgrade(p,'packLevel'));
    const b=buy(f,0,'belt');
    equal(f.options(b).length,1);
    while(f.upgrade(b,'beltLevel')){}
    equal(f.options(b)[0].cost,0);
    const coins=g.coins;
    ok(!f.upgrade(b,'beltLevel'));equal(g.coins,coins);
    equal(f.fields[0].line.unitPrice,2);
    equal(f.fields[1].line.unitPrice,1);
});

test('a full worker returns directly to its mill and transfers raw crops without paying out',()=>{
    const g=new Game(),farm=g.farm,field=farm.fields[0];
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
    g.coins=10000;
    Object.assign(farm.player,layout.playerStation);
    for(let i=0;i<3;i++)ok(farm.upgrade(playerStation,'swing'));
    const pickup=farm.pickupReach;
    while(farm.upgrade(playerStation,'reach')){}
    equal(farm.pickupReach,pickup);
    ok(farm.reach>pickup);
    field.line.mill=true;
    Object.assign(farm.player,{x:a.x-25,y:a.y});
    advance(g,.35);
    ok(a.readyAt>0 && b.readyAt>0);
    equal(a.ground,0);
    equal(b.ground,1);
});

test('the spawn, west exit and all active stations stay in the same walkable region',()=>{
    const g=new Game(),f=g.farm;
    for(const full of [false,true]){
        if(full)g.farm.applyPreset(3);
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
        for(const point of [...pads,{x:72,y:2100},layout.dispatch,layout.playerStation]){
            ok(visited.has(Math.round(point.y/step)*width+Math.round(point.x/step)),JSON.stringify(point));
        }
    }
});

test('a partial crew bag returns when nothing remains, with a shared last hit paying out just once',()=>{
    const g=new Game(),f=g.farm,field=f.fields[0],a=field.plants[0];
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
    equal(field.gathered,1);
    equal(w.bag,1);
    equal(a.ground,0);
    g.advance(10);
    equal(w.bag,0);equal(field.line.input,1);
    equal(field.gathered,1);
});

test('compact west-facing farm preserves gates, routes, field extents and full crop grids',()=>{
    const g=new Game(),f=g.farm;
    equal(layout.width,4100);equal(layout.height,4200);
    deepStrictEqual(layout.spawn,{x:1224,y:940});
    deepStrictEqual(layout.dispatch,{x:1810,y:2100});
    deepStrictEqual(roads[0].points,[[1810,2100],[0,2100]]);
    const expected=[
        [111,335,989,1200,1365,940],[1504,225,1232,525,2195,1025],
        [3140,201,512,1178,2875,940],[3084,1530.5,896,1139,2845,2280],
        [3140,2796,686,1208,2875,3260],[1472,3450,1296,615,2195,3175],
        [155,2742,945,1008,1365,3260],
    ];
    for(const [i,s] of layout.fields.entries()){
        const {left,top,width,height}=s.plot;
        deepStrictEqual([left,top,width,height,s.gate.x,s.gate.y],expected[i]);
        deepStrictEqual(s.transfer[s.transfer.length-1],layout.dispatch);
        const field=f.fields[i];
        field.plants.forEach((a,j)=>{
            deepStrictEqual(gridIndex(i,a.x,a.y),{row:Math.floor(j/field.plot.cols),col:j%field.plot.cols});
            ok(a.x>left&&a.x<left+width&&a.y>top&&a.y<top+height);
        });
    }
    for(const [i,s] of layout.fields.entries()){
        ok(f.canWalk(s.mill.x,s.mill.y));
        ok(f.canWalk(s.packer.x,s.packer.y));
        const a=f.fields[i].plants[0];
        equal(f.canWalk(a.x,a.y),!i);
    }
    g.farm.applyPreset(3);
    for(const [i,s] of layout.fields.entries()){
        ok(!f.canWalk(s.mill.x,s.mill.y));
        ok(!f.canWalk(s.packer.x,s.packer.y));
        ok(f.canWalk((s.mill.x+s.packer.x)/2,(s.mill.y+s.packer.y)/2));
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

test('matching boxes can dispatch together with different unit prices and no shared cooldown',()=>{
    const g=new Game();
    for (const field of g.farm.fields) field.open=true;
    for(const [i,f] of g.farm.fields.entries()){
        f.line.mill=f.line.packer=true;
        f.line.packing=10;
        f.line.priceLevel=i%3;
    }
    g.advance(3.99,undefined,true);
    equal(g.cash,0);
    g.advance(.01,undefined,true);
    // The workshop immediately reserves its first matching corn/milk pair.
    deepStrictEqual(g.supplies,[9,9,10,10,10,10,10]);
    ok(g.factory.nextArrival(0)!>0);
    equal(g.cash,130);
    g.advance(300,undefined,true);
    equal(g.cash,130);
    equal(g.factory.info(0).stock,18);
    deepStrictEqual(g.supplies,[0,0,10,10,10,10,10]);
});

test('a whole offline session matches online beats with a partial belt, shared training, and full ground accounting',t=>{
    let now=100000;
    t.mock.method(Date,'now',()=>now);
    const g=new Game();
    g.coins=50000;
    for (const [i,f] of g.farm.fields.entries()){
        if(i)buy(g.farm,i,'unlock');
        buy(g.farm,i,'mill');
        buy(g.farm,i,'packer');
        buy(g.farm,i,'belt');
        for(let n=0;n<3;n++)buy(g.farm,i,'worker');
        f.training={speed:3,swing:i%6,reach:i%6,bag:2};
        f.line.priceLevel=i%3;
        f.line.beltLevel=i%4;
        f.line.millLevel=i%4;
        f.line.input=57;
    }
    g.advance(4.125);
    const original=g.save();
    now+=3600*1000;
    const jobs:Generator<void>[]=[];
    const resumed=new Game(original,job=>jobs.push(job));
    equal(jobs.length,1);
    let batches=0;
    for(const _ of jobs[0])batches++;
    ok(batches>0);
    g.advance(3600,undefined,true);
    deepStrictEqual(JSON.parse(resumed.save()),JSON.parse(g.save()));
    let total=0;
    for(const [i,f] of g.farm.fields.entries()){
        const l=f.line;
        const left=onGround(f)+f.workers.reduce((v,w)=>v+w.bag,0)+l.input;
        const shipped=l.boxes*recipe.box;
        equal(left+(l.output+l.beltProgress.length+l.packing+shipped)*recipe.raw,57+f.gathered);
        ok(l.boxes>0);
        if (i>1) equal(shipped,g.supplies[i]);
        total+=shipped*l.unitPrice;
    }
    const used=g.farm.fields.map(({line},i)=>line.boxes*recipe.box-g.supplies[i]);
    ok(used[0]>0);
    equal(used[0],used[1]);
    equal(g.cash,total);
});

test('offline loading caps elapsed time, retains mid-cycle inventory and never increments from player input',t=>{
    let now=100000;
    t.mock.method(Date,'now',()=>now);
    const g=new Game(),f=g.farm;
    const line=f.fields[0].line;
    line.mill=line.packer=line.belt=true;
    line.input=250;
    g.advance(3.25);
    const save=g.save();
    now+=2*offlineLimit*1000;
    const after=new Game(save);
    equal(after.farm.clock,offlineLimit+3.25);
    equal(after.farm.fields[0].gathered,0);
    equal(after.cash,50);
    const twice=new Game(after.save());
    equal(twice.cash,50);equal(twice.supplies[0],50);
});

test('invalid damage, skill levels, duplicate workers and impossible cargo cannot enter a live save',()=>{
    const g=new Game();g.farm.applyPreset(3);
    for(const mutate of [
        s=>s.skills.bag=11, s=>s.fields[0].training.swing=6,
        s=>s.fields[0].damage[2]=101,s=>s.fields[0].workers[0].actionTime=1,
        s=>s.fields[1].workers.push(s.fields[1].workers[0]),s=>s.fields[0].workers[0].bag=1000,
        s=>s.goods[2]=1025,s=>s.bags[1]=-1,s=>s.fields[1].line.mill=false,
    ] as ((s:ReturnType<Farm['snapshot']>)=>void)[]){
        const bad=JSON.parse(g.save());mutate(bad.farm);
        ok(new Game(JSON.stringify(bad)).loadFailed);
    }
});

test('the starting budget can establish both ingredient lines without orders or workshop stock',()=>{
    const g=new Game(),f=g.farm;
    while(g.factory.take(0)){}
    equal(g.factory.totalStock,0);
    ok(g.factory.shortage(0));
    for(const i of [0,1]){
        if(i)buy(f,i,'unlock');
        buy(f,i,'mill');
        buy(f,i,'packer');
        const raw=recipe.raw*recipe.box;
        for(const {x,y} of f.fields[i].plants){
            if(f.pack>=raw)break;
            Object.assign(f.player,{x,y});
            advance(g,1.2);
        }
        ok(f.bags[i]>=raw);
        stand(f,i,'unload');
        advance(g,2);
        g.advance(recipe.box);
        stand(f,i,'pickup');advance(g,.1);
        ok(f.goods[i]>=recipe.box && f.goods[i]<2*recipe.box);
        stand(f,i,'pack');advance(g,1);
        g.advance(4);
    }
    equal(g.coins,startingCoins-2*(construction.mill+construction.packer)-construction.unlock[1]);
    equal(g.cash,2*recipe.box);
    ok(g.factory.nextArrival(0)!>0);
    g.advance(300);
    equal(g.factory.info(0).stock,recipe.box);
    equal(g.cash,2*recipe.box);
    equal(g.done.length,0);
});

test('an idle workshop restarts during offline replay when only machines and a loaded belt remain',t=>{
    let time=100000;
    t.mock.method(Date,'now',()=>time);
    const game=new Game(),[corn,milk]=game.farm.fields;
    milk.open=true;
    for(const f of [corn,milk])f.line.mill=f.line.packer=true;
    corn.line.belt=true;
    corn.line.output=recipe.box;
    milk.line.packing=recipe.box;
    game.advance(2.5);
    equal(corn.line.beltProgress.length,2);
    ok(game.factory.idle&&!game.farm.staffed);
    const saved=game.save();
    time+=300000;
    const restored=new Game(saved);
    ok(!restored.loadFailed);
    equal(restored.offline,recipe.box);
    equal(restored.cash,2*recipe.box);
    for(let i=0;i<1200;i++)game.advance(.25,undefined,true);
    deepStrictEqual(restored.factory.state,game.factory.state);
    deepStrictEqual(restored.farm.snapshot(),game.farm.snapshot());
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
        equal(g.cash,0);
        demo.tick(.42);
        equal(f.pack,0);
        equal(line.input,10);
        equal(g.cash,0);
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

test('a restored worker ring restarts training progress but never recruits on reload',async()=>{
    for(const hired of [false,true]){
        const g=new Game(),f=g.farm;
        buy(f,0,'mill');
        if(hired)buy(f,0,'worker');
        f.coins=500;
        stand(f,0,'worker');f.control(1);
        const play=host(undefined,g.save()),demo=new FarmScreen(new Viewport(),play,async()=>{});
        await demo.enter();
        demo.tick(1);
        ok(!demo.upgradeOpen);
        const {arc,images}=drawFarm(demo);
        const [x,y]=images.get('stationActive')!;
        const {radius}=play.game.farm.station!;
        deepStrictEqual(arc[0],[x,y-radius*ringDepth]);
        ok(arc[1][0]>x);
        for(const [a,b] of arc)ok(Math.abs(Math.hypot(a-x,(b-y)/ringDepth)-radius)<1e-6);
        demo.tick(.5);ok(demo.upgradeOpen);
        equal(play.game.coins,500);
        equal(play.game.farm.fields[0].workers.length,Number(hired));
    }
});

async function start(height: number) {
    const game = new Game(), viewport = new Viewport();
    let saved = '';
    viewport.fit(W, height);
    let pulses = 0;
    const screen = new FarmScreen(viewport, { game, sound() {}, selectPage() {}, persist() { saved = game.save(); } }, async () => {}, () => ++pulses);
    await screen.enter();

    // Tap the rendered label positions, including the actual phone input scaling.
    function positions(name: string) {
        const found: [number, number][] = [];
        const drawing: Brush = {
            box() {},
            image(id) { ok(farmArt[id], id); },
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
    function open(action: FarmStation['action'], area = 0) {
        Object.assign(game.farm.player, layout.spawn);
        screen.tick(.01);
        const station = action === 'player' ? playerStation :
            game.farm.fields[area].stations.find(s => s.action === action)!;
        Object.assign(game.farm.player, { x: station.x, y: station.y });
        equal(game.farm.station, station);
        screen.tick(1.4);
        ok(!screen.upgradeOpen);
        screen.tick(.1);
        ok(screen.upgradeOpen, action);
        return station;
    }
    function upgrade(name: string) {
        const [, row] = label(name);
        const found = positions('升级').find(([, y]) => Math.abs(y - row) < 25);
        ok(found, 'upgrade ' + name);
        screen.down(...found);
        screen.up(...found);
    }
    return { game, screen, label, tap, positions, open, upgrade, pulses: () => pulses, resume: () => new Game(saved) };
}

test('physical station menus require a confirmed tap, never reopen on standing still, and persist purchases', async () => {
    for (const height of [H, H + 466]) {
        const { game, screen, label, tap, open, upgrade, pulses, resume } = await start(height);
        const { farm } = game, field = farm.fields[0];
        open('mill');
        label('加工机');
        const point = label('确认购买');
        screen.down(...point);
        screen.cancel();
        screen.up(...point);
        screen.down(...point);
        screen.up(0, 0);
        equal(game.coins, startingCoins);
        ok(!field.line.mill);
        tap('×');
        screen.tick(3);
        ok(!screen.upgradeOpen);
        game.coins = 0;
        open('mill');
        tap('金币不足');
        ok(!field.line.mill);
        screen.down(0, 0);
        screen.up(0, 0);
        ok(!screen.upgradeOpen);
        equal(pulses(), 0);
        game.coins = 10000;
        for (const action of ['mill', 'packer', 'belt'] as const) {
            const station = open(action), before = game.coins;
            const count = pulses();
            tap('确认购买');
            equal(pulses(), count + 1);
            ok(!screen.upgradeOpen);
            equal(game.coins, before - construction[action]);
            ok(field.line[action] && resume().farm.fields[0].line[action]);
            screen.tick(2);
            ok(!screen.upgradeOpen);
            open(action);
            for (const option of farm.options(station)) {
                const before = game.coins;
                upgrade(option.label);
                equal(game.coins, before - option.cost);
                equal(farm.options(station).find(o => o.key === option.key)!.level, 1);
            }
            tap('×');
        }
        equal(field.line.unitPrice, 2);
        equal(field.line.packLevel, 1);
        equal(field.line.beltLevel, 1);
        equal(field.line.millLevel, 1);
        open('unlock', 1);
        const before = game.coins;
        tap('确认解锁');
        equal(game.coins, before - construction.unlock[1]);
        ok(!screen.upgradeOpen && farm.fields[1].open && !farm.fields[1].line.mill);
        ok(resume().farm.fields[1].open);
        deepStrictEqual(resume().farm.fields[0].line.snapshot(), field.line.snapshot());
    }
});

test('hiring is explicit and training is shared by all three workers, independently of the player', async () => {
    const { game, screen, label, tap, positions, open, upgrade, resume } = await start(H + 466);
    game.coins = 50000;
    open('mill');
    tap('确认购买');
    open('worker');
    const field = game.farm.fields[0], firstTap = label('确认雇佣');
    equal(field.workers.length, 0);
    const before = game.coins;
    tap('确认雇佣');
    equal(field.workers.length, 1);
    screen.down(...firstTap);
    screen.up(...firstTap);
    equal(game.coins, before - construction.worker[0]);
    equal(positions('升级').length, 4);
    equal(positions('拾取范围').length, 0);
    upgrade('收割效率');
    equal(field.training.swing, 1);
    equal(game.farm.skills.swing, 0);
    for (let i = 1; i < construction.worker.length; i++) {
        const before = game.coins;
        tap('雇佣');
        equal(game.coins, before - construction.worker[i]);
        equal(field.workers.length, i + 1);
        equal(field.training.swing, 1);
    }
    const coins = game.coins;
    tap('已满员');
    equal(game.coins, coins);
    equal(resume().farm.fields[0].workers.length, 3);
    equal(resume().farm.fields[0].training.swing, 1);
    tap('×');
    screen.tick(2);
    ok(!screen.upgradeOpen);
    const player = open('player');
    equal(positions('升级').length, 4);
    equal(positions('拾取范围').length, 0);
    const [a, b] = positions('升级');
    screen.down(...a);
    screen.up(...b);
    equal(game.coins, coins);
    for (const option of game.farm.options(player)) {
        for (let i = 0; i < option.max; i++) upgrade(option.label);
        equal(game.farm.options(player).find(o => o.key === option.key)!.level, option.max);
    }
    equal(positions('满级').length, 4);
    const last = game.coins;
    tap('满级');
    equal(game.coins, last);
    deepStrictEqual(resume().farm.skills, game.farm.skills);
    equal(field.training.swing, 1);
});

test('equipment upgrades preserve mixed cargo, workers, regrowth and production progress across reloads', t => {
    t.mock.method(Date, 'now', () => 1000000);
    const game = new Game(), f = game.farm, field = f.fields[0];
    game.coins = 10000;
    for (const action of ['mill', 'packer', 'worker', 'worker'] as const) {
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
    equal(next.cash, 0);
    deepStrictEqual(next.farm.snapshot(), f.snapshot());
    const {intake,packer}=layout.fields[0];
    Object.assign(next.farm.player, intake);
    next.farm.control(2);
    next.advance(2, undefined, true);
    equal(next.farm.pack, 17);
    equal(next.cash, 0);
    equal(next.supplies[0], 0);
    Object.assign(next.farm.player, { x: packer.x, y: packer.y-packer.h/2-20 });
    next.farm.control(2);
    next.advance(4, undefined, true);
    equal(next.farm.pack, 0);
    equal(next.supplies[0], recipe.box);
    equal(next.cash, 2 * recipe.box);
});

test('a dispatch vibrates once for simultaneous boxes and never for raw deposits',async()=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let pulses=0;
    const demo=new FarmScreen(v,play,async()=>{},()=>pulses++);
    for(const field of f.fields) {
        field.open=true;
        field.line.mill=field.line.packer=true;
    }
    stand(f,0,'unload');f.bags[0]=10;
    await demo.enter();
    demo.tick(.6);equal(f.pack,0);equal(pulses,0);
    for(const field of f.fields)field.line.packing=recipe.box;
    demo.tick(3.9);equal(pulses,0);
    demo.tick(.1);equal(pulses,1);
    demo.tick(1);equal(pulses,1);
    f.fields[0].line.packing=recipe.box;
    demo.tick(4);equal(pulses,2);
});

test('pasture art preloads on unlock and never blocks the distant corn field or navigation',async()=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let finish!:()=>void, loads=0;
    const loading=new Promise<void>(resolve=>{finish=resolve});
    const demo=new FarmScreen(v,play,async()=>{},undefined,()=>{++loads;return loading});
    await demo.enter();
    equal(loads,0);
    buy(f,1,'unlock');
    Object.assign(f.player,layout.spawn);
    demo.tick(.01);
    equal(loads,1);
    ok(demo.ready);
    demo.magnify(.01);
    const distant=drawFarm(demo);
    for(const id of distant.images.keys())if(farmArt[id])ok(!extraFarmPages.has(farmArt[id].page),id);
    stand(f,1,'mill');
    ok(f.purchase(f.station!));
    stand(f,1,'unload');
    await demo.enter();
    ok(!demo.ready && drawFarm(demo).labels.includes('合 成'));
    finish();await loading;
    ok(demo.ready && drawFarm(demo).images.has('rgTurf'));
    equal(loads,1);
    advance(play.game,2,0,-1);
    advance(play.game,1.2);
    ok(f.bags[1]>0);
    stand(f,1,'unload');await demo.enter();demo.tick(2);
    equal(f.pack,0);
    equal(play.game.cash,0);
});

test('failed pasture download allows retry and can be left via the workshop tab',async t=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let calls=0;
    t.mock.method(console,'warn',()=>{});
    const demo=new FarmScreen(v,play,async()=>{},undefined,async()=>{
        if(++calls===1)throw Error('missing pasture');
    });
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

test('a full board can use the tile freed by a delivery for the next shot',()=>{
    const g=new Game();
    g.board=g.board.map(c=>c??{kind:'goods',product:0,level:1});
    g.board[23]={kind:'goods',product:0,level:6};
    ok(g.deliver(g.current()[0]));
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
        buy(play.game.farm,0,'mill');
        Object.assign(play.game.farm.player,layout.spawn);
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
        equal(play.game.factory.totalStock,8);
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
        ok(!dimensions.has(page), 'Duplicate farm texture: ' + page);
        dimensions.set(page,[width,height]);
    }
    deepStrictEqual(new Set(dimensions.keys()), new Set(Object.values(farmArt).map(frame => frame.page)));
    deepStrictEqual(dimensions.get('ring-land'), [530, 530]);
    deepStrictEqual(dimensions.get('ring-ground'), [671, 419]);
    deepStrictEqual(dimensions.get('workers'), [256, 128]);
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
    for(const id of ['rgLand','rgApron','cornSoil','farm16','farm34'])ok(painted.has(id),id);
    for(const scene of terrain.fields) {
        const field=f.fields[scene.area];
        field.open=true;
        Object.assign(f.player,field.gate);
        await demo.enter();painted.clear();demo.render(draw);
        ok(!painted.has('rgBrush')&&!painted.has('rgBridge'));
        ok(!painted.has('farm28') && !painted.has('farm29'));
        const row='row'+scene.area+'ripe';
        const plants=()=>[...painted].filter(id=>scene.plot.dx>100
            ? id.replace(/[012]$/,'')===scene.crop.ripe : id.startsWith(row));
        ok(plants().length,scene.name);
        const {x,y}=field.plot;
        Object.assign(f.player,{x,y});
        await demo.enter();painted.clear();demo.render(draw);
        ok(plants().some(id=>scene.plot.dx>100||id.includes('-')),scene.crop.ripe);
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
        screen.tick(.01);ok(screen.upgradeOpen);
        screen.down(0,0);screen.up(0,0);
        ok(!screen.upgradeOpen);
        buy(f,0,'mill');
        buy(f,0,'packer');
        stand(f,0,'unload');
        f.bags[0]=128;
        advance(g,.25,0,0,60);
        ok(f.pack>0 && f.pack<128);
        const resumed=new Game(g.save());
        ok(!resumed.loadFailed);
        equal(resumed.farm.pack,f.pack);
        advance(g,1.5,0,0,60);ok(f.pack>0);
        advance(g,.25,0,0,60);
        equal(f.pack,0);
        equal(g.cash,0);equal(g.supplies[0],0);
        ok(Math.abs(f.clock-3.5*rate)<1e-6);
        ok(Math.abs(f.visualClock-3.5)<1e-6);
        buy(f,0,'worker');
        const field=f.fields[0];
        const simulation=Farm.load(f.snapshot());
        g.advance(15);
        for(const _ of simulation.offline(15*rate)){}
        equal(field.gathered,simulation.fields[0].gathered);
        ok(field.gathered>0);
        field.line.packing=recipe.box;
        screen.tick(3.9/rate);
        equal(g.cash,0);
        screen.tick(.1/rate);
        equal(g.cash,recipe.box);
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
    deepStrictEqual(f.player,pos);equal(f.coins,startingCoins);
});

test('initial and developed presets restore correctly and cap offline play at eight hours',t=>{
    let now=100000;
    t.mock.method(Date,'now',()=>now);
    for(const [i,preset] of (['start','middle','late','complete'] as const).entries()){
        const g=Game.preset(preset), start=g.save();
        const staff=g.farm.fields.reduce((count,f)=>count+f.workers.length,0);
        equal(staff,[0,4,14,21][i]);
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
