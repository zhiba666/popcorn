import { terrain } from './FarmData';
import type { Point } from '../Paint';

export type Spot = {x:number; y:number};
export type Machine = Spot & {w:number; h:number; area:number; kind:'mill'};
export const depth = .89;
export const clamp = (v:number, min:number, max:number) => Math.max(min,Math.min(max,v));
export const distance = (a:Spot,b:Spot) => Math.hypot(a.x-b.x,(a.y-b.y)/depth);

// The two terraces face the same central aisle. Keep the number of plants
// in each field stable so existing harvest, damage and regrowth slots survive.
type Site = {
    source:number; x:number; width:number; height:number; cols:number; rows:number;
};
const sites:Site[]=[
    {source:0,x:621,   width:1100,height:1200,cols:24,rows:22},
    {source:1,x:1516,  width:450, height:1232,cols:3, rows:16},
    {source:2,x:2107,  width:448, height:1240,cols:7, rows:40},
    {source:3,x:2790.5,width:640, height:1005,cols:10,rows:15},
    {source:0,x:621,   width:1100,height:1200,cols:24,rows:22},
    {source:4,x:1516,  width:490, height:1208,cols:4, rows:10},
    {source:5,x:2107,  width:492, height:1188,cols:8, rows:33},
    {source:6,x:2790.5,width:675, height:882, cols:5, rows:7},
];
const aisleY=1920;
const dispatch={x:410,y:aisleY},truck={x:430,y:1536};
export const fields=sites.map((site,area)=>{
    const asset=terrain.fields[site.source],{x,width,height,cols,rows}=site;
    const top=area<4?1300-height:2540, y=top+height/2;
    const gap=site.source===0?140:0, dx=(width-gap)/cols,dy=height/rows;
    const plot={x,y,cols,rows,gap,width,height,left:x-width/2,top,dx,dy,oddRowShiftX:dx*.22};
    return {...asset,area,plot,units:1,name:area===4?'水稻田':asset.name};
});

// Intake and pickup never share a face. The middle of the road is clear for
// passing other products without inadvertently filling the player's bag.
function atHatch(p:Spot,mill:Machine,inward:boolean) {
    const side=mill.y<aisleY?1:-1;
    const dy=(p.y-mill.y)*side*(inward?1:-1)-mill.h/2;
    return dy>0 && dy<=(inward?100:82) && Math.abs(p.x-mill.x)<=mill.w/2;
}
export function atMillOutlet(p:Spot,mill:Machine) {
    return atHatch(p,mill,true);
}
export function atMillIntake(p:Spot,mill:Machine) {
    return atHatch(p,mill,false);
}

export const layout = {
    width:3200, height:3840, spawn:{x:766,y:1410},
    dispatch,truck,loader:{x:440,y:2295},
    fields:fields.map(({plot},area)=>{
        const dir=area<4?1:-1,x=930+area%4*560,y=aisleY-dir*320;
        const mill:Machine={x,y,w:260,h:280,area,kind:'mill'};
        const gate={x:x+145,y:y-dir*225};
        const intake={x,y:y-dir*180},pickup={x,y:y+dir*180};
        const stations=[
            {action:'worker' as const,x:x+240,y:area<4?1430:2440,radius:72},
            {action:'mill' as const,x:x+240,y:area<4?1640:2230,radius:72},
            {action:'unlock' as const,...gate,radius:86},
        ];
        const edge={x:gate.x,y:area<4?plot.top+plot.height:plot.top};
        return {gate,edge,mill,intake,pickup,plot,stations};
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
export const roads:Road[]=[
    {width:205,points:[[0,truck.y],[truck.x,truck.y]]},
    {width:366,points:[[dispatch.x,aisleY],[2920,aisleY]]},
    {width:145,points:[[621,1380],[2990,1380]]},
    {width:145,points:[[621,2460],[2990,2460]]},
    {width:140,points:[[621,98],[621,3742]]},
    {width:200,points:[[dispatch.x,truck.y],[dispatch.x,layout.loader.y]]},
    {width:154,points:[[1280,1380],[1280,2460]]},
    {width:154,points:[[1840,1380],[1840,2460]]},
    {width:154,points:[[2400,1380],[2400,2460]]},
    {width:154,points:[[2960,1380],[2960,2460]]},
];

type Built = {line:{mill:boolean}};
function inMachine(x:number,y:number,box:Machine) {
    return Math.abs(x-box.x)<=box.w/2&&Math.abs(y-box.y)<=box.h/2;
}

export function nearMachine(p:Spot,m:Machine) {
    return atMillIntake(p,m)||atMillOutlet(p,m);
}

export function walkable(x:number,y:number,fields?:readonly Built[]) {
    if(!(x>=40 && x<=layout.width-40 && y>=40 && y<=layout.height-40))return false;
    if(fields)for(let i=0;i<fields.length;i++){
        const {mill}=layout.fields[i];
        if(fields[i].line.mill&&inMachine(x,y,mill))return false;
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
