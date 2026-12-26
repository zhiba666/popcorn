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

const {width,height,dispatch}=layout;
const trees=['groveOak','grovePine','groveBirch','groveMixed'];
type Grove = {id:string;x:number;y:number;w:number;h:number;flip:boolean};
const forest:Grove[]=[];
function grove(kind:number,x:number,y:number,w:number,flip=false) {
    forest.push({id:trees[kind],x,y,w,h:w*332/496,flip});
}

// Leave openings between groups in the second row. The two clearings reveal
// different parts of the foothills and the stream behind the closer foliage.
for(const [x,y,w,kind] of [
    [280,-561,1000,1],[748,-448,772,0],[1990,-401,535,3],
    [3540,-495,824,1],[4075,-348,655,0],[5560,-482,858,3],
    [-32,-188,943,3],[530,-65,421,2],[1004,-157,685,0],[1535,-50,385,1],
    [1982,-193,741,2],[2482,-147,569,3],[2900,-52,364,0],
    [3365,-115,613,2],[3842,-219,824,3],[4331,-69,438,1],
    [4770,-114,601,0],[5326,-166,681,2],[5842,-213,802,1],
]) grove(kind,x,y,w);

for(const [x,y,w,kind] of [
    [-32,294,1017,0],[532,131,523,3],[992,187,696,2],
    [1511,113,476,0],[1992,293,913,3],[2503,197,572,1],
    [2866,109,487,2],[3326,188,618,0],[3828,121,524,1],
    [4388,241,855,3],[4966,124,513,2],[5410,182,621,0],[5869,253,941,1],
    [742,506,845,1],[1284,452,711,0],[2260,594,595,2],
    [3983,511,731,3],[4595,507,624,2],[5670,645,901,0],
]) grove(kind,x,height+y,w,true);

// The side margins expose only a narrow slice of canopy. Never put one over
// the westbound truck lane, even when a larger tree reaches across its centre.
for(const side of [-1,1]){
    for(let y=154,i=0;y<height;i++){
        const w=560+201*Math.sin(i*2.28+side);
        const inset=w*.36+36*Math.cos(i*1.43);
        if(side>0||Math.abs(y-dispatch.y)>w*.34+174)
            grove((i*3+(side>0?2:0))%4,side>0?width+inset:-inset,y,w,i%3===0);
        y+=w*.41;
    }
}
forest.sort((a,b)=>(a.y+a.h/2)-(b.y+b.h/2));

export function valleyEdge(p:Brush,ox:number,oy:number,w:number,h:number,bleed:number,overview:boolean) {
    // Match the aspect of the whole view, independent of camera position. The
    // inner edges feather into the live meadow exactly at the walkable map.
    const span=width+352, extra=(span*h/w-height)/2;
    const x=width/2+ox;
    if(oy>-bleed){
        const depth=Math.max(3190,extra-350)+bleed;
        p.image('valleyHills',x,oy-depth/2,span,depth);
    }
    if(oy+height<h){
        const depth=Math.max(3790,extra+500);
        p.image('valleyBrook',x,oy+height+depth/2,span,depth);
    }
    for(const g of forest){
        const u=g.x+ox,v=g.y+oy;
        if(u+g.w/2<=0||u-g.w/2>=w||v+g.h/2<=-bleed||v-g.h/2>=h)continue;
        p.image(g.id,u,v,g.w,g.h,overview?.92:1,0,g.flip);
    }
}
