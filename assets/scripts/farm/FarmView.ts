import { clamp, distance, Farm, gateRadius, playerStation, ringDepth, stationVisible } from './Farm';
import { workerValues } from './FarmGrowth';
import { layout } from './FarmMap';
import { valley, plotGround, revealPlot, valleyArt } from './FarmValley';
import { machineArt, machineIcon, packet, machines } from './FarmMachines';
import { truckArt } from './FarmTruck';
import { FarmMotion } from './FarmMotion';
import { glints, buildSeconds } from './FarmConstruction';
import { panoramaArt } from './FarmPanorama';
import { farmArt as terrainArt } from './FarmData';
import { farmBrush, fieldArt } from './FarmFieldArt';
import { raccoonArt } from './FarmRaccoon';
import { crewArt, drawWorker } from './FarmCrew';
import { cargoTop, drawCargo } from './FarmCargo';
import { cashIcon } from '../Ui';
import { controlArt, sign } from './FarmControls';
import { panelArt } from './FarmPanel';
import type { Game } from '../Game';
import type { FarmStation, Field, Spot, Worker } from './Farm';
import { anchored, produce, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';
import { crops, drawTool, harvestEffects } from './FarmHarvest';
import { goldRight, tabTop } from '../ui/Navigation';
import { H, headerY, W, type Viewport } from '../Viewport';

export type Stick = Spot & { dx: number; dy: number };
export const farmArt = { ...terrainArt, ...fieldArt, ...machineArt, ...valleyArt,
    ...raccoonArt, ...crewArt, ...controlArt, ...panelArt, ...truckArt, ...panoramaArt };
const paper = '#fff2d2';
const pad = 34, knob = 35, ring = 36;
const basket = 'rgBasket', cloud = 44;
const maxLayers = 6;
const stickY = (bottom: number) => bottom - 136;
const feedbackY = (bottom: number) => stickY(bottom) - 143;

type Prop=Spot & {id:number|string;size:number;flip?:boolean;job?:Worker;area?:number;depth?:number};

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
    sign(p, 'packLeather', x + w / 2, y, w, h);
    const contents: number[] = [];
    const draw=(kind:number,x:number,y:number,w:number)=>kind<farm.bags.length?produce(p,kind,x,y,w):packet(p,kind-farm.bags.length,x,y,w);
    for (let i = 0; i < farm.bags.length; i++) {
        if (farm.bags[i]) contents.push(i);
        if (farm.goods[i]) contents.push(i+farm.bags.length);
    }
    const size = Math.min(long ? 35 : 45, h - 10, w * .28);
    const start = x + size + 15, bar = x + w - 19 - start;
    if (contents.length === 1) draw(contents[0], x + size / 2 + 10, y - 2, size);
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
        draw(area, cx + (i % cols - (count - 1) / 2) * step, top + (line + .5) * step + 3, 34);
    });
}

function upgradeArrow(p: Brush, x: number, y: number, k: number, opacity = 1) {
    sprite(p, 'upgradeArrow', x, y, 76 * k, 76 * k, opacity);
}

const actions={worker:'工人',unlock:'开放',mill:'加工机',packer:'装箱机',belt:'传送带',
    unload:'卸原料',pickup:'取加工品',pack:'装箱',player:'个人提升'};

function stationRing(p:Brush,farm:Farm,s:FarmStation,x:number,y:number,inside:boolean) {
    const field=farm.fields[s.area],a=s.action,cost=farm.price(s);
    const width=s.radius*2.23;
    const pulse=.87+.12*Math.sin(farm.visualClock*4);
    sprite(p,inside ? 'stationActive' : ring,x,y,width,width*ringDepth,inside?1:pulse);
    if(!inside) {
        if(a==='player') {
            // The hat can cover the portrait before the boots reach the station.
            const gap = Math.hypot(farm.player.x - s.x + 8, farm.player.y - s.y - 55);
            const alpha = clamp((gap - 17) / 36, 0, 1);
            sprite(p, 'areaMedal', x - 8, y - 3, 75, 75, alpha);
            sprite(p, 'raccoonPortrait', x - 8, y - 5, 75, 61, alpha);
            upgradeArrow(p,x+26,y+9,.62,alpha);
        }else if(a==='worker'){
            sprite(p,'farmWorker0',x-4,y-5,74);
            if(field.workers.length)upgradeArrow(p,x+27,y+8,.55);
        }else if(a==='unlock')produce(p,s.area,x,y,78);
        else {
            machineIcon(p,s.area,a,x,y-4,88);
            if(cost===undefined)upgradeArrow(p,x+33,y+15,.53);
        }
    }
    const title=a==='worker'?'工人 '+field.workers.length+'/3':actions[a];
    const text=actions[a].length*22+(a==='worker'?46:0);
    const price=cost===undefined?0:38+String(cost).length*13;
    const w=text+price+44;
    // Leave the packing lane and the farmer's hat clear. The signs have no touch target.
    const distance=Math.hypot(farm.player.x-s.x,(farm.player.y-s.y)/ringDepth);
    const near=clamp(1-(distance-s.radius)/64,0,1);
    const clearance=near*(Math.max(0,s.y-farm.player.y)+4*Math.ceil(maxLayers*farm.pack/farm.capacity));
    const cy=y+(a==='unlock'?101:-108-clearance);
    sign(p, cost===undefined?'signTeal':'signTimber', x, cy, w, 46);
    p.text(title,x-price/2,cy,22,'#fff6d9');
    if(cost!==undefined) {
        cashIcon(p,x+w/2-price-4,cy,30);
        p.text(String(cost),x+w/2-price/2-3,cy,22,'#ffec84');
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

const farmerSize = 84;
// All directional frames share one foot anchor, 184 px down the 192 px sprite.
const farmerFoot = 38.5;
function farmer(p: Brush, farm: Farm, motion: FarmMotion, x: number, y: number,
                height: number, width: number, overview: boolean) {
    const { moving, steps, facing, visualClock: clock } = farm;
    const dx = Math.cos(farm.heading), dy = Math.sin(farm.heading);
    const diagonal = Math.abs(dx) > .38 && Math.abs(dy) > .22;
    const side = facing === 'left' || facing === 'right';
    const left = diagonal ? dx < 0 : facing === 'left';
    const back = diagonal ? dy < 0 : facing === 'back';
    const frame = diagonal ? (back ? 62 : 58) : side ? 20 : back ? 24 : 16;
    const foot = moving ? Math.floor(steps / 18) % 4 : 0;
    const stride = moving ? Math.sin(steps * Math.PI / 36) : 0;
    const load = Math.min(1, motion.carried(farm) / farm.capacity);
    const layers = Math.ceil(load * maxLayers);
    const age = motion.catchAge(farm);
    const catchDip = age >= 0 && age < .24 ? Math.sin(age * Math.PI / .24) : 0;
    const swing = farm.toolTime ? Math.min(1, farm.toolTime * 8) * Math.cos(farm.swing) : 0;
    const bounce = moving ? stride ** 2 * (3.9 - 1.75 * load) : Math.sin(clock * 3) * .8;
    const lean = .1 * swing * Math.cos(farm.bladeAngle) + dx * load * .062 + stride * .029;
    const bodyX = x + Math.sin(lean) * farmerFoot;
    const bodyY = y - farmerFoot - bounce + catchDip * 2 + Math.abs(swing) * 1.6;
    const handY = bodyY + 16;
    const inFront = Math.sin(farm.bladeAngle) >= -.12;
    const bagSize = 41 + catchDip * 2;
    const tilt = lean + stride * .055;
    const bagX = bodyX + (left ? 1 : -1) * (back ? 21 : side ? 32 : 30);
    const bagY = bodyY + 10 + load * 4 + catchDip * 3.5;
    const top = cargoTop(bagX, bagY, bagSize, layers, tilt);
    const drawBag = () => drawCargo(p, farm.packArea, farm.packProcessed, bagX, bagY, bagSize, layers, tilt);
    sprite(p, shadow, x, y, 88 - bounce, 27);
    harvestEffects(p, farm, x - farm.player.x, y - farm.player.y, top, height, width, overview);
    if (!inFront) drawTool(p, farm, bodyX, handY);
    if (!back) drawBag();
    sprite(p, frame + foot, bodyX, bodyY, farmerSize, farmerSize, 1, lean, left);
    if (back) drawBag();
    if (inFront) drawTool(p, farm, bodyX, handY);
    if (!overview) motion.handoffs(p, clock, x - farm.player.x, y - farm.player.y, top);
    if (!overview && age >= 0 && age < .16) sprite(p, spark, top.x + 12, top.y - 2, 17, 17, 1 - age / .16, age * 8);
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
            action==='pickup'?mill:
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
    const label=target.action==='unlock'?'下一区':actions[target.action];
    const cx=W-113,cy=h-81;
    const a=Math.atan2(ty-y,tx-x);
    sign(p, 'signCream', cx, cy, 190, 60);
    sprite(p, 'compassArrow', cx-55, cy, 44, 44, 1, a);
    p.text(label,cx+19,cy-1,24,'#6c3518',true,'center',111);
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
        const x=(plot.x+ox)*scale,half=plot.name.length*11+29;
        const y=(plot.top+oy)*scale-10;
        if(x<half+2||x>W-half-2||y<116||y>feedbackY(height)-28)continue;
        const next=!open && field.canUnlock();
        const board=open?(plot.area===0?'signTimber':'signTeal'):next?'signGold':'signFaded';
        sign(p, board, x+6, y, half*2-6, 40, open||next?1:.89);
        sprite(p, 'areaMedal', x-half+13, y, 35, 35, open||next?1:.81);
        p.text(String(plot.area+1),x-half+13,y,20,'#563218');
        p.text(plot.name,x+11,y,20,'#fff7de',true,'center',half*2-42);
    }
    // Keep the player pointer legible at minimum zoom.
    sprite(p, 'compassArrow', px, py-farmerSize*scale-18, 36, 36, 1, Math.PI/2);
}

const actor = -1;
export function usesExtraArt({plot}: Field) {
    return plot.area !== 0;
}

export class FarmView {
    private owner?: Farm;
    private camera = { x: 0, y: 0 };
    private zoom=overviewScale;
    private opening=true;
    private objects: Prop[] = [];
    private dust: (Spot & { at: number })[] = [];
    private step = 0;
    private positions=new WeakMap<Worker, Spot & { steps: number; moving: boolean }>();
    private motion = new FarmMotion();

    magnify(factor: number) {
        this.opening=false;
        this.zoom = clamp(this.zoom * factor, overviewScale, 1.9);
    }

    relocate(farm: Farm) {
        if(this.opening){this.zoom=1;this.opening=false;}
        this.dust.length = 0;
        this.step = farm.steps;
        this.follow(farm, 0);
    }

    follow(farm: Farm, dt: number, extraReady=true) {
        const { player, visualClock: clock } = farm;
        if (this.owner !== farm) {
            this.owner = farm;
            this.opening=true;
            this.zoom=overviewScale;
            this.dust.length = 0;
            this.step = 0;
            dt = 0;
        }
        // Show the whole estate before the first step, then follow the player.
        // An explicit pinch or wheel movement always wins.
        if(this.opening && farm.moving){
            this.opening=false;
            this.zoom=.64;
        }
        const k = dt>0 ? 1-Math.exp(-16*dt) : 1;
        this.camera.x += (player.x-this.camera.x)*k;
        this.camera.y += (player.y-this.camera.y)*k;
        for(const f of farm.fields)for(const w of f.workers) {
            const a=this.positions.get(w) ?? {x:w.x,y:w.y,steps:0,moving:false};
            const dx=(w.x-a.x)*k,dy=(w.y-a.y)*k;
            const travel=Math.hypot(dx,dy);
            a.x+=dx;
            a.y+=dy;
            a.moving=dt>0 && travel>dt*5;
            if(a.moving)a.steps+=travel;
            this.positions.set(w,a);
        }
        this.motion.follow(farm,dt,extraReady);
        if (farm.moving && farm.steps-this.step>=27) {
            this.step = farm.steps;
            this.dust.push({x:player.x, y:player.y, at:clock});
        }
        while (this.dust.length && clock-this.dust[0].at>.32) this.dust.shift();
    }

    // Continue running the corn line while distant crop sheets are in flight.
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
        const world=farmBrush(p,scale,ox,oy,{height,bleed});
        // Tiny world-space prices and stock counters give way to screen-space field signs.
        if(overview)world.text=()=>{};
        this.drawWorld(world,game.farm,W/scale,height/scale,ox,oy,bleed/scale,overview,extraReady);
        const controls=farmBrush(p);
        if(scale<=overviewScale+1e-6)overviewLabels(controls,game.farm,ox,oy,scale,height);
        this.hud(controls,game,height,stick,row);
        if(!overview)direction(controls,game.farm,ox,oy,scale,height);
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
            if(!overview||s===station) {
                stationRing(p,farm,s,x,y,station===s);
                const key=s.action;
                if(key==='mill'||key==='packer'||key==='belt') {
                    const age=this.motion.lines[s.area].build[key];
                    if(age<buildSeconds)glints(p,x,y+42,115,age/buildSeconds,overview);
                }
            }
            else if(s.action==='unlock'||Math.hypot(s.x-player.x,s.y-player.y)<520){
                // Keep the immediate interaction targets visible while walking in the overview.
                sprite(p,ring,x,y,s.radius*2.23,s.radius*2.23*ringDepth,.92);
            }
        };
        valley(p,ox,oy,viewWidth,height,bleed,t,fields,visible,place,overview);
        // Cull each field and its pair of machines independently.
        fields.forEach((field,i)=>{
            const {plot,workers,open}=field;
            const fx=this.motion.lines[i];
            const {mill,packer}=layout.fields[i];
            if(plot.left+ox+plot.width>=-190 && plot.left+ox<=viewWidth+190 &&
                plot.top+oy+plot.height>=-bleed-190 && plot.top+oy<=height+230){
                const showCrops=open && (extraReady || !usesExtraArt(field));
                plotGround(p,field,i,ox,oy,place,overview,t,fx.opened,showCrops);
                if(showCrops) {
                    crops(p,farm,field,i,ox,oy,-bleed,height,viewWidth,overview,this.zoom<.3);
                    const age=fx.opened;
                    if(age<1)revealPlot(p,field,ox,oy,overview,age);
                }
            }
            if(open&&(visible(mill.x,mill.y,700)||visible(packer.x,packer.y,700)))
                machines(p,field,i,ox,oy,t,overview,fx,fx.build);
            for(const w of workers) {
                const {x,y}=this.positions.get(w)??w;
                if(!visible(x,y,94))continue;
                // Keep the farmer's face visible where workers converge on a delivery point.
                const overlap=y>player.y && y-player.y<45 && Math.abs(x-player.x)<58;
                objects.push({x,y,id:-2,area:i,job:w,size:73,depth:overlap?player.y:y});
            }
        });
        this.motion.dispatch.draw(p,ox,oy,t,overview,viewWidth,height,bleed);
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
        place(actor,player.x,player.y,farmerSize);
        objects.sort((a,b)=>(a.depth??a.y)-(b.depth??b.y));
        for (const {id,x,y,size,flip,job,area} of objects) {
            const X=x+ox,Y=y+oy;
            if (id===actor) {
                farmer(p,farm,this.motion,X,Y,height,viewWidth,overview);
                continue;
            }
            if(job && area!==undefined) {
                const motion=this.positions.get(job);
                drawWorker(p,job,area,X,Y,farm.clock,overview,motion?.steps??0,!!motion?.moving,
                    workerValues.bag[fields[area].training.bag]);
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
        sprite(p,'farmVignette',W/2,h/2,W,h);
        backpack(p,game,row);
        const x=stick?.x??W/2,y=stick?.y??stickY(h);
        sprite(p,pad,x,y,186,186,stick ? .78 : .49);
        sprite(p,knob,x+(stick?.dx||0)*62,y+(stick?.dy||0)*62,89,89,stick ? .91 : .68);
    }
}
