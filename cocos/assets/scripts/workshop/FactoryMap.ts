import type { Factory } from './Factory';
import type { PackingFeedback } from './PackingFeedback';
import { halls } from './FactoryRenders';
import { ease, type WorkshopMotion } from './WorkshopMotion';
import { interpolate, stationPoint, type Point } from './WorkshopLayout';

export type { Point } from './WorkshopLayout';
export type Station = { id:number; x:number; y:number; pending:boolean };
export type Expansion = { from:number; to:number; progress:number };
export const expansionSeconds=.85;
export const bayReady=.45;
export type View = { stage:number; scale:number; dx:number; dy:number; top:number; bottom:number; expansion?:Expansion };
export type Scenery = {
    view: View; factory: Factory; stations: Station[]; time:number;
    beltTravel: number[];
    motion: WorkshopMotion;
    packing: PackingFeedback;
};
export const limit = (x:number,min:number,max:number) => Math.max(min,Math.min(max,x));
export function screen(view:View, x:number, y:number):Point {
    return [view.dx+x*view.scale,view.dy+y*view.scale];
}
export function during(expansion: Expansion | undefined, target: Point, old?: Point): Point {
    return expansion && old ? interpolate(old,target,ease(expansion.progress)) : target;
}

const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
function stationPosition(stage:number,id:number,expansion?:Expansion):Point {
    return during(expansion,stationPoint(stage,id),expansion && stationPoint(expansion.from,id));
}

export function stations(factory: Factory, pending?:number, expansion?:Expansion) {
    const {open,stage}=factory.state;
    const result:Station[]=[];
    for (let id=0;id<20;id++) {
        if (!stationPoint(stage,id) || (id<18 && !open[id] && id!==pending)) continue;
        if (expansion && !stationPoint(expansion.from,id) && expansion.progress<bayReady) continue;
        const [x,y]=stationPosition(stage,id,expansion);
        result.push({id,x,y,pending:id===pending});
    }
    return result.sort((a,b)=>a.y-b.y);
}

// All sites are foot anchors. Aim gestures at the centre of the housing,
// leaving room on its plinth for the progress badge or the build action.
export function controlsAt(v:View, station:Pick<Station,'x'|'y'|'id'>) {
    const z=v.scale, store=station.id>=18;
    const [x,foot]=screen(v,station.x,station.y);
    const y=foot-(store?48:84)*z;
    const w=limit((store?256:178)*z,46,290);
    const h=limit((store?235:232)*z,48,374);
    return {x,y,w,bodyTop:y-h/2,bodyBottom:y+h/2,panelX:x,panelY:foot+25*z};
}

export function buildAt(st:Pick<Station,'id'>, x:number, y:number, z:number) {
    const w=st.id===0 ? limit(194*z,98,192) : limit(146*z,68,145);
    const h=limit(60*z,34,58);
    return {x:x-w/2,y:y+119*z-h/2,w,h};
}

export const badgeWidth=(z:number)=>limit(112*z,limit(184*z,48,60),114);
export const badgeHeight=(z:number)=>limit(46*z,limit(80*z,22,26),48);
export const badgeTop=(y:number,z:number)=>y-166*z-badgeHeight(z);

export function storePlacement(view:View,stage:number,id:number) {
    const {expansion}=view;
    const [x,y]=screen(view,...stationPosition(stage,id,expansion));
    const z=view.scale*(expansion ? mix(halls[expansion.from].storeScale,halls[stage].storeScale,
        ease(expansion.progress)) : halls[stage].storeScale);
    const signW=limit(153*z,76,151), signH=limit(49*z,25,49);
    const height=284*z, top=y-190*z;
    return {x,cy:y+63*z,top,height,signW,signH};
}

const footprints=halls.map((hall,stage)=>{
    const positions=Object.values(hall.sites);
    const xs=positions.map(p=>p[0]), ys=positions.map(p=>p[1]);
    const left=Math.min(...xs),right=Math.max(...xs);
    const t=Math.min(...ys)-305, b=Math.max(...ys)+138;
    // Keep both store signs and the first packer inside the closer entry view.
    const l=stage ? Math.min(left-145,hall.lines[0].cartoner[0]-110) : left-246;
    const r=right+(stage ? 178 : 246);
    return {l:left,r:right,t,b,center:(l+r)/2,middle:(t+b)/2,width:r-l};
});

export class FactoryCamera {
    private stage=-1;
    private x=0;
    private y=0;
    private scale=1;
    private fit=1;
    private previousBottom=0;
    private travel?:{ x:number; y:number; scale:number; expansion:Expansion };
    get transitionFrom() { return this.travel?.expansion.from; }
    reset() { this.stage=-1; this.travel=undefined; }

    enter(bottom:number,stage:number,blueprint?:number) {
        this.reset();
        this.configure(stage,bottom);
        this.scale=this.fit*(stage===0?1.2:1.28);
        if (blueprint===undefined) return;
        const target=stationPoint(stage,blueprint);
        if (!target) return; // The eleventh flavour is built from the card.
        const half=(375-86)/this.scale;
        this.x=limit(this.x,target[0]-half,target[0]+half);
    }

    focus(bottom:number,stage:number,id:number) {
        const target=stationPoint(stage,id) ?? halls[stage].lines[id-16]?.at;
        if (!target) { this.reset(); return; }
        this.travel=undefined;
        this.configure(stage,bottom);
        this.x=target[0];
        this.y=target[1]-84;
        this.scale=Math.max(.9,this.fit);
    }

    expand(bottom:number,from:number,to:number) {
        if (to<=from || !halls[from] || !halls[to]) return;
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
        const {center:x,middle:y}=footprints[this.stage];
        const start=this.travel;
        const u=start?ease(start.expansion.progress):1;
        this.x=start?mix(start.x,x,u):x;
        this.y=start?mix(start.y,y,u):y;
        this.scale=start?mix(start.scale,this.fit,u):this.fit;
    }
    private configure(stage:number,bottom:number) {
        if (this.stage===stage && this.previousBottom===bottom) return;
        const {width,t,b}=footprints[stage];
        this.fit=Math.min(750/width,(bottom-94-154)/(b-t));
        if (this.stage!==stage) {
            this.travel=undefined;
            this.stage=stage;
            this.frameStage();
        } else if (this.travel) this.frameStage();
        this.previousBottom=bottom;
    }
    view(bottom:number,stage = Math.max(0,this.stage)):View {
        this.configure(stage,bottom);
        const {l,t,r,b,center,middle}=footprints[stage];
        const far=this.fit*.97;
        this.scale=limit(this.scale,far,1.6);
        if (!this.travel) {
            const roam=ease((this.scale-far)/(this.fit-far));
            // Keep the sides of the exterior on screen. At the widest pinch
            // the same overview is restored even after visiting a far corner.
            const [left,top,width,height]=halls[stage].exterior;
            const half=375/this.scale;
            this.x=limit(this.x,mix(center,Math.max(l,left+half),roam),mix(center,Math.min(r,left+width-half),roam));
            const roof=halls[stage].clock?.[1] ?? t;
            const minY=top-.8*height+((bottom-10)/2-94+2)/this.scale;
            const maxY=top+1.8*height-((bottom+10)/2+2)/this.scale;
            this.y=limit(this.y,mix(middle,Math.max(minY,Math.min(roof,t)),roam),mix(middle,Math.min(b,maxY),roam));
        }
        const view:View={stage,dx:375-this.x*this.scale,dy:(bottom-10)/2-this.y*this.scale,scale:this.scale,top:94,bottom};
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
