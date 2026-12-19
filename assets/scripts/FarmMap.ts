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

// A single reverse search covers every position from which the player might
// approach a gate. The stick is always free, even while following the hint.
const cell=40, stride=Math.ceil(land.width/cell)+2, count=stride*(Math.ceil(land.height/cell)+2);
const index=(x:number,y:number)=>(Math.round(y/cell)+1)*stride+Math.round(x/cell)+1;
const column=(i:number)=>(i%stride-1)*cell;
const row=(i:number)=>(Math.floor(i/stride)-1)*cell;
const offsets=[1,-1,stride,-stride,stride+1,stride-1,1-stride,-1-stride];

export class FarmGuide {
    private goals=0;
    private opened=0;
    private costs=new Uint8Array(count);
    private best=new Uint16Array(count);
    private next=new Int32Array(count);
    private areas=new Int8Array(count);

    private passable(x:number,y:number) {
        for(const f of terrain.fields)if(!(this.opened & (1<<f.area)) && inBox(f.lockedBounds,x,y))return false;
        return walkable(x,y);
    }
    private search(goals:number,opened:number) {
        if(opened!==this.opened) {
            this.opened=opened;
            for(let i=0;i<count;i++){
                const x=column(i), y=row(i);
                this.costs[i]=this.passable(x,y)?(onRoad(x,y)?2:3):0;
            }
        }
        this.goals=goals;
        this.best.fill(65535);
        this.areas.fill(-1);
        const queue:number[][]=[[]];
        for(const f of terrain.fields)if(goals & (1<<f.area)) {
            const i=index(f.gate.x,f.gate.y);
            this.next[i]=i;
            this.best[i]=0;
            this.areas[i]=f.area;
            queue[0].push(i);
        }
        // Integer travel times make the roads 1.5x faster and allow a bucket queue.
        for(let time=0;time<queue.length;time++) {
            const bucket=queue[time];
            if(!bucket)continue;
            for(const i of bucket) {
                if(time!==this.best[i])continue;
                for(const d of offsets) {
                    const j=i+d;
                    if(!this.costs[j])continue;
                    const diagonal=Math.abs(d)!==1 && Math.abs(d)!==stride;
                    if(diagonal && (!this.costs[index(column(j),row(i))] || !this.costs[index(column(i),row(j))]))continue;
                    const cost=time+this.costs[j]*(diagonal?6:4);
                    if(cost>=this.best[j])continue;
                    this.best[j]=cost;
                    this.next[j]=i;
                    this.areas[j]=this.areas[i];
                    (queue[cost]??=[]).push(j);
                }
            }
        }
    }
    private clear(from:Spot,x:number,y:number) {
        const dx=x-from.x,dy=y-from.y;
        const n=Math.ceil(Math.hypot(dx,dy)/12);
        for(let i=1;i<=n;i++)if(!this.passable(from.x+dx*i/n,from.y+dy*i/n))return false;
        return true;
    }

    route(from:Spot,goals:number,opened:number) {
        if(!goals)return;
        if(goals!==this.goals || opened!==this.opened)this.search(goals,opened);
        let start=index(from.x,from.y);
        if(this.areas[start]<0) {
            const near=offsets.map(d=>start+d).filter(i=>this.areas[i]>=0);
            if(!near.length)return;
            start=near.reduce((a,b)=>this.best[a]<this.best[b]?a:b);
        }
        const area=this.areas[start],gate=terrain.fields[area].gate;
        if(distance(from,gate)<680 && this.clear(from,gate.x,gate.y))return {area,point:gate};
        let i=start;
        for(let n=0;n<14 && this.next[i]!==i;n++)i=this.next[i];
        // Stop before a bend if the shortcut would cross a house, fence or stream.
        let last=start;
        for(let j=start;j!==i;) {
            j=this.next[j];
            if(!this.clear(from,column(j),row(j)))break;
            last=j;
        }
        return {area,point:{x:column(last),y:row(last)}};
    }
}
