import { clamp, Farm, jobCost, jobs, plans, plots, ringDepth, stationVisible, supplyTarget, tossSeconds } from './Farm';
import { FarmGuide, onBridge } from './FarmMap';
import { pivots, terrain } from './FarmData';
export { farmArt } from './FarmData';
import { productNames } from './Config';
import { PRODUCTS } from './Factory';
import type { Game } from './Game';
import type { FarmStation, Spot, Worker } from './Farm';
import { anchored, frameHeight, produce, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';
import { crops, drawTool, harvestEffects } from './FarmHarvest';
import { W } from './Viewport';

export type Stick = Spot & { dx: number; dy: number };
const paper = '#fff2d2', ink = '#4c2d28', green = '#216855';
const money = 33, pad = 34, knob = 35, ring = 36, arrow = 38;
const basket = 'rgBasket', cloud = 44;

type Decoration=Spot & {frame:string;width:number};
type Prop=Spot & {id:number|string;size:number;flip?:boolean;job?:Worker;area?:number};
const signs = [
    {node:'n',left:1,right:2}, {node:'nIn',left:1,right:2},
    {node:'nwIn',left:6,right:0}, {node:'neIn',left:0,right:3},
    {node:'swIn',left:6,right:0}, {node:'seIn',left:0,right:3},
    {node:'sIn',left:5,right:4}, {node:'s',left:5,right:4},
] as const;

function plaque(p: Brush, x: number, y: number, w: number, h: number, tint = green, r = 22) {
    p.box(x,y+5,w,h,r,'#67331361');
    p.box(x,y,w,h,r,'#71340f');
    p.box(x+2,y+2,w-4,h-5,r-2,'#ffc050');
    p.box(x+4,y+3,w-8,h-8,r-4,'#9e591e');
    p.box(x+5,y+5,w-10,h-11,r-5,tint);
}

export function backButton(p: Brush) {
    plaque(p,15,15,121,60,paper,28);
    p.path?.([[43,34],[32,45],[43,56]],ink,5);
    p.text('返回',83,45,26,ink);
}

export const teamTop=(height:number)=>(height-695)/2;
function teamCard(p:Brush,game:Game,h:number) {
    const f=game.farm, i=f.gate, field=f.fields[i];
    if(!field)return;
    const y=teamTop(h), stock=game.factory.state.supplies[i];
    p.box(0,0,750,h,0,'#153930bd');
    plaque(p,55,y,640,695,paper,35);
    p.text(field.plot.house+' · 岗位管理',375,y+62,34,ink);
    p.text('×',642,y+58,46,ink);
    p.text('在岗 '+field.workers.length+' / '+field.level+' 人    休息 '+field.resting.length+' 人',375,y+126,26,green);
    for(let j=0;j<3;j++){
        const row=y+220+j*126, w=field.workers[j];
        p.box(88,row-54,574,108,21,'#ecd9b0');
        if(!w) {
            p.text(j>=field.level?'升级农舍可增加岗位':'空岗 · 在工人光圈停留雇佣或召回',375,row,24,'#885e42');
            continue;
        }
        p.art('harvest',88+w.job*2,148,row,89);
        p.text(jobs[w.job],206,row-21,27,ink,true,'left');
        const task=stock>=supplyTarget?'原料充足，暂停作业':
            w.job===0?(w.bag>=16?'等待搬运':'自动采收'):
            w.bag?'正在送货':'接取工人或你的收获';
        p.text(task+(w.bag?' · 背负 '+w.bag:''),206,row+22,21,green,true,'left',290);
        plaque(p,510,row-33,132,68,green,23);
        p.text('休息',576,row,25,paper);
    }
    p.text('休息可腾出岗位，召回时保留原有收获',375,y+576,23,ink);
    p.text('两种工人配合可自动供料，库存达 '+supplyTarget+' 时休息',375,y+626,22,green);
}

function stationRing(p:Brush,game:Game,s:FarmStation,x:number,y:number,inside:boolean) {
    const farm=game.farm,field=farm.fields[s.area],a=s.action;
    const width=s.radius*2.23;
    sprite(p,ring,x,y,width,width*ringDepth,.87+.12*Math.sin(farm.clock*4));
    if(a==='unload') {
        if(!inside)sprite(p,basket,x,y,62);
        return;
    }
    let label:string;
    if(a==='build') {
        const {material,level}=plans[field.level];
        if(!inside)p.art('harvest',60+material*4+level-1,x,y,72);
        label=field.level?'升级':'修复';
        if(inside) {
            const quote=game.construction(s.area);
            label+=' · '+quote.label+' ×1 + '+quote.cost+' 币';
        }
    }else if(a==='team') {
        if(!inside)for(const job of [0,1])p.art('harvest',88+job*2,x-16+job*32,y-5,60);
        label='岗位 '+field.workers.length+'/'+field.level;
    }else {
        if(!inside)p.art('harvest',88+a*2,x,y-4,74);
        const cost=jobCost(field,a);
        label=jobs[a]+' · '+(cost?cost+' 币':'免费召回');
    }
    const w=a==='build'?(inside?268:82):a==='team'?132:178;
    const top=y+s.radius*ringDepth+5;
    p.box(x-w/2,top,w,35,17,'#173529eb');
    p.text(label,x,top+17,21,paper,true,'center',w-18);
}

// Start at twelve o'clock and follow the same projected ellipse as the hit area.
function progressRing(p:Brush,s:FarmStation,x:number,y:number,ratio:number) {
    if(!p.path || ratio<=0)return;
    const arc:[number,number][]=[];
    const steps=Math.ceil(64*ratio);
    for(let i=0;i<=steps;i++) {
        const angle=2*Math.PI*Math.min(i/64,ratio);
        arc.push([x+s.radius*Math.sin(angle),y-s.radius*ringDepth*Math.cos(angle)]);
    }
    p.path(arc,'#144737',13);
    p.path(arc,'#69ffbe',8);
    return arc[steps];
}

function farmHint(farm:Farm,gate:number) {
    const {dwell}=farm;
    if(dwell?.cargo && dwell.elapsed<=dwell.seconds)return '';
    if(dwell?.reason)return dwell.reason;
    if(farm.messageUntil>farm.clock)return farm.message;
    if(gate>=0) {
        const left=farm.fields[gate].brush.length;
        return left&&!farm.pack?'向下走过灌木开荒 · 剩 '+left+' 丛':'';
    }
    return farm.pack?'在任意开放的竹篮光圈停留卸货':'走进田地采收 · 在光圈内停留操作';
}

function destination(game:Game,guide:FarmGuide) {
    const farm=game.farm, factory=game.factory;
    let opened=0;
    for(let i=0;i<farm.fields.length;i++)if(farm.fields[i].open)opened|=1<<i;
    if(farm.pack)return guide.route(farm.player,opened,opened);
    for(const p of PRODUCTS) {
        if(!factory.shortage(p))continue;
        const target=!factory.state.supplies[0]||!farm.fields[p+1].open?0:p+1;
        return guide.route(farm.player,1<<target,opened);
    }
    const next=farm.fields.findIndex(f=>f.open && f.brush.length);
    if(next>=0)return guide.route(farm.player,1<<next,opened);
}

// Released crops follow a world-space arc, so walking away never pulls them back.
function deliveries(p:Brush,farm:Farm,ox:number,oy:number) {
    for(const s of farm.shipments) {
        const gate=farm.fields[s.area].gate;
        const u=clamp(1-(s.arrival-farm.clock)/tossSeconds,0,1),arc=4*u*(1-u);
        const x=s.x+(gate.x-s.x)*u+s.side*68*arc;
        const y=s.y+(gate.y-118-s.y)*u-88*arc;
        produce(p,s.crop,x+ox,y+oy,33+16*arc);
    }
}
function farmer(p: Brush, farm: Farm, x: number, y: number, height: number) {
    const {moving,steps,facing,clock} = farm;
    const dx = Math.cos(farm.heading), dy = Math.sin(farm.heading);
    const diagonal = Math.abs(dx) > .38 && Math.abs(dy) > .22;
    const side = facing==='left' || facing==='right';
    const left = diagonal ? dx<0 : facing==='left';
    const back = diagonal ? dy<0 : facing==='back';
    const frame = diagonal ? (back ? 62 : 58) : side ? 20 : back ? 24 : 16;
    const foot = moving ? Math.floor(steps/18)%4 : 0;
    const bounce = moving ? Math.abs(Math.sin(steps*Math.PI/36))*3.5 : Math.sin(clock*3)*.8;
    const handY = y-18-bounce;
    const inFront = Math.sin(farm.bladeAngle)>=-.12;
    const bag=farm.bagTop;
    const bagX=x+bag.x-farm.player.x,bagY=y+bag.y-farm.player.y;
    const age = clock-farm.lastPickup;
    const layers=bag.layers;
    const top = bagY-9-11*layers;
    sprite(p,shadow,x,y,85,28);

    harvestEffects(p,farm,x-farm.player.x,y-farm.player.y,{x:bagX,y:top},height);
    if (!inFront) drawTool(p,farm,x,handY);
    const drawBag = () => {
        for (let i=layers-1; i>=0; i--) {
            const lean = Math.sin(steps/21+i*.33)*i*.82;
            produce(p,farm.packArea,bagX+lean,bagY-5-(i+1)*11,31);
        }
        const size = 35+(age<.1 ? (1-age*10)*3 : 0);
        sprite(p,basket,bagX,bagY,size,size,1,Math.sin(steps/18)*.055);
    };
    if (!back) drawBag();
    sprite(p,frame+foot,x,y-32-bounce,71,71,1,0,left);
    if (back) drawBag();
    if (inFront) drawTool(p,farm,x,handY);
    if (age<.115) sprite(p,spark,bagX+12,top-2,17,17,1-age/.115,age*8);
}

const actor = -1,sign = -3;
export class FarmView {
    private camera = { x: 0, y: 0 };
    private guide=new FarmGuide();
    private objects: Prop[] = [];
    private dust: (Spot & { at: number })[] = [];
    private step = 0;
    private positions=new WeakMap<Worker,Spot>();

    follow(farm: Farm, dt: number) {
        const { player, clock } = farm;
        const k = dt>0 ? 1-Math.exp(-16*dt) : 1;
        this.camera.x += (player.x-this.camera.x)*k;
        this.camera.y += (player.y-this.camera.y)*k;
        for(const f of farm.fields)for(const w of f.workers) {
            const a=this.positions.get(w) ?? {x:w.x,y:w.y};
            a.x+=(w.x-a.x)*k;a.y+=(w.y-a.y)*k;
            this.positions.set(w,a);
        }
        if (farm.moving && farm.steps-this.step>=27) {
            this.step = farm.steps;
            this.dust.push({x:player.x, y:player.y, at:clock});
        }
        while (this.dust.length && clock-this.dust[0].at>.32) this.dust.shift();
    }

    draw(p: Brush, game: Game, height: number, bleed: number, stick: Stick | undefined,team=false) {
        const farm=game.farm;
        const {player, clock:t, fields, station} = farm;
        const ox=375-this.camera.x, oy=height*.5+23-this.camera.y;
        function ground({frame,world:[x,y,w,h]}:{frame:string;world:number[]}) {
            if(x+ox<W && x+ox+w>0 && y+oy<height && y+oy+h>-bleed)
                p.image(frame,x+ox+w/2,y+oy+h/2,w,h);
        }
        const {land,bridge}=terrain;
        ground({frame:land.backgroundFrame,world:land.backgroundRect});
        for(const patch of terrain.approachDecor)ground(patch);
        ground(bridge.background);
        const objects = this.objects;
        objects.length = 0;
        function visible(x:number,y:number,w:number) {
            return x+ox > -w*.65 && x+ox < W+w*.65 && y+oy > -bleed-w*.25 && y+oy < height+w*1.5;
        }
        function place(id:number|string,x:number,y:number,size:number,flip=false,area?:number) {
            if(visible(x,y,size))objects.push({id,x,y,size,flip,area});
        }
        function prop({frame,x,y,width}:Decoration) {place(frame,x,y,width)}
        terrain.borderDecor.forEach(prop);
        signs.forEach(({node},i)=>{
            const [x,y]=terrain.navigation.nodes[node];
            place(sign,x+121,y-66,143,false,i);
        });
        if(visible(4550,1920,615)) {
            for(let i=0;i<11;i++)sprite(p,spark,4550+ox+Math.sin(i*31)*150,
                1875+oy+Math.cos(i*52)*105+8*Math.sin(t+i),24,14,.44+.4*Math.sin(t*3+i));
        }
        fields.forEach((field,i)=>{
            const {plot,level,workers,brush,open}=field;
            const scene=terrain.fields[i];
            const [left,top,width,length]=scene.lockedBounds;
            if(ox+left>W+280 || ox+left+width<-280 || oy+top+length<-bleed-150 || oy+plot.y>height+530)return;
            const elapsed=farm.celebration?.area===i ? t-farm.celebration.start : 99;
            const bump=elapsed<.45 ? 1+.07*Math.sin(elapsed/.45*Math.PI) : 1;
            const house=level?scene.building.restored:scene.building.closed;
            ground(scene.ground[0]);
            ground(scene.ground[1]);
            if(!brush.length)ground(scene.ground[2]);
            scene.decor.forEach(prop);
            place(house.frame,house.x,house.y,house.width*bump,false,i);
            for(const d of scene.backFence)if(visible(d.x,d.y,d.width))anchored(p,d.frame,d.x+ox,d.y+oy,d.width);
            scene.frontFence.forEach(prop);
            if(brush.length) {
                for(const a of brush)place('rgBrush',a.x,a.y+29,108);
                if(!open) {
                    const count=Math.ceil(width/92);
                    for(let j=3;j<count-3;j++){
                        const x=left+(j+.5)*width/count;
                        place('rgBrokenRail',x,top-20,112);
                        place('rgBrokenRail',x,top+length+43,112);
                    }
                    for(let y=top+55;y<top+length;y+=76)for(const x of [left,left+width])place('rgBush',x,y,92);
                }
                for(let n=0;n<34;n++)place(n%5?'rgBush':'rgFlowers',left+45+n*177%(width-90),
                    top+48+n*317%(length-96),75+n%4*8);
            }else crops(p,farm,field,i,ox,oy,-bleed,height);
            // The tallest orchard crowns extend into the hiring row.
            for(const s of field.stations) {
                if(visible(s.x,s.y,220)&&stationVisible(field,s.action))stationRing(p,game,s,s.x+ox,s.y+oy,station===s);
            }
            for(const w of workers) {
                const spot=this.positions.get(w)??w;
                if(visible(spot.x,spot.y,94))objects.push({...spot,id:-2,area:i,job:w,size:82});
            }
            const walk=t*.56+i;
            place(28,plot.x+329+Math.sin(walk)*37,plot.y+164+17*Math.sin(walk*2)+3*Math.sin(t*11),62,Math.cos(walk)<0);
            for(let j=0;j<3;j++) {
                const a=t*.75-j*.33;
                place(29,plot.x-322+Math.sin(a)*32,plot.y+140+19*Math.sin(a*2)+j*12+Math.sin(a*15)*2,
                    j===0?43:32,Math.cos(a)<0);
            }
        });
        for (const dot of this.dust) {
            const u=(t-dot.at)/.32;
            sprite(p,cloud,dot.x+ox+u*8*Math.sin(dot.x+dot.y),dot.y+oy-5-12*u,19+13*u,18+9*u,.92*(1-u));
        }
        let tip:[number,number]|undefined;
        if(farm.dwell) {
            const {station:s,elapsed,seconds,cargo}=farm.dwell;
            const ratio=cargo?cargo.sent/cargo.total:Math.min(1,elapsed/seconds);
            if(elapsed<seconds+.16)tip=progressRing(p,s,s.x+ox,s.y+oy,ratio);
        }
        place(actor,player.x,player.y,71);
        objects.sort((a,b)=>a.y-b.y);
        for (const {id,x,y,size,flip,job,area} of objects) {
            const X=x+ox,Y=y+oy;
            if (id===actor) {
                farmer(p,farm,X,Y,height);
                continue;
            }
            if(id===sign) {
                const {left,right}=signs[area!],h=frameHeight('rgSign',size);
                anchored(p,'rgSign',X,Y,size);
                p.text(plots[right].name,X+6,Y-h*.74,20,ink,true,'center',94);
                p.text(plots[left].name,X-6,Y-h*.435,20,ink,true,'center',94);
                continue;
            }
            if(job && area!==undefined) {
                const bounce=2.5*Math.sin(t*10+area);
                sprite(p,shadow,X,Y,86,26);
                p.art('harvest',88+job.job*2+Number(bounce>0),X,Y-37+bounce,size,size,1,!job.right);
                if(job.bag) {
                    const dx=job.right?-30:30;
                    sprite(p,basket,X+dx,Y-25,38);
                    produce(p,area,X+dx,Y-43,33);
                }
                continue;
            }
            const fade=y>player.y && y-player.y<size && Math.abs(player.x-x)<size*.44+23;
            const alpha=fade?.36:1;
            if(typeof id==='number') {
                sprite(p,shadow,X,Y-2,size*1.23,size*.31,alpha);
                sprite(p,id,X,Y-size*.42,size,size,alpha,0,flip);
            }else {
                anchored(p,id,X,Y,size,alpha);
                if(area!==undefined && fields[area].level) {
                    const rotor=terrain.fields[area].building.rotor;
                    if(rotor)anchored(p,rotor.frame,rotor.x+ox,rotor.y+oy,rotor.width,alpha,t*.7);
                }
            }
        }
        ground(bridge.foreground);
        fields.forEach(({gate,plot,level,brush,open},i)=>{
            if(!visible(gate.x,gate.y,460))return;
            const x=gate.x+ox,y=gate.y+oy;
            const {building}=terrain.fields[i];
            const house=level?building.restored:building.closed;
            const title=house.y+oy-frameHeight(house.frame,house.width)*pivots[house.frame][1]-41;
            const status=!open?'未开放':level?level+'级':brush.length?'可开荒':'待修';
            if(title>(open?181:235)){
                plaque(p,x-132,title-28,264,56,open?green:'#80563a',25);
                produce(p,i,x-100,title,51);
                p.text(plot.name+' · '+status,x+23,title,23,paper,true,'center',189);
                if(!open) {
                    const requirement=i===1?'首次卸完玉米后开放':i===2?'交付首张订单后开放':productNames[i-1]+'产线可修复时开放';
                    p.box(x-142,title-75,284,40,18,'#583118ed');
                    p.text(requirement,x,title-55,21,paper,true,'center',264);
                }
            }
            if(!open)return;
            const age=farm.lastArrival?.area===i?t-farm.lastArrival.at:1;
            const bounce=age<.2?Math.sin(Math.PI*age/.2):0;
            const unloading=farm.dwell?.station.area===i && farm.dwell.cargo && farm.dwell.elapsed<=farm.dwell.seconds;
            if(age<.2 || unloading || farm.shipments.some(s=>s.area===i)){
                sprite(p,basket,x,y-104-6*bounce,66+10*bounce);
                if(age<.2 && farm.lastArrival?.last)for(const side of [-1,1])
                    sprite(p,spark,x+side*(23+105*age),y-120-130*age,24,24,1-age/.2);
            }
        });
        deliveries(p,farm,ox,oy);
        if(tip)sprite(p,spark,tip[0],tip[1],25);
        if(farm.celebration) {
            const a=(t-farm.celebration.start)/1.38,b=plots[farm.celebration.area];
            if(a<1)for(let i=0;i<18;i++)sprite(p,spark,b.x+ox+Math.sin(i*4)*(30+160*a),
                b.y+oy-130+Math.cos(i*52)*192-70*a,32,35,1-a,a*2);
        }
        this.hud(p,game,height,ox,oy,stick);
        if(team)teamCard(p,game,height);
    }

    private hud(p:Brush,game:Game,h:number,ox:number,oy:number,stick:Stick|undefined) {
        const farm=game.farm;
        const {gate,coins,player}=farm;
        const route=farm.shipments.length?undefined:destination(game,this.guide);
        if(route) {
            const {area,point}=route;
            const direct=point===terrain.fields[area].gate;
            const X=point.x+ox,Y=point.y+oy;
            if(!direct || X<0 || X>W || Y<0 || Y>h) {
                const label=(direct?'':onBridge(point.x,point.y)?'过桥 · ':'沿路 · ')+plots[area].name;
                const width=direct?140:194;
                const dx=point.x-player.x,dy=point.y-player.y;
                const k=Math.min((W/2-width/2-8)/Math.max(1,Math.abs(dx)),(h/2-(dy<0?190:320))/Math.max(1,Math.abs(dy)));
                const x=W/2+dx*k,y=h*.5+dy*k;
                sprite(p,arrow,x,y,49,49,1,Math.atan2(dx,-dy));
                p.box(x-width/2,y+27,width,36,17,'#1b3929d9');
                p.text(label,x,y+45,23,paper,true,'center',width-14);
            }
        }
        backButton(p);
        plaque(p,148,15,170,60,paper,28);
        sprite(p,money,177,44,49);
        p.text(String(coins),246,45,27,ink,true,'center',106);
        plaque(p,333,15,149,60,green,28);
        if(farm.pack)produce(p,farm.packArea,363,45,47);
        else sprite(p,basket,363,44,44);
        p.text(String(farm.pack),426,45,26,paper,true,'center',90);
        const hint=farmHint(farm,gate);
        if(hint) {
            const wide=clamp(hint.length*25+60,272,691);
            p.box(375-wide/2,104,wide,54,26,'#173529df');
            p.text(hint,375,131,24,paper,true,'center',wide-25);
        }
        const x=stick?.x??W/2,y=stick?.y??h-138;
        sprite(p,pad,x,y,186,186,stick ? .96 : .84);
        sprite(p,knob,x+(stick?.dx||0)*62,y+(stick?.dy||0)*62,89,89,.93);
    }
}
