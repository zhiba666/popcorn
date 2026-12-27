import type { SkinAtlas } from '../Decor';
import { layout, roads } from './FarmMap';
import type { Field } from './Farm';
import type { Brush } from './FarmSprites';
import { pondArt } from './FarmPond';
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
const {dispatch,truck}=layout;
const corn=layout.fields[0];
const garden:{id:string;x:number;y:number;size:number}[]=[];

// Frame the short berry and cocoa beds without stealing any planting space.
for(const [x,y,size] of [[2550,189,209],[2995,214,227],[2541,3722,190],
    [2729,3815,232],[3028,3686,168],[147,2398,186],[3083,1864,169]]) {
    garden.push({id:'rgTree',x,y,size},{id:'rgBush',x:x-65,y:y+8,size:size*.48},
        {id:'rgFlowers',x:x+38,y:y+28,size:size*.37});
}
for(const [x,y] of [[63,1410],[81,2110],[261,2485],[3040,2060],[3103,1414],[3074,2321]]) {
    garden.push({id:'rgStone',x:x-12,y,size:78},{id:'rgFlowers',x:x+44,y:y+15,size:68});
}

// Decorative landmarks use the space outside each plot. Their feet stay
// off the roads, gates and equipment pads. Characters pass in front of them.
const landmarks = [
    {area:0,id:'cornRack',    x:334,y:72,w:202},
    {area:1,id:'dairyTrough', x:1516,y:40,w:192},
    {area:2,id:'caneSpout',   x:2096,y:26,w:190},
    {area:3,id:'berryStand',  x:2780,y:235,w:194},
    {area:4,id:'riceRack',    x:338,y:3958,w:196},
    {area:5,id:'nutBasket',   x:1485,y:3908,w:173},
    {area:6,id:'wheatCart',   x:2073,y:3892,w:178},
    {area:7,id:'cocoaTable',  x:2835,y:3611,w:184},
    {area:7,id:'hibiscus',    x:2969,y:3578,w:109},
];
for(const [i,{id}] of landmarks.entries()) {
    valleyArt[id]={page:'harvest-decor',rect:[6+i%3*320,6+Math.floor(i/3)*320,308,308]};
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

function roadsAndTrails(p:Brush,ox:number,oy:number,w:number,h:number,bleed:number) {
    const segments=paths.filter(s=>s.left+ox<w&&s.right+ox>0&&s.top+oy<h&&s.bottom+oy>-bleed);
    const layers=[[26,'#55743254'],[14,'#bd853f'],[7,'#d99b53'],[0,'#e8ab60']] as const;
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
    const left=ox-520,end=truck.x+ox+115,cy=truck.y+oy,r=roads[0].width/2;
    if(end<0||cy+r<-bleed||cy-r>h)return;
    p.box(left,cy-r-13,end-left,2*r+26,67,'#547f295f');
    p.box(left,cy-r-7,end-left,2*r+14,61,'#945e39');
    p.box(left,cy-r,end-left,2*r,54,'#bd8656');
    for(const side of [-1,1]) {
        p.box(left,cy+side*(r-17)-4,end-left-36,8,4,'#ffe6a4');
        p.box(left,cy+side*r*.49-13,end-left-39,26,12,'#754f2e34');
    }
    for(let x=144;x<truck.x-220;x+=363)for(const dx of [-37,0]) {
        const u=x+dx+ox;
        if(u<-40||u>w+40)continue;
        p.path?.([[u+17,cy-32],[u-17,cy],[u+17,cy+32]],'#fff4c8',13);
    }
}

export function valley(p:Brush,ox:number,oy:number,w:number,h:number,bleed:number,
                       _t:number,fields:readonly Field[],visible:Visible,place:Place) {
    const tile=1200;
    for(let row=Math.floor((-oy-bleed)/tile);row*tile<h-oy;row++) {
        for(let col=Math.floor(-ox/tile);col*tile<w-ox;col++) {
            p.image('rgLand',(col+.5)*tile+ox,(row+.5)*tile+oy,tile+8,tile+8,
                1,row%2?Math.PI:0,!!(col%2)!==!!(row%2));
        }
    }
    valleyEdge(p,ox,oy,w,h,bleed);

    const inView=(x:number,y:number,rx:number,ry:number)=>
        x+ox>=-rx&&x+ox<=w+rx&&y+oy>=-bleed-ry&&y+oy<=h+ry;
    for(const {mill} of layout.fields) {
        const {x,y}=mill;
        if(!inView(x,y,200,178))continue;
        // Quiet, overgrown plots recede until the field is opened for construction.
        const open=fields[mill.area].open;
        const pad=mill.area===0||mill.area===4?'cornApron':'rgApron';
        p.image(pad,x+ox,y+oy,373,345,open?1:.22);
        if(!open){
            place('rgBush',x+54,y+54,122);
            place('rgStone',x-61,y+10,80);
        }
    }
    roadsAndTrails(p,ox,oy,w,h,bleed);
    if(inView(dispatch.x,dispatch.y,340,340))
        p.image('harvestPlaza',dispatch.x+ox,dispatch.y+oy,673,673);
    for(const {area,id,x,y,w:size} of landmarks) {
        if(!fields[area].open || !visible(x,y,size))continue;
        p.image('farm32',x+ox,y+oy-size*.06,size*1.11,size*.28,.66);
        p.image(id,x+ox,y+oy-size/2,size,size);
    }
    for(const a of garden)if(visible(a.x,a.y,a.size))place(a.id,a.x,a.y,a.size);
}

type Rail={x:number;y:number;length:number;vertical:boolean};
// An opening is a break in both beams and pickets. The paths through the
// two staple fields are passable even before either side has been planted.
const fences=layout.fields.map(({plot,stations,mill},area)=>{
    const {x,left,top,width,height,gap}=plot;
    const l=left-18,r=left+width+18,n=top-21,s=top+height+24;
    const rails:Rail[]=[];
    function span(x:number,y:number,length:number,vertical:boolean) {
        // End a gate at the corner post if there is no room for a half rail.
        if(length>=50)rails.push({x,y,length,vertical});
    }
    for(const side of [l,r])span(side,n,s-n,true);
    for(const y of [n,s]) {
        const interior=area<4?y===s:y===n;
        // The inbound edge opens directly onto the intake. Narrow plots
        // leave the corner unobstructed for their own gate and hiring ring.
        const cuts:{lo:number;hi:number}[]=[];
        if(gap)cuts.push({lo:x-gap/2-25,hi:x+gap/2+25});
        if(interior)cuts.push({lo:gap?x:mill.x-124,hi:stations.find(s=>s.action==='worker')!.x+150});
        let start=l;
        for(const {lo,hi} of cuts) {
            span(start,y,lo-start,false);
            start=Math.max(start,hi);
        }
        span(start,y,r-start,false);
    }
    return rails;
});

const post:[number,number,number,number]=[4,0,35,90];
function fence(p:Brush,i:number,ox:number,oy:number,place:Place,open:boolean,age:number) {
    const white=i===1,rail=white?'rgWhiteRail':'rgRail';
    const edge=white?'#a38161':'#914a23',light=white?'#fff9e1':'#ffc668';
    for(const {x,y,length,vertical} of fences[i]) {
        const u=x+ox,v=y+oy;
        if(vertical) {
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

export function plotGround(p:Brush,field:Field,i:number,ox:number,oy:number,place:Place,time:number,age=Infinity,planted=field.open) {
    const {x,y,width:w,height:h,gap,kind}=field.plot;
    const cx=x+ox,cy=y+oy;
    if(!planted)fallow(p,field,ox,oy);
    else if(gap) {
        const bed=(w-gap)/2;
        for(const side of [-1,1]) {
            const center=cx+side*(bed+gap)/2;
            if(kind==='rice')paddy(p,center,cy,bed,h,side>0,time);
            else {
                // Rotate the old wide soil artwork only. Plants stay upright.
                p.image('cornBed',center,cy,h+56,bed+32,1,Math.PI/2,side>0);
                for(const edge of [-1,1])
                    p.image('cornVerge',center,cy+edge*(h/2+21),bed+4,44,.92,
                        edge>0?Math.PI:0,side>0);
            }
        }
    } else {
        const turf=kind==='milk'||kind==='nut'||kind==='cocoa';
        const ground=kind==='milk'?'rgTurf':kind+(turf?'Turf':'Soil');
        p.image(ground,cx,cy-10,w+91,h+101);
    }
    if(kind==='rice'&&planted)boardwalk(p,cx,cy,h+46,gap);
    fence(p,i,ox,oy,place,field.open,age);
}

// The planted field is already live. Clear the old meadow over it, then sweep
// a trail of dust and glints away from the gate, keeping both crossings clear.
export function revealPlot(p:Brush,field:Field,ox:number,oy:number,age:number) {
    if(age<.92)fallow(p,field,ox,oy,age);
    const {x,y,width,height,gap}=field.plot;
    const sections=gap?2:1,bed=(width-gap)/sections,dir=field.gate.y<y?1:-1;
    const n=9;
    for(let part=0;part<sections;part++)for(let j=0;j<n;j++) {
        const progress=(age-.44*j/(n-1))/.56;
        if(progress<=0||progress>=1)continue;
        const cx=x+ox+(part-(sections-1)*.5)*(bed+gap)+Math.sin(4*j+part)*bed*.22;
        const cy=y+oy+dir*((j+.5)/n-.5)*height;
        const glow=Math.sin(progress*Math.PI),size=66*glow;
        p.image('farm44',cx,cy-44*progress,size*1.6,size*1.4,.67*glow);
        p.image('farm37',cx+dir*22,cy-86*progress,size,size,glow,progress*1.2);
    }
}
