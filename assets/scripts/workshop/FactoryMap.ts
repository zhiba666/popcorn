import type { Factory } from './Factory';
import type { PackingFeedback } from './PackingFeedback';
import { ease, type WorkshopMotion } from './WorkshopMotion';
import { bounds, flavour, location, seriesOf, sides } from './WorkshopLayout';
import type { Point } from './WorkshopLayout';

export type { Point } from './WorkshopLayout';
export type Station = { id:number; x:number; y:number; pending:boolean; upperArc:boolean };
export type Expansion = { from:number; to:number; progress:number };
export const expansionSeconds=.85;
// The bottom two bays are outside the previous footprint until the new
// floor sweeps across their foundations.
export const ringBayReady=.45;
export type View = { scale:number; dx:number; dy:number; top:number; bottom:number; expansion?:Expansion };
export type Scenery = {
    view: View; factory: Factory; stations: Station[]; time:number;
    beltTravel: number[];
    motion: WorkshopMotion;
    packing: PackingFeedback;
};
export const limit = (x:number,min:number,max:number) => Math.max(min,Math.min(max,x));
export function screen(view:View, x:number, y:number):Point {
    return [view.dx+x*view.scale, view.dy+y*view.scale];
}

const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const detour=(p:number,start:number,peak:number,leave:number,end:number)=>
    ease((p-start)/(peak-start))*(1-ease((p-leave)/(end-leave)));

function stationPosition(stage:number,id:number,expansion?:Expansion):Point {
    const target=location(stage,id);
    if (!expansion || expansion.to!==stage) return target;
    const slot=id>=2 && id<14 ? flavour(id) : -1;
    // Newly unlocked sites, in particular slot six, have no old coordinates.
    if (slot>=sides[expansion.from][seriesOf(id)]) return target;
    const [x,y]=location(expansion.from,id);
    const t=ease(expansion.progress);
    if (stage===3 && slot===4) {
        // Move the far press down the outside before the lower row spreads.
        // A straight diagonal would cross the two stations below it.
        const arc=4*t*(1-t)*150;
        return [mix(x,target[0],t)+Math.sign(x)*arc,mix(y,target[1],t*(2-t))];
    }
    const u=stage===3 && slot===3 ? t*t : t;
    return [mix(x,target[0],u),mix(y,target[1],u)];
}

export function stations(factory: Factory, pending?:number, expansion?:Expansion) {
    const {open,stage}=factory.state;
    const result:Station[]=[];
    for (let id=0;id<20;id++) {
        if (id===16 || id===17 || (id<18 && !open[id] && id!==pending)) continue;
        if (id>=2 && id<14 && flavour(id)>=sides[stage][seriesOf(id)]) continue;
        const [x,y]=stationPosition(stage,id,id===pending?undefined:expansion);
        const upperArc=stage===3 && id>=2 && id<14 && location(stage,id)[1]<708;
        result.push({id,x,y,pending:id===pending,upperArc});
    }
    return result.sort((a,b)=>a.y-b.y);
}

const cogWidth=(z:number)=>limit(57*z,30,58);
const touchWidth=(cog:number)=>Math.max(46,cog+8);
const outwardOffset=(z:number,touch:number)=>Math.max(80*z,touch/2+3);

// Fit the action into the clear part of a rectangular bay at overview zoom.
// Its visible edges and its hit rectangle must move together.
export function buildAt(st:Pick<Station,'id'>, x:number, y:number, z:number) {
    const slot=flavour(st.id);
    let w=limit(138*z,78,145);
    const h=limit(56*z,34,55);
    const side=seriesOf(st.id)?1:-1;
    if (slot===0 || slot===1 || slot===4) {
        // The preceding station's gear faces this new site.
        const gap=(slot===0?225:230)*z;
        const touch=touchWidth(cogWidth(z));
        x+=side*Math.max(0,outwardOffset(z,touch)+touch/2+2+w/2-gap);
    } else if (slot===3) {
        // Between the 190-wide packing and outer machine bases.
        w=Math.min(w,230*z-4);
        x+=side*Math.max(0,w/2+2-95*z);
    }
    return {x:x-w/2,y:y+54*z-h/2,w,h};
}

export function controlsAt(v:View, station:Pick<Station,'x'|'y'|'id'|'upperArc'>) {
    const [x,y]=screen(v,station.x,station.y);
    const z=v.scale;
    const w=limit(164*z,48,266);
    const cog=cogWidth(z), touch=touchWidth(cog);
    const side=seriesOf(station.id) ? 1 : -1;
    const packer=station.id===14 || station.id===15;
    // Keep both inward-facing packer controls on their own side of the aisle.
    // Lower them at small scales so the centre of the body still boosts.
    const clearance=touch/2+3;
    const offset=packer ? -Math.min(80*z,Math.abs(station.x)*z-clearance) : outwardOffset(z,touch);
    // The next machine's badge sits below the upper arc. Mount the cog on its side.
    // The outer press passes two rows on its way down to the ring. Its sign
    // swings out past the first gear, then the lower gear lifts to let it pass.
    const p=v.expansion?.to===3 ? v.expansion.progress : 1;
    const slot=station.id>=2 && station.id<14 ? flavour(station.id) : -1;
    const signShift=slot===4 ? side*20*detour(p,.33,.48,.50,.625) : 0;
    const rise=station.upperArc ? 64*ease(p) : slot===3 ? 80*detour(p,.52,.65,.83,.95) : 0;
    const drop=packer ? Math.max(46*z,clearance) : (46-rise)*z;
    return {x,y,w,cog,touch,gx:x+side*offset,gy:y+drop,signShift};
}

export const badgeWidth=(z:number)=>limit(128*z,62,134);
export const badgeHeight=(z:number)=>limit(52*z,28,54);
export const badgeTop=(y:number,z:number)=>y-96*z-badgeHeight(z);

// At overview scale, the plaques and controls have a minimum readable size.
// Anchor the building, sign, hit area and deposit counter to the same sill.
export function storePlacement(view:View,stage:number,id:number) {
    const [x,y]=screen(view,...stationPosition(stage,id,view.expansion));
    const z=view.scale, raw=id===18;
    const signW=limit(156*z,88,164), signH=limit(48*z,28,50);
    const height=(raw?208:192)*z;
    let cy=y+(raw?88:98)*z;
    if(raw) {
        const [,baseY]=screen(view,...stationPosition(stage,0,view.expansion));
        cy=Math.min(cy,badgeTop(baseY,z)-signH/2-4);
    } else {
        const [px,py]=stationPosition(stage,14,view.expansion);
        const {gy,touch}=controlsAt(view,{x:px,y:py,id:14,upperArc:false});
        cy=Math.max(cy,gy+touch/2+2+height*.92);
    }
    const top=cy-height*.92;
    return {x,cy,top,height,signW,signH};
}

export class FactoryCamera {
    private stage=-1;
    private x=0;
    private y=0;
    private scale=1;
    private fit=1;
    private previousBottom=0;
    private travel?:{ x:number; y:number; scale:number; expansion:Expansion };
    get expansion() { return this.travel?.expansion; }
    enter() { this.stage=-1; this.travel=undefined; }

    focus(bottom:number,stage:number,id:number) {
        this.travel=undefined;
        this.configure(stage,bottom);
        const [x,y]=location(stage,id);
        this.x=x;
        this.y=y;
        this.scale=Math.max(.9,this.fit);
    }

    expand(bottom:number,from:number,to:number) {
        if (to<=from || !bounds[from] || !bounds[to]) return;
        this.view(bottom,from);
        const {x,y,scale}=this;
        this.configure(to,bottom);
        this.travel={x,y,scale,expansion:{from,to,progress:0}};
        this.frameStage();
    }
    advance(seconds:number) {
        if (!this.travel || !Number.isFinite(seconds) || seconds<=0) return;
        const {from,to,progress}=this.travel.expansion;
        const next=progress+seconds/expansionSeconds;
        if (next>=1-1e-8) this.travel=undefined;
        else this.travel.expansion={from,to,progress:next};
        this.frameStage();
    }
    private frameStage() {
        const [l,t,r,b]=bounds[this.stage];
        const x=(l+r)*.5,y=(t+b)*.5-28;
        const start=this.travel;
        const u=start?ease(start.expansion.progress):1;
        this.x=start?mix(start.x,x,u):x;
        this.y=start?mix(start.y,y,u):y;
        this.scale=start?mix(start.scale,this.fit,u):this.fit;
    }
    private configure(stage:number,bottom:number) {
        if (this.stage===stage && this.previousBottom===bottom) return;
        const [left,top,right,foot] = bounds[stage];
        this.fit=Math.min(728/(right-left+52),(bottom-94-176)/(foot-top+240));
        if (this.stage!==stage) {
            this.travel=undefined;
            this.stage=stage;
            this.frameStage();
        } else if (this.travel) this.frameStage();
        this.previousBottom=bottom;
    }
    view(bottom:number,stage = Math.max(0,this.stage)):View {
        this.configure(stage,bottom);
        const [l,t,r,b]=bounds[stage];
        this.scale=limit(this.scale,Math.max(this.fit*.83, (bottom-80)/4850),1.6);
        if (!this.travel) {
            this.x=limit(this.x,l,r);
            this.y=limit(this.y,t,b);
        }
        const view:View={dx:375-this.x*this.scale,dy:(bottom+94-104)/2-this.y*this.scale,scale:this.scale,top:94,bottom};
        if (this.travel) view.expansion=this.travel.expansion;
        return view;
    }
    pan(dx:number,dy:number,bottom:number) {
        this.travel=undefined;
        const v=this.view(bottom);
        this.x-=dx/v.scale;
        this.y-=dy/v.scale;
        this.view(bottom);
    }
    zoomAt(bottom:number,factor:number,from:Point,to=from) {
        if (!Number.isFinite(factor)||factor<=0) return;
        this.travel=undefined;
        const view=this.view(bottom);
        const wx=(from[0]-view.dx)/view.scale, wy=(from[1]-view.dy)/view.scale;
        this.scale*=factor;
        const [x,y]=screen(this.view(bottom),wx,wy);
        this.pan(to[0]-x,to[1]-y,bottom);
    }
}
