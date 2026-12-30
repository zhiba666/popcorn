import type { Drawing } from '../Decor';
import { trays } from './FactoryCargo';
import { during, screen, type Point, type Scenery, type View } from './FactoryMap';
import { halls } from './FactoryRenders';
import { cargoPath, flavour, interpolate, machineModel, seriesOf } from './WorkshopLayout';
import { clamp01, ease } from './WorkshopMotion';

type Actor = { key:string; at:Point; depth:number; size:number; alpha:number; flip:boolean };

class Layer {
    private readonly actors:Actor[]=[];
    constructor(readonly p:Drawing,readonly v:View) {}

    // world is the cropped frame's offset from its Blender pivot. Keep it
    // separate from the pixel rectangle so trimmed poses don't wobble.
    draw(key:string,at:Point,size=1,alpha=1,flip=false) {
        if (alpha<=0 || size<=0) return;
        const id='works/'+key, [dx,dy,w,h]=this.p.entry(id).world!;
        const [left,top]=screen(this.v,at[0]+(flip ? -dx-w : dx)*size,at[1]+dy*size);
        const width=w*this.v.scale*size, height=h*this.v.scale*size;
        if (left>=750 || top>=this.v.bottom || left+width<=0 || top+height<=this.v.top) return;
        this.p.image(id,left+width/2,top+height/2,width,height,alpha,0,flip);
    }
    actor(key:string,at:Point,depth=at[1],size=1,alpha=1,flip=false) {
        this.actors.push({key,at,depth,size,alpha,flip});
    }
    flush() {
        this.actors.sort((a,b)=>a.depth-b.depth);
        for (const a of this.actors) this.draw(a.key,a.at,a.size,a.alpha,a.flip);
    }
    ground(stage:number,alpha=1) {
        if (alpha<=0) return;
        const id='works/ground'+stage, {v,p}=this;
        const [x,y,w,h]=p.entry(id).world!;
        const [cx,top]=screen(v,x+w/2,y);
        const width=w*v.scale, height=h*v.scale, bottom=top+height;
        // The two grass extensions match the feathered edges of the floor.
        // A small overlap hides fractional-pixel seams at non-integer zoom.
        const extra=height*.8;
        if (top>v.top) p.image('works/lawn',cx,top-extra/2+1,width,extra+2,alpha);
        if (bottom<v.bottom) p.image('works/lawn',cx,bottom+extra/2-1,width,extra+2,alpha);
        p.image(id,cx,top+height/2,width,height,alpha);
    }
}

function frame(key:string,index:number) { return key+'_'+index; }
const stageBlend=(v:View)=>v.expansion ? ease(v.expansion.progress) : 1;

function tracks(p:Layer,scene:Scenery,stage:number,alpha:number) {
    if (alpha<=0) return;
    const hall=halls[stage], {open,units}=scene.factory.state;
    if (hall.clock) p.draw(frame('clock',Math.floor(scene.time/2)%12),hall.clock,1,alpha);
    for (const key in hall.chutes) {
        const id=Number(key);
        if (!open[id]) continue;
        const chute=hall.chutes[id], job=units[id].job;
        const active=job && job.progress<1;
        const slot=active ? Math.floor(scene.motion.turns[id]*12)%3 : 0;
        p.draw(frame(chute.sprite,slot),chute.at,1,alpha);
    }
    for (let s=0;s<hall.lines.length;s++) {
        if (!open[16+s]) continue;
        const line=hall.lines[s];
        const slot=Math.floor(scene.beltTravel[s]/10)%3;
        p.draw(frame(line.sprite,slot),line.at,1,alpha);
    }
}

function bin(p:Layer,scene:Scenery,stage:number,alpha:number) {
    const hall=halls[stage], {open,units,supplies}=scene.factory.state;
    if (!open[0] || alpha<=0) return;
    const full=supplies[8]+(stage ? supplies[9] : 0);
    const moving=units[0].job || (stage && units[1].job);
    const slot=moving ? Math.floor(scene.time*3)%6 : Math.min(5,Math.ceil(full/10));
    p.actor(frame(stage?'bin1':'bin0',slot),hall.silo,hall.silo[1],1,alpha);
}

// Base products use the two short feeders into the common hopper. The
// progress belongs to the actual base job, including the effect of a tap.
function feeder(p:Layer,scene:Scenery,id:number) {
    const {view:{stage,expansion},factory}=scene;
    const job=factory.state.units[id].job;
    if (!job || job.progress<.36) return;
    const chute=halls[stage].chutes[id], old=expansion && halls[expansion.from].chutes[id];
    const t=clamp01((job.progress-.36)/.64);
    const at=interpolate(during(expansion,chute.at,old?.at),during(expansion,chute.receiver,old?.receiver),t);
    p.actor('food'+id,at,at[1]+56,1,Math.min(1,t*9,(1-t)*12));
}

function machines(p:Layer,scene:Scenery) {
    const {view:{stage,expansion},stations,factory,motion,packing,time}=scene;
    const {units}=factory.state;
    for (const {id,x,y,pending} of stations) {
        if (id>=18) {
            const scale=halls[stage].storeScale;
            const size=expansion ? scale+(halls[expansion.from].storeScale-scale)*(1-stageBlend(scene.view)) : scale;
            const door=packing.door(id,time);
            p.actor(id===18?'granary':frame('shipping',Math.round(7*door)),[x,y],y,size);
            continue;
        }
        if (pending) {
            p.actor(machineModel(id),[x,y],y,1,.54);
            continue;
        }
        const {job}=units[id], active=job && job.progress<1;
        const pose=motion.pose(id), tap=motion.impulse(id);
        const bounce=Math.sin(tap*Math.PI);
        const key=active ? frame('run'+id,Math.floor(motion.turns[id]*12)) : machineModel(id);
        p.actor(key,[x,y-(pose?.lift ?? 0)-bounce*5],y,(pose?.scale ?? 1)*(1+.045*bounce));
        if (id<2) feeder(p,scene,id);
        else if (id<14 && job && !active) {
            // A waiting mixer still owns its finished tray. Only release()
            // transfers it to the corresponding saved queue.
            const old=expansion && cargoPath(expansion.from,id);
            const at=during(expansion,cargoPath(stage,id).points[0],old?.points[0]);
            tray(p,seriesOf(id),id,at,1,0);
        }
    }
}

function tray(p:Layer,series:number,id:number,at:Point,size:number,tip:number,armDepth=0) {
    const depth=tip>0 ? armDepth+1 : at[1]+70;
    p.actor(frame('tray'+series,Math.round(tip*8)),at,depth,size);
    p.actor('food'+id,[at[0],at[1]-5*size],depth+.1,size);
}

// The case mechanism and tip arm are separate from the packer housing.
// Only an actual deposit closes the carton and sends it to the cart.
function packingLine(p:Layer,scene:Scenery,s:number) {
    const {view:{stage,expansion},factory,packing,time,motion}=scene;
    const line=halls[stage].lines[s], old=expansion && halls[expansion.from].lines[s];
    const id=14+s, job=factory.state.units[id].job;
    const tipper=during(expansion,line.tipper,old?.tipper);
    const cartoner=during(expansion,line.cartoner,old?.cartoner);
    const pose=motion.pose(id), size=pose?.scale ?? 1;
    const goods=trays(scene,s);
    const turning=goods[0]?.tip ?? 0;
    const phase=job ? clamp01(job.progress/.32) : 1;
    const arm=phase<1 ? 3+Math.floor(phase*7) : Math.round(turning*3);
    // At the incline the tray passes over the packer, even though its
    // projected centre has a lower Y value than the machine's feet.
    const depth=during(expansion,halls[stage].sites[id],expansion && halls[expansion.from].sites[id])[1]+1;
    p.actor(frame('tip'+s,arm),tipper,depth,size);
    for (const item of goods) tray(p,s,item.id,item.at,item.scale,item.tip,depth);
    if (job && phase<1) {
        const path=cargoPath(stage,job.id), prior=expansion && cargoPath(expansion.from,job.id);
        const start=during(expansion,path.at(0),prior?.at(0));
        const inlet=during(expansion,line.inlet,old?.inlet);
        const at=interpolate(start,inlet,ease(phase));
        p.actor(frame('tray'+s,8+Math.floor(phase*4)),start,depth+1,1,1-ease((phase-.56)/.44));
        p.actor('food'+job.id,at,depth+2,1-phase*.4,1-ease((phase-.65)/.35));
    }
    const seal=packing.packed(id,time), transfer=packing.handoff(id,time);
    let slot=job ? 1+Math.floor(job.progress*13) : 0;
    if (seal!==undefined) slot=seal<.11 ? 14 : 15;
    else if (!job && packing.waiting(id,time)) slot=15;
    if (transfer!==undefined) slot=0;
    p.actor(frame('case'+s,slot),cartoner,cartoner[1]+10,size);
    if (transfer!==undefined) {
        const t=transfer/.20;
        const cart=during(expansion,line.delivery[0],old?.delivery[0]);
        const at=interpolate([cartoner[0],cartoner[1]-51],[cart[0],cart[1]-50],ease(t));
        at[1]-=Math.sin(Math.PI*t)*20;
        p.actor('carton'+s,at,cartoner[1]+11,1,1-ease((t-.72)/.28));
    }
}

function walk(track:Point[],start:number,phase:number):Point {
    const step=Math.floor(phase);
    return interpolate(track[start+step],track[start+(step+1)%24],phase-step);
}

// Each recorded supply route has two trips of 24 poses. Extend the
// straight aisle for a third site. On the opposite bank, turn the other
// line's path around the silo and approach from the free side of the row.
function supplyAt(stage:number,id:number,start:number,phase:number,front:boolean):Point {
    const hall=halls[stage], s=seriesOf(id);
    const track=hall.lines[front ? 1-s : s].supply;
    const [x,y]=walk(track,start,phase);
    const target=hall.sites[id];
    const reach=ease(Math.min((phase-6)/5,(21-phase)/7));
    if (!front) {
        const reference=hall.sites[2+6*s+start/24];
        return [x+(target[0]-reference[0])*reach,y+(target[1]-reference[1])*reach];
    }
    const homeX=hall.silo[0]-(s ? 0 : 140), homeY=hall.silo[1]+(s ? 121 : 71);
    const [sx,sy]=track[start], [tx,ty]=track[start+12];
    return [homeX+sx-x+(target[0]-99-homeX+tx-sx)*reach,
        homeY+sy-y+(target[1]+57-homeY+ty-sy)*reach];
}

function crew(p:Layer,scene:Scenery,s:number) {
    const {motion,packing,time,view:{stage,expansion}}=scene;
    const line=halls[stage].lines[s];
    const old=expansion && halls[expansion.from].lines[s];
    const suffix=stage ? String(s) : 'Start';
    const worker=motion.supply[s];
    if (worker) {
        const {id,phase}=worker, slot=flavour(id);
        const front=slot===2 || slot===3 || slot===5, start=slot===0 || slot===3 ? 0 : 24;
        const before=expansion && halls[expansion.from].sites[id] ?
            supplyAt(expansion.from,id,start,phase,front) : undefined;
        const at=during(expansion,supplyAt(stage,id,start,phase,front),before);
        const i=Math.round(phase)%24;
        const turn=front && (i<8 || i>18);
        const pose=turn ? (i<2 ? 21 : i<8 ? 9+i%2 : 15+i%2) : i;
        p.actor(frame(turn?'supply1':'supply'+suffix,start+pose),at,at[1],1,
            Math.min(1,phase,24-phase),turn && i>=2);
    }
    const trip=packing.trip(14+s,time);
    if (trip===undefined) return;
    const phase=trip*24;
    const at=during(expansion,walk(line.delivery,0,phase),old && walk(old.delivery,0,phase));
    p.actor(frame('delivery'+suffix,Math.round(phase)%24),at,at[1],1,Math.min(1,phase,24-phase));
}

export function drawWorkshop(paint:Drawing,scene:Scenery) {
    const {view,time,motion,factory}=scene;
    const p=new Layer(paint,view), {stage,expansion}=view;
    const t=stageBlend(view);
    if (expansion) p.ground(expansion.from);
    p.ground(stage,t);
    if (expansion) {
        tracks(p,scene,expansion.from,1-t);
        if (expansion.from===0) bin(p,scene,expansion.from,1-t);
    }
    tracks(p,scene,stage,t);
    // The dual hopper stays fixed throughout the later extensions.
    bin(p,scene,stage,expansion?.from===0 ? t : 1);
    machines(p,scene);
    for (let s=0;s<halls[stage].lines.length;s++) if (factory.state.open[16+s]) {
        packingLine(p,scene,s);
        crew(p,scene,s);
    }
    p.flush();
    if (expansion) p.draw('front'+expansion.from,halls[expansion.from].front,1,1-t);
    p.draw('front'+stage,halls[stage].front,1,t);
    for (const st of scene.stations) {
        const shine=motion.pose(st.id)?.shine ?? 0;
        if (shine<.01) continue;
        const [x,y]=screen(view,st.x,st.y);
        const z=view.scale, size=76*shine*z;
        paint.image('uiSpark',x+82*z,y-172*z,size,size,shine,time);
        paint.image('uiSpark',x-90*z,y-35*z,size*.7,size*.7,shine,-time);
    }
    paint.image('works/vignette',375,(view.bottom+view.top)/2,750,view.bottom-view.top);
}
