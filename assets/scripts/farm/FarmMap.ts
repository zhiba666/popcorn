import { terrain } from './FarmData';
import type { Point } from '../workshop/FactoryMap';

export type Spot = {x:number; y:number};
export type Machine = Spot & {w:number; h:number; area:number; kind:'mill'|'packer'};
export const depth = .89;
export const clamp = (v:number, min:number, max:number) => Math.max(min,Math.min(max,v));
export const distance = (a:Spot,b:Spot) => Math.hypot(a.x-b.x,(a.y-b.y)/depth);

// West-facing layout in world units. All locations use the top-left of the
// 4100 × 4200 rectangle as their origin. Device coordinates are centres.
const sites: {
    center:Point; vertical:boolean; mill:Point; packer:Point;
    gate:Point; upgrades:Point[]; approach:Point; transfer:Point[]; patrol:Point[];
}[] = [
    { // 玉米
        center:[605.5,935], vertical:true,
        mill:[1579,1050], packer:[1579,1480],
        gate:[1365,940], upgrades:[[1382,480],[1389,670],[1681,1265],[1578,1694]],
        approach:[1100,940], transfer:[[1750,1880]], patrol:[],
    },
    { // 鲜奶
        center:[2120,487.5], vertical:false,
        mill:[1968,1212], packer:[1968,1642],
        gate:[2195,1025], upgrades:[[2389,1090],[2389,1263],[2389,1431],[2389,1610]],
        approach:[2195,750], transfer:[], patrol:[[1392,828],[1770,828],[2115,885]],
    },
    { // 甘蔗
        center:[3396,790], vertical:true,
        mill:[2661,1050], packer:[2661,1480],
        gate:[2875,940], upgrades:[[2858,480],[2851,670],[2559,1265],[2662,1694]],
        approach:[3140,940], transfer:[[2490,1737],[2050,1835],[1992,2100]], patrol:[[2430,835],[2872,835]],
    },
    { // 草莓
        center:[3532,2100], vertical:true,
        mill:[2630,2100], packer:[2220,2100],
        gate:[2845,2280], upgrades:[[2524,1735],[2635,1875],[2439,1875],[2237,1875]],
        approach:[3084,2280], transfer:[], patrol:[[2981,970],[2981,1410]],
    },
    { // 坚果
        center:[3483,3400], vertical:true,
        mill:[2661,3150], packer:[2661,2720],
        gate:[2875,3260], upgrades:[[2858,3720],[2851,3530],[2559,2935],[2662,2506]],
        approach:[3140,3260], transfer:[[2490,2463],[2050,2365],[1992,2100]], patrol:[[2985,2765],[2985,3230]],
    },
    { // 小麦
        center:[2120,3757.5], vertical:false,
        mill:[1968,2988], packer:[1968,2558],
        gate:[2195,3175], upgrades:[[2389,3110],[2389,2937],[2389,2769],[2389,2590]],
        approach:[2195,3450], transfer:[], patrol:[[2872,3365],[2430,3365]],
    },
    { // 可可
        center:[627.5,3246], vertical:true,
        mill:[1579,3150], packer:[1579,2720],
        gate:[1365,3260], upgrades:[[1382,3720],[1389,3530],[1681,2935],[1578,2506]],
        approach:[1100,3260], transfer:[[1750,2320]], patrol:[[2115,3315],[1770,3372],[1392,3372]],
    },
];
const point=([x,y]:Point):Spot=>({x,y});
const serviceActions=['worker','mill','belt','packer'] as const;
const dispatch={x:1810,y:2100};

export const layout = {
    width:4100, height:4200,
    spawn:{x:1224,y:940}, playerStation:{x:1186,y:1740}, dispatch,
    fields:sites.map((s,area)=>{
        const {cols,rows,dx,dy}=terrain.fields[area].plot;
        const {vertical}=s,[x,y]=s.center;
        const width=vertical?rows*dy:cols*dx,height=vertical?cols*dx:rows*dy;
        const gate=point(s.gate),edge=point(s.approach);
        const mill:Machine={...point(s.mill),w:260,h:280,area,kind:'mill'};
        const packer:Machine={...point(s.packer),w:240,h:260,area,kind:'packer'};
        // Workers approach the nearest edge from the field, clear of the housing.
        const intake={
            x:clamp(gate.x,mill.x-mill.w/2-24,mill.x+mill.w/2+24),
            y:clamp(gate.y,mill.y-mill.h/2-24,mill.y+mill.h/2+24),
        };
        return {
            gate,edge,mill,packer,intake,
            plot:{x,y,left:x-width/2,top:y-height/2,width,height,vertical},
            stations:[
                ...serviceActions.map((action,i)=>({action,...point(s.upgrades[i]),radius:56})),
                {action:'unlock' as const,...gate,radius:80},
            ],
            transfer:[point(s.packer),...s.transfer.map(point),dispatch],
        };
    }),
};

// Keep plant IDs (and therefore saved crops and worker cursors) stable. The
// local row axis runs left for vertical fields and up for horizontal fields.
export function plantPosition(area:number,j:number):Spot {
    const p=layout.fields[area].plot;
    const {cols,dx,dy,oddRowShiftX}=terrain.fields[area].plot;
    const row=Math.floor(j/cols),along=(j%cols+.5)*dx+row%2*oddRowShiftX;
    const across=(row+.5)*dy;
    return p.vertical?{x:p.left+p.width-across,y:p.top+along}:
        {x:p.left+p.width-along,y:p.top+p.height-across};
}

export function gridIndex(area:number,x:number,y:number){
    const p=layout.fields[area].plot;
    const {dx,dy,oddRowShiftX}=terrain.fields[area].plot;
    const across=p.vertical?p.left+p.width-x:p.top+p.height-y;
    const along=p.vertical?y-p.top:p.left+p.width-x;
    const row=Math.round(across/dy-.5) || 0;
    return {row,col:Math.round((along-row%2*oddRowShiftX)/dx-.5) || 0};
}

export const roads:{width:number;points:Point[]}[]=[
    {width:238,points:[[dispatch.x,dispatch.y],[0,dispatch.y]]},
    ...sites.slice(1).map((s,i)=>({width:112,points:[sites[i].gate,...s.patrol,s.gate]})),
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

// The packet shelf always faces down, even on lines whose belt runs up or left.
export function atOutput(p:Spot,mill:Machine) {
    return p.y>mill.y+mill.h/2 && Math.abs(p.x-mill.x)<=mill.w/2 && nearMachine(p,mill);
}
export function walkable(x:number,y:number,fields?:readonly Built[]) {
    if(!Number.isFinite(x)||!Number.isFinite(y)||x<40||x>layout.width-40||y<40||y>layout.height-40)return false;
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
