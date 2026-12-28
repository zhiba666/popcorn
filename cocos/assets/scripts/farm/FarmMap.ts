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
const aisleY=990;
const millColumns=[680,1170,1660,2150];
const northEdge=aisleY-550,southEdge=aisleY+550;
type Site = {
    source:number; offset?:number; width:number; height:number; cols:number; rows:number;
};
const sites:Site[]=[
    {source:0,width:320,height:300,cols:8,rows:6},
    {source:1,width:450,height:308,cols:3,rows:4},
    {source:2,width:256,height:186,cols:4,rows:6},
    {source:3,width:384,height:268,cols:6,rows:4},
    {source:0,width:320,height:300,cols:8,rows:6},
    {source:4,width:490,height:362,cols:4,rows:3,offset:40},
    {source:5,width:246,height:216,cols:4,rows:6},
    {source:6,width:540,height:378,cols:4,rows:3},
];
const dispatch={x:320,y:aisleY},truck={x:288,y:620};
export const fields=sites.map((site,area)=>{
    const asset=terrain.fields[site.source],{width,height,cols,rows}=site;
    const x=millColumns[area%4]+(site.offset??0);
    const top=area<4?northEdge-height:southEdge, y=top+height/2;
    const dx=width/cols,dy=height/rows;
    const plot={x,y,cols,rows,width,height,left:x-width/2,top,dx,dy,oddRowShiftX:dx*.22};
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
    width:2490, height:2010, spawn:{x:500,y:915},
    dispatch,truck,office:{x:380,y:1365},officeBuilding:{x:212,y:1320,w:190,h:126},
    institute:{x:382,y:437},instituteBuilding:{x:212,y:352,w:212,h:118},
    fields:fields.map(({plot},area)=>{
        const dir=area<4?1:-1,x=millColumns[area%4],y=aisleY-dir*270;
        const mill:Machine={x,y,w:220,h:220,area,kind:'mill'};
        const shelf:Shelf={x:x+216,y,w:132,h:110,area,kind:'shelf'};
        const gate={x,y:y-dir*200};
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

// Existing saves used a 2640 × 2240 map. Keep each row of machines and the
// dispatch lane aligned when bringing those positions onto the smaller map.
export function compactPosition(p:Spot,workerArea?:number):Spot {
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<40||p.x>2600||p.y<40||p.y>2200)
        throw Error('农庄位置异常');
    const dy=p.y-1120;
    const offset=Math.abs(dy);
    const y=aisleY+Math.sign(dy)*(offset<=120?offset*70/120:
        offset<=320?offset-50:offset<=640?270+(offset-320)*280/320:offset-90);
    const col=workerArea===undefined?Math.round((p.x-740)/510):workerArea%4;
    let x=p.x;
    if(col>=0&&col<4){
        const dx=x-(740+510*col);
        // The halves of the old split plots now meet in the middle.
        const shift=col===0&&offset>=640?clamp(dx,-60,60):0;
        x=millColumns[col]+dx-shift;
    }
    return {x:clamp(x,40,layout.width-40),y:clamp(y,40,layout.height-40)};
}

export function plantPosition(area:number,j:number):Spot {
    const p=fields[area].plot, row=Math.floor(j/p.cols);
    const col=j%p.cols;
    return {x:p.left+(col+.5)*p.dx+row%2*p.oddRowShiftX,
        y:p.top+(row+.5)*p.dy};
}

export function gridIndex(area:number,x:number,y:number){
    const p=fields[area].plot;
    const row=Math.round((y-p.top)/p.dy-.5)||0;
    return {row,col:Math.round((x-p.left-row%2*p.oddRowShiftX)/p.dx-.5)||0};
}

// Iterate candidate roots in row-major order for both workers and the player.
export function nearPlants(plot:typeof fields[number]['plot'],p:Spot,r:number,visit:(j:number)=>void) {
    const {left,top,width,height,dx,dy,oddRowShiftX,cols,rows}=plot;
    if(p.x<left-r||p.x>left+width+r||p.y<top-r||p.y>top+height+r)return;
    const first=Math.max(0,Math.ceil((p.y-top-r*depth)/dy-.5));
    const last=Math.min(rows-1,Math.floor((p.y-top+r*depth)/dy-.5));
    for(let row=first;row<=last;row++){
        const x=p.x-left-row%2*oddRowShiftX;
        const min=Math.max(0,Math.ceil((x-r)/dx-.5));
        const max=Math.min(cols-1,Math.floor((x+r)/dx-.5));
        for(let col=min;col<=max;col++)visit(row*cols+col);
    }
}

type Road = {width:number;points:Point[]};
const northRoad=layout.fields[0].gate.y,southRoad=layout.fields[4].gate.y;
const bypasses:Road[]=millColumns.map((x,i)=>{
    // Centre the lane beyond the reach of both the previous shelf and the next mill.
    const path=i?x-159:layout.spawn.x;
    return {width:80,points:[[path,northRoad],[path,southRoad]]};
});
export const roads:Road[]=[
    {width:205,points:[[0,truck.y],[truck.x,truck.y]]},
    {width:218,points:[[dispatch.x,aisleY],[layout.width-65,aisleY]]},
    {width:114,points:[[layout.spawn.x,northRoad],[layout.width-105,northRoad]]},
    {width:114,points:[[layout.spawn.x,southRoad],[layout.width-105,southRoad]]},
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
