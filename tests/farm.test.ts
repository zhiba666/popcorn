import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import { depth, distance, Farm, flightSeconds, gateRadius, harvestKinds, insidePlot, plots, ringDepth, unloadSeconds, walkable } from '../assets/scripts/farm/Farm';
import { onBridge, onRoad } from '../assets/scripts/farm/FarmMap';
import { cropSizes, terrain } from '../assets/scripts/farm/FarmData';
import type { FarmStation } from '../assets/scripts/farm/Farm';
import { Factory, PRODUCTS } from '../assets/scripts/workshop/Factory';
import { Game } from '../assets/scripts/Game';
import { FarmScreen } from '../assets/scripts/farm/FarmScreen';
import { crops, harvestEffects } from '../assets/scripts/farm/FarmHarvest';
import type { Brush } from '../assets/scripts/farm/FarmSprites';
import { farmArt } from '../assets/scripts/farm/FarmView';
import { extraFarmPages } from '../assets/scripts/farm/FarmFieldArt';
import { H, W, Viewport } from '../assets/scripts/Viewport';
import { tabTop } from '../assets/scripts/ui/Navigation';
import { Play } from '../assets/scripts/Play';
import type { Drawing } from '../assets/scripts/Decor';
import { recorder } from './cocosDrawing';

function advance(g:Game, seconds:number, dx=0,dy=0,fps=30) {
    for(let i=0;i<Math.round(seconds*fps);i++){
        g.farm.control(1/fps,dx,dy);
        g.advance(1/fps,undefined,true);
    }
}
function gameScreen(v:Viewport,save=(s:string)=>{}) {
    return new Play({save,sound(){},music(){}},undefined,v);
}
function stand(f:Farm,i:number,action:FarmStation['action']) {
    const point=f.fields[i].stations.find(s=>s.action===action)!;
    f.player.x=point.x;
    f.player.y=point.y;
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
        equal(heard.length,1);
        equal(f.coins,f.pack);
        equal(f.pack,field.gathered*field.plot.price);
        demo.up(x,y+88);demo.tick(flightSeconds+.01);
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
            equal(start.length,1);equal(motion.length,2);
            equal(at(.16).length,3);
            ok(motion[0].y<motion[1].y);
        }else if(kind==='nut'||kind==='cocoa'){
            ok(parts.has(terrain.fields[i].crop.cut));
            equal(motion.length,3);
            ok(at(.19)[0].y>start[0].y);
            // The pod swings with its branch before dropping. The first nut drops immediately.
            if(kind==='cocoa')ok(at(.06)[0].y<start[0].y);
            else ok(at(.06)[0].y>start[0].y);
        }else ok(parts.has(kind==='cane'?'rgCane':kind==='corn'?'farm55':'farm50'),kind);
        const left=at(.38,150),right=at(.38,500);
        ok(left.length && right[0].x>left[0].x);
        equal(at(flightSeconds+.01).length,0);
    }
});

test('unloading has only a clockwise world-space rim and the floating stick returns to bottom centre',async()=>{
    for(const h of [H,H+256,H+466]){
        const v=new Viewport();v.fitDouyin(W,h);
        const play=gameScreen(v),demo=new FarmScreen(v,play,async()=>{});
        const g=play.game,f=g.farm;
        stand(f,0,'unload');f.bags[0]=4;f.bags[2]=6;
        const stock=g.factory.state.supplies.slice();
        await demo.enter();
        demo.tick(.15);
        const {images,labels,arc}=drawFarm(demo);
        const bottom=tabTop(v.extra,v.menuRow),centre=[W/2,bottom-136];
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
        equal(g.factory.state.supplies[0],stock[0]);
        demo.tick(.45);
        equal(f.pack,0);
        equal(g.factory.state.supplies[0],stock[0]+4);
        equal(g.factory.state.supplies[2],stock[2]+6);
        demo.tick(2);
        ok(!drawFarm(demo).arc);
        equal(g.factory.state.supplies[2],stock[2]+6);
        // The floating stick stays above the page tabs.
        const input=(y:number)=>y*H/h;
        demo.down(345,input(bottom-180));demo.move(425,input(bottom-180));
        const drag=drawFarm(demo);
        deepStrictEqual(drag.images.get('farm34')!.map(Math.round),[345,bottom-180]);
        deepStrictEqual(drag.images.get('farm35')!.map(Math.round),[407,bottom-180]);
        demo.tick(.1);ok(f.player.x>f.fields[0].gate.x);
        demo.up(425,input(bottom-180));
        deepStrictEqual(drawFarm(demo).images.get('farm35'),centre);
    }
});

test('walking away stops future batches, while released goods land exactly once even after reload',async()=>{
    const v=new Viewport(),play=gameScreen(v),demo=new FarmScreen(v,play,async()=>{});
    const g=play.game,f=g.farm,field=f.fields[0];
    await demo.enter();
    stand(f,0,'unload');demo.tick(1);
    ok(!drawFarm(demo).arc);
    const stock=g.factory.state.supplies[0];
    const milk=g.factory.state.supplies[1];
    f.bags[0]=60;
    demo.tick(.50);
    equal(f.pack,36);equal(g.factory.state.supplies[0],stock+6);
    const saved=new Game(g.save());
    equal(saved.farm.pack,36);equal(saved.factory.state.supplies[0],stock+24);
    ok(!f.fields[1].open);ok(!saved.farm.fields[1].open);
    const [x,y]=drawFarm(demo).images.get('farm34')!;
    demo.down(x,y);demo.move(x,y+98);demo.tick(.25);demo.up(x,y+98);
    equal(f.gate,-1);equal(f.dwell,undefined);equal(f.pack,36);
    demo.tick(.5);equal(g.factory.state.supplies[0],stock+24);
    field.level=1;f.coins=60;stand(f,0,1);ok(f.hire(0,1));
    stand(f,0,'unload');demo.tick(.5);
    ok(f.pack>0 && f.pack<36);equal(field.workers[0].bag,0);
    demo.tick(.6);equal(f.pack,0);
    // The butter line can consume one corn for each milk during the trip.
    equal(g.factory.state.supplies[0],stock+60-(milk-g.factory.state.supplies[1]));
    ok(f.fields[1].open);
});

test('only the final hand-delivered batch vibrates, even after leaving the station',async()=>{
    const v=new Viewport(),play=gameScreen(v),f=play.game.farm;
    let pulses=0;
    const demo=new FarmScreen(v,play,async()=>{},()=>pulses++);
    await demo.enter();
    stand(f,0,'unload');
    f.bags[0]=4;f.bags[2]=6;
    demo.tick(.5);
    equal(f.pack,0);ok(f.shipments.length);equal(pulses,0);
    stand(f,0,'build');demo.tick(.1);
    equal(f.shipments.length,0);equal(pulses,1);
    demo.tick(2);equal(pulses,1);
    stand(f,0,'unload');f.bags[0]=30;
    demo.tick(.3);stand(f,0,'build');demo.tick(1);
    ok(f.pack>0);equal(pulses,1);
    stand(f,0,'unload');demo.tick(2);
    equal(f.pack,0);equal(pulses,2);
});

test('small and large loads finish on time, conserving each ingredient in transit',()=>{
    for(const [count,seconds] of [[1,.6],[10,.6],[30,1],[60,1.5],[100,2],[901,2]]) {
        equal(unloadSeconds(count),seconds);
        const g=new Game(),f=g.farm;
        f.bags[2]=Math.floor(count/2);f.bags[4]=count-f.bags[2];
        const start=f.bags.slice();
        stand(f,0,'unload');
        for(let i=0;i<Math.round(seconds*30);i++) {
            advance(g,1/30);
            for(const crop of [2,4]){
                const flying=f.shipments.filter(s=>s.crop===crop).reduce((n,s)=>n+s.amount,0);
                equal(f.bags[crop]+flying+g.factory.state.supplies[crop],start[crop]);
            }
            if(i+1<Math.round(seconds*30))ok(f.pack+f.shipments.length>0);
        }
        equal(f.pack,0);equal(f.shipments.length,0);
    }
});

test('pasture needs a complete corn delivery, and each later field opens at the corresponding repair milestone',()=>{
    const g=new Game(),f=g.farm;
    deepStrictEqual(f.fields.map(a=>a.open),[true,false,false,false,false,false,false]);
    stand(f,1,'unload');equal(f.station,undefined);
    advance(g,2,0,1);ok(!f.fields[1].open);equal(f.pack,0);
    ok(f.player.y<f.fields[1].plot.top);
    stand(f,0,'unload');f.bags[0]=30;
    advance(g,.9);ok(!f.fields[1].open);
    advance(g,.1);ok(f.fields[1].open);
    stand(f,1,'build');equal(f.station?.action,'build');
    equal(g.construction(1).reason,'缺少木板');
    stand(f,1,'unload');advance(g,2,0,1);ok(f.bags[1]>0);
    g.board[23]={kind:'goods',level:6,product:0};
    ok(g.deliver(g.current()[0]));ok(f.fields[2].open);
    for(const p of PRODUCTS.slice(2)){
        ok(!f.fields[p+1].open);
        ok(g.factory.apply((p-1) as typeof p,'repair'));
        g.openFarmFields();ok(!f.fields[p+1].open);
        for(const gate of g.repairRequirements(p))g.done.push(gate.ids[0]);
        g.openFarmFields();
        ok(f.fields[p+1].open && !g.factory.state.products[p].open);
        stand(f,p+1,'build');equal(f.station?.action,'build');
    }
});

test('a saved pasture can be harvested from the side with any amount of old brush left',()=>{
    const fresh=new Farm();
    const unlocked=(farm:Farm)=>farm.fields.map(field=>field.open);
    deepStrictEqual(unlocked(Farm.load(fresh.snapshot())),unlocked(fresh));
    for(const remaining of [3,2,1,0]){
        const save=fresh.snapshot();
        save.fields[1].open=true;
        save.fields[1].brush.length=remaining;
        const f=Farm.load(save);
        stand(f,1,'build');equal(f.station?.action,'build');
        const first=f.fields[1].plants[0];
        Object.assign(f.player,{x:first.x,y:first.y});
        f.control(.05,1,0);
        ok(f.bags[1]>0);
        const back=Farm.load(f.snapshot());
        deepStrictEqual(unlocked(back),[true,true,false,false,false,false,false]);
        equal(back.bags[1],f.bags[1]);
        equal(back.fields[1].plants[0].readyAt,first.readyAt);
    }
});

test('the pasture opens and loads after delivery without route or harvest instructions',async()=>{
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
    stand(f,0,'unload');await demo.enter();demo.tick(2);
    equal(f.pack,0);
    ok(!drawFarm(demo).images.has('farm38'));
});

test('both loops, bridge and six connectors stay clear even before the farms open',()=>{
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
    ok(f.fields.slice(1).every(field=>!field.open));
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

function valleySave(v:3|4) {
    const save=JSON.parse(new Game().save()),old=save.farm;
    save.v=6;old.v=v;old.coins=0;
    const mid=v===3?3447:3335,south=v===3?5047:4823;
    const gates=[[462,517],[1920,517],[510,mid],[1920,mid],[510,south],[564,1964],[1920,south]];
    for(const [i,[x,y]] of gates.entries()){
        if(v===3)delete old.fields[i].open;
        if(i)old.fields[i].brush=[-1,0,1].map(k=>({x:x+73*k,y:y+130+12*k*k}));
    }
    return save;
}

test('pre-road saves keep unlocked areas, staff and location in both southern valleys',()=>{
    const save=valleySave(3),old=save.farm;
    old.fields[0].gathered=24;
    old.fields[2].brush.pop();
    Object.assign(old.fields[4],{brush:[],level:1,gathered:6,workers:[
        {x:510,y:5047,job:1,bag:4,right:true,cursor:0}
    ]});
    old.player={x:510,y:5047};
    const loaded=new Game(JSON.stringify(save)),f=loaded.farm;
    ok(!loaded.loadFailed);ok(f.fields[1].open && f.fields[2].open && f.fields[4].open);
    deepStrictEqual(f.snapshot().fields[2].brush,[]);
    ok(!f.fields[3].open && !f.fields[6].open);
    deepStrictEqual(f.player,f.fields[4].gate);
    equal(f.fields[4].workers[0].y,f.fields[4].gate.y);
    const twice=new Game(loaded.save());deepStrictEqual(twice.farm.player,f.player);
});

test('v4 relocates active workers and refunds off-duty workers with their cargo once',t=>{
    t.mock.method(Date,'now',()=>1000000);
    const save=valleySave(4),old=save.farm;
    old.player={x:510-192,y:4823-26};
    old.coins=2000;old.bags[3]=17;
    old.fields[6].brush.splice(1,1);
    const worker={x:144+3.22*129,y:4306+840+115,job:0,bag:8,right:true,cursor:11};
    Object.assign(old.fields[4],{brush:[],level:1,gathered:6,workers:[worker],resting:[{...worker,job:1}]});
    old.fields[4].crops[11]=13;
    const loaded=new Game(JSON.stringify(save)),f=loaded.farm,field=f.fields[4];
    ok(!loaded.loadFailed);
    equal(f.station?.action,'build');
    equal(f.dwell?.elapsed,Infinity);
    equal(f.bags[3],17);equal(f.bags[4],8);equal(f.coins,2060);
    equal(field.plants[11].readyAt-f.clock,13);
    equal(field.workers.length,1);
    const w=field.workers[0];
    ok(distance(w,field.plants[11])<.001);
    equal(w.bag,8);equal(w.cursor,11);
    ok(f.fields[6].open);
    const again=new Game(loaded.save());
    equal(again.coins,2060);
    equal(again.farm.snapshot().v,6);
    deepStrictEqual(again.farm.snapshot(),f.snapshot());
});
test('farm repair and upgrade prompts show icons for planks, stone pillars and iron fittings',async()=>{
    const v=new Viewport(),play=gameScreen(v),demo=new FarmScreen(v,play,async()=>{});
    const farm=play.game.farm;
    stand(farm,0,'unload');
    await demo.enter();
    for(const [level,frame] of [61,66,71].entries()){
        farm.fields[0].level=level;
        ok(drawFarm(demo).images.has('harvest'+frame),play.game.construction(0).label);
    }
});

test('paid stations require a fresh 1.5 second stay and cannot repeat after a save or a long idle',async()=>{
    const v=new Viewport();
    let saved='',pulses=0;
    const play=gameScreen(v,data=>saved=data),demo=new FarmScreen(v,play,async()=>{},()=>pulses++);
    const g=play.game,f=g.farm,field=f.fields[0];
    f.coins=1000;g.depot[0][1]=1;g.depot[1][2]=1;
    await demo.enter();
    stand(f,0,'unload');demo.tick(5);
    equal(field.level,0);equal(f.coins,1000);
    stand(f,0,'build');demo.tick(1.4);
    stand(f,0,'unload');demo.tick(.2);
    stand(f,0,'build');demo.tick(1.4);
    equal(field.level,0);equal(g.depot[0][1],1);
    equal(pulses,0);
    demo.tick(.1);
    equal(field.level,1);equal(g.depot[0][1],0);equal(f.coins,952);
    demo.tick(12);equal(field.level,1);
    const resumed=new Play({save(){},sound(){},music(){}},saved,v);
    const back=new FarmScreen(v,resumed,async()=>{},()=>pulses++);
    await back.enter();back.tick(5);
    equal(pulses,1);
    equal(resumed.game.farm.fields[0].level,1);equal(resumed.game.depot[1][2],1);
    stand(f,0,'unload');demo.tick(.1);stand(f,0,'build');demo.tick(1.5);
    equal(field.level,2);equal(f.coins,770);
    stand(f,0,1);demo.tick(1);
    stand(f,0,0);demo.tick(1.4);equal(field.workers.length,0);
    equal(pulses,2);
    demo.tick(.1);demo.tick(5);
    equal(field.workers.length,1);equal(field.workers[0].job,0);equal(f.coins,722);
    equal(pulses,3);
    stand(f,0,1);demo.tick(1.5);
    equal(field.workers[1].job,1);equal(f.coins,662);
    const corn=g.factory.state.supplies[0];
    demo.tick(60);
    ok(g.factory.state.supplies[0]>corn);
    equal(pulses,4);
});

test('missing resources prevent progress and payment is checked again at completion',async()=>{
    let pulses=0;
    const v=new Viewport(),play=gameScreen(v),demo=new FarmScreen(v,play,async()=>{},()=>pulses++);
    const g=play.game,f=g.farm,field=f.fields[0];
    await demo.enter();
    f.coins=48;
    stand(f,0,'build');demo.tick(.3);
    const blocked=drawFarm(demo);
    ok(!blocked.arc);ok(blocked.labels.includes('缺少木板'));
    ok(!blocked.labels.some(s=>s.includes('修复')));
    g.depot[0][1]=1;
    demo.tick(2);equal(field.level,0);equal(f.coins,48);
    stand(f,0,'unload');demo.tick(.1);stand(f,0,'build');demo.tick(.75);
    ok(drawFarm(demo).arc);
    f.coins=47;demo.tick(.75);
    equal(g.depot[0][1],1);equal(f.coins,47);equal(field.level,0);
    field.level=1;stand(f,0,1);demo.tick(.4);
    const short=drawFarm(demo);
    ok(!short.arc);ok(short.labels.includes('还差 13 金币'));
    ok(!short.labels.some(s=>s.includes('搬运工')));
    demo.tick(2);equal(field.workers.length,0);equal(f.coins,47);
    equal(pulses,0);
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
        ok(f.pack>100);equal(f.pack,field.gathered);
        for(const plant of field.plants){
            const delta=Math.abs(distance(center,plant)-radius);
            if(delta<60)ok(plant.readyAt>f.clock);
            if(delta>f.reach+5)equal(plant.readyAt,0);
        }
        const carried=f.pack;
        g.advance(34);
        equal(f.pack,carried);
        ok(field.plants.every(a=>a.readyAt<=f.clock));
        const restored=new Game(g.save());
        equal(restored.farm.pack,carried);
        const corn=restored.factory.state.supplies[0];
        Object.assign(restored.farm.player,field.gate);
        advance(restored,.5,0,0,fps);
        ok(restored.farm.pack>0 && restored.farm.pack<carried);
        ok(restored.factory.state.supplies[0]>corn);
        advance(restored,1.5,0,0,fps);
        equal(restored.farm.pack,0);
        equal(restored.factory.state.supplies[0],corn+carried);
        equal(restored.farm.coins,carried);equal(restored.coins,carried);
    }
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
        ok(g.factory.state.supplies[i]>0);
    }
});

test('the first order funds the farmhouse and a paid job before any manual harvest',()=>{
    const g=new Game(),f=g.farm;
    const [o]=g.current();
    g.board[23]={kind:'goods',level:6,product:0};
    ok(g.deliver(o));
    equal(g.depot[0][0],4);
    const a=g.withdraw(0,1),b=g.withdraw(0,1);
    equal(g.drag(a,b),'merge');
    equal(g.board[b]?.level,2);
    equal(g.coins,1050);
    stand(f,0,'unload');
    ok(!g.buildFarm(0));ok(g.board[b]);
    stand(f,0,'build');
    ok(g.buildFarm(0));equal(f.fields[0].workers.length,0);
    equal(g.coins,1002);
    equal(g.board[b],null);equal(f.fields[0].level,1);
    stand(f,0,0);
    ok(f.hire(0,0));ok(!f.hire(0,1));
    equal(g.coins,954);
    g.advance(20);ok(f.fields[0].workers[0].bag>=16);
    equal(g.coins,954);
    // A second-tier building can spend a higher stone tier and bank its change.
    f.coins=1000;g.depot[1][3]=1;
    stand(f,0,'build');
    ok(g.buildFarm(0));equal(g.depot[1][2],1);
    stand(f,0,1);ok(f.hire(0,1));
    const before=g.factory.state.supplies[0];
    g.advance(120);
    ok(g.factory.state.supplies[0]>before);
    ok(f.fields[0].plants.slice(0,24).every(a=>a.readyAt<=f.clock));
});

test('level four requires all three fittings and gold together, then closes the build pad',async()=>{
    const v=new Viewport(),play=gameScreen(v),demo=new FarmScreen(v,play,async()=>{});
    const g=play.game,f=g.farm,field=f.fields[0];
    field.level=3;
    g.coins=735;
    g.depot[0][3]=1;
    g.depot[1][3]=1;
    const cell=g.withdraw(0,4);ok(cell>=0);
    stand(f,0,'unload');
    await demo.enter();
    const idle=drawFarm(demo);
    ok(!idle.labels.some(s=>/升级|\d级/.test(s)));
    for(const frame of [61,66,71])ok(idle.images.has('harvest'+frame));
    stand(f,0,'build');
    demo.tick(1.5);
    ok(!drawFarm(demo).labels.some(s=>/升级|735 金币/.test(s)));
    equal(g.construction(0).reason,'缺少铁构件');
    ok(!g.buildFarm(0));
    equal(g.coins,735);
    g.depot[2][3]=1;
    g.coins=734;
    equal(g.construction(0).reason,'还差 1 金币');
    ok(!g.buildFarm(0));
    equal(g.board[cell]?.kind,'building');
    equal(g.depot[1][3],1);
    equal(g.depot[2][3],1);
    equal(field.level,3);
    g.coins=735;
    stand(f,0,'unload');demo.tick(.1);
    stand(f,0,'build');demo.tick(1.5);
    equal(field.level,4);
    equal(g.coins,0);
    deepStrictEqual(g.depot.map(row=>row[3]),[0,0,0]);
    equal(g.board[cell],null);
    equal(g.construction(0).reason,'建筑已满级');
    equal(f.station,undefined);
    ok(!g.buildFarm(0));
});

test('each farm has four slots with two per trade, including after reload',async()=>{
    const v=new Viewport(),play=gameScreen(v),demo=new FarmScreen(v,play,async()=>{});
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
            ok(g.buildFarm(i));
            equal(field.level,slot+1);
            if(slot>=2){
                const balance=g.coins;
                stand(f,i,first);
                equal(f.station,undefined);
                ok(!f.hire(i,first));
                equal(g.coins,balance);
            }
            stand(f,i,job);
            ok(f.hire(i,job));
            equal(f.station,undefined);
            ok(!f.hire(i,job));
        }
        equal(field.plot.cost[3],field.plot.cost[2]*1.5);
        equal(before-g.coins,field.plot.cost.reduce((a,b)=>a+b,0)+216);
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
        ok(saved.factory.state.supplies[i]>0);
    }
});

test('old three-of-a-kind crews refund surplus hires and cargo once',t=>{
    t.mock.method(Date,'now',()=>1000000);
    for(const job of [0,1] as const){
        const g=new Game(),field=g.farm.fields[0];
        field.level=3;
        g.coins=10;
        g.farm.bags[0]=3;
        const data=JSON.parse(g.save());
        data.farm.fields[0].workers=[1,2,3].map(cursor=>({...field.gate,job,cursor,bag:cursor,right:true}));
        const loaded=new Game(JSON.stringify(data));
        ok(!loaded.loadFailed);
        deepStrictEqual(loaded.farm.fields[0].workers.map(w=>w.cursor),[1,2]);
        equal(loaded.coins,10+(job?60:48));
        equal(loaded.farm.bags[0],6);
        const resumed=new Game(loaded.save());
        equal(resumed.coins,loaded.coins);
        equal(resumed.farm.bags[0],6);
        stand(resumed.farm,0,job);
        ok(!resumed.farm.hire(0,job));
        resumed.coins=60;
        const other=job?0:1;
        stand(resumed.farm,0,other);
        ok(resumed.farm.hire(0,other));
    }
});

test('v6 off-duty hires refund gold and cargo once without occupying empty slots',()=>{
    const g=new Game(), f=g.farm, field=f.fields[0];
    g.coins=23;
    field.level=2;
    f.bags[0]=3;
    const data=JSON.parse(g.save());
    const worker={...field.gate,right:true,cursor:0};
    data.farm.fields[0].resting=[{...worker,job:0,bag:16},{...worker,job:1,bag:8}];
    const loaded=new Game(JSON.stringify(data));
    ok(!loaded.loadFailed);
    equal(loaded.coins,131);
    equal(loaded.farm.bags[0],27);
    equal(loaded.farm.fields[0].workers.length,0);
    const saved=loaded.save();
    ok(!('resting' in JSON.parse(saved).farm.fields[0]));
    const again=new Game(saved);
    equal(again.coins,131);
    equal(again.farm.bags[0],27);
    stand(again.farm,0,0);
    ok(again.farm.hire(0,0));
    equal(again.coins,83);
});

test('the former crew pad is inert and the next hire still requires an upgrade and payment',async()=>{
    const v=new Viewport(),play=gameScreen(v);
    let pulses=0;
    const demo=new FarmScreen(v,play,async()=>{},()=>pulses++);
    const g=play.game,f=g.farm,field=f.fields[0];
    await demo.enter();
    stand(f,0,'unload');
    f.coins=112;
    field.level=1;
    stand(f,0,0);demo.tick(1.5);
    g.advance(30);
    equal(field.workers[0].bag,16);
    Object.assign(f.player,{x:2622,y:1983});
    demo.tick(2);
    equal(f.station,undefined);
    equal(f.dwell,undefined);
    ok(!drawFarm(demo).labels.some(s=>s.includes('岗位状态')));
    equal(field.workers.length,1);
    equal(field.workers[0].bag,16);
    stand(f,0,1);demo.tick(1.5);
    equal(field.workers.length,1);
    equal(f.coins,64);
    field.level++;
    stand(f,0,1);demo.tick(1.5);
    equal(f.coins,4);
    equal(pulses,2);
    const saved=new Game(g.save());
    ok(!saved.loadFailed);
    deepStrictEqual(saved.farm.fields[0].workers.map(w=>w.job),[0,1]);
    saved.advance(5000);
    ok(saved.factory.state.supplies[0]>=512);
    const before=saved.farm.clock;
    saved.advance(365*86400);
    equal(saved.farm.clock,before+365*86400);
    ok(!new Game(saved.save()).loadFailed);
});

test('a prepaid batch can still arrive when the ingredient stock displays zero',()=>{
    const f=new Factory();
    f.state.supplies.fill(0);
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
    const cell=g.withdraw(0,1);
    equal(cell,23);equal(g.withdraw(0,1),-1);equal(g.depot[0][0],3);
    ok(!g.discard(cell));ok(g.stow(cell));equal(g.depot[0][0],4);
    equal(g.fire(31),23);
    ok(!new Game(g.save()).loadFailed);
});

test('a demo farm is migrated once while unfinished bags, staff and clock survive offline',t=>{
    t.mock.method(Date,'now',()=>1000000);
    const demo=JSON.stringify({v:2,coins:3200,fields:[1,2,3].map(level=>({level,gathered:5}))});
    const g=new Game(undefined,demo);
    equal(g.farm.coins,3200);equal(g.farm.fields[5].level,3);
    stand(g.farm,1,0);ok(g.farm.hire(1,0));
    stand(g.farm,1,1);ok(g.farm.hire(1,1));
    stand(g.farm,1,'unload');
    g.farm.bags[1]=3;
    const state=JSON.parse(g.save());state.at-=120000;
    const restored=new Game(JSON.stringify(state),demo);
    ok(!restored.loadFailed);equal(restored.farm.pack,3);
    g.advance(120);
    deepStrictEqual(restored.factory.state,g.factory.state);
    deepStrictEqual(restored.farm.snapshot(),g.farm.snapshot());
    const again=new Game(restored.save());
    equal(again.offline,0);deepStrictEqual(again.factory.state,restored.factory.state);
    state.farm.fields[0].level=99;
    ok(new Game(JSON.stringify(state)).loadFailed);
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
        ok(play.game.factory.totalStock>8);
        equal(taps,pulses);
        ok(!drawFarm(demo).labels.some(label=>label.includes('地图')));
        equal(play.game.farm.pack,bag);
        stand(play.game.farm,0,'unload');demo.tick(2);
        equal(play.game.farm.pack,0);ok(bag>0);
        equal(pulses,taps+1);
        tap(68,39);ok(demo.active);
        ok(!drawFarm(demo).labels.some(s=>s.includes('赚金币')));
        tap(134,H+pad-60);ok(!demo.active);
        const restored=new Game(saved);
        ok(!restored.loadFailed);
        equal(restored.farm.coins,play.game.farm.coins);
        equal(restored.factory.totalStock,play.game.factory.totalStock);
    }
});

test('farm pages fit the real texture bounds, with an exit available even on load failure', async()=>{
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
    const v=new Viewport();
    const play=gameScreen(v),f=play.game.farm;
    const demo=new FarmScreen(v,play,async()=>{
        if(fail)throw Error('simulated missing texture');
    });
    await demo.enter();
    demo.render(draw);
    ok(labels.has('重新加载') && labels.has('合 成') && labels.has('工 厂') && labels.has('农 庄'));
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
        if(scene.area)ok(!plants().length);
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
