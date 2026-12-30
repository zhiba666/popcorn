import { spacing } from './Factory';
import type { Scenery } from './FactoryMap';
import { during } from './FactoryMap';
import { cargoPath, flavour, lineLayout, type Point } from './WorkshopLayout';
import { clamp01, ease } from './WorkshopMotion';

export type Tray = { id:number; at:Point; scale:number; tip:number };

// The last hall has a longer logical queue than the shortest rendered
// route. Use the same scale for every parcel on a shared section so a new
// release never pushes existing cargo back to an earlier junction.
function position(stage:number,id:number,port:number,distance:number,age?:number) {
    const path=cargoPath(stage,id);
    const k=stage===3 ? .5 : 1;
    const branch=path.length-port*k;
    const duration=Math.max(.30,branch/1180);
    const launch=age===undefined ? 0 : 1-ease(Math.max(age/duration,1-distance/port));
    const d=distance*k+branch*launch;
    return { at:path.at(d), tip:clamp01(1-d/84) };
}

// An incoming tray may briefly pass over another at a projected crossing.
// Keep both visible inside the width of the belt. A second pass handles a
// third tray at the merge without propagating movement through the queue.
function separate(items:Tray[]) {
    const gap=spacing/2;
    let moved=false;
    for (let i=0;i<items.length;i++) for (let j=i+1;j<items.length;j++) {
        const a=items[i],b=items[j],dx=a.at[0]-b.at[0],dy=a.at[1]-b.at[1];
        if (Math.abs(dx)>=spacing || Math.abs(dy)>=spacing) continue;
        const d=Math.hypot(dx,dy);
        const scale=Math.max(.5,d/spacing);
        a.scale=Math.min(a.scale,scale);
        b.scale=Math.min(b.scale,scale);
        if (d>=gap) continue;
        const shift=(Math.sqrt(gap*gap-dx*dx)-Math.abs(dy))*.5*(dy>0 ? 1 : -1);
        a.at[1]+=shift;
        b.at[1]-=shift;
        moved=true;
    }
    return moved;
}

export function trays(scene:Scenery,series:number) {
    const {view:{stage,expansion},factory,packing,time}=scene;
    const lane=factory.state.lanes[series], out:Tray[]=[];
    const {ports}=lineLayout(stage,series);
    for (const item of lane) {
        const {id,distance}=item, i=flavour(id);
        const age=packing.released(item,time,1.25);
        const now=position(stage,id,ports[i],distance,age);
        const previous=expansion && lineLayout(expansion.from,series).ports[i];
        const before=expansion && previous && previous>0 ?
            position(expansion.from,id,previous,distance*previous/ports[i],age).at : undefined;
        out.push({id,at:during(expansion,now.at,before),scale:1,tip:now.tip});
    }
    if (separate(out)) separate(out);
    return out;
}
