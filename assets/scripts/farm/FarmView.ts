import { clamp, Farm, playerStation, plots, ringDepth, stationVisible, tossSeconds } from './Farm';
import { farmArt as terrainArt, terrain } from './FarmData';
import { farmBrush, fieldArt, stationArt } from './FarmFieldArt';
import type { Game } from '../Game';
import type { FarmStation, Field, Spot, Worker } from './Farm';
import { anchored, produce, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';
import { crops, drawTool, harvestEffects } from './FarmHarvest';
import { goldRight, tabTop } from '../ui/Navigation';
import { H, headerY, W, type Viewport } from '../Viewport';

export type Stick = Spot & { dx: number; dy: number };
export const farmArt = { ...terrainArt, ...fieldArt };
const paper = '#fff2d2';
const pad = 34, knob = 35, ring = 36;
const basket = 'rgBasket', cloud = 44;
const stickY = (bottom: number) => bottom - 136;
const feedbackY = (bottom: number) => stickY(bottom) - 143;

type Decoration=Spot & {frame:string;width:number};
type Prop=Spot & {id:number|string;size:number;flip?:boolean;job?:Worker;area?:number};

function backpack(p: Brush, game: Game, row?: Viewport['menuRow']) {
    const farm = game.farm, left = goldRight(game,row) + 16;
    const space = (row ? row.settingsX + 32 : W) - left;
    const { pack: total, capacity } = farm, full = total >= capacity;
    // Move a four-digit capacity to the second row if the host capsule leaves too little room.
    const long = capacity >= 1000;
    const below = space < (long ? 172 : 130);
    const w = long ? 172 : below ? 156 : Math.min(172, space);
    const h = row && !below ? 2 * row.radius : 64;
    const x = below ? 24 : left, y = below ? 122 : headerY;
    sprite(p, 'farmWood', x + w / 2, y, w, h);
    const contents: number[] = [];
    for (let i = 0; i < farm.bags.length; i++) if (farm.bags[i]) contents.push(i);
    const size = Math.min(long ? 35 : 45, h - 10, w * .28);
    const start = x + size + 13, bar = x + w - 15 - start;
    if (contents.length === 1) produce(p, contents[0], x + size / 2 + 10, y - 2, size);
    else sprite(p, basket, x + size / 2 + 10, y - 2, size);
    p.text(total + '/' + capacity, start + bar / 2, y - 6, long ? 24 : 25,
        full ? '#ffdf69' : paper, true, 'center', bar + 4);
    p.box(start, y + 9, bar, 6, 3, '#512812');
    const fill = bar * Math.min(1, total / capacity);
    if (fill) p.box(start, y + 9, fill, 6, Math.min(3, fill / 2), full ? '#ffb12d' : '#72e8b1');

    if (contents.length < 2) return;
    // The receipt appears under the cash balance, and debug can move down
    // on narrow displays. A short second row keeps both controls clear.
    const cols = Math.min(4, contents.length), rows = Math.ceil(contents.length / cols);
    const step = 38, cx = x + w / 2, top = y + h / 2;
    sprite(p, 'farmToast', cx, top + rows * step / 2 + 5, cols * step + 20, rows * step + 14);
    contents.forEach((area, i) => {
        const line = Math.floor(i / cols), count = Math.min(cols, contents.length - line * cols);
        produce(p, area, cx + (i % cols - (count - 1) / 2) * step, top + (line + .5) * step + 3, 34);
    });
}

function upgradeArrow(p:Brush,x:number,y:number,k=1) {
    // A beveled arrow in the same green as the progress ring.
    const layer=(tip:number,base:number,half:number,stem:number,end:number,color:string)=>{
        p.path?.([[x-half*k,y+base*k],[x,y+tip*k],[x+half*k,y+base*k]],color,0);
        p.box(x-stem*k,y+(base-4)*k,stem*2*k,(end-base+4)*k,4*k,color);
    };
    layer(-36,5,37,17,27,'#24523a');
    layer(-31,1,30,13,22,'#0e9360');
    layer(-29,-5,25,12,16,'#48dd83');
    p.path?.([[x-22*k,y-7*k],[x,y-29*k],[x+22*k,y-7*k]],'#90f77d',0);
    p.path?.([[x-19*k,y-8*k],[x,y-27*k],[x+4*k,y-23*k]],'#e5ffb1',0);
    p.box(x-9*k,y-4*k,4*k,16*k,2*k,'#abffab');
}

function stationRing(p:Brush,farm:Farm,s:FarmStation,x:number,y:number,inside:boolean,positions:WeakMap<Worker,Spot>) {
    const field=farm.fields[s.area],a=s.action;
    const width=s.radius*2.23;
    const pulse=.87+.12*Math.sin(farm.visualClock*4);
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
    if(a==='build')upgradeArrow(p,x,y);
    else if(a==='player') {
        // A framed portrait distinguishes the fixed station from the moving player.
        p.box(x-46,y-39,77,77,38,'#71411d');
        p.box(x-44,y-40,73,73,36,'#ffca65');
        p.box(x-40,y-36,65,65,32,'#226751');
        p.image('farm16',x-9,y-5,76,60,1,0,false,undefined,[2,0,156,123]);
        upgradeArrow(p,x+26,y+9,.62);
    }else {
        const hired=field.workers.some(w=>w.job===a);
        sprite(p,'farmWorker'+(a*2),hired?x-9:x,y-4,74);
        if(hired)upgradeArrow(p,x+27,y+8,.55);
    }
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
    const {dwell}=farm;
    if(dwell?.cargo && dwell.elapsed<=dwell.seconds)return '';
    return farm.messageUntil>farm.visualClock?farm.message:'';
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
    const {moving,steps,facing,visualClock:clock} = farm;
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

    relocate(farm: Farm) {
        this.dust.length = 0;
        this.step = farm.steps;
        this.follow(farm, 0);
    }

    follow(farm: Farm, dt: number) {
        const { player, visualClock:clock } = farm;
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
        // Keep the active ring above the feedback area at every zoom.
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
        this.drawWorld(farmBrush(p,scale,ox,oy),game.farm,vw,vh,ox,oy,bleed/scale,extraReady);
        const controls=farmBrush(p);
        this.hud(controls,game,bottom,stick,row);
    }

    private drawWorld(p:Brush,farm:Farm,viewWidth:number,height:number,ox:number,oy:number,bleed:number,extraReady:boolean) {
        const {player, visualClock:t, fields, station} = farm;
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
        // Seed from the outer edges, so expanding a field clears its inner
        // brush without rearranging the shrubs further out.
        function thicket(edge:number,top:number,width:number,length:number,side:number) {
            if(width<=0 || edge+ox+width<0 || edge+ox-width>viewWidth)return;
            let seed=Math.round(edge+top*31);
            const random=()=>(seed=seed*16807%2147483647)/2147483647;
            // Leave room for the shifted roots of the odd rows.
            const limit=width-(side<0?24:7);
            for(let offset=0;offset<width-48;offset+=110) {
                for(let y=top+48+random()*34;y<top+length+8;y+=38+random()*57) {
                    const t=random();
                    const tree=t>.72 && y>top+124 && width>104;
                    const frame=tree?'rgTree':t<.2?'rgStone':t<.38?'rgFlowers':'rgBush';
                    const size=Math.min(limit+14,tree?166:frame==='rgBush'?125:96)*(.66+.34*random());
                    const x=clamp(offset+random()*Math.min(width,105),size/2-14,limit-size/2);
                    place(frame,edge+side*x,y,size);
                }
            }
        }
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
            if(showCrops) {
                const inset=plot.left-scene.plot.left;
                const trimmed=(scene.plot.cols-plot.cols)*plot.dx;
                const {frame,world:[x,y,w,h]}=scene.ground[2];
                ground({frame,world:[x+inset,y,w-trimmed,h]});
                thicket(left,top,inset,length,1);
                thicket(left+width,top,trimmed-inset,length,-1);
            }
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
                    stationRing(p,farm,s,s.x+ox,s.y+oy,station===s,this.positions);
            }
            if(i===playerStation.area && visible(playerStation.x,playerStation.y,160))
                stationRing(p,farm,playerStation,playerStation.x+ox,playerStation.y+oy,station===playerStation,this.positions);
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
                const bend=job.actionTime>0 ? (job.job===0 ? .18 : .1) : 0;
                const tilt=job.right?bend:-bend;
                const bounce=bend ? 25*bend : 2.5*Math.sin(t*10+area);
                sprite(p,shadow,X,Y,86,26);
                sprite(p,'farmWorker'+(job.job*2+Number(!bend&&bounce>0)),X+tilt*35,Y-37+bounce,size,size,1,tilt,!job.right);
                if(job.bag) {
                    const dx=(job.right?-30:30)+tilt*35;
                    sprite(p,basket,X+dx,Y-25+bounce,38);
                    produce(p,area,X+dx,Y-43+bounce,33);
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
        fields.forEach(({gate,open},i)=>{
            if(!open || !visible(gate.x,gate.y,460))return;
            const x=gate.x+ox,y=gate.y+oy;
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

    private hud(p:Brush,game:Game,h:number,stick:Stick|undefined,
                row?: Viewport['menuRow']) {
        const farm=game.farm;
        sprite(p,'farmVignette',W/2,h/2,W,h);
        backpack(p,game,row);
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
