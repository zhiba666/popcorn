import { cashFlightSeconds, clamp, distance, dock, Farm, gateRadius, officeStation, researchStation, ringDepth, stationVisible } from './Farm';
import { workerValues } from './FarmGrowth';
import { layout } from './FarmMap';
import { valley, pondDepth, plotGround, revealPlot, valleyArt } from './FarmValley';
import { machineArt, machineIcon, packet, machines } from './FarmMachines';
import { truckArt } from './FarmTruck';
import { FarmMotion } from './FarmMotion';
import { glints, buildSeconds } from './FarmConstruction';
import { farmArt as terrainArt, pageOffsets, sceneSlots } from './FarmData';
import { defaultFarmScale, farmBrush, fieldArt } from './FarmFieldArt';
import { greeting, pickingPose, raccoonArt } from './FarmRaccoon';
import { crewArt, CrewMotion, drawWorker } from './FarmCrew';
import { cargoTop, drawCargo } from './FarmCargo';
import { cashIcon, meter } from '../Ui';
import { controlArt, sign } from './FarmControls';
import { panelArt } from './FarmPanel';
import { drawInstitute, instituteRoof, instituteSize, researchArt } from './FarmResearch';
import { millMarker } from './FarmUpgrades';
import type { Game } from '../Game';
import type { FarmStation, Field, Spot, Worker } from './Farm';
import { anchored, produce, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';
import { carryFruit, crops, drawTool, harvestEffects } from './FarmHarvest';
import { goldRight, tabTop } from '../ui/Navigation';
import { H, headerY, W, type Viewport } from '../Viewport';

export { defaultFarmScale };
export type Stick = Spot & { dx: number; dy: number };
type UpgradeView = {progress: number; top: number; size: number; millArea?: number; research?: boolean};
export const farmArt = { ...terrainArt, ...fieldArt, ...machineArt, ...valleyArt,
    ...raccoonArt, ...crewArt, ...controlArt, ...panelArt, ...truckArt, ...researchArt };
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
const basket = 'rgBasket', cloud = 'soilDust';
const maxLayers = 6;
const stickY = (bottom: number) => bottom - 136;
const feedbackY = (bottom: number) => stickY(bottom) - 143;

type Prop = Spot & { depth?: number } & (
    { id: string; size: number } | { player: true } | { job: Worker; area: number } | { sign: FarmStation }
);

function backpack(p: Brush, game: Game, motion: FarmMotion, row?: Viewport['menuRow']) {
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
    function draw(kind: number, x: number, y: number, size: number) {
        const processed = kind >= farm.bags.length, area = kind % farm.bags.length;
        const line = motion.lines[area];
        const age = processed ? line.packed : line.gathered;
        const t = Math.min(1, age / .3);
        const scale = 1 - .22 * (1 - t) ** 3 + .09 * Math.sin(t * Math.PI);
        const cy = y - Math.sin(t * Math.PI) * 2;
        if (processed) packet(p, area, x, cy, size * scale, -.12 * Math.sin(t * Math.PI * 2));
        else produce(p, area, x, cy, size * scale);
    }
    for (let i = 0; i < farm.bags.length; i++) {
        if (farm.bags[i]) contents.push(i);
        if (farm.goods[i]) contents.push(i+farm.bags.length);
    }
    const size = Math.min(long ? 35 : 45, h - 10, w * .28);
    const start = x + size + 15, bar = x + w - 19 - start;
    const bx = x + size / 2 + 10;
    if (contents.length === 1) draw(contents[0], bx, y - 2, size);
    else {
        const t = Math.min(1, motion.filled / .37);
        const up = Math.sin(t * Math.PI);
        sprite(p, full ? 'fullPack' : basket, bx, y - 2 - 3 * up, size * (1 + .11 * up), size * (1 + .19 * up));
    }
    p.text(total + '/' + capacity, start + bar / 2, y - 6, long ? 24 : 25,
        full ? '#ffdf69' : paper, true, 'center', bar + 4);
    meter(p, start, y + 9, bar, total / capacity, 6, full ? 'Gold' : 'Jade');

    if (full && motion.filled < .61) {
        for (const side of [-1, 1]) {
            const t = clamp((motion.filled - (side < 0 ? .15 : .03)) / .45, 0, 1);
            const d = 23 * Math.sin(t * Math.PI);
            if (d > 1) sprite(p, spark, bx + side * size * .43, y - 4 - t * 22, d, d, 1, side * t);
        }
    }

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

const actions={research:'研究院',office:'员工管理间',worker:'工人',unlock:'开放',mill:'加工机',loader:'装货员',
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
        }else if(a==='research')p.art('icons',0,x,y-3,70);
        else if(a==='unlock')produce(p,s.area,x,y,78);
        else if(!farm.fields[s.area].line.mill)machineIcon(p,s.area,a,x,y-4,88);
        else {
            const id=millMarker(game,s), phase=farm.visualClock*3.6+s.area*1.76;
            if(id==='upgradeArrow')upgradeArrow(p,x,y-4-3*Math.sin(phase),.88);
            else if(id==='millMaster'){
                sprite(p,id,x,y-2,62,62);
                const shine=Math.max(0,Math.cos(phase*.56))**16;
                if(shine>.03)sprite(p,spark,x+17,y-20,22*shine,22*shine,shine,phase*.6);
            }else sprite(p,id,x,y,57,54,.78);
        }
    }
    const paid=farm.paid(s),cost=paid && farm.cost(s);
    if(paid && cost)progressRing(p,s.radius,x,y,paid/cost,true);
}

function stationSign(p:Brush,farm:Farm,s:FarmStation,x:number,y:number) {
    const a=s.action,remaining=farm.price(s);
    const title=actions[a];
    const text=title.length*22;
    const price=remaining===undefined?0:remaining===0?54:38+String(remaining).length*13;
    const w=text+price+44;
    // Leave the farmer's hat clear. The signs have no touch target.
    const distance=Math.hypot(farm.player.x-s.x,(farm.player.y-s.y)/ringDepth);
    const near=clamp(1-(distance-s.radius)/64,0,1);
    const clearance=near*(Math.max(0,s.y-farm.player.y)+4*Math.ceil(maxLayers*farm.pack/farm.capacity));
    const below=a==='unlock'&&s.area>=4;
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
    if (ratio <= 0) return;
    const start = deposit ? Math.PI / 2 : 0;
    function point(t: number, r: number): [number, number] {
        const angle = start + 2 * Math.PI * t;
        return [x + r * Math.sin(angle), y - r * ringDepth * Math.cos(angle)];
    }
    const arc: [number, number][] = [];
    if (p.reveal) {
        const w = radius * 2.16;
        const draw = (inside: Brush) => sprite(inside, deposit ? 'fundMeter' : 'workMeter', x, y, w, w * ringDepth);
        if (ratio >= 1) draw(p);
        else {
            // Only the clipping wedge is geometric. Its outer edge runs
            // beyond the artwork, so the painted ring has no visible facets.
            arc.push([x, y]);
            for (let i = 0; i < ratio * 20; i++) arc.push(point(i / 20, radius * 1.2));
            arc.push(point(ratio, radius * 1.2));
            p.reveal(arc, 0, draw);
        }
    } else if (p.path) {
        for (let i = 0; i < ratio * 64; i++) arc.push(point(i / 64, radius));
        arc.push(point(ratio, radius));
        p.path(arc, '#144737', 13);
        p.path(arc, deposit ? '#ffe057' : '#69ffbe', 8);
    }
    return point(ratio, radius);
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
                height: number, width: number, upgrading: boolean, extraReady: boolean) {
    const { moving, steps, facing, visualClock: clock } = farm;
    const dx = Math.cos(farm.heading), dy = Math.sin(farm.heading);
    const diagonal = Math.abs(dx) > .38 && Math.abs(dy) > .22;
    const side = facing === 'left' || facing === 'right';
    const left = diagonal ? dx < 0 : facing === 'left';
    const held = extraReady && !upgrading ? motion.held : undefined;
    const picking = extraReady && !upgrading ? pickingPose(farm, held) : undefined;
    const back = !picking && (diagonal ? dy < 0 : facing === 'back');
    const frame = diagonal ? (back ? 62 : 58) : side ? 20 : back ? 24 : 16;
    const foot = moving ? Math.floor(steps / 18) % 4 : 0;
    const stride = moving ? Math.sin(steps * Math.PI / 36) : 0;
    const load = Math.min(1, motion.carried(farm) / farm.capacity);
    const layers = Math.ceil(load * maxLayers);
    const age = motion.catchAge(farm);
    const catchDip = age >= 0 && age < .24 ? Math.sin(age * Math.PI / .24) : 0;
    const swing = farm.toolTime ? Math.min(1, farm.toolTime * 8) * Math.cos(farm.swing) : 0;
    const pose = !picking && !upgrading && !moving && frame === 16 ? greeting(motion.idle) : undefined;
    const wave = pose !== undefined && pose >= 2 ? Math.sin((motion.idle - 5) * 14) : 0;
    const bounce = picking ? picking.lift : moving ? stride ** 2 * (3.9 - 1.75 * load) : Math.sin(clock * 3) * .8;
    const lean = picking ? (left ? -1 : 1) * picking.tilt :
        .1 * swing * Math.cos(farm.bladeAngle) + dx * load * .062 + stride * .029 + wave * .034;
    const depth = pondDepth(farm.player);
    const sink = 10 * depth;
    const bodyX = x + Math.sin(lean) * farmerFoot;
    const bodyY = picking ? y - Math.cos(lean) * farmerFoot - bounce :
        y + sink - farmerFoot - bounce + catchDip * 2 + Math.abs(swing) * 1.6;
    const handY = bodyY + 16;
    const inFront = Math.sin(farm.bladeAngle) >= -.12;
    const bagSize = 41 + catchDip * 2;
    const tilt = lean + stride * .055;
    const bagX = bodyX + (left ? 1 : -1) * (back ? 21 : side ? 32 : 30);
    const bagY = bodyY + 10 + load * 4 + catchDip * 3.5;
    const top = cargoTop(bagX, bagY, bagSize, layers, tilt);
    const drawBag = () => drawCargo(p, farm.packArea, farm.packProcessed, bagX, bagY, bagSize, layers, tilt);
    sprite(p, shadow, x, y, 88 - bounce, 27, 1 - depth * .76);
    const ox = x - farm.player.x, oy = y - farm.player.y;
    harvestEffects(p, farm, ox, oy, top, height, width, held);
    // An attached pod is part of the canopy, behind the farmer. Bring it
    // forward only when it comes loose and the paw reaches the branch.
    const attached = held && farm.fields[held.crop.area].plot.kind === 'cocoa' && held.crop.age < .085;
    if (attached) carryFruit(p, held, ox, oy, top);
    if (!inFront) drawTool(p, farm, bodyX, handY);
    if (!back) drawBag();
    const body = pose === undefined ? 'farm' + (frame + foot) : 'greet' + pose;
    if (picking) {
        const unit = farmerSize / 144;
        sprite(p, picking.id, bodyX, bodyY, 176 * unit, 160 * unit, 1, lean, left);
    } else if (depth) {
        // Quantise the waterline to four source crops. This keeps the Cocos frame cache bounded.
        const cut = Math.ceil(depth * 4) * 8, trim = farmerSize * cut / 192;
        p.image(body, bodyX, bodyY - trim/2, farmerSize, farmerSize - trim, 1, lean, left, undefined,
            [0, 0, 192, 192 - cut]);
        const span = 74 + 7 * Math.sin(clock * 5);
        p.image('pondRipple', x, y, span, 17, depth);
        if (moving) p.image('pondSplash', x + stride * 10, y - 4, 61, 13 + 21 * Math.abs(stride), depth * .92);
    } else sprite(p, body, bodyX, bodyY, farmerSize, farmerSize, 1, lean, left);
    if (pose === 3) {
        const k = Math.sin(Math.PI * ((motion.idle % 10) - 5.1) / .73);
        sprite(p, spark, bodyX + 37, bodyY - 12 - 12 * k, 13 + k * 9, 13 + k * 9, k, wave * .5);
    }
    if (held && !attached) carryFruit(p, held, ox, oy, top);
    if (back) drawBag();
    if (inFront) drawTool(p, farm, bodyX, handY);
    motion.handoffs(p, farm, ox, oy, top);
    if (age >= 0 && age < .16) sprite(p, spark, top.x + 12, top.y - 2, 17, 17, 1 - age / .16, age * 8);
}

// Deliver carried goods first, then point to the next mill or field gate.
function destination(farm:Farm) {
    const {fields,player}=farm;
    if(farm.goods.some(Boolean)||farm.waiting&&!farm.loader)return {...dock,area:-1,action:'dispatch' as const};
    let best:(Spot & {action:keyof typeof actions;area:number})|undefined, priority=Infinity;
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
        best={x:goal.x,y:goal.y,area:i,action};
        priority=weight+d;
    }
    return best;
}

function direction(p: Brush, farm: Farm, ox: number, oy: number, scale: number, h: number, stick?: Stick) {
    const target = destination(farm);
    if (!target) return;
    const tx = (target.x + ox) * scale, ty = (target.y + oy) * scale;
    const margin = Math.max(45 - tx, tx - W + 45, 157 - ty, ty - feedbackY(h));
    if (margin <= 0) return;
    const u = Math.min(1, margin / 54), alpha = u * u * (3 - 2 * u);
    const cy = h - 81 + (1 - alpha) * 13;
    // A thumb can start anywhere. Keep the whole instrument on one side
    // of that anchor for the gesture, regardless of the knob's direction.
    const left = stick && stick.x > W - 339 && stick.y > h - 251;
    const cx = left ? 159 : W - 125;
    const angle = Math.atan2(target.y - farm.player.y, target.x - farm.player.x);
    const x = cx - 99, radius = 48 * .19;
    sign(p, 'signCream', cx, cy, 213, 66, alpha);
    sprite(p, 'compassDial', x, cy, 78, 78, alpha);
    // Rotate about the painted brass pin, not the centre of the long tip.
    sprite(p, 'compassNeedle', x + radius * Math.cos(angle), cy + radius * Math.sin(angle),
        48, 16, alpha, angle);
    if (target.area < 0) sprite(p, basket, cx - 36, cy, 43, 43, alpha);
    else produce(p, target.area, cx - 36, cy, 44, alpha);
    const label = target.action === 'unlock' ? '开放农田' : actions[target.action];
    const color = alpha < 1 ? '#6c3518' + Math.round(alpha * 255).toString(16).padStart(2, '0') : '#6c3518';
    p.text(label, cx + 39, cy - 1, 24, color, true, 'center', 105);
}

const sideMargin=158, verticalMargin=620, upgradeScale=1.32;

export function usesExtraArt({plot}: Field) {
    return plot.area !== 0;
}

export class FarmView {
    private owner?: Farm;
    private camera = { x: 0, y: 0 };
    private walkBlend = 0;
    private look = { x: 0, y: 0 };
    private objects: Prop[] = [];
    private dust: (Spot & { at: number })[] = [];
    private step = 0;
    private positions=new CrewMotion();
    private motion = new FarmMotion();
    private showingExtra = false;
    get extraInUse() { return this.showingExtra || !!this.motion.held; }

    relocate(farm: Farm) {
        this.dust.length = 0;
        this.step = farm.steps;
        this.follow(farm, 0);
    }

    follow(farm: Farm, dt: number, extraReady=true, interactive=true) {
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
        // Smooth the actual walking direction, including sliding along a wall.
        const turn=dt>0 ? 1-Math.exp(-12*dt) : 1;
        this.look.x += (Math.cos(farm.heading)-this.look.x)*turn;
        this.look.y += (Math.sin(farm.heading)-this.look.y)*turn;
        this.positions.follow(farm,dt);
        if (farm.moving && farm.steps-this.step>=27) {
            this.step = farm.steps;
            this.dust.push({x:player.x, y:player.y, at:clock});
        }
        while (this.dust.length && clock-this.dust[0].at>.32) this.dust.shift();
        const event = this.motion.follow(farm,dt,extraReady);
        if (!interactive) this.motion.idle = 0;
        return event;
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
        const walk=t*t*(3-2*t);
        let scale=defaultFarmScale*(1-.06*walk);
        const cx=this.camera.x+92*walk*this.look.x,cy=this.camera.y+82*walk*this.look.y;
        // At a gate, keep the furthest crop row and the mill pad above the joystick.
        const fieldY=clamp(stickY(height)-104-458*defaultFarmScale,height*.4,height*.52);
        // On short screens show both the institute roof and the staff counter at spawn.
        // Ease back to field framing before reaching either row of plots.
        const homeY=160+(layout.spawn.y-layout.instituteBuilding.y+instituteRoof)*defaultFarmScale;
        const u=clamp(1-Math.abs(this.camera.y-layout.spawn.y)/(layout.spawn.y-layout.fields[0].gate.y),0,1);
        const focusY=fieldY+Math.max(0,homeY-fieldY)*u*u*(3-2*u);
        const right=layout.width+sideMargin, bottom=layout.height+verticalMargin;
        let x=clamp(W/2-cx*scale,W-right*scale,sideMargin*scale);
        let y=clamp(focusY-cy*scale,height-bottom*scale,Math.max(180,verticalMargin*scale-bleed));
        if(drawer) {
            // Blend in screen space so the farmer stays above the sliding drawer.
            const room = height - drawer.size;
            let center = (room + 100) / 2, zoom = upgradeScale;
            let targetX = farm.player.x, targetY = farm.player.y - farmerFoot;
            if (drawer.research) {
                // Keep the whole glasshouse clear of the backpack, even at the far edge of the ring.
                const b = layout.instituteBuilding, roof = b.y - instituteRoof;
                const bottom = Math.max(farm.player.y + 34, b.y + 84);
                zoom = Math.min(zoom, (room - 198) / (bottom - roof));
                targetX = (farm.player.x + b.x) / 2;
                targetY = (roof + bottom) / 2;
                center = (room + 132) / 2;
            } else if (drawer.millArea !== undefined) {
                // The inlet is above a northern mill and below a southern one.
                // Keep both the tray and farmer in the gap between the HUD and drawer.
                const { mill, intake, shelf } = layout.fields[drawer.millArea];
                const top = Math.min(farm.player.y - 100, intake.y - 35, mill.y - 142);
                const base = Math.max(farm.player.y + 10, intake.y + 35, mill.y + 140);
                const available = room - 100 - 18;
                zoom = Math.min(zoom, available / (base - top));
                const half = available / (2 * zoom);
                targetY = clamp(targetY, base - half, top + half);
                targetX = Math.max(targetX, shelf.x + 85 - (W / 2 - 12) / zoom);
                center = 100 + available / 2;
            }
            const tx = clamp(W / 2 - targetX * zoom, W - right * zoom, sideMargin * zoom);
            const ty = clamp(center - targetY * zoom, room - bottom * zoom, verticalMargin * zoom - bleed);
            x+=(tx-x)*drawer.progress;
            y+=(ty-y)*drawer.progress;
            scale+=(zoom-scale)*drawer.progress;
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
        if(drawer)return backpack(controls,game,this.motion,row);
        fundingFlight(controls,game,ox,oy,scale,row);
        this.hud(controls,game,height,stick,row);
        direction(controls,game.farm,ox,oy,scale,height,stick);
    }

    private drawWorld(p:Brush,game:Game,viewWidth:number,height:number,ox:number,oy:number,bleed:number,
                      extraReady:boolean,upgrading:boolean) {
        const {farm}=game;
        const {player, visualClock:t, fields, station} = farm;
        const objects = this.objects;
        objects.length=0;
        this.showingExtra=false;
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
            if(s.action==='unlock'||(s.action==='mill'&&!fields[s.area].line.mill)){
                const below=s.action==='unlock'&&s.area>=4;
                objects.push({x:s.x,y:s.y,sign:s,depth:s.y+(below?125:0)});
            }
            const key=s.action;
            if(key==='mill') {
                const age=this.motion.lines[s.area].build[key];
                if(age<buildSeconds)glints(p,x,y+42,115,age/buildSeconds);
            }
        };
        valley(p,ox,oy,viewWidth,height,bleed,t,fields,visible,place,player);
        place('researchInstitute',layout.instituteBuilding.x,layout.instituteBuilding.y,instituteSize);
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
                    if(usesExtraArt(field))this.showingExtra=true;
                    crops(p,farm,field,i,ox,oy,-bleed,height,viewWidth);
                    const age=fx.opened;
                    if(age<1)revealPlot(p,field,ox,oy,age);
                }
            }
            if((field.line.mill||field.canBuild())&&visible(mill.x,mill.y,700))
                machines(p,field,i,ox,oy,t,fx,fx.build,player,this.positions);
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
            showStation(researchStation);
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
            if (pondDepth(dot) > 0) {
                const span = 30 + 68 * u;
                sprite(p, 'pondRipple', dot.x + ox, dot.y + oy, span, span * .28, 1 - u);
                continue;
            }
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
                farmer(p,farm,this.motion,X,Y,height,viewWidth,upgrading,extraReady);
                continue;
            }
            if('job' in prop) {
                const {job,area}=prop;
                const motion=this.positions.get(job);
                drawWorker(p,job,area,X,Y,farm.clock,motion?.steps??0,!!motion?.moving,
                    workerValues.bag[fields[area].training.bag],motion,t);
                continue;
            }
            const {id,size}=prop;
            const fade=y>player.y && y-player.y<size && Math.abs(player.x-x)<size*.55+34;
            if(id==='researchInstitute')drawInstitute(p,game,X,Y,fade);
            else anchored(p,id,X,Y,size,fade?.14:1);
        }
        this.motion.birds.draw(p, ox, oy, t);
        if(tip)sprite(p,spark,tip[0],tip[1],25);
    }

    private hud(p:Brush,game:Game,h:number,stick:Stick|undefined,
                row?: Viewport['menuRow']) {
        backpack(p,game,this.motion,row);
        const x=stick?.x??W/2,y=stick?.y??stickY(h);
        const travel = stick ? Math.hypot(stick.dx, stick.dy) : 0;
        const size = stick ? 83 + 3 * travel : 89;
        sprite(p,pad,x,y,186,186,stick ? .86 : .52);
        sprite(p,knob,x+(stick?.dx||0)*62,y+(stick?.dy||0)*62,size,size,
            stick ? .95 : .70,(stick?.dx ?? 0)*.12);
    }
}
