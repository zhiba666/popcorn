import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { depth, distance, Farm, flightSeconds, gateRadius, harvestKinds, insidePlot, plots, ringDepth, unloadSeconds, walkable } from '../assets/scripts/Farm';
import { FarmGuide, onBridge, onRoad } from '../assets/scripts/FarmMap';
import { terrain } from '../assets/scripts/FarmData';
import type { FarmStation } from '../assets/scripts/Farm';
import { Factory, PRODUCTS } from '../assets/scripts/Factory';
import { Game } from '../assets/scripts/Game';
import { FarmDemo, harvestVibration } from '../assets/scripts/FarmDemo';
import { crops, harvestEffects } from '../assets/scripts/FarmHarvest';
import type { Brush } from '../assets/scripts/FarmSprites';
import { farmArt, teamTop } from '../assets/scripts/FarmView';
import { H, W, Viewport } from '../assets/scripts/Viewport';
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

function drawFarm(demo:FarmDemo) {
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

test('each field uses its own pickup sound and only brush and stalks use the scythe',async()=>{
    deepStrictEqual(harvestKinds,['corn','milk','cane','berry','nut','wheat','cocoa']);
    for(const [i,kind] of harvestKinds.entries()){
        const v=new Viewport(),heard:string[]=[];
        const play=new Play({save(){},sound(s){heard.push(s)},music(){}},undefined,v);
        const demo=new FarmDemo(v,play,async()=>{}),f=play.game.farm,field=f.fields[i];
        field.open=true;
        stand(f,i,'unload');
        await demo.enter();
        demo.down(375,H-138);demo.move(375,H-50);
        let clearing=false;
        for(let tick=0;tick<50 && !f.pack;tick++){
            demo.tick(1/30);
            if(f.toolTime && f.toolKind==='brush'){
                clearing=true;
                ok(drawFarm(demo).images.has('farm48'));
                equal(heard.length,0);
            }
        }
        equal(clearing,i!==0);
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
        demo.up(375,H-50);demo.tick(flightSeconds+.01);
        equal(f.rewards.length,0);
        const wav=readFileSync('assets/farm/'+kind+'.wav');
        equal(wav.toString('ascii',8,12),'WAVE');
        equal(wav.readUInt32LE(40),wav.length-44);
    }
});

test('crop reactions use bounded atlas parts and distinct paths from the plant to a moving bag',()=>{
    const flights:{x:number;y:number;w:number}[]=[], parts=new Set<string>();
    const brush:Brush={
        text(){},box(){},
        image(id,x,y,w,h,alpha=1,angle=0,flip,slice,crop){
            const [,,width,height]=farmArt[id].rect;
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
        const play=gameScreen(v),demo=new FarmDemo(v,play,async()=>{});
        const g=play.game,f=g.farm;
        stand(f,0,'unload');f.bags[0]=4;f.bags[2]=6;
        const stock=g.factory.state.supplies.slice();
        await demo.enter();
        demo.tick(.15);
        const {images,labels,arc}=drawFarm(demo);
        const centre=[W/2,h-138];
        deepStrictEqual(images.get('farm34'),centre);
        deepStrictEqual(images.get('farm35'),centre);
        ok(!labels.some(s=>/卸货|首个岗位|选择下方|金穗粮仓|雇佣/.test(s)));
        const [x,y]=images.get('farm36')!;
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
        // The old repair hit area is now a valid stick origin even at the gate.
        const input=(y:number)=>y*H/h;
        demo.down(345,input(h-180));demo.move(425,input(h-180));
        const drag=drawFarm(demo);
        deepStrictEqual(drag.images.get('farm34')!.map(Math.round),[345,h-180]);
        deepStrictEqual(drag.images.get('farm35')!.map(Math.round),[407,h-180]);
        demo.tick(.1);ok(f.player.x>f.fields[0].gate.x);
        demo.up(425,input(h-180));
        deepStrictEqual(drawFarm(demo).images.get('farm35'),centre);
    }
});

test('walking away stops future batches, while released goods land exactly once even after reload',async()=>{
    const v=new Viewport(),play=gameScreen(v),demo=new FarmDemo(v,play,async()=>{});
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
    demo.down(W/2,H-138);demo.move(W/2,H-40);demo.tick(.25);demo.up(W/2,H-40);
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
    advance(g,2,0,1);equal(f.fields[1].brush.length,3);equal(f.pack,0);
    ok(f.player.y<f.fields[1].plot.top);
    stand(f,0,'unload');f.bags[0]=30;
    advance(g,.9);ok(!f.fields[1].open);
    advance(g,.1);ok(f.fields[1].open);
    stand(f,1,'unload');advance(g,2,0,1);
    equal(f.fields[1].brush.length,0);ok(f.bags[1]>0);
    g.board[23]={kind:'goods',level:6,product:0};
    ok(g.deliver(g.current()[0]));ok(f.fields[2].open);
    for(const p of PRODUCTS.slice(2)){
        ok(!f.fields[p+1].open);
        ok(g.factory.apply((p-1) as typeof p,'repair'));
        g.openFarmFields();ok(!f.fields[p+1].open);
        for(const gate of g.repairRequirements(p))g.done.push(gate.ids[0]);
        g.openFarmFields();
        ok(f.fields[p+1].open && !g.factory.state.products[p].open);
        equal(f.fields[p+1].brush.length,3);
    }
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
    ok(f.fields.slice(1).every(field=>!field.open && field.brush.length===3));
});

test('guidance from the spawn and the bridge leads to each new gate without crossing a locked field',()=>{
    const guide=new FarmGuide(),f=new Farm();
    let opened=0;
    for(const [i,field] of f.fields.entries()) {
        field.open=true;
        opened|=1<<i;
        for(const start of [terrain.spawn,{x:4485,y:1508}]) {
            Object.assign(f.player,start);
            for(let k=0;k<360 && distance(f.player,field.gate)>25;k++) {
                const route=guide.route(f.player,1<<i,opened)!;
                equal(route.area,i);
                const dx=route.point.x-f.player.x,dy=route.point.y-f.player.y,n=Math.hypot(dx,dy);
                ok(n>0 && walkable(route.point.x,route.point.y));
                f.control(.05,dx/n,dy/n);
                ok(!f.fields.some(a=>!a.open && insidePlot(a.plot,f.player.x,f.player.y)));
            }
            equal(f.gate,i,field.plot.name);
            equal(guide.route(f.player,opened,opened)!.area,i);
        }
    }
});

function valleySave(v:3|4) {
    const save=JSON.parse(new Game().save()),old=save.farm;
    old.v=v;
    const mid=v===3?3447:3335,south=v===3?5047:4823;
    const gates=[[462,517],[1920,517],[510,mid],[1920,mid],[510,south],[564,1964],[1920,south]];
    for(const [i,[x,y]] of gates.entries()){
        if(v===3)delete old.fields[i].open;
        if(i)old.fields[i].brush=[-1,0,1].map(k=>({x:x+73*k,y:y+130+12*k*k}));
    }
    return save;
}

test('pre-road saves keep their cleared areas, staff, brush and location in both southern valleys',()=>{
    const save=valleySave(3),old=save.farm;
    old.fields[0].gathered=24;
    old.fields[2].brush.pop();
    Object.assign(old.fields[4],{brush:[],level:1,gathered:6,workers:[
        {x:510,y:5047,job:1,bag:4,right:true,cursor:0}
    ]});
    old.player={x:510,y:5047};
    const loaded=new Game(JSON.stringify(save)),f=loaded.farm;
    ok(!loaded.loadFailed);ok(f.fields[1].open && f.fields[2].open && f.fields[4].open);
    deepStrictEqual(f.fields[2].brush,new Farm().fields[2].brush.slice(0,2));
    ok(!f.fields[3].open && !f.fields[6].open);
    deepStrictEqual(f.player,f.fields[4].gate);
    equal(f.fields[4].workers[0].y,f.fields[4].gate.y);
    const twice=new Game(loaded.save());deepStrictEqual(twice.farm.player,f.player);
});

test('v4 converts rows, paid stations and resting workers once and preserves time and cargo',t=>{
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
    equal(f.bags[3],17);equal(f.coins,2000);
    equal(field.plants[11].readyAt-f.clock,13);
    for(const w of [field.workers[0],field.resting[0]]) {
        ok(distance(w,field.plants[11])<.001);
        equal(w.bag,8);equal(w.cursor,11);
    }
    deepStrictEqual(f.fields[6].brush,new Farm().fields[6].brush.filter((_,i)=>i!==1));
    const again=new Game(loaded.save());
    equal(again.farm.snapshot().v,5);
    deepStrictEqual(again.farm.snapshot(),f.snapshot());
});
test('farm repair and upgrade prompts show the board icons for planks, stone pillars and iron fittings',async()=>{
    const v=new Viewport(),play=gameScreen(v),demo=new FarmDemo(v,play,async()=>{});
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
    let saved='';
    const play=gameScreen(v,data=>saved=data),demo=new FarmDemo(v,play,async()=>{});
    const g=play.game,f=g.farm,field=f.fields[0];
    f.coins=1000;g.depot[0][1]=1;g.depot[1][2]=1;
    await demo.enter();
    stand(f,0,'unload');demo.tick(5);
    equal(field.level,0);equal(f.coins,1000);
    stand(f,0,'build');demo.tick(1.4);
    stand(f,0,'unload');demo.tick(.2);
    stand(f,0,'build');demo.tick(1.4);
    equal(field.level,0);equal(g.depot[0][1],1);
    demo.tick(.1);
    equal(field.level,1);equal(g.depot[0][1],0);equal(f.coins,952);
    demo.tick(12);equal(field.level,1);
    const resumed=new Play({save(){},sound(){},music(){}},saved,v);
    const back=new FarmDemo(v,resumed,async()=>{});
    await back.enter();back.tick(5);
    equal(resumed.game.farm.fields[0].level,1);equal(resumed.game.depot[1][2],1);
    stand(f,0,'unload');demo.tick(.1);stand(f,0,'build');demo.tick(1.5);
    equal(field.level,2);equal(f.coins,770);
    stand(f,0,1);demo.tick(1);
    stand(f,0,0);demo.tick(1.4);equal(field.workers.length,0);
    demo.tick(.1);demo.tick(5);
    equal(field.workers.length,1);equal(field.workers[0].job,0);equal(f.coins,722);
    stand(f,0,1);demo.tick(1.5);
    equal(field.workers[1].job,1);equal(f.coins,662);
});

test('missing resources prevent progress and payment is checked again at completion',async()=>{
    const v=new Viewport(),play=gameScreen(v),demo=new FarmDemo(v,play,async()=>{});
    const g=play.game,f=g.farm,field=f.fields[0];
    await demo.enter();
    f.coins=48;
    stand(f,0,'build');demo.tick(.3);
    const blocked=drawFarm(demo);
    ok(!blocked.arc);ok(blocked.labels.includes('还需合成木板'));
    g.depot[0][1]=1;
    demo.tick(2);equal(field.level,0);equal(f.coins,48);
    stand(f,0,'unload');demo.tick(.1);stand(f,0,'build');demo.tick(.75);
    ok(drawFarm(demo).arc);
    f.coins=47;demo.tick(.75);
    equal(g.depot[0][1],1);equal(f.coins,47);equal(field.level,0);
    field.level=1;stand(f,0,1);demo.tick(.4);
    const short=drawFarm(demo);
    ok(!short.arc);ok(short.labels.includes('还差 13 农庄币'));
    demo.tick(2);equal(field.workers.length,0);equal(f.coins,47);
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
        equal(restored.farm.coins,carried);equal(restored.coins,0);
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
        equal(field.brush.length,0,field.plot.name);
        ok(f.bags[i]>0,field.plot.name);
        stand(f,i,'unload');advance(g,2);
        ok(g.factory.state.supplies[i]>0);
    }
});

test('the first order supports repair and the first job, never a free worker',()=>{
    const g=new Game(),f=g.farm;
    const [o]=g.current();
    g.board[23]={kind:'goods',level:6,product:0};
    ok(g.deliver(o));
    equal(g.depot[0][0],4);
    const a=g.withdraw(0,1),b=g.withdraw(0,1);
    equal(g.drag(a,b),'merge');
    equal(g.board[b]?.level,2);
    stand(f,0,'build');
    ok(!g.buildFarm(0));ok(g.board[b]);
    stand(f,0,'unload');
    advance(g,2,0,1);advance(g,2,1,0);
    stand(f,0,'unload');advance(g,2);
    ok(!g.buildFarm(0));
    stand(f,0,'build');
    ok(g.buildFarm(0));equal(f.fields[0].workers.length,0);
    equal(g.board[b],null);equal(f.fields[0].level,1);
    stand(f,0,0);
    ok(f.hire(0,0));ok(!f.hire(0,1));
    g.advance(20);ok(f.fields[0].workers[0].bag>=16);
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

test('a full crew can rotate, keep their loads and be recalled without paying twice',async()=>{
    const v=new Viewport(),play=gameScreen(v);
    const demo=new FarmDemo(v,play,async()=>{});
    const g=play.game,f=g.farm,field=f.fields[0];
    await demo.enter();
    stand(f,0,'unload');
    f.coins=112;
    field.level=1;
    const tap=(x:number,y:number)=>{demo.down(x,y);demo.up(x,y)};
    stand(f,0,0);demo.tick(1.5);
    g.advance(30);
    equal(field.workers[0].bag,16);
    stand(f,0,'team');demo.tick(1.5);
    tap(558,teamTop(H)+220);
    equal(field.workers.length,0);
    equal(field.resting[0].bag,16);
    stand(f,0,1);demo.tick(1.5);
    equal(field.workers[0].job,1);
    const saved=new Game(g.save());
    ok(!saved.loadFailed);
    equal(saved.farm.fields[0].resting[0].bag,16);
    saved.farm.fields[0].level++;
    const coins=saved.farm.coins;
    stand(saved.farm,0,0);
    ok(saved.farm.hire(0,0));
    equal(saved.farm.coins,coins);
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
        const demo=new FarmDemo(v,play,async()=>{},()=>pulses++);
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
        demo.down(658,y(H+pad-106));
        deepStrictEqual(drawFarm(demo).images.get('farm34')!.map(Math.round),[658,H+pad-106]);
        demo.up(658,y(H+pad-106));demo.tick(60);
        ok(play.game.factory.totalStock>8);
        equal(taps,pulses);
        ok(!drawFarm(demo).labels.some(label=>label.includes('地图')));
        equal(play.game.farm.pack,bag);
        stand(play.game.farm,0,'unload');demo.tick(2);
        equal(play.game.farm.pack,0);ok(bag>0);
        tap(68,39);ok(!demo.active);
        const restored=new Game(saved);
        ok(!restored.loadFailed);
        equal(restored.farm.coins,play.game.farm.coins);
        equal(restored.factory.totalStock,play.game.factory.totalStock);
    }
});

test('Douyin vibration tolerates unsupported devices and host failures', ()=>{
    const getSystemInfoSync = () => ({platform:'android'});
    equal(harvestVibration({getSystemInfoSync}),undefined);
    equal(harvestVibration({getSystemInfoSync:()=>({platform:'windows'}), vibrateShort(){}}),undefined);
    for (const mode of ['success','error','rejected']) {
        let calls = 0;
        const pulse = harvestVibration({getSystemInfoSync, vibrateShort({fail}){
            calls++;
            if (mode==='error') throw Error('no vibration motor');
            if (mode==='rejected') fail();
        }});
        pulse!();
        pulse!();
        equal(calls,mode==='success'?2:1);
    }
});

test('farm pages fit the real texture bounds, with an exit available even on load failure', async()=>{
    const dimensions = new Map<string, number[]>();
    for (const name of ['farm.png','ring-land.jpg','ring-ground.png','ring-houses.png','ring-garden.png']) {
        const path = 'assets/farm/'+name;
        const image = readFileSync(path);
        const meta = JSON.parse(readFileSync(path+'.meta','utf8'));
        const {rawWidth,rawHeight} = meta.subMetas.f9941.userData;
        if (name.endsWith('.png')) {
            equal(image.readUInt32BE(16),rawWidth);
            equal(image.readUInt32BE(20),rawHeight);
        } else {
            equal(image.readUInt16BE(0),0xffd8);
            // Baseline or progressive JPEG start of frame.
            const start = image.findIndex((v,i)=>v===255 && (image[i+1]===192 || image[i+1]===194));
            ok(start>0);
            equal(image.readUInt16BE(start+5),rawHeight);
            equal(image.readUInt16BE(start+7),rawWidth);
        }
        dimensions.set(name.split('.')[0],[rawWidth,rawHeight]);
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
    const demo=new FarmDemo(v,play,async()=>{
        if(fail)throw Error('simulated missing texture');
    });
    await demo.enter();
    demo.render(draw);
    ok(labels.has('重新加载') && labels.has('返回'));
    fail=false;
    await demo.enter();
    demo.render(draw);
    ok(!labels.has('地图') && !labels.has('拖动摇杆，自动收割'));
    for(const id of ['rgLand','rgApron','rgSoil','rgBarnOld','row0ripe','farm16','farm34'])ok(painted.has(id),id);
    for(const scene of terrain.fields) {
        const field=f.fields[scene.area];
        Object.assign(f.player,field.gate);
        await demo.enter();painted.clear();demo.render(draw);
        ok(painted.has(scene.building.closed.frame));
        const row='row'+scene.area+'ripe';
        if(scene.area)ok(painted.has('rgBrush') && !painted.has(scene.crop.ripe) && !painted.has(row));
        field.open=true;field.level=1;field.brush=[];
        painted.clear();demo.render(draw);
        ok(painted.has(scene.building.restored.frame),scene.name);
        ok(painted.has(scene.plot.dx>100?scene.crop.ripe:row),scene.name);
        if(scene.building.rotor)ok(painted.has(scene.building.rotor.frame));
        f.player.y=scene.plot.top;
        await demo.enter();painted.clear();demo.render(draw);
        ok(painted.has(scene.crop.ripe),scene.crop.ripe);
    }
    Object.assign(f.player,{x:4260,y:1470});
    await demo.enter();painted.clear();demo.render(draw);
    const order=[...painted];
    ok(order.includes('rgBridge') && order.indexOf('rgBridge')<order.indexOf('farm16'));
    ok(order.indexOf('rgRailFront')>order.indexOf('farm16'));
});
