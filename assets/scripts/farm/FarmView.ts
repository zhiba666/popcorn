import { clamp, Farm, jobCost, jobs, plans, plots, ringDepth, stationVisible, supplyTarget, tossSeconds } from './Farm';
import { farmArt as terrainArt, pivots, terrain } from './FarmData';
import { farmBrush, fieldArt, stationArt } from './FarmFieldArt';
import type { Game } from '../Game';
import type { FarmStation, Field, Spot, Worker } from './Farm';
import { anchored, frameHeight, produce, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';
import { crops, drawTool, harvestEffects } from './FarmHarvest';
import { numberText } from '../Paint';
import { goldRight, tabTop } from '../ui/Navigation';
import { H, headerY, W, type Viewport } from '../Viewport';

export type Stick = Spot & { dx: number; dy: number };
export const farmArt = { ...terrainArt, ...fieldArt };
const paper = '#fff2d2', ink = '#4c2d28', green = '#216855';
const pad = 34, knob = 35, ring = 36;
const basket = 'rgBasket', cloud = 44;
const zoomIcons = ['farmPlus', 'farmFit', 'farmMinus'] as const;
const zoomX = W - 57, zoomStep = 91;
const zoomY = (slot: number, bottom: number) => bottom * .42 + (slot - 1) * zoomStep;
const stickY = (bottom: number) => bottom - 136;
const feedbackY = (bottom: number) => stickY(bottom) - 143;

export function farmControl(x: number, y: number, height: number, row?: Viewport['menuRow']) {
    const bottom = tabTop(height - H, row);
    if (Math.abs(x - zoomX) <= 44)
        return zoomIcons.find((_, slot) => Math.abs(y - zoomY(slot, bottom)) <= 44);
}

type Decoration=Spot & {frame:string;width:number};
type Prop=Spot & {id:number|string;size:number;flip?:boolean;job?:Worker;area?:number};

function plaque(p: Brush, x: number, y: number, w: number, h: number, tint = green, r = 22) {
    p.box(x,y+5,w,h,r,'#67331361');
    p.box(x,y,w,h,r,'#71340f');
    p.box(x+2,y+2,w-4,h-5,r-2,'#ffc050');
    p.box(x+4,y+3,w-8,h-8,r-4,'#9e591e');
    p.box(x+5,y+5,w-10,h-11,r-5,tint);
}

function backpack(p: Brush, game: Game, row?: Viewport['menuRow']) {
    const farm = game.farm, left = goldRight(game, row) + 16;
    const space = (row ? row.settingsX + 32 : W) - left;
    const below = space < 130;
    const w = below ? 156 : Math.min(156, space);
    const h = row && !below ? 2 * row.radius : 64;
    const x = below ? 37 : left, y = below ? 122 : headerY;
    sprite(p, 'farmWood', x + w / 2, y, w, h);
    const size = Math.min(49, h - 6);
    if (farm.pack) produce(p, farm.packArea, x + 36, y, size);
    else sprite(p, basket, x + 36, y, size);
    p.text(numberText(farm.pack), x + w / 2 + 23, y, 26, paper, true, 'center', w - 76);
}

const teamHeight = 560;
export const teamTop=(height:number)=>(height-teamHeight)/2;
export function teamCard(p:Brush,game:Game,h:number,width=W) {
    const f=game.farm, i=f.gate, field=f.fields[i];
    if(!field)return;
    const y=teamTop(h), stock=game.factory.state.supplies[i];
    p.box((W-width)/2,0,width,h,0,'#153930bd');
    plaque(p,55,y,640,teamHeight,paper,35);
    p.text(field.plot.house+' · 岗位管理',375,y+62,34,ink);
    p.text('×',642,y+58,46,ink);
    p.text('在岗 '+field.workers.length+' / '+field.level+' 人    休息 '+field.resting.length+' 人',375,y+126,26,green);
    for(let j=0;j<3;j++){
        const row=y+220+j*126, w=field.workers[j];
        p.box(88,row-54,574,108,21,'#ecd9b0');
        if(!w) {
            p.text(j>=field.level?'未开放':'空岗',375,row,24,'#885e42');
            continue;
        }
        p.art('harvest',88+w.job*2,148,row,89);
        p.text(jobs[w.job],206,row-21,27,ink,true,'left');
        const task=stock>=supplyTarget?'原料充足，暂停作业':
            w.job===0?(w.bag>=16?'等待搬运':'自动采收'):
            w.bag?'正在送货':'等待取货';
        p.text(task+(w.bag?' · 背负 '+w.bag:''),206,row+22,21,green,true,'left',290);
        plaque(p,510,row-33,132,68,green,23);
        p.text('休息',576,row,25,paper);
    }
}

function stationRing(p:Brush,game:Game,s:FarmStation,x:number,y:number,inside:boolean,positions:WeakMap<Worker,Spot>) {
    const farm=game.farm,field=farm.fields[s.area],a=s.action;
    const width=s.radius*2.23;
    const pulse=.87+.12*Math.sin(farm.clock*4);
    sprite(p,inside ? stationArt.active : ring,x,y,width,width*ringDepth,inside?1:pulse);
    if (inside) return;
    if(a==='unload') {
        // Follow the rendered carrier as it approaches, keeping the basket under its feet.
        let clearance=0;
        for(const worker of field.workers) {
            if(worker.job!==1)continue;
            const spot=positions.get(worker)??worker;
            clearance=Math.max(clearance,1-Math.hypot(spot.x-s.x,spot.y-s.y)/75);
        }
        sprite(p,stationArt.basket,x,y+25*clearance,86-19*clearance);
        return;
    }
    if (a === 'build') {
        const {material,level}=plans[field.level];
        p.art('harvest',60+material*4+level-1,x,y,72);
    } else if (a === 'team') sprite(p,stationArt.team,x,y-4,91,66);
    else p.art('harvest',88+a*2,x,y-4,74);
    stationLabel(p, game, s, x, y + s.radius * ringDepth + 5, false);
}

function stationLabel(p: Brush, game: Game, s: FarmStation, x: number, top: number, inside: boolean) {
    const field = game.farm.fields[s.area], a = s.action;
    if (a === 'unload') return;
    let label:string;
    if(a==='build') {
        label=field.level?'升级':'修复';
        if(inside) {
            const quote=game.construction(s.area);
            label+=' · '+quote.label+' ×1 + '+numberText(quote.cost)+' 金币';
        }
    }else if(a==='team') {
        label='岗位 '+field.workers.length+'/'+field.level;
    }else {
        const cost=jobCost(field,a);
        label=jobs[a]+' · '+(cost?numberText(cost)+' 金币':'免费召回');
    }
    const w=a==='build'?(inside?312:82):a==='team'?132:208;
    if (inside) x = clamp(x, w / 2 + 10, W - w / 2 - 108);
    sprite(p,stationArt.label,x,top+18,w+6,41);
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

function farmFeedback(farm: Farm) {
    const {dwell, lastArrival}=farm;
    if(dwell?.cargo && dwell.elapsed<=dwell.seconds)return '';
    if(dwell?.reason)return dwell.reason;
    if(farm.messageUntil>farm.clock)return farm.message;
    if(!dwell && !farm.pack && lastArrival?.last && farm.clock-lastArrival.at<1.6)
        return '卸货完成 · 原料已入库';
    return '';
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
function farmer(p: Brush, farm: Farm, x: number, y: number, height: number, width: number) {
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

    harvestEffects(p,farm,x-farm.player.x,y-farm.player.y,{x:bagX,y:top},height,width);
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

export function usesExtraArt({plot}: Field) {
    return plot.kind === 'milk' || plot.kind === 'berry' || plot.kind === 'nut' || plot.kind === 'cocoa';
}

function fieldInView(i: number, width: number, height: number, ox: number, oy: number, bleed: number) {
    const [left, top, w, h] = terrain.fields[i].lockedBounds;
    return ox + left <= width + 280 && ox + left + w >= -280 &&
        oy + top + h >= -bleed - 150 && oy + plots[i].y <= height + 530;
}

const actor = -1;
export class FarmView {
    private owner?: Farm;
    private camera = { x: 0, y: 0 };
    private zoom=1;
    private objects: Prop[] = [];
    private dust: (Spot & { at: number })[] = [];
    private step = 0;
    private positions=new WeakMap<Worker,Spot>();

    magnify(factor: number) {
        this.zoom = clamp(this.zoom * factor, .65, 1.9);
    }

    selectZoom(id: typeof zoomIcons[number]) {
        if (id === 'farmFit') this.zoom = 1;
        else this.magnify(id === 'farmPlus' ? 1.25 : .8);
    }

    follow(farm: Farm, dt: number) {
        const { player, clock } = farm;
        if (this.owner !== farm) {
            this.owner = farm;
            this.zoom = 1;
            this.dust.length = 0;
            this.step = 0;
            dt = 0;
        }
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

    private projection(height: number, bleed: number, row?: Viewport['menuRow']) {
        const [left,top,w,h]=terrain.land.backgroundRect;
        const bottom = tabTop(height - H, row);
        const scale=Math.max(this.zoom,W/w,(height+bleed)/h), vw=W/scale, vh=height/scale;
        const ox=clamp(vw*.5-this.camera.x,vw-left-w,-left);
        // Keep the occupied station and its price above the feedback area at every zoom.
        const focusY = Math.min(bottom * .59, feedbackY(bottom) - 130 - 105 * scale);
        const oy=clamp(focusY/scale-this.camera.y,vh-top-h,-top-bleed/scale);
        return { bottom, scale, vw, vh, ox, oy };
    }

    // A distant corner of the pasture can be visible from the corn basket.
    // Wait for crop art only near an open field, before the player can harvest.
    needsExtraArt(farm: Farm) {
        const {x,y}=farm.player, margin=260;
        return farm.fields.some((field, i) => {
            if(!field.open || !usesExtraArt(field))return false;
            const [left,top,w,h]=terrain.fields[i].lockedBounds;
            return x>=left-margin && x<=left+w+margin && y>=field.gate.y-margin && y<=top+h+margin;
        });
    }

    draw(p: Brush, game: Game, height: number, bleed: number, stick: Stick | undefined,
         row?: Viewport['menuRow'], extraReady=true) {
        const { bottom, scale, vw, vh, ox, oy } = this.projection(height, bleed, row);
        this.drawWorld(farmBrush(p,scale,ox,oy),game,vw,vh,ox,oy,bleed/scale,extraReady);
        const controls=farmBrush(p);
        this.hud(controls,game,bottom,ox,oy,scale,stick,row);
    }

    private drawWorld(p:Brush,game:Game,viewWidth:number,height:number,ox:number,oy:number,bleed:number,extraReady:boolean) {
        const farm=game.farm;
        const {player, clock:t, fields, station} = farm;
        function ground({frame,world:[x,y,w,h]}:{frame:string;world:number[]}) {
            if(x+ox<viewWidth && x+ox+w>0 && y+oy<height && y+oy+h>-bleed)
                p.image(frame,x+ox+w/2,y+oy+h/2,w,h);
        }
        const {land,bridge}=terrain;
        ground({frame:land.backgroundFrame,world:land.backgroundRect});
        for(const patch of terrain.approachDecor)ground(patch);
        ground(bridge.background);
        const objects = this.objects;
        objects.length = 0;
        function visible(x:number,y:number,w:number) {
            return x+ox > -w*.65 && x+ox < viewWidth+w*.65 && y+oy > -bleed-w*.25 && y+oy < height+w*1.5;
        }
        function place(id:number|string,x:number,y:number,size:number,flip=false,area?:number) {
            if(visible(x,y,size))objects.push({id,x,y,size,flip,area});
        }
        function prop({frame,x,y,width}:Decoration) {place(frame,x,y,width)}
        terrain.borderDecor.forEach(prop);
        if(visible(4550,1920,615)) {
            for(let i=0;i<11;i++)sprite(p,spark,4550+ox+Math.sin(i*31)*150,
                1875+oy+Math.cos(i*52)*105+8*Math.sin(t+i),24,14,.44+.4*Math.sin(t*3+i));
        }
        fields.forEach((field,i)=>{
            const {plot,level,workers,open}=field;
            const scene=terrain.fields[i];
            const [left,top,width,length]=scene.lockedBounds;
            if(!fieldInView(i,viewWidth,height,ox,oy,bleed))return;
            const elapsed=farm.celebration?.area===i ? t-farm.celebration.start : 99;
            const bump=elapsed<.45 ? 1+.07*Math.sin(elapsed/.45*Math.PI) : 1;
            const house=level?scene.building.restored:scene.building.closed;
            ground(scene.ground[0]);
            ground(scene.ground[1]);
            const showCrops=open && (extraReady || !usesExtraArt(field));
            if(showCrops)ground(scene.ground[2]);
            scene.decor.forEach(prop);
            place(house.frame,house.x,house.y,house.width*bump,false,i);
            for(const d of scene.backFence)if(visible(d.x,d.y,d.width))anchored(p,d.frame,d.x+ox,d.y+oy,d.width);
            scene.frontFence.forEach(prop);
            if(!open) {
                const count=Math.ceil(width/92);
                for(let j=3;j<count-3;j++){
                    const x=left+(j+.5)*width/count;
                    place('rgBrokenRail',x,top-20,112);
                    place('rgBrokenRail',x,top+length+43,112);
                }
                for(let y=top+55;y<top+length;y+=76)for(const x of [left,left+width])place('rgBush',x,y,92);
                for(let n=0;n<34;n++)place(n%5?'rgBush':'rgFlowers',left+45+n*177%(width-90),
                    top+48+n*317%(length-96),75+n%4*8);
            }else if(showCrops)crops(p,farm,field,i,ox,oy,-bleed,height,viewWidth);
            // The tallest orchard crowns extend into the hiring row.
            for(const s of field.stations) {
                if(visible(s.x,s.y,220)&&stationVisible(field,s.action))
                    stationRing(p,game,s,s.x+ox,s.y+oy,station===s,this.positions);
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
                farmer(p,farm,X,Y,height,viewWidth);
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
        fields.forEach(({gate,plot,level,open},i)=>{
            if(!visible(gate.x,gate.y,460))return;
            const x=gate.x+ox,y=gate.y+oy;
            const {building}=terrain.fields[i];
            const house=level?building.restored:building.closed;
            const title=house.y+oy-frameHeight(house.frame,house.width)*pivots[house.frame][1]-41;
            const status=!open?'未开放':level?level+'级':'待修';
            if(title>181){
                plaque(p,x-132,title-28,264,56,open?green:'#80563a',25);
                produce(p,i,x-100,title,51);
                p.text(plot.name+' · '+status,x+23,title,23,paper,true,'center',189);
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
    }

    private hud(p:Brush,game:Game,h:number,ox:number,oy:number,scale:number,stick:Stick|undefined,
                row?: Viewport['menuRow']) {
        const farm=game.farm;
        const {station}=farm;
        sprite(p,'farmVignette',W/2,h/2,W,h);
        // Keep the current price readable above moving characters at every zoom.
        if (station && station.action !== 'unload') {
            const top = (station.y + oy + station.radius * ringDepth) * scale + 5;
            stationLabel(p, game, station, (station.x + ox) * scale, Math.min(top, feedbackY(h) - 82), true);
        }
        backpack(p,game,row);
        zoomIcons.forEach((icon,i)=>{
            const y=zoomY(i,h), disabled=i===0?this.zoom>=1.9:i===2&&this.zoom<=.65;
            sprite(p,'farmRound',zoomX,y,78,78,disabled?.7:1);
            sprite(p,icon,zoomX,y-2,39,39,disabled?.5:1);
        });
        const message=farmFeedback(farm);
        if(message) {
            const wide=clamp(message.length*25+60,272,691);
            sprite(p,'farmToast',375,feedbackY(h),wide,62,.95);
            p.text(message,375,feedbackY(h)-1,24,paper,true,'center',wide-25);
        }
        const x=stick?.x??W/2,y=stick?.y??stickY(h);
        sprite(p,pad,x,y,186,186,stick ? .96 : .84);
        sprite(p,knob,x+(stick?.dx||0)*62,y+(stick?.dy||0)*62,89,89,.93);
    }
}
