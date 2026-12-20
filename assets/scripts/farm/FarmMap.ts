import { terrain } from './FarmData';

export type Spot = {x:number; y:number};
export const { land } = terrain;
export const depth = .89;
export const clamp = (v:number, min:number, max:number) => Math.max(min,Math.min(max,v));
export const distance = (a:Spot,b:Spot) => Math.hypot(a.x-b.x,(a.y-b.y)/depth);

function contains(points:number[][],x:number,y:number) {
    let inside=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++){
        const a=points[i], b=points[j];
        if((a[1]>y)!==(b[1]>y) && x<a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))inside=!inside;
    }
    return inside;
}

function inBox(box:number[],x:number,y:number) {
    return x>=box[0] && y>=box[1] && x<=box[0]+box[2] && y<=box[1]+box[3];
}

export function onBridge(x:number,y:number) {
    return contains(terrain.bridge.deckPolygon,x,y);
}

export function walkable(x:number,y:number) {
    if(!contains(land.walkableOutline,x,y))return false;
    for(const field of terrain.fields)if(inBox(field.building.footprint,x,y))return false;
    for(const water of terrain.navigation.water)if(contains(water,x,y))return onBridge(x,y);
    return true;
}

const roads = terrain.navigation.roads.map(({points,width})=>{
    const radius=width/2, xs=points.map(a=>a[0]), ys=points.map(a=>a[1]);
    return {
        left:Math.min(...xs)-radius, right:Math.max(...xs)+radius,
        top:Math.min(...ys)-radius, bottom:Math.max(...ys)+radius,
        r2:radius*radius, segments:points.slice(1).map(([x,y],i)=>{
            const [u,v]=points[i], dx=x-u,dy=y-v;
            return {u,v,dx,dy,length2:dx*dx+dy*dy};
        })
    };
});

export function onRoad(x:number,y:number) {
    for(const road of roads) {
        if(x<road.left || x>road.right || y<road.top || y>road.bottom)continue;
        for(const s of road.segments) {
            const a=x-s.u,b=y-s.v;
            const t=clamp((a*s.dx+b*s.dy)/s.length2,0,1);
            const dx=a-s.dx*t, dy=b-s.dy*t;
            if(dx*dx+dy*dy<=road.r2)return true;
        }
    }
    return false;
}
