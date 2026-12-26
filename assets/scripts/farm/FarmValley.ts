import type { SkinAtlas } from '../Decor';
import { layout, roads } from './FarmMap';
import type { Field } from './Farm';
import type { Brush } from './FarmSprites';
import { pond, pondArt } from './FarmPond';
import { valleyEdge, edgeArt } from './FarmEdge';
import { paddy, boardwalk, paddyArt } from './FarmPaddy';
import { fallow, fallowArt } from './FarmFallow';

export const valleyArt: SkinAtlas = {
    ...edgeArt, ...paddyArt, ...fallowArt, ...pondArt,
    harvestPlaza: {page:'harvest-plaza',rect:[0,0,896,896]},
    cornBed:   {page:'corn-land',rect:[12,4,1256,505]},
    farmTrack: {page:'corn-land',rect:[4,516,1272,278]},
    cornApron: {page:'corn-land',rect:[4,800,816,356]},
    cornVerge: {page:'corn-land',rect:[832,805,422,60]},
    farmJunction: {page:'corn-land',rect:[832,880,422,216]},
};

type Visible = (x:number,y:number,size:number)=>boolean;
type Place = (id:string,x:number,y:number,width:number)=>void;
const {dispatch}=layout;
const corn=layout.fields[0];
const garden:{id:string;x:number;y:number;size:number}[]=[];

for(const [x,y] of [[355,1134],[580,1270],[284,1438],[5485,1203],[5628,1453],
    [1967,221],[2469,244],[3334,203],[3862,233],[185,2751],[5680,2786],
    [265,3534],[5584,3512],[389,4294],[366,5159],[5370,4270],[5305,5087],
    [2330,4059],[3734,4060]]) {
    garden.push({id:'rgTree',x,y,size:244},{id:'rgBush',x:x-100,y:y+7,size:134},
        {id:'rgFlowers',x:x+83,y:y+56,size:98});
}
for(const [x,y] of [[745,1250],[168,2584],[5006,1345],[5496,1050],[5473,4410],
    [205,4407],[690,4985],[1940,4030],[3920,4145],[5522,5061],[1731,290],[4168,271]]) {
    garden.push({id:'rgStone',x:x-44,y,size:111},{id:'rgFlowers',x:x+57,y:y+21,size:105});
}

// Keep the harvest lane and the approach to the mill clear.
const {left,top,width:bedWidth,height:bedHeight}=corn.plot;
garden.push(
    {id:'rgBush',x:left-64,y:top+bedHeight+189,size:82},
    {id:'rgFlowers',x:left+93,y:top+bedHeight+201,size:68},
    {id:'rgStone',x:left-84,y:top+230,size:74},
    {id:'rgBush',x:left+bedWidth+77,y:top+144,size:72},
    {id:'rgFlowers',x:left+bedWidth+79,y:top+bedHeight+55,size:83},
);

// Decorative landmarks use the space outside each plot. Their feet stay
// off the roads, gates and equipment pads. Characters pass in front of them.
const landmarks = [
    {area:0,id:'cornRack',    x:1514,y:2870,w:210},
    {area:1,id:'dairyTrough', x: 768,y:1060,w:228},
    {area:2,id:'caneSpout',   x:5120,y:1240,w:217},
    {area:3,id:'berryStand',  x: 168,y:2475,w:228},
    {area:4,id:'riceRack',    x:4310,y:2870,w:218},
    {area:5,id:'nutBasket',   x:5666,y:2460,w:218},
    {area:6,id:'wheatCart',   x: 770,y:4447,w:184},
    {area:7,id:'cocoaTable',  x:5067,y:4457,w:195},
    {area:7,id:'hibiscus',    x:5016,y:4606,w:141},
];
for(const [i,{id}] of landmarks.entries()) {
    const page='harvest-decor';
    valleyArt[id]={page,rect:[6+i%3*320,6+Math.floor(i/3)*320,308,308]};
    valleyArt[id+'Map']={page,rect:[6+i*64,966,52,52]};
}

// Keep long lanes visible when neither endpoint is on screen. All road layers
// share the same segments and junctions as the movement speed calculation.
const paths=roads.slice(1).flatMap(({points,width})=>points.slice(1).map(([u,v],i)=>{
    const [x,y]=points[i],pad=width/2+16;
    return {x,y,u,v,width,left:Math.min(x,u)-pad,right:Math.max(x,u)+pad,
        top:Math.min(y,v)-pad,bottom:Math.max(y,v)+pad};
}));

// Feather the dirt tracks into the common road colour at junctions. Split the
// painted verges once in world space so no grass covers a crossing or gate.
const tracks=paths.flatMap(s=>{
    const vertical=s.x===s.u;
    const axis=vertical?s.x:s.y, from=vertical?s.y:s.x, to=vertical?s.v:s.u;
    const start=Math.min(from,to), end=Math.max(from,to);
    const spans:{id:string;x:number;y:number;length:number;breadth:number;angle:number;flip:boolean}[]=[];
    const crossings=paths.filter(p=>vertical ? p.y===p.v && p.left<=axis && p.right>=axis :
        p.x===p.u && p.top<=axis && p.bottom>=axis)
        .map(p=>({at:vertical?p.y:p.x,r:p.width/2})).sort((a,b)=>a.at-b.at);
    const add=(lo:number,hi:number)=>{
        if(hi<=lo)return;
        // Two nearby crossings leave too little room for grassy verges.
        // Fill their short connecting lane with the same soft-edged bare dirt.
        if(hi-lo<s.width){
            const along=(hi+lo)/2;
            spans.push({id:'farmJunction',x:vertical?axis:along,y:vertical?along:axis,
                length:hi-lo+s.width*.65,breadth:s.width,angle:vertical?Math.PI/2:0,flip:false});
            return;
        }
        const n=Math.max(1,Math.round((hi-lo)/(s.width*6)));
        const step=(hi-lo)/n;
        for(let j=0;j<n;j++){
            const along=lo+(j+.5)*step;
            spans.push({id:'farmTrack',x:vertical?axis:along,y:vertical?along:axis,
                length:step+Math.min(85,step*.15),breadth:s.width*1.47,
                angle:vertical?Math.PI/2:0,flip:!!(j%2)});
        }
    };
    let cursor=start;
    for(const {at,r} of crossings){
        if(at+r<start||at-r>end)continue;
        if(!vertical){
            const left=Math.max(start-s.width*.36,at-r-136);
            const right=Math.min(end+s.width*.36,at+r+136);
            spans.push({id:'farmJunction',x:(left+right)/2,y:axis,length:right-left,
                breadth:s.width,angle:0,flip:at<corn.plot.x});
        }
        add(cursor,at-r);
        cursor=Math.max(cursor,at+r);
    }
    add(cursor,end);
    return spans;
});

function roadsAndTrails(p:Brush,ox:number,oy:number,w:number,h:number,bleed:number,overview:boolean) {
    const segments=paths.filter(s=>s.left+ox<w&&s.right+ox>0&&s.top+oy<h&&s.bottom+oy>-bleed);
    const layers=overview?[[18,'#a47c40'],[0,'#e8ab60']] as const:
        [[26,'#55743254'],[14,'#bd853f'],[7,'#d99b53'],[0,'#e8ab60']] as const;
    for(const [extra,color] of layers)for(const s of segments) {
        const size=s.width+extra, r=size/2;
        if(s.x===s.u||s.y===s.v)
            p.box(Math.min(s.x,s.u)+ox-r,Math.min(s.y,s.v)+oy-r,
                Math.abs(s.x-s.u)+size,Math.abs(s.y-s.v)+size,r,color);
        else p.path?.([[s.x+ox,s.y+oy],[s.u+ox,s.v+oy]],color,size);
    }
    for(const {id,x,y,length,breadth,angle,flip} of tracks){
        const rx=(angle?breadth:length)/2,ry=(angle?length:breadth)/2;
        if(x+ox+rx<0||x+ox-rx>w||y+oy+ry<-bleed||y+oy-ry>h)continue;
        p.image(id,x+ox,y+oy,length,breadth,1,angle,flip);
    }
    const left=ox-520,end=dispatch.x+ox+154,cy=dispatch.y+oy,r=roads[0].width/2;
    if(end<0||cy+r<-bleed||cy-r>h)return;
    p.box(left,cy-r-13,end-left,2*r+26,67,'#547f295f');
    p.box(left,cy-r-7,end-left,2*r+14,61,'#945e39');
    p.box(left,cy-r,end-left,2*r,54,'#bd8656');
    for(const side of [-1,1]) {
        p.box(left,cy+side*(r-17)-4,end-left-36,8,4,'#ffe6a4');
        p.box(left,cy+side*r*.49-13,end-left-39,26,12,'#754f2e34');
    }
    for(let x=144;x<dispatch.x-220;x+=363)for(const dx of [-37,0]) {
        const u=x+dx+ox;
        if(u<-40||u>w+40)continue;
        p.path?.([[u+17,cy-32],[u-17,cy],[u+17,cy+32]],'#fff4c8',13);
    }
}

function windmill(p:Brush,x:number,y:number,t:number) {
    p.image('farm32',x,y+301,564,119,.76);
    p.image('rgWindmill',x,y+56,476,500);
    p.image('rgRotor',x+13,y+4,545,545,1,t*.38);
}

function trainingHouse(p:Brush,x:number,y:number) {
    p.image('farm32',x,y+160,536,132,.75);
    p.image('rgBarn',x,y,471,370);
    p.image('areaMedal',x+19,y-5,117,117);
    p.image('upgradeArrow',x+19,y-8,81,81);
}

export function valley(p:Brush,ox:number,oy:number,w:number,h:number,bleed:number,
                       t:number,fields:readonly Field[],visible:Visible,place:Place,overview=false) {
    // Sample the existing meadow at two densities to limit distant tile count.
    const tile=overview?2090:1200;
    for(let row=Math.floor((-oy-bleed)/tile);row*tile<h-oy;row++) {
        for(let col=Math.floor(-ox/tile);col*tile<w-ox;col++) {
            p.image('rgLand',(col+.5)*tile+ox,(row+.5)*tile+oy,tile+8,tile+8,
                1,row%2?Math.PI:0,!!(col%2)!==!!(row%2));
        }
    }
    valleyEdge(p,ox,oy,w,h,bleed,overview);

    const inView=(x:number,y:number,rx:number,ry:number)=>
        x+ox>=-rx&&x+ox<=w+rx&&y+oy>=-bleed-ry&&y+oy<=h+ry;
    for(const {mill,packer} of layout.fields) {
        const x=(mill.x+packer.x)/2,y=(mill.y+packer.y)/2;
        if(!inView(x,y,426,198))continue;
        // Quiet, overgrown plots recede until the field is opened for construction.
        const open=fields[mill.area].open;
        const pad=mill.area===0||mill.area===4?'cornApron':'rgApron';
        p.image(pad,x+ox,y+oy,Math.abs(mill.x-packer.x)+364,374,open?1:.22);
        if(!open){
            const side=mill.x<packer.x?1:-1;
            place('rgBush',x+side*237,y+72,160);
            if(!overview)place('rgStone',x-side*177,y-40,98);
        }
    }
    roadsAndTrails(p,ox,oy,w,h,bleed,overview);
    if(inView(2920,3800,370,370))p.image('harvestPlaza',2920+ox,3800+oy,730,730);
    if(inView(4440,3720,280,230))trainingHouse(p,4440+ox,3720+oy);
    for(const [x,y] of [[433,4703],[5407,732]])if(inView(x,y,465,340))
        pond(p,x+ox,y+oy,t,overview,x>layout.width/2);
    for(const [x,y] of [[450,597],[5390,4596]])if(inView(x,y,410,410))
        windmill(p,x+ox,y+oy,t);
    for(const {area,id,x,y,w:size} of landmarks) {
        if(!fields[area].open || !visible(x,y,size))continue;
        if(!overview)p.image('farm32',x+ox,y+oy-size*.06,size*1.11,size*.28,.66);
        p.image(overview?id+'Map':id,x+ox,y+oy-size/2,size,size);
    }
    for(const a of garden)if((!overview||a.size>=150)&&visible(a.x,a.y,a.size))place(a.id,a.x,a.y,a.size);
}

type Rail={x:number;y:number;length:number;vertical:boolean};
// An opening is a break in both beams and pickets. The paths through the
// two staple fields are passable even before either side has been planted.
const fences=layout.fields.map(({plot,gate,mill,stations},area)=>{
    const {x,y,left,top,width,height,gap}=plot;
    const l=left-29,r=left+width+29,n=top-36,s=top+height+34;
    const rails:Rail[]=[];
    function span(x:number,y:number,length:number,vertical:boolean) {
        // End a gate at the corner post if there is no room for a half rail.
        if(length>=50)rails.push({x,y,length,vertical});
    }
    span(l,n,r-l,false);
    for(const side of [l,r]) {
        if(gap||(gate.x<x)===(side===l)) {
            const opening=gap?gap/2+15:110;
            span(side,n,y-opening-n,true);
            span(side,y+opening,s-y-opening,true);
        } else span(side,n,s-n,true);
    }
    // The berry and nut plots have a hiring pad against their south fence.
    // Give it a separate gate so the front rail never covers the worker label.
    const cuts:{x:number;half:number}[]=[];
    if(gap||area===3||area===5) {
        cuts.push({x:stations.find(s=>s.action==='worker')!.x,half:gap?104:144});
        if(!gap)cuts.push({x:Math.min(r-177,Math.max(l+177,mill.x)),half:104});
    }
    let start=l;
    for(const {x,half} of cuts.sort((a,b)=>a.x-b.x)){
        span(start,s,x-half-start,false);
        start=x+half;
    }
    span(start,s,r-start,false);
    return rails;
});

const post:[number,number,number,number]=[4,0,35,90];
function fence(p:Brush,i:number,ox:number,oy:number,overview:boolean,place:Place,open:boolean,age:number) {
    const white=i===1,rail=white?'rgWhiteRail':'rgRail';
    const edge=white?'#a38161':'#914a23',light=white?'#fff9e1':'#ffc668';
    for(const {x,y,length,vertical} of fences[i]) {
        const u=x+ox,v=y+oy;
        if(overview) {
            const n=Math.max(1,Math.round(length/162));
            p.box(u-9,v-14,vertical?18:length+18,vertical?length+12:21,3,edge);
            p.box(u-5,v-11,vertical?10:length+10,vertical?length+8:9,2,light);
            for(let j=0;j<=n;j++) {
                const a=vertical?u:u+j*length/n,b=vertical?v+j*length/n:v;
                p.box(a-12,b-35,24,43,0,edge);
            }
        } else if(vertical) {
            p.box(u-11,v-36,22,length,7,'#52372059');
            p.box(u-9,v-43,18,length,6,edge);
            p.box(u-6,v-44,12,length,5,light);
            p.box(u-7,v-43,4,length,2,'#fff1b993');
            const n=Math.max(1,Math.round(length/144));
            for(let j=0;j<=n;j++)p.image(rail,u,v+j*length/n-32,26,68,1,0,false,undefined,post);
        } else {
            const n=Math.max(1,Math.round(length/103));
            // Weather a short stretch of the rear fence until the plot is reclaimed.
            const broken=y<layout.fields[i].plot.y ? Math.floor((n-2)*(i%2 ? .67 : .33)) : -1;
            for(let j=0;j<n;j++) {
                if(j===broken && (!open || age<.26)) {
                    const w=length/n*2.26;
                    p.image('rgBrokenRail',x+ox+(j+1)*length/n,v-w*.14,w,w*.30,open?1-age/.26:1);
                    j++;
                    continue;
                }
                const cx=x+(j+.5)*length/n,size=length/n*1.28;
                if(y>layout.fields[i].plot.y)place(rail,cx,y,size);
                else if(open && broken>=0 && (j===broken||j===broken+1) && age<.86) {
                    const t=Math.max(0,Math.min(1,(age-.23-(j-broken)*.09)/.42));
                    const lift=58*(1-t)**3-8*Math.sin(Math.PI*t*2)*(1-t);
                    p.image(rail,cx+ox,v-size*.27-lift,size,size*.56,Math.min(1,4*t),.19*(1-t));
                    if(t>.37&&t<1) {
                        const glow=Math.sin((t-.37)/.63*Math.PI);
                        p.image('farm37',cx+ox,v-size*.43,49*glow,49*glow,glow);
                    }
                }
                else p.image(rail,cx+ox,v-size*.27,size,size*.56);
            }
        }
    }
}

export function plotGround(p:Brush,field:Field,i:number,ox:number,oy:number,place:Place,overview:boolean,time:number,age=Infinity,planted=field.open) {
    const {x,y,width:w,height:h,gap,kind}=field.plot;
    const cx=x+ox,cy=y+oy;
    if(!planted)fallow(p,field,ox,oy,overview);
    else if(gap) {
        const bed=(h-gap)/2;
        for(const side of [-1,1]) {
            const center=cy+side*(bed+gap)/2;
            if(kind==='rice')paddy(p,cx,center,w,bed,overview,side>0,time);
            else {
                // Eleven 43-unit furrows, with an unplanted 16-unit lip above and below.
                p.image('cornBed',cx,center,w+56,bed+32,1,0,side>0);
                if(!overview)for(const edge of [-1,1])
                    p.image('cornVerge',cx+edge*(w/2+28),center,bed+4,56,.92,
                        edge*Math.PI/2,side>0);
            }
        }
    } else {
        const turf=kind==='milk'||kind==='nut'||kind==='cocoa';
        const ground=kind==='milk'?'rgTurf':kind+(turf?'Turf':'Soil');
        p.image(ground,cx,cy-10,w+91,h+101);
    }
    if(kind==='rice'&&planted)boardwalk(p,cx,cy,w+46,gap);
    fence(p,i,ox,oy,overview,place,field.open,age);
}

// The planted field is already live. Clear the old meadow over it, then sweep
// a trail of dust and glints away from the gate, keeping both crossings clear.
export function revealPlot(p:Brush,field:Field,ox:number,oy:number,overview:boolean,age:number) {
    if(age<.92)fallow(p,field,ox,oy,overview,age);
    const {x,y,width,height,gap}=field.plot;
    const rows=gap?2:1,bed=(height-gap)/rows,dir=field.gate.x<x?1:-1;
    const n=overview?5:9;
    for(let row=0;row<rows;row++)for(let j=0;j<n;j++) {
        const progress=(age-.44*j/(n-1))/.56;
        if(progress<=0||progress>=1)continue;
        const cx=x+ox+dir*((j+.5)/n-.5)*width;
        const cy=y+oy+(row-(rows-1)*.5)*(bed+gap)+Math.sin(4*j+row)*bed*.22;
        const glow=Math.sin(progress*Math.PI),size=(overview?104:66)*glow;
        p.image('farm44',cx,cy-44*progress,size*1.6,size*1.4,.67*glow);
        p.image('farm37',cx+dir*22,cy-86*progress,size,size,glow,progress*1.2);
    }
}
