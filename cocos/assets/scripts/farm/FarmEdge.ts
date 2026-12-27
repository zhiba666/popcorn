import type { SkinAtlas } from '../Decor';
import { layout } from './FarmMap';
import type { Brush } from './FarmSprites';

export const edgeArt: SkinAtlas = {
    valleyHills: {page:'valley-edge',rect:[8,8,1008,624]},
    valleyBrook: {page:'valley-edge',rect:[8,640,1008,624]},
    groveOak:    {page:'valley-edge',rect:[8,1272,496,332]},
    grovePine:   {page:'valley-edge',rect:[520,1272,496,332]},
    groveBirch:  {page:'valley-edge',rect:[8,1612,496,332]},
    groveMixed:  {page:'valley-edge',rect:[520,1612,496,332]},
};

const {width,height,truck}=layout;
const trees=['groveOak','grovePine','groveBirch','groveMixed'];
type Grove = {id:string;x:number;y:number;w:number;h:number;flip:boolean};
const forest:Grove[]=[];
function grove(kind:number,x:number,y:number,w:number,flip=false) {
    forest.push({id:trees[kind],x,y,w,h:w*332/496,flip});
}

// Leave openings between groups in the second row. The two clearings reveal
// different parts of the foothills and the stream behind the closer foliage.
for(const [column,y,w,kind] of [
    [.08,-561,1000,1],[.26,-448,772,0],[.63,-401,535,3],[.96,-464,768,1],
    [-.01,-228,941,3],[.2,-126,517,2],[.38,-205,685,0],[.56,-120,425,1],
    [.74,-223,741,2],[.94,-147,569,3],
]) grove(kind,column*width,y,w);

for(const [column,y,w,kind] of [
    [-.01,294,1017,0],[.2,146,523,3],[.38,195,696,2],
    [.57,141,476,0],[.75,293,913,3],[.95,197,572,1],
    [.28,506,845,1],[.49,452,711,0],[.86,594,595,2],
]) grove(kind,column*width,height+y,w,true);

// The side margins expose only a narrow slice of canopy. Never put one over
// the westbound truck lane, even when a larger tree reaches across its centre.
for(const side of [-1,1]){
    for(let y=154,i=0;y<height;i++){
        const w=560+201*Math.sin(i*2.28+side);
        const inset=w*.36+36*Math.cos(i*1.43);
        if(side>0||Math.abs(y-truck.y)>w*.34+154)
            grove((i*3+(side>0?2:0))%4,side>0?width+inset:-inset,y,w,i%3===0);
        y+=w*.41;
    }
}
forest.sort((a,b)=>(a.y+a.h/2)-(b.y+b.h/2));

export function valleyEdge(p:Brush,ox:number,oy:number,w:number,h:number,bleed:number) {
    // Match the aspect of the whole view, independent of camera position. The
    // inner edges feather into the live meadow exactly at the walkable map.
    const span=width+352, extra=(span*h/w-height)/2;
    const x=width/2+ox;
    if(oy>-bleed){
        const depth=Math.max(span*624/1008,extra-350)+bleed;
        p.image('valleyHills',x,oy-depth/2,span,depth);
    }
    if(oy+height<h){
        const depth=Math.max(span*624/1008,extra+500);
        p.image('valleyBrook',x,oy+height+depth/2,span,depth);
    }
    for(const g of forest){
        const u=g.x+ox,v=g.y+oy;
        if(u+g.w/2<=0||u-g.w/2>=w||v+g.h/2<=-bleed||v-g.h/2>=h)continue;
        p.image(g.id,u,v,g.w,g.h,1,0,g.flip);
    }
}
