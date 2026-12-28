import type { Factory } from './Factory';
import type { PackingFeedback } from './PackingFeedback';
import { ease, type WorkshopMotion } from './WorkshopMotion';
import { benchFrame, benchTurn, bounds, depthScale, flavour, floorOutline, stationPoint, seriesOf, sides } from './WorkshopLayout';
import type { Point } from './WorkshopLayout';

export type { Point } from './WorkshopLayout';
export type Station = { id:number; x:number; y:number; pending:boolean };
export type Expansion = { from:number; to:number; progress:number };
export const expansionSeconds=.85;
// The bottom two bays are outside the previous footprint until the new
// floor sweeps across their foundations.
export const ringBayReady=.45;
export type View = { stage:number; scale:number; dx:number; dy:number; top:number; bottom:number; expansion?:Expansion };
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

function stationPosition(stage:number,id:number,expansion?:Expansion,opening=false):Point {
    const target=stationPoint(stage,id);
    // Present the first build in the open aisle, clear of the front rail.
    if(opening && id===0)return [target[0]-130,target[1]-22];
    if (!expansion || expansion.to!==stage) return target;
    const slot=id>=2 && id<14 ? flavour(id) : -1;
    // Newly unlocked sites, in particular slot six, have no old coordinates.
    if (slot>=sides[expansion.from][seriesOf(id)]) return target;
    const [x,y]=stationPoint(expansion.from,id);
    const t=ease(expansion.progress);
    // Move the popper forward before crossing the first mixer's row.
    if(stage===3 && id===0)return [mix(x,target[0],t*t),mix(y,target[1],t*(2-t))];
    if(stage===3 && (id===6 || id===12 || id===5)) {
        // Take the two end machines around the outside of their row.
        // The popcorn side travels left first, the rice side moves forward.
        const early=1-(1-t)**3, late=t**3;
        const u=id===6 ? early : id===12 ? late : t*t;
        const v=id===6 ? late : id===12 ? early : t;
        const arc=t*(1-t);
        const dx=id===6 ? -210*arc : 0;
        const dy=id===12 ? 420*arc : id===5 ? 200*arc : 0;
        return [mix(x,target[0],u)+dx,mix(y,target[1],v)+dy];
    }
    return [mix(x,target[0],t),mix(y,target[1],t)];
}

export function stations(factory: Factory, pending?:number, expansion?:Expansion) {
    const {open,stage}=factory.state;
    const result:Station[]=[];
    for (let id=0;id<20;id++) {
        if (id===16 || id===17 || (id<18 && !open[id] && id!==pending)) continue;
        if (id>=2 && id<14 && flavour(id)>=sides[stage][seriesOf(id)]) continue;
        const [x,y]=stationPosition(stage,id,id===pending?undefined:expansion,id===pending);
        result.push({id,x,y,pending:id===pending});
    }
    return result.sort((a,b)=>a.y-b.y);
}

// Fit the action into the clear part of a rectangular bay at overview zoom.
// Its visible edges and its hit rectangle must move together.
export function buildAt(st:Pick<Station,'id'>, x:number, y:number, z:number) {
    const w=limit(138*z,70,145);
    const h=limit(56*z,34,55);
    // At the bend, the rice press sits just in front of its packer.
    const shift=st.id===11 ? 25*z : 0;
    return {x:x+shift-w/2,y:y+65*z-h/2,w,h};
}

export function controlsAt(v:View, station:Pick<Station,'x'|'y'|'id'>) {
    const [x,y]=screen(v,station.x,station.y);
    const z=v.scale;
    const size=z*depthScale(station.y);
    const w=limit(164*size,48,266);
    // The housing extends above the deck. At the inside bend, leave a
    // finger's movement allowance below the centre of the rice packer.
    let bodyTop=y-w*.68;
    const bodyBottom=y+w*.42;
    if(v.stage===2 && station.id===11) {
        const packer=stationPosition(v.stage,15,v.expansion);
        bodyTop=Math.max(bodyTop,screen(v,...packer)[1]+11);
    }
    const frame=benchFrame(benchTurn(v.stage,station.id));
    const [u,v0]=frame.point(0,49,52);
    const panelX=x+u*size,panelY=y+v0*size,slope=frame.slope;
    // Leave a two-pixel gutter next to the raw store's fixed-width sign.
    const signShift=v.stage===3 ? (station.id===8 ? Math.max(0,70-164*z) : 0) :
        station.id===1 ? -Math.max(0,70-164*z) : 0;
    return {x,y,w,bodyTop,bodyBottom,signShift,panelX,panelY,slope};
}

// Keep the two source warnings readable in overview, within the gap between
// neighbouring machines even at minimum zoom on the rectangular floor.
export const badgeWidth=(z:number)=>limit(108*z,limit(184*z,48,60),114);
export const badgeHeight=(z:number)=>limit(46*z,limit(80*z,22,26),48);
export const badgeTop=(y:number,z:number,stage=3)=>y-(stage===3?106:124)*z-badgeHeight(z);

// The raw-store plaque is on the lintel, leaving the service bay visible.
// The shipping counter stays below the packers and their enlarged hit areas.
export function storePlacement(view:View,stage:number,id:number) {
    const position=stationPosition(stage,id,view.expansion);
    const [x,y]=screen(view,...position);
    const z=view.scale, raw=id===18;
    const signW=limit(146*z,76,151), signH=limit(46*z,25,49);
    const height=(raw?208:192)*z*depthScale(position[1]);
    const top=y-height*(raw ? .63 : .55);
    const cy=top+height*(raw ? .41 : .92);
    return {x,cy,top,height,signW,signH};
}

const footprints=bounds.map((_,stage)=>{
    const outline=floorOutline(stage,96);
    const xs=outline.map(([x])=>x), ys=outline.map(([,y])=>y);
    const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
    // Fit the playable bays in portrait. Leave the bare left and right
    // corners of the diamond accessible by panning instead of shrinking
    // the machines to show every inch of floor.
    const bays=[0,14,18,19];
    for(const s of [0,1]) {
        for(let i=0;i<sides[stage][s];i++)bays.push(2+6*s+i);
    }
    const sites=bays.map(id=>stationPoint(stage,id)[0]);
    const left=Math.min(...sites),right=Math.max(...sites);
    const center=stage===3 ? (l+r)/2 : mix((left+right)/2,(l+r)/2,.22);
    const margin=stage===3 ? 98 : 150;
    const width=2*(Math.max(center-left,right-center)+margin);
    // Reserve the tall flues and brass gauge on the curved roof. Earlier
    // halls have a single gable directly above the back corner.
    const peak=stage===3 ? 0 : outline[0][0];
    const roof=t-(stage===3 ? 582 : 344);
    // Use one overview centre for an expansion and for the end of a pinch.
    const middle=(t+b)*.5-(stage===3?168:90);
    return {l,t,r,b,center,middle,width,peak,roof};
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
        // Open on the working line. Pinching out still reveals the whole floor.
        this.scale=this.fit*(stage===0?1.2:1.28);
        if(stage===0){
            this.x=(stationPoint(0,18)[0]+stationPoint(0,19)[0])/2;
            this.y-=50;
        }
        if(blueprint===undefined || (stage===2&&blueprint===7))return;
        // Pan only as far as needed to keep a pending build button on screen.
        const [x]=stationPosition(stage,blueprint,undefined,true);
        const half=(375-90)/this.scale;
        this.x=limit(this.x,x-half,x+half);
    }

    focus(bottom:number,stage:number,id:number,opening=false) {
        this.travel=undefined;
        this.configure(stage,bottom);
        const [x,y]=stationPosition(stage,id,undefined,opening);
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
        this.fit=Math.min(750/width,(bottom-94-154)/(b-t+460));
        if (this.stage!==stage) {
            this.travel=undefined;
            this.stage=stage;
            this.frameStage();
        } else if (this.travel) this.frameStage();
        this.previousBottom=bottom;
    }
    view(bottom:number,stage = Math.max(0,this.stage)):View {
        this.configure(stage,bottom);
        const {l,t,r,b,peak,roof,center,middle}=footprints[stage];
        // Keep the widest framing close to the working bays instead of exposing empty grass.
        const far=this.fit*.97;
        this.scale=limit(this.scale,far,1.6);
        if (!this.travel) {
            // After a close-up of a corner the hall could slip half offscreen.
            // Below the normal fit, gradually return the camera to the whole
            // floor. A normal pan and the pinch anchor above fit stay unchanged.
            const span=this.fit-far;
            const u=limit((this.scale-far)/span,0,1);
            const roam=u*u*(3-2*u);
            this.x=limit(this.x,mix(center,l,roam),mix(center,r,roam));
            // At high magnification allow the roof to come below the header.
            // Taper the extra travel off the sides, where only grass remains.
            const dx=Math.max(0,Math.abs(this.x-peak)-(stage===3?760:0));
            const crest=roof+dx*(stage===3?.92:1/Math.sqrt(3));
            const top=crest+((bottom-10)/2-94-78)/this.scale;
            this.y=limit(this.y,mix(middle,Math.min(t,top),roam),mix(middle,b,roam));
        }
        const view:View={stage,dx:375-this.x*this.scale,dy:(bottom+94-104)/2-this.y*this.scale,scale:this.scale,top:94,bottom};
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
