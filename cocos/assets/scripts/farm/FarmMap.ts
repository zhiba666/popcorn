import { terrain } from './FarmData';
import type { Point } from '../Paint';

export type Spot = {x:number; y:number};
type Footprint = Spot & {w:number; h:number};
export type Machine = Footprint & {area:number; kind:'mill'};
export type Shelf = Footprint & {area:number; kind:'shelf'};
export const depth = .89;
export const clamp = (v:number, min:number, max:number) => Math.max(min,Math.min(max,v));
export const distance = (a:Spot,b:Spot) => Math.hypot(a.x-b.x,(a.y-b.y)/depth);

// Each field faces its own mill. The outer edge of the nut grove is offset
// slightly to keep a gap between its trees and the rice fence.
const aisleY=1120;
const millColumns=[740,1250,1760,2270];
const northEdge=aisleY-640,southEdge=aisleY+640;
type Site = {
    source:number; offset?:number; width:number; height:number; cols:number; rows:number;
};
const sites:Site[]=[
    {source:0,width:440,height:300,cols:8,rows:6},
    {source:1,width:450,height:308,cols:3,rows:4},
    {source:2,width:256,height:186,cols:4,rows:6},
    {source:3,width:384,height:268,cols:6,rows:4},
    {source:0,width:440,height:300,cols:8,rows:6},
    {source:4,width:490,height:362,cols:4,rows:3,offset:40},
    {source:5,width:246,height:216,cols:4,rows:6},
    {source:6,width:540,height:378,cols:4,rows:3},
];
const dispatch={x:320,y:aisleY},truck={x:288,y:736};
export const fields=sites.map((site,area)=>{
    const asset=terrain.fields[site.source],{width,height,cols,rows}=site;
    const x=millColumns[area%4]+(site.offset??0);
    const top=area<4?northEdge-height:southEdge, y=top+height/2;
    const gap=site.source===0?120:0, dx=(width-gap)/cols,dy=height/rows;
    const plot={x,y,cols,rows,gap,width,height,left:x-width/2,top,dx,dy,oddRowShiftX:dx*.22};
    return {...asset,area,plot,units:1,name:area===4?'水稻田':asset.name};
});

// Measure from the whole footprint, including its rounded interaction corners.
// The clear strip between neighbouring lines remains wide enough to pass by.
export function withinReach(p:Spot,box:Footprint) {
    const dx=Math.max(0,Math.abs(p.x-box.x)-box.w/2);
    const dy=Math.max(0,Math.abs(p.y-box.y)-box.h/2)/depth;
    return dx*dx+dy*dy<=46*46;
}

export const layout = {
    width:2640, height:2240, spawn:{x:560,y:995},
    dispatch,truck,office:{x:390,y:1530},officeBuilding:{x:212,y:1485,w:190,h:126},
    institute:{x:392,y:492},instituteBuilding:{x:212,y:407,w:212,h:118},
    fields:fields.map(({plot},area)=>{
        const dir=area<4?1:-1,x=millColumns[area%4],y=aisleY-dir*320;
        const mill:Machine={x,y,w:220,h:220,area,kind:'mill'};
        const shelf:Shelf={x:x+216,y,w:132,h:110,area,kind:'shelf'};
        const gate={x,y:y-dir*225};
        // Suggested stopping points for workers and offscreen wayfinding.
        const intake={x,y:y-dir*145},pickup={x:shelf.x,y:y+dir*88};
        const stations=[
            {action:'mill' as const,x,y:y+dir*200,radius:63},
            {action:'unlock' as const,...gate,radius:86},
        ];
        const edge={x:gate.x,y:area<4?plot.top+plot.height:plot.top};
        return {gate,edge,mill,shelf,intake,pickup,plot,stations};
    }),
};

export function plantPosition(area:number,j:number):Spot {
    const p=fields[area].plot, row=Math.floor(j/p.cols);
    const col=j%p.cols;
    return {x:p.left+(col+.5)*p.dx+row%2*p.oddRowShiftX+(col>=p.cols/2?p.gap:0),
        y:p.top+(row+.5)*p.dy};
}

export function gridIndex(area:number,x:number,y:number){
    const p=fields[area].plot;
    const row=Math.round((y-p.top)/p.dy-.5)||0;
    return {row,col:Math.round((x-p.left-row%2*p.oddRowShiftX-(x>=p.x?p.gap:0))/p.dx-.5)||0};
}

// Iterate candidate roots in row-major order for both workers and the player.
// Corn and rice have a north–south path separating the two half-rows.
export function nearPlants(plot:typeof fields[number]['plot'],p:Spot,r:number,visit:(j:number)=>void) {
    const {left,top,width,height,dx,dy,oddRowShiftX,cols,rows,gap}=plot;
    if(p.x<left-r||p.x>left+width+r||p.y<top-r||p.y>top+height+r)return;
    const first=Math.max(0,Math.ceil((p.y-top-r*depth)/dy-.5));
    const last=Math.min(rows-1,Math.floor((p.y-top+r*depth)/dy-.5));
    const sections=gap?2:1, n=cols/sections;
    for(let row=first;row<=last;row++)for(let part=0;part<sections;part++){
        const x=p.x-left-row%2*oddRowShiftX-part*gap;
        const min=Math.max(part*n,Math.ceil((x-r)/dx-.5));
        const max=Math.min((part+1)*n-1,Math.floor((x+r)/dx-.5));
        for(let col=min;col<=max;col++)visit(row*cols+col);
    }
}

type Road = {width:number;points:Point[]};
const northRoad=northEdge+105,southRoad=southEdge-105;
const bypasses:Road[]=millColumns.map((x,i)=>{
    const path=i?x-169:layout.spawn.x;
    return {width:80,points:[[path,northRoad],[path,southRoad]]};
});
export const roads:Road[]=[
    {width:205,points:[[0,truck.y],[truck.x,truck.y]]},
    {width:366,points:[[dispatch.x,aisleY],[2520,aisleY]]},
    {width:135,points:[[layout.spawn.x,northRoad],[2515,northRoad]]},
    {width:135,points:[[layout.spawn.x,southRoad],[2515,southRoad]]},
    {width:120,points:[[millColumns[0],fields[0].plot.top],[millColumns[0],northRoad]]},
    {width:120,points:[[millColumns[0],southRoad],[millColumns[0],southEdge+fields[4].plot.height]]},
    {width:153,points:[[dispatch.x,truck.y],[layout.office.x,layout.office.y]]},
    ...bypasses,
];

type Built = {line:{mill:boolean}};
function occupied(x:number,y:number,box:Footprint) {
    return Math.abs(x-box.x)<=box.w/2&&Math.abs(y-box.y)<=box.h/2;
}

export function insideInstitute(x:number,y:number) {
    return occupied(x,y,layout.instituteBuilding);
}

export function walkable(x:number,y:number,fields?:readonly Built[]) {
    if(!(x>=40 && x<=layout.width-40 && y>=40 && y<=layout.height-40))return false;
    if(occupied(x,y,layout.officeBuilding)||insideInstitute(x,y))return false;
    if(fields)for(let i=0;i<fields.length;i++){
        const {mill,shelf}=layout.fields[i];
        if(fields[i].line.mill&&(occupied(x,y,mill)||occupied(x,y,shelf)))return false;
    }
    return true;
}

const paths = roads.map(({points,width})=>{
    const radius=width/2, xs=points.map(a=>a[0]), ys=points.map(a=>a[1]);
    return {
        left:Math.min(...xs)-radius, right:Math.max(...xs)+radius,
        top:Math.min(...ys)-radius, bottom:Math.max(...ys)+radius,
        r2:radius*radius, segments:points.slice(1).map(([x,y],i)=>{
            const [u,v]=points[i], dx=x-u,dy=y-v;
            return {u,v,dx,dy,length2:dx*dx+dy*dy};
        }),
    };
});

export function onRoad(x:number,y:number) {
    for(const road of paths) {
        if(x<road.left || x>road.right || y<road.top || y>road.bottom)continue;
        for(const s of road.segments) {
            const t=clamp(((x-s.u)*s.dx+(y-s.v)*s.dy)/s.length2,0,1);
            const dx=x-s.u-s.dx*t, dy=y-s.v-s.dy*t;
            if(dx*dx+dy*dy<=road.r2)return true;
        }
    }
    return false;
}
