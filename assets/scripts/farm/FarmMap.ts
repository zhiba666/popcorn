import { terrain } from './FarmData';
import type { Point } from '../Paint';

export type Spot = {x:number; y:number};
export type Machine = Spot & {w:number; h:number; area:number; kind:'mill'|'packer'};
export const depth = .89;
export const clamp = (v:number, min:number, max:number) => Math.max(min,Math.min(max,v));
export const distance = (a:Spot,b:Spot) => Math.hypot(a.x-b.x,(a.y-b.y)/depth);

// The eight production lines use the same left-to-right or mirrored footprint.
// Coordinates are in world units. Only planted rows contribute to the harvest.
type Site = {
    source:number; center:Point; grid:[number,number]; mill:Point; dir:1|-1;
    gate:Point; worker:Point; controlsY:number; units:number;
};
const sites:Site[]=[
    {source:0,center:[2080,2100],grid:[24,22],mill:[2060,2940],dir:1,
        gate:[2790,2100],worker:[1790,3480],controlsY:3480,units:4},
    {source:1,center:[1230,710],grid:[4,12],mill:[2000,710],dir:1,
        gate:[1690,710],worker:[1760,370],controlsY:370,units:3},
    {source:2,center:[4610,710],grid:[10,28],mill:[3840,710],dir:-1,
        gate:[4150,710],worker:[4080,370],controlsY:370,units:2},
    {source:3,center:[650,2100],grid:[10,15],mill:[920,2940],dir:-1,
        gate:[1140,2100],worker:[492,2670],controlsY:3480,units:2},
    {source:0,center:[3760,2100],grid:[24,22],mill:[3780,2940],dir:-1,
        gate:[3050,2100],worker:[4050,3480],controlsY:3480,units:4},
    {source:4,center:[5190,2100],grid:[4,10],mill:[4920,2940],dir:1,
        gate:[4700,2100],worker:[5348,2670],controlsY:3480,units:3},
    {source:5,center:[1230,4620],grid:[12,22],mill:[2000,4620],dir:1,
        gate:[1690,4620],worker:[1760,5060],controlsY:4260,units:2},
    {source:6,center:[4610,4620],grid:[5,7],mill:[3840,4620],dir:-1,
        gate:[4150,4620],worker:[4080,5060],controlsY:4260,units:3},
];
const point=([x,y]:Point):Spot=>({x,y});
const dispatch={x:1280,y:3800};
export const fields=sites.map((site,area)=>{
    const asset=terrain.fields[site.source], [cols,rows]=site.grid;
    const [x,y]=site.center, {dx,dy}=asset.plot;
    const gap=area===0||area===4?154:0;
    const width=cols*dx,height=rows*dy+gap;
    const plot={...asset.plot,x,y,cols,rows,gap,width,height,left:x-width/2,top:y-height/2};
    return {...asset,area,plot,units:site.units,name:area===4?'水稻田':asset.name};
});

export const layout = {
    width:5840, height:5280, spawn:{x:2920,y:2480},
    playerStation:{x:4440,y:4020}, dispatch,
    fields:sites.map((site,area)=>{
        const {plot}=fields[area], gate=point(site.gate), [x,y]=site.mill;
        const mill:Machine={x,y,w:260,h:280,area,kind:'mill'};
        const packer:Machine={x:x+site.dir*460,y,w:240,h:260,area,kind:'packer'};
        const intake=gate.y===y?{x:x-site.dir*155,y}:{x,y:y-167};
        const stations=[
            {action:'worker' as const,...point(site.worker),radius:72},
            {action:'mill' as const,x,y:site.controlsY,radius:72},
            {action:'belt' as const,x:x+site.dir*230,y:site.controlsY,radius:72},
            {action:'packer' as const,x:packer.x,y:site.controlsY,radius:72},
            {action:'unlock' as const,...gate,radius:86},
        ];
        const edge={x:clamp(gate.x,plot.left,plot.left+plot.width),y:gate.y};
        // The truck is visual feedback only. Send its boxes along the paths.
        const upper=y<1000, lower=y>4000;
        const lane=upper?970:lower?4880:3250;
        const transfer=[{x:packer.x,y},{x:packer.x,y:lane}];
        if(upper||lower)transfer.push({x:2920,y:lane},{x:2920,y:3800});
        else transfer.push({x:1280,y:lane});
        transfer.push(dispatch);
        return {gate,edge,mill,packer,intake,plot,stations,transfer};
    }),
};

export function plantPosition(area:number,j:number):Spot {
    const p=fields[area].plot, row=Math.floor(j/p.cols);
    return {x:p.left+(j%p.cols+.5)*p.dx+row%2*p.oddRowShiftX,
        y:p.top+(row+.5)*p.dy+(row>=p.rows/2?p.gap:0)};
}

export function gridIndex(area:number,x:number,y:number){
    const p=fields[area].plot;
    const row=Math.round((y-p.top-(y>=p.y?p.gap:0))/p.dy-.5)||0;
    return {row,col:Math.round((x-p.left-row%2*p.oddRowShiftX)/p.dx-.5)||0};
}

type Road = {width:number;points:Point[]};
export const roads:Road[]=[
    {width:250,points:[[0,3800],[1280,3800]]},
    {width:215,points:[[1280,3800],[4150,3800]]},
    {width:230,points:[[2920,500],[2920,4880]]},
    {width:215,points:[[1710,970],[4130,970]]},
    {width:235,points:[[1240,1320],[4600,1320]]},
    {width:235,points:[[420,3250],[5420,3250]]},
    {width:214,points:[[1710,4880],[4130,4880]]},
    {width:184,points:[[1240,1320],[1240,3800]]},
    {width:184,points:[[4600,1320],[4600,3250]]},
    {width:154,points:[[910,2100],[4930,2100]]},
    {width:159,points:[[1790,2580],[1790,3250]]},
    {width:159,points:[[4050,2580],[4050,3250]]},
    ...[0,1].flatMap(i=>{
        const x=i?4150:1690, edge=i?4400:1440;
        return [{width:158,points:[[edge,710],[x,710],[x,1320]]},
            {width:158,points:[[edge,4620],[x,4620],[x,3800]]}] as Road[];
    }),
];

type Built = {line:{mill:boolean;packer:boolean}};
function inMachine(x:number,y:number,box:Machine) {
    return Math.abs(x-box.x)<=box.w/2&&Math.abs(y-box.y)<=box.h/2;
}

// Measure from the collision rectangle, including rounded corners. The narrowest
// corridor between machines is 129 units wide, so the two ranges stay separate.
const contactReach=56;
export function nearMachine(p:Spot,m:Machine) {
    const dx=Math.max(0,Math.abs(p.x-m.x)-m.w/2);
    const dy=Math.max(0,Math.abs(p.y-m.y)-m.h/2)/depth;
    return dx*dx+dy*dy<=contactReach*contactReach;
}

const ponds=[[433,4703],[5407,732]];
const windmills=[[450,597],[5390,4596]];
export function walkable(x:number,y:number,fields?:readonly Built[]) {
    if(!(x>=40 && x<=layout.width-40 && y>=40 && y<=layout.height-40))return false;
    for(const [px,py] of ponds)
        if(((x-px)/372)**2+((y-py)/245)**2<1)return false;
    for(const [mx,my] of windmills)
        if(Math.abs(x-mx)<188 && Math.abs(y-my-160)<116)return false;
    if(Math.abs(x-4440)<176 && Math.abs(y-3786)<98)return false;
    if(fields)for(let i=0;i<fields.length;i++){
        const {mill,packer}=layout.fields[i],{line}=fields[i];
        if(line.mill&&inMachine(x,y,mill)||line.packer&&inMachine(x,y,packer))return false;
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
