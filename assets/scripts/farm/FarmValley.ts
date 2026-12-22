import type { Point } from '../workshop/FactoryMap';
import { layout, roads } from './FarmMap';
import type { Field } from './Farm';
import type { Brush } from './FarmSprites';

type Visible = (x:number,y:number,size:number)=>boolean;
type Place = (id:string,x:number,y:number,width:number)=>void;
const garden:{id:string;x:number;y:number;size:number}[]=[];

// Keep the trees outside the beds and leave a gap around the western exit.
function grove(x:number,y:number,w:number,h:number,count:number,size:number) {
    let seed=x+y*53;
    const random=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
    for(let i=0;i<count;i++) {
        const id=i%7===0?'rgBush':i%11===0?'rgFlowers':'rgTree';
        garden.push({id,x:x+random()*w,y:y+random()*h,
            size:size*(.75+.5*random())*(id==='rgTree'?1:.54)});
    }
}
const {width,height,dispatch}=layout;
for(const y of [0,2360])grove(-210,y,182,1810,43,212);
grove(width+18,0,220,height,85,199);
grove(3760,130,302,1210,23,172);
grove(3945,2990,140,1110,19,174);
grove(-130,-355,width+300,435,84,267);
grove(-135,height+257,width+300,465,84,289);
grove(30,165,981,58,13,153);
grove(227,3976,776,262,15,175);
grove(128,1800,544,133,12,169);
grove(245,2470,590,134,16,188);
for(const [x,y] of [[925,1809],[114,2400],[975,2525],[3800,1486],[3930,2801],
    [1205,290],[2950,280],[1215,3990],[2930,3950],[1490,1950],[1460,2350]]) {
    garden.push({id:'rgBush',x:x-36,y,size:104},{id:'rgStone',x:x+48,y:y-5,size:75},
        {id:'rgFlowers',x:x+12,y:y+19,size:73});
}

// At maximum zoom-out the phone reveals the countryside beyond both ends.
// Alternating grassy headlands extend the scenery without extending walkable land.
const ridges:Point[][]=[];
for(const edge of [-1,1])for(let i=0;i<3;i++) {
    const y=edge<0?0:height;
    const path:Point[]=[[-800,y+edge*5400]];
    for(let x=-800;x<width+1060;x+=260) {
        const wave=190*Math.sin(x*.0016+i*2)+92*Math.cos(x*.0032+edge);
        path.push([x,y+edge*(430+650*i+wave)]);
    }
    path.push([width+1060,y+edge*5400]);
    ridges.push(path);
}

const tile=1200;
export function valley(p:Brush,ox:number,oy:number,w:number,h:number,bleed:number,
                       _t:number,visible:Visible,place:Place,overview=false) {
    for(let row=Math.floor((-oy-bleed)/tile);row*tile<h-oy;row++) {
        for(let col=Math.floor(-ox/tile);col*tile<w-ox;col++) {
            // Overlap mirrored edges by a screen pixel even at full-map zoom.
            p.image('rgLand',(col+.5)*tile+ox,(row+.5)*tile+oy,tile+8,tile+8,
                1,row%2?Math.PI:0,!!(col%2)!==!!(row%2));
        }
    }
    const project=([x,y]:Point):Point=>[x+ox,y+oy];
    if(oy>0||height+oy<h)for(const ridge of ridges)p.path?.(ridge.map(project),'#1a7f5238',0);

    // One stone bed under each pair; the row turns together with the belt.
    for(const {mill,packer} of layout.fields){
        const x=(mill.x+packer.x)/2,y=(mill.y+packer.y)/2;
        if(!visible(x,y,1280))continue;
        const vertical=mill.x===packer.x;
        const length=vertical?Math.abs(mill.y-packer.y):Math.abs(mill.x-packer.x);
        p.image('rgApron',x+ox,y+oy,length+376,354,1,vertical?Math.PI/2:0);
    }

    // Draw the service paths in passes so all six junctions merge cleanly.
    const lanes=roads.slice(1).filter(r=>r.points.some(([x,y])=>visible(x,y,1700)))
        .map(({points,width})=>({path:points.map(project),width}));
    for(const [edge,color] of [[19,'#5a852956'],[12,'#c58f49'],[6,'#fff0b2'],[0,'#f4ce86']] as const)
        for(const lane of lanes)p.path?.(lane.path,color,lane.width+edge);
    if(!overview)for(const {path} of lanes)for(let i=1;i<path.length;i++) {
        const [x,y]=path[i-1], dx=path[i][0]-x,dy=path[i][1]-y;
        const n=Math.round(Math.hypot(dx,dy)/60);
        for(let j=0;j<n;j++) {
            const u=x+dx*j/n+17*Math.sin(j*7),v=y+dy*j/n+21*Math.cos(j*51);
            if(u<-30||u>w+30||v<-bleed||v>h)continue;
            p.box(u,v,17,7,4,'#ffe4a6');
            p.box(u-7,v+8,8,4,2,'#e8b969');
        }
    }

    const left=ox-520,end=dispatch.x+ox+154,cy=dispatch.y+oy,r=roads[0].width/2;
    if(end>0&&cy+r>-bleed&&cy-r<h) {
        p.box(left,cy-r-13,end-left,2*r+26,67,'#547f295f');
        p.box(left,cy-r-7,end-left,2*r+14,61,'#945e39');
        p.box(left,cy-r,end-left,2*r,54,'#bd8656');
        for(const side of [-1,1]) {
            p.box(left,cy+side*(r-17)-4,end-left-36,8,4,'#ffe6a4');
            p.box(left,cy+side*54-13,end-left-39,26,12,'#754f2e34');
        }
        // Paired west-facing chevrons are visible even in the full-map view.
        for(let x=144;x<dispatch.x-220;x+=424)for(const dx of [-37,0]) {
            const u=x+dx+ox;
            if(u<-40||u>w+40)continue;
            p.path?.([[u+17,cy-32],[u-17,cy],[u+17,cy+32]],'#fff4c8',13);
        }
    }
    for(const a of garden)if(!overview||a.size>=98)place(a.id,a.x,a.y,a.size);
}

export function plotGround(p:Brush,field:Field,i:number,ox:number,oy:number,place:Place,showCrops:boolean) {
    const {x,y,width:w,height:h,left,top,vertical}=layout.fields[i].plot;
    const rail=i===1?'rgWhiteRail':'rgRail';
    const cx=x+ox,cy=y+oy;
    if(showCrops) {
        if(field.plot.dx>100)p.image('rgTurf',cx,cy-16,w+62,h+68);
        else {
            // Furrows rotate with the planting grid, but the plants themselves stay upright.
            const soil=field.plot.kind+'Soil';
            if(vertical)p.image(soil,cx,cy-12,h+64,w+34,1,Math.PI/2);
            else p.image(soil,cx-6,cy-12,w+65,h+34);
        }
    } else if(!field.open) {
        p.box(left+ox,top+oy,w,h,44,'#48512e50');
        for(let j=0;j<29;j++)place(j%6?'rgBush':'rgFlowers',left+48+(j*177)%(w-96),
            top+65+(j*317)%(h-89),73+j%4*9);
    }
    // Leave a clear opening between the fence ends for the route back to the gate.
    const rails=Math.min(3,Math.floor(w/265));
    for(const side of [-1,1]) {
        for(let j=0;j<rails;j++) {
            const u=x+side*(w/2-50-j*90);
            if(i!==5)place(rail,u,top-62,94);
            if(i!==1)place(rail,u,top+h+58,94);
        }
    }
    if(i===0)place('rgCart',left+118,top+h+119,125);
    if(i===1)place('rgHay',left-102,top+152,137);
    if(i===4||i===6)place('rgRack',left+w+79,top+h-185,119);
}
