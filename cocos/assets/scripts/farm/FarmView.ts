import { cashFlightSeconds, clamp, distance, dock, Farm, gateRadius, officeStation, ringDepth, stationVisible } from './Farm';
import { workerValues } from './FarmGrowth';
import { layout } from './FarmMap';
import { valley, plotGround, revealPlot, valleyArt } from './FarmValley';
import { machineArt, machineIcon, packet, machines } from './FarmMachines';
import { truckArt } from './FarmTruck';
import { FarmMotion } from './FarmMotion';
import { glints, buildSeconds } from './FarmConstruction';
import { farmArt as terrainArt, pageOffsets, sceneSlots } from './FarmData';
import { defaultFarmScale, farmBrush, fieldArt } from './FarmFieldArt';
import { raccoonArt } from './FarmRaccoon';
import { crewArt, drawWorker } from './FarmCrew';
import { cargoTop, drawCargo } from './FarmCargo';
import { cashIcon } from '../Ui';
import { controlArt, sign } from './FarmControls';
import { panelArt } from './FarmPanel';
import { canUpgradeMill } from './FarmUpgrades';
import type { Game } from '../Game';
import type { FarmStation, Field, Spot, Worker } from './Farm';
import { anchored, produce, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';
import { crops, drawTool, harvestEffects } from './FarmHarvest';
import { goldRight, tabTop } from '../ui/Navigation';
import { H, headerY, W, type Viewport } from '../Viewport';

export { defaultFarmScale };
export type Stick = Spot & { dx: number; dy: number };
type UpgradeView = {progress: number; top: number; size: number};
export const farmArt = { ...terrainArt, ...fieldArt, ...machineArt, ...valleyArt,
    ...raccoonArt, ...crewArt, ...controlArt, ...panelArt, ...truckArt };
// The base bundle can draw the same scene while the detailed textures load.
const previews = new Set<string>();
for (const [id, entry] of Object.entries(valleyArt)) {
    const slot = sceneSlots[entry.page];
    if (!slot) continue;
    const [left, ratio] = slot, [x, y, w, h] = entry.rect;
    if (ratio !== 1) farmArt[id] = {page:entry.page, rect:[
        Math.round(x*ratio), Math.round(y*ratio), Math.round(w*ratio), Math.round(h*ratio)]};
    previews.add(id);
    farmArt[id + 'Preview'] = {page:'scene-preview', rect:[
        left + Math.round(x/4), Math.round(y/4), Math.round(w/4), Math.round(h/4)]};
}
// Shift only the final texture lookup. Crop and nine-slice coordinates stay local.
for (const [id, frame] of Object.entries(farmArt)) {
    const offset = pageOffsets[frame.page];
    if (!offset) continue;
    const [page, left, top] = offset, [x, y, w, h] = frame.rect;
    farmArt[id] = { ...frame, page, rect: [x + left, y + top, w, h] };
}
const paper = '#fff2d2';
const pad = 34, knob = 35, ring = 36;
const basket = 'rgBasket', cloud = 44;
const maxLayers = 6;
const stickY = (bottom: number) => bottom - 136;
const feedbackY = (bottom: number) => stickY(bottom) - 143;

type Prop = Spot & { depth?: number } & (
    { id: string; size: number } | { player: true } | { job: Worker; area: number } | { sign: FarmStation }
);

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

const actions={office:'员工管理间',worker:'工人',unlock:'开放',mill:'加工机',loader:'装货员',
    unload:'卸原料',pickup:'取加工品',dispatch:'发货区'};

function stationRing(p:Brush,game:Game,s:FarmStation,x:number,y:number,inside:boolean) {
    const {farm}=game,a=s.action;
    const width=s.radius*2.23;
    const pulse=.87+.12*Math.sin(farm.visualClock*4);
    sprite(p,inside ? 'stationActive' : ring,x,y,width,width*ringDepth,inside?1:pulse);
    if(!inside) {
        if(a==='office'||a==='loader'||a==='worker'){
            sprite(p,'farmWorker0',x-4,y-5,82);
            upgradeArrow(p,x+31,y+12,.58);
        }else if(a==='unlock')produce(p,s.area,x,y,78);
        else if(!farm.fields[s.area].line.mill)machineIcon(p,s.area,a,x,y-4,88);
        else if(canUpgradeMill(game,s))upgradeArrow(p,x,y-3,.88);
    }
    const contract=a==='office'?(inside?farm.funding?.station:undefined):s;
    if(!contract)return;
    const paid=farm.paid(contract),cost=farm.cost(contract);
    if(paid && cost)progressRing(p,s.radius,x,y,paid/cost,true);
}

function stationSign(p:Brush,farm:Farm,s:FarmStation,x:number,y:number) {
    const site=s.action==='office'?farm.funding?.station:s;
    if(!site||(s.action==='office'&&farm.station!==s))return;
    const a=site.action,remaining=farm.price(site);
    const title=a==='worker'?farm.fields[site.area].plot.name:actions[a];
    const text=title.length*22;
    const price=remaining===undefined?0:remaining===0?54:38+String(remaining).length*13;
    const w=text+price+44;
    // Leave the farmer's hat clear. The signs have no touch target.
    const distance=Math.hypot(farm.player.x-s.x,(farm.player.y-s.y)/ringDepth);
    const near=clamp(1-(distance-s.radius)/64,0,1);
    const clearance=near*(Math.max(0,s.y-farm.player.y)+4*Math.ceil(maxLayers*farm.pack/farm.capacity));
    const below=s.action==='office'||(a==='unlock'&&s.area>=4);
    if(a==='mill')x+=s.radius+w/2+17;
    const cy=a==='mill'?y:y+(below?101:-106-clearance);
    sign(p, remaining===undefined?'signTeal':'signTimber', x, cy, w, 46);
    p.text(title,x-price/2,cy,22,'#fff6d9');
    if(remaining===0) {
        p.text('免费',x+w/2-price/2-18,cy,22,'#ffec84');
    } else if(remaining!==undefined) {
        cashIcon(p,x+w/2-price-4,cy,30);
        p.text(String(remaining),x+w/2-price/2-3,cy,22,'#ffec84');
    }
}

// Cash starts where the notes land, clear of the farmer's hat. Timers start at twelve o'clock.
function progressRing(p:Brush,radius:number,x:number,y:number,ratio:number,deposit=false) {
    if(!p.path || ratio<=0)return;
    const arc:[number,number][]=[];
    const steps=Math.ceil(64*ratio);
    for(let i=0;i<=steps;i++) {
        const angle=(deposit?Math.PI/2:0)+2*Math.PI*Math.min(i/64,ratio);
        arc.push([x+radius*Math.sin(angle),y-radius*ringDepth*Math.cos(angle)]);
    }
    p.path(arc,'#144737',13);
    p.path(arc,deposit?'#ffe057':'#69ffbe',8);
    return arc[steps];
}

function fundingFlight(p:Brush,game:Game,ox:number,oy:number,scale:number,row?:Viewport['menuRow']) {
    const funding=game.farm.funding;
    if(!funding)return;
    const {station,elapsed,seconds,amount,paid,bundle}=funding;
    const startX=goldRight(game,row)-64;
    // Approach the right rim so the bills don't pass over the price sign or the farmer.
    const x=(station.x+ox+station.radius)*scale,y=(station.y+oy)*scale;
    const span=seconds-cashFlightSeconds;
    // Group fast payments into visible bundles, counting back from the final arrival.
    for(let next=amount;next>paid;next-=bundle) {
        const t=(elapsed-span*next/amount)/cashFlightSeconds;
        if(t<0 || t>=1)continue;
        const bow=4*t*(1-t);
        const cx=startX+(x-startX)*t+Math.min(166,W-x-36)*bow;
        const cy=headerY+(y-headerY)*t;
        const size=38+12*bow-22*t**6;
        sprite(p,spark,cx+9,cy-size*.58,18,18,.82,t*5);
        cashIcon(p,cx,cy,size);
    }
}

const farmerSize = 84;
// All directional frames share one foot anchor, 184 px down the 192 px sprite.
const farmerFoot = 38.5;
function farmer(p: Brush, farm: Farm, motion: FarmMotion, x: number, y: number,
                height: number, width: number) {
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
    harvestEffects(p, farm, x - farm.player.x, y - farm.player.y, top, height, width);
    if (!inFront) drawTool(p, farm, bodyX, handY);
    if (!back) drawBag();
    sprite(p, frame + foot, bodyX, bodyY, farmerSize, farmerSize, 1, lean, left);
    if (back) drawBag();
    if (inFront) drawTool(p, farm, bodyX, handY);
    motion.handoffs(p, farm, x - farm.player.x, y - farm.player.y, top);
    if (age >= 0 && age < .16) sprite(p, spark, top.x + 12, top.y - 2, 17, 17, 1 - age / .16, age * 8);
}

// Deliver carried goods first, then point to the next mill or field gate.
function destination(farm:Farm) {
    const {fields,player}=farm;
    if(farm.goods.some(Boolean)||farm.waiting&&!farm.loader)return {...dock,action:'dispatch' as const};
    let best:(Spot & {action:keyof typeof actions})|undefined, priority=Infinity;
    for(let i=0;i<fields.length;i++) {
        const field=fields[i];
        const action=field.canBuild()?'mill':field.canUnlock()?'unlock':
            !field.open?undefined:
            farm.bags[i]?'unload':
            field.line.output?'pickup':undefined;
        if(!action)continue;
        const {intake,pickup}=layout.fields[i];
        const goal=action==='unload'?intake:
            action==='pickup'?pickup:
            field.stations.find(s=>s.action===action)!;
        const d=Math.hypot(goal.x-player.x,goal.y-player.y);
        const weight=action==='unlock'?12000:action==='unload'?0:action==='pickup'?4500:9000;
        if(weight+d>=priority)continue;
        best={x:goal.x,y:goal.y,action};
        priority=weight+d;
    }
    return best;
}

function direction(p:Brush,farm:Farm,ox:number,oy:number,scale:number,h:number) {
    const target=destination(farm);
    if(!target)return;
    const tx=(target.x+ox)*scale,ty=(target.y+oy)*scale;
    if(tx>45 && tx<W-45 && ty>157 && ty<feedbackY(h))return;
    const label=target.action==='unlock'?'开放农田':actions[target.action];
    const cx=W-113,cy=h-81;
    const a=Math.atan2(target.y-farm.player.y,target.x-farm.player.x);
    sign(p, 'signCream', cx, cy, 190, 60);
    sprite(p, 'compassArrow', cx-55, cy, 44, 44, 1, a);
    p.text(label,cx+19,cy-1,24,'#6c3518',true,'center',111);
}

const sideMargin=158, verticalMargin=620, upgradeScale=1.32;

export function usesExtraArt({plot}: Field) {
    return plot.area !== 0;
}

export class FarmView {
    private owner?: Farm;
    private camera = { x: 0, y: 0 };
    private walkBlend = 0;
    private objects: Prop[] = [];
    private dust: (Spot & { at: number })[] = [];
    private step = 0;
    private positions=new WeakMap<Worker, Spot & { steps: number; moving: boolean }>();
    private motion = new FarmMotion();

    relocate(farm: Farm) {
        this.dust.length = 0;
        this.step = farm.steps;
        this.follow(farm, 0);
    }

    follow(farm: Farm, dt: number, extraReady=true) {
        const { player, visualClock: clock } = farm;
        if (this.owner !== farm) {
            this.owner = farm;
            this.dust.length = 0;
            this.step = 0;
            dt = 0;
        }
        const k = dt>0 ? 1-Math.exp(-16*dt) : 1;
        this.camera.x += (player.x-this.camera.x)*k;
        this.camera.y += (player.y-this.camera.y)*k;
        this.walkBlend = dt>0 ? clamp(this.walkBlend + dt/(farm.moving ? .30 : -.36), 0, 1) : 0;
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
        if (farm.moving && farm.steps-this.step>=27) {
            this.step = farm.steps;
            this.dust.push({x:player.x, y:player.y, at:clock});
        }
        while (this.dust.length && clock-this.dust[0].at>.32) this.dust.shift();
        return this.motion.follow(farm,dt,extraReady);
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

    private framing(farm: Farm, height: number, bleed: number, drawer?: UpgradeView) {
        const t=this.walkBlend;
        let scale=defaultFarmScale + .06*defaultFarmScale*t*t*(3-2*t);
        // Leave room for the next machine below the player on the northern lines.
        const focusY=clamp(stickY(height)-112-395*scale,height*.4,height*.52);
        const right=layout.width+sideMargin, bottom=layout.height+verticalMargin;
        let x=clamp(W/2-this.camera.x*scale,W-right*scale,sideMargin*scale);
        let y=clamp(focusY-this.camera.y*scale,height-bottom*scale,Math.max(180,verticalMargin*scale-bleed));
        if(drawer) {
            // Blend in screen space so the farmer stays above the sliding drawer.
            const room=height-drawer.size, center=(room+100)/2;
            const tx=clamp(W/2-farm.player.x*upgradeScale,W-right*upgradeScale,sideMargin*upgradeScale);
            const ty=clamp(center-(farm.player.y-farmerFoot)*upgradeScale,
                room-bottom*upgradeScale,verticalMargin*upgradeScale-bleed);
            x+=(tx-x)*drawer.progress;
            y+=(ty-y)*drawer.progress;
            scale+=(upgradeScale-scale)*drawer.progress;
            height=Math.min(height,drawer.top+56);
        }
        return {scale,ox:x/scale,oy:y/scale,height};
    }

    draw(p: Brush, game: Game, screenHeight: number, bleed: number, stick: Stick | undefined,
         row?: Viewport['menuRow'], extraReady=true, sceneReady=true, drawer?: UpgradeView) {
        const {scale,ox,oy,height}=this.framing(game.farm,tabTop(screenHeight-H,row),bleed,drawer);
        const world=farmBrush(p,{scale,ox,oy,height,bleed,previews:sceneReady?undefined:previews});
        this.drawWorld(world,game,W/scale,height/scale,ox,oy,bleed/scale,extraReady,!!drawer);
        const controls=farmBrush(p);
        if(drawer)return backpack(controls,game,row);
        fundingFlight(controls,game,ox,oy,scale,row);
        this.hud(controls,game,height,stick,row);
        direction(controls,game.farm,ox,oy,scale,height);
    }

    private drawWorld(p:Brush,game:Game,viewWidth:number,height:number,ox:number,oy:number,bleed:number,
                      extraReady:boolean,upgrading:boolean) {
        const {farm}=game;
        const {player, visualClock:t, fields, station} = farm;
        const objects = this.objects;
        objects.length=0;
        function visible(x:number,y:number,w:number) {
            return x+ox > -w*.65 && x+ox < viewWidth+w*.65 && y+oy > -bleed-w*.25 && y+oy < height+w*1.5;
        }
        function place(id:string,x:number,y:number,size:number) {
            if(visible(x,y,size))objects.push({id,x,y,size});
        }
        const showStation=(s:FarmStation)=>{
            if(!visible(s.x,s.y,220))return;
            const x=s.x+ox,y=s.y+oy;
            stationRing(p,game,s,x,y,station===s);
            // A new build retains its remaining cost. Installed mills only have a ring.
            if(s.action!=='mill'||!fields[s.area].line.mill){
                const below=s.action==='unlock'&&s.area>=4;
                objects.push({x:s.x,y:s.y,sign:s,depth:s.y+(below?125:0)});
            }
            const key=s.action;
            if(key==='mill') {
                const age=this.motion.lines[s.area].build[key];
                if(age<buildSeconds)glints(p,x,y+42,115,age/buildSeconds);
            }
        };
        valley(p,ox,oy,viewWidth,height,bleed,t,fields,visible,place);
        // Cull each field and its mill independently.
        fields.forEach((field,i)=>{
            const {plot,workers,open}=field;
            const fx=this.motion.lines[i];
            const {mill}=layout.fields[i];
            if(plot.left+ox+plot.width>=-190 && plot.left+ox<=viewWidth+190 &&
                plot.top+oy+plot.height>=-bleed-190 && plot.top+oy<=height+230){
                const showCrops=open && (extraReady || !usesExtraArt(field));
                plotGround(p,field,i,ox,oy,place,t,fx.opened,showCrops);
                if(showCrops) {
                    crops(p,farm,field,i,ox,oy,-bleed,height,viewWidth);
                    const age=fx.opened;
                    if(age<1)revealPlot(p,field,ox,oy,age);
                }
            }
            if((field.line.mill||field.canBuild())&&visible(mill.x,mill.y,700))
                machines(p,field,i,ox,oy,t,fx,fx.build,player);
            for(const w of workers) {
                const {x,y}=this.positions.get(w)??w;
                if(!visible(x,y,94))continue;
                // Keep the farmer's face visible where workers converge on a delivery point.
                const overlap=y>player.y && y-player.y<45 && Math.abs(x-player.x)<58;
                objects.push({x,y,area:i,job:w,depth:overlap?player.y:y});
            }
        });
        this.motion.dispatch.draw(p,ox,oy,farm,viewWidth,height,bleed);
        if(!upgrading){
            for(const field of fields){
                for(const s of field.stations)if(stationVisible(field,s.action))showStation(s);
            }
            if(stationVisible(fields[0],'office'))showStation(officeStation);
            if(visible(dock.x,dock.y,360)){
                const x=dock.x+ox,y=dock.y+oy,w=dock.radius*2.23;
                sprite(p,farm.atDock||farm.goods.some(Boolean)?'stationActive':ring,x,y,w,w*ringDepth);
                if(!farm.atDock)sprite(p,basket,x,y-3,85);
                progressRing(p,dock.radius,x,y,farm.loadProgress);
                sign(p,'signTeal',x,y+125,156,48);
                p.text(actions.dispatch,x,y+125,25,paper);
            }
        }
        for (const dot of this.dust) {
            const u=(t-dot.at)/.32;
            sprite(p,cloud,dot.x+ox+u*8*Math.sin(dot.x+dot.y),dot.y+oy-5-12*u,19+13*u,18+9*u,.92*(1-u));
        }
        let tip:[number,number]|undefined;
        if(farm.dwell && !upgrading) {
            const {station:s,elapsed,seconds}=farm.dwell;
            const ratio=Math.min(1,elapsed/seconds);
            const radius=farm.paid(s)?s.radius-19:s.radius;
            if(elapsed<seconds+.16)tip=progressRing(p,radius,s.x+ox,s.y+oy,ratio);
        }
        if(visible(player.x,player.y,farmerSize))objects.push({player:true,x:player.x,y:player.y});
        objects.sort((a,b)=>(a.depth??a.y)-(b.depth??b.y));
        for (const prop of objects) {
            const {x,y}=prop;
            const X=x+ox,Y=y+oy;
            if('sign' in prop){
                stationSign(p,farm,prop.sign,X,Y);
                continue;
            }
            if ('player' in prop) {
                farmer(p,farm,this.motion,X,Y,height,viewWidth);
                continue;
            }
            if('job' in prop) {
                const {job,area}=prop;
                const motion=this.positions.get(job);
                drawWorker(p,job,area,X,Y,farm.clock,motion?.steps??0,!!motion?.moving,
                    workerValues.bag[fields[area].training.bag]);
                continue;
            }
            const {id,size}=prop;
            const fade=y>player.y && y-player.y<size && Math.abs(player.x-x)<size*.55+34;
            anchored(p,id,X,Y,size,fade?.14:1);
        }
        if(tip)sprite(p,spark,tip[0],tip[1],25);
    }

    private hud(p:Brush,game:Game,h:number,stick:Stick|undefined,
                row?: Viewport['menuRow']) {
        backpack(p,game,row);
        const x=stick?.x??W/2,y=stick?.y??stickY(h);
        sprite(p,pad,x,y,186,186,stick ? .78 : .49);
        sprite(p,knob,x+(stick?.dx||0)*62,y+(stick?.dy||0)*62,89,89,stick ? .91 : .68);
    }
}
