import { clamp, distance, Farm, gateRadius, playerStation, ringDepth, stationVisible } from './Farm';
import { layout } from './FarmMap';
import { valley, plotGround } from './FarmValley';
import { packet, machines, drawTransfers, truck } from './FarmMachines';
import { construction } from './FarmGrowth';
import { farmArt as terrainArt } from './FarmData';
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
    const draw=(kind:number,x:number,y:number,w:number)=>kind<7?produce(p,kind,x,y,w):packet(p,kind-7,x,y,w);
    for (let i = 0; i < farm.bags.length; i++) {
        if (farm.bags[i]) contents.push(i);
        if (farm.goods[i]) contents.push(i+7);
    }
    const size = Math.min(long ? 35 : 45, h - 10, w * .28);
    const start = x + size + 13, bar = x + w - 15 - start;
    if (contents.length === 1) draw(contents[0], x + size / 2 + 10, y - 2, size);
    else sprite(p, basket, x + size / 2 + 10, y - 2, size);
    p.text(total + '/' + capacity, start + bar / 2, y - 6, long ? 24 : 25,
        full ? '#ffdf69' : paper, true, 'center', bar + 4);
    p.box(start, y + 9, bar, 6, 3, '#512812');
    const fill = bar * Math.min(1, total / capacity);
    if (fill) p.box(start, y + 9, fill, 6, Math.min(3, fill / 2), full ? '#ffb12d' : '#72e8b1');

    if (contents.length < 2) return;
    // Stack mixed cargo below the basket, clear of the cash receipt.
    const cols = Math.min(4, contents.length), rows = Math.ceil(contents.length / cols);
    const step = 38, cx = x + w / 2, top = y + h / 2;
    sprite(p, 'farmToast', cx, top + rows * step / 2 + 5, cols * step + 20, rows * step + 14);
    contents.forEach((area, i) => {
        const line = Math.floor(i / cols), count = Math.min(cols, contents.length - line * cols);
        draw(area, cx + (i % cols - (count - 1) / 2) * step, top + (line + .5) * step + 3, 34);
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

const actions={worker:'工人',unlock:'开放',mill:'加工机',packer:'装箱机',belt:'传送带',
    unload:'卸原料',pickup:'取加工品',pack:'装箱',player:'个人提升'};

function stationRing(p:Brush,farm:Farm,s:FarmStation,x:number,y:number,inside:boolean) {
    const field=farm.fields[s.area],a=s.action,cost=farm.price(s);
    const width=s.radius*2.23;
    const pulse=.87+.12*Math.sin(farm.visualClock*4);
    sprite(p,inside ? stationArt.active : ring,x,y,width,width*ringDepth,inside?1:pulse);
    if(!inside) {
        if(a==='player') {
            p.box(x-46,y-39,77,77,38,'#71411d');
            p.box(x-44,y-40,73,73,36,'#ffca65');
            p.box(x-40,y-36,65,65,32,'#226751');
            p.image('farm16',x-9,y-5,76,60,1,0,false,undefined,[2,0,156,123]);
            upgradeArrow(p,x+26,y+9,.62);
        }else if(a==='worker'){
            sprite(p,'farmWorker0',x-4,y-5,74);
            if(field.workers.length)upgradeArrow(p,x+27,y+8,.55);
        }else if(a==='unlock')produce(p,s.area,x,y,78);
        else if(cost!==undefined){
            p.box(x-27,y-8,54,16,6,'#21633c');
            p.box(x-8,y-27,16,54,6,'#21633c');
        }else upgradeArrow(p,x,y);
    }
    const title=a==='unlock'?field.plot.name:a==='worker'?'工人 '+field.workers.length+'/'+construction.worker.length:actions[a];
    const text=title.length*23+22, price=cost===undefined?0:38+String(cost).length*13;
    const w=text+price;
    let top=y+(a==='unlock'?65:-121);
    // On the vertical lines the belt controls occupy the narrow gap between
    // machines. Move the label into the gap as well, leaving the hit area fixed.
    const {area}=s;
    if(a==='belt'&&(area===0||area===2||area===4||area===6)){
        x+=area===0||area===6?-151:151;
        top=y-20;
    }else if(a==='packer'&&(area===2||area===4)){
        x+=148;
        top=y-20;
    }else if(a==='packer'&&area===0)top=y+58;
    else if(area===3&&a==='worker'){
        // Keep the price between the two rows, clear of the dairy's packer.
        x-=194;
        top=y-53;
    }else if(area===3&&a==='mill')x+=55;
    else if(area===3&&a==='belt')x-=65;
    const fill=cost===undefined?'#215779':'#79501e';
    p.box(x-w/2-2,top-2,w+4,44,15,'#fff2c6');
    p.box(x-w/2,top,w,40,13,fill);
    p.text(title,x-price/2,top+20,22,'#fff6d9');
    if(cost!==undefined) {
        p.art('icons',0,x+w/2-price+13,top+19,31);
        p.text(String(cost),x+w/2-price/2+12,top+20,22,'#ffec84');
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
            (farm.packProcessed?packet:produce)(p,farm.packArea,bagX+lean,bagY-5-(i+1)*11,31);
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

// Point to carried cargo first. Once both machines exist, keep the next unlock
// discoverable from the other side of the farm, without putting buttons over the joystick.
function destination(farm:Farm) {
    const {fields,player}=farm;
    const next=fields.find(f=>!f.open);
    let best:(Spot & {area:number;action:keyof typeof actions})|undefined, priority=Infinity;
    for(let i=0;i<fields.length;i++) {
        const field=fields[i];
        if(!field.open && field!==next)continue;
        const action=!field.open?'unlock':
            farm.goods[i]?'pack':farm.bags[i]?'unload':
            !field.line.mill?'mill':!field.line.packer?'packer':
            !field.line.belt && field.line.output?'pickup':undefined;
        if(!action)continue;
        const {intake,mill,packer}=layout.fields[i];
        const goal=action==='unload'?intake:action==='pack'?packer:
            action==='pickup'?{x:mill.x,y:mill.y+mill.h/2}:
            field.stations.find(s=>s.action===action)!;
        const d=Math.hypot(goal.x-player.x,goal.y-player.y);
        const weight=action==='unlock'?12000:action==='unload'||action==='pack'?0:9000;
        if(weight+d>=priority)continue;
        best={x:goal.x,y:goal.y,area:i,action};
        priority=weight+d;
    }
    return best;
}

function direction(p:Brush,farm:Farm,ox:number,oy:number,scale:number,h:number) {
    const target=destination(farm);
    if(!target)return;
    const tx=(target.x+ox)*scale,ty=(target.y+oy)*scale;
    if(tx>45 && tx<W-45 && ty>157 && ty<feedbackY(h))return;
    const x=(farm.player.x+ox)*scale,y=(farm.player.y+oy)*scale;
    const label=target.action==='unlock'?farm.fields[target.area].plot.name:actions[target.action];
    const cx=W-113,cy=h-81;
    const a=Math.atan2(ty-y,tx-x),u=Math.cos(a),v=Math.sin(a);
    p.box(cx-91,cy-29,182,58,29,'#6e4420');
    p.box(cx-88,cy-27,176,52,26,'#fff1bd');
    p.box(cx-82,cy-22,42,42,21,'#176749');
    const ax=cx-61,ay=cy-1;
    p.path?.([[ax+15*u,ay+15*v],[ax-11*u-12*v,ay-11*v+12*u],
        [ax-6*u,ay-6*v],[ax-11*u+12*v,ay-11*v-12*u]],'#fff5bb',0);
    p.text(label,cx+21,cy-1,24,'#6c3518',true,'center',119);
}

// Keep the entire playable rectangle inside the HUD at maximum altitude.
// Once the viewport fits an axis, centre that axis instead of following the player.
const sideMargin=158;
export const overviewScale=W/(layout.width+2*sideMargin);
function frameOffset(follow:number, lower:number, upper:number) {
    return lower >= upper - 1e-7 ? (lower + upper) / 2 : clamp(follow,lower,upper);
}

function overviewLabels(p:Brush,farm:Farm,ox:number,oy:number,scale:number,height:number) {
    const px=(farm.player.x+ox)*scale,py=(farm.player.y+oy)*scale;
    for(const field of farm.fields) {
        const {plot,open}=field;
        const x=(plot.x+ox)*scale,half=plot.name.length*11+26;
        let y=(plot.y+oy)*scale;
        if(Math.abs(px-x)<half+16 && Math.abs(py-y-13)<46)y-=62;
        if(x<half+2||x>W-half-2||y<116||y>feedbackY(height)-28)continue;
        p.box(x-half-2,y-19,half*2+4,40,20,'#fff1bf');
        p.box(x-half,y-17,half*2,36,18,open?'#155c45':'#775431');
        produce(p,plot.area,x-half+19,y,32);
        p.text(plot.name,x+16,y,21,'#fff7de');
    }
    // A fixed-size pointer stays legible when the character is only a few pixels tall.
    const tip = py - 71 * scale - 3;
    p.path?.([[px-19,tip-25],[px+19,tip-25],[px,tip+4]],'#512410',0);
    p.path?.([[px-15,tip-23],[px+15,tip-23],[px,tip+1]],'#fffcd4',0);
    p.path?.([[px-11,tip-21],[px+11,tip-21],[px,tip-4]],'#ff811e',0);
}

export function usesExtraArt({plot}: Field) {
    return plot.kind === 'milk' || plot.kind === 'berry' || plot.kind === 'nut' || plot.kind === 'cocoa';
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

    private counts:number[]=[];
    private shipped:number[]=[];
    private departures:number[]=[];
    private lastFrame=0;
    private phase=1;

    magnify(factor: number) {
        this.zoom = clamp(this.zoom * factor, overviewScale, 1.9);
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
        if(!dt || dt>1.8 || clock-this.lastFrame>dt+.01){
            // A page switch or a background replay can advance the farm without
            // rendering. Never line up the trucks for those old deliveries.
            this.counts=farm.fields.map(f=>f.line.boxes);
            this.shipped=farm.fields.map(()=>-Infinity);
            this.departures=[];
            this.phase=1;
        }
        this.lastFrame=clock;
        const k = dt>0 ? 1-Math.exp(-16*dt) : 1;
        this.camera.x += (player.x-this.camera.x)*k;
        this.camera.y += (player.y-this.camera.y)*k;
        for(const f of farm.fields)for(const w of f.workers) {
            const a=this.positions.get(w) ?? {x:w.x,y:w.y};
            a.x+=(w.x-a.x)*k;a.y+=(w.y-a.y)*k;
            this.positions.set(w,a);
        }
        if(this.departures.length) {
            // Acceleration can complete several trips in one frame. Preserve
            // fractional progress so a slow display doesn't accumulate a backlog.
            const n=this.departures.length;
            this.phase+=dt/1.8*Math.max(1,n*.78,n*n/10);
            if(this.phase>=1) {
                this.departures.splice(0,Math.floor(this.phase));
                this.phase=this.departures.length?this.phase%1:1;
            }
        }
        for(let i=0;i<farm.fields.length;i++){
            const n=farm.fields[i].line.boxes;
            if(n>this.counts[i]) {
                this.shipped[i]=clock;
                if(!this.departures.length)this.phase=0;
                for(let j=this.counts[i];j<n;j++)this.departures.push(i);
            }
            this.counts[i]=n;
        }
        if (farm.moving && farm.steps-this.step>=27) {
            this.step = farm.steps;
            this.dust.push({x:player.x, y:player.y, at:clock});
        }
        while (this.dust.length && clock-this.dust[0].at>.32) this.dust.shift();
    }

    // Only block for the extra bundle at an open field's gate or within
    // reach of its plants. The adjacent corn line stays usable while it loads.
    needsExtraArt({player, fields}: Farm) {
        return fields.some(field => {
            if (!field.open || !usesExtraArt(field)) return false;
            const {left, top, width, height} = field.plot;
            return distance(player, field.gate) <= gateRadius || distance(player, {
                x: clamp(player.x, left, left + width),
                y: clamp(player.y, top, top + height),
            }) <= 224;
        });
    }

    draw(p: Brush, game: Game, screenHeight: number, bleed: number, stick: Stick | undefined,
         row?: Viewport['menuRow'], extraReady=true) {
        const height=tabTop(screenHeight-H,row);
        const scale=this.zoom, overview=scale<.4;
        const side=sideMargin*scale;
        const top=Math.max(180,620*scale-bleed),bottom=Math.max(286,620*scale);
        // Leave room for the next machine below the player on the northern lines.
        const focusY=Math.max(height*.4,Math.min(height*.52,stickY(height)-112-395*scale));
        const ox=frameOffset(W/2-this.camera.x*scale,W-layout.width*scale-side,side)/scale;
        const oy=frameOffset(focusY-this.camera.y*scale,height-layout.height*scale-bottom,top)/scale;
        const world=farmBrush(p,scale,ox,oy);
        // Tiny world-space prices and stock counters give way to screen-space field signs.
        if(overview)world.text=()=>{};
        this.drawWorld(world,game.farm,W/scale,height/scale,ox,oy,bleed/scale,overview,extraReady);
        const controls=farmBrush(p);
        if(overview)overviewLabels(controls,game.farm,ox,oy,scale,height);
        this.hud(controls,game,height,stick,row);
        if(scale>overviewScale)direction(controls,game.farm,ox,oy,scale,height);
    }

    private drawWorld(p:Brush,farm:Farm,viewWidth:number,height:number,ox:number,oy:number,bleed:number,overview:boolean,extraReady:boolean) {
        const {player, visualClock:t, fields, station} = farm;
        const objects = this.objects;
        objects.length=0;
        function visible(x:number,y:number,w:number) {
            return x+ox > -w*.65 && x+ox < viewWidth+w*.65 && y+oy > -bleed-w*.25 && y+oy < height+w*1.5;
        }
        function place(id:number|string,x:number,y:number,size:number,flip=false) {
            if(visible(x,y,size))objects.push({id,x,y,size,flip});
        }
        const showStation=(s:FarmStation)=>{
            if(!visible(s.x,s.y,220))return;
            const x=s.x+ox,y=s.y+oy;
            if(!overview||s===station)stationRing(p,farm,s,x,y,station===s);
            else if(Math.hypot(s.x-player.x,s.y-player.y)<520){
                // Keep the immediate interaction targets visible while walking in the overview.
                sprite(p,ring,x,y,s.radius*2.23,s.radius*2.23*ringDepth,.92);
            }
        };
        valley(p,ox,oy,viewWidth,height,bleed,t,visible,place,overview);
        // Cull each field and its pair of machines independently.
        fields.forEach((field,i)=>{
            const {plot,workers,open}=field;
            const {mill,packer}=layout.fields[i];
            if(plot.left+ox+plot.width>=-190 && plot.left+ox<=viewWidth+190 &&
                plot.top+oy+plot.height>=-bleed-190 && plot.top+oy<=height+230){
                const showCrops=open && (extraReady || !usesExtraArt(field));
                plotGround(p,field,i,ox,oy,place,showCrops);
                if(showCrops)crops(p,farm,field,i,ox,oy,-bleed,height,viewWidth,overview);
                else if(!open&&!overview&&visible(plot.x,plot.y,300)) {
                    const x=plot.x+ox,y=plot.y+oy;
                    sprite(p,'farmWood',x,y,254,82);
                    produce(p,i,x-80,y-4,64);
                    p.text((i+1)+'  '+plot.name,x+31,y-4,27,paper,true,'center',156);
                }
            }
            if(open&&(visible(mill.x,mill.y,700)||visible(packer.x,packer.y,700)))
                machines(p,field,i,ox,oy,t,t-this.shipped[i],overview);
            for(const w of workers) {
                const spot=this.positions.get(w)??w;
                if(visible(spot.x,spot.y,94))objects.push({...spot,id:-2,area:i,job:w,size:82});
            }
        });
        drawTransfers(p,ox,oy,t,this.shipped,overview);
        const dispatch=layout.dispatch;
        if(dispatch.x+ox>=-175&&ox<viewWidth+500&&dispatch.y+oy>=-bleed-170&&dispatch.y+oy<height+240)
            truck(p,dispatch.x+ox,dispatch.y+oy,this.departures[0]??0,this.phase);
        for(const field of fields)for(const s of field.stations)if(stationVisible(field,s.action))showStation(s);
        showStation(playerStation);
        for (const dot of this.dust) {
            const u=(t-dot.at)/.32;
            sprite(p,cloud,dot.x+ox+u*8*Math.sin(dot.x+dot.y),dot.y+oy-5-12*u,19+13*u,18+9*u,.92*(1-u));
        }
        let tip:[number,number]|undefined;
        if(farm.dwell) {
            const {station:s,elapsed,seconds}=farm.dwell;
            const ratio=Math.min(1,elapsed/seconds);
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
                if(overview) {
                    sprite(p,'farmWorker0',X,Y-37,size,size,1,0,!job.right);
                    continue;
                }
                const bend=job.actionTime>0 ? .18 : 0;
                const tilt=job.right?bend:-bend;
                const bounce=bend ? 25*bend : 2.5*Math.sin(t*10+area);
                sprite(p,shadow,X,Y,86,26);
                sprite(p,'farmWorker'+Number(!bend&&bounce>0),X+tilt*35,Y-37+bounce,size,size,1,tilt,!job.right);
                if(job.bag) {
                    const dx=(job.right?-30:30)+tilt*35;
                    sprite(p,basket,X+dx,Y-25+bounce,38);
                    produce(p,area,X+dx,Y-43+bounce,33);
                }
                continue;
            }
            const fade=y>player.y && y-player.y<size && Math.abs(player.x-x)<size*.55+34;
            const alpha=fade?.14:1;
            if(typeof id==='number') {
                sprite(p,shadow,X,Y-2,size*1.23,size*.31,alpha);
                sprite(p,id,X,Y-size*.42,size,size,alpha,0,flip);
            }else {
                anchored(p,id,X,Y,size,alpha);
            }
        }
        if(tip)sprite(p,spark,tip[0],tip[1],25);
    }

    private hud(p:Brush,game:Game,h:number,stick:Stick|undefined,
                row?: Viewport['menuRow']) {
        const farm=game.farm;
        sprite(p,'farmVignette',W/2,h/2,W,h);
        backpack(p,game,row);
        const message=farm.messageUntil>farm.visualClock?farm.message:'';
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
