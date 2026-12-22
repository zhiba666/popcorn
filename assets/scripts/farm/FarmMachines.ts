import type { Field } from './Farm';
import { layout } from './FarmMap';
import { recipe } from './FarmLine';
import { produce, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';

// Keep the ingredient visible after milling, with a tied cream packet to mark the stage.
export function packet(p:Brush,i:number,x:number,y:number,w:number) {
    const left=x-w*.43,top=y-w*.35;
    p.box(left-2,top-2,w*.86+4,w*.84+4,w*.22,'#86461d');
    p.box(left,top,w*.86,w*.84,w*.21,'#ffe6a4');
    p.box(x-w*.31,y-w*.56,w*.62,w*.21,w*.08,'#edb95a');
    p.box(x-w*.27,y-w*.4,w*.54,w*.12,2,'#b24828');
    produce(p,i,x,y+w*.06,.72*w);
}
function parcel(p:Brush,x:number,y:number) {
    p.box(x-33,y-52,66,54,6,'#813e18');
    p.box(x-29,y-48,58,46,3,'#df8439');
    p.box(x-29,y-48,58,19,3,'#ffcc74');
    p.box(x-7,y-48,14,32,2,'#fff1c9');
    p.box(x+9,y-13,14,5,2,'#9c5223');
}

function meter(p:Brush,x:number,y:number,label:string,progress:number,full=false) {
    p.box(x-95,y-23,190,48,15,'#552f1d');
    p.box(x-92,y-20,184,42,12,full?'#a53c1a':'#164e46');
    p.text(label,x,y-3,21,'#fff6ce',true,'center',168);
    p.box(x-83,y+10,166,8,4,'#092e2c');
    if(progress>0)p.box(x-83,y+10,166*progress,8,4,'#a6ef6a');
}

// Machine positions are centres, including their stock meters. Keep the
// facades upright regardless of which edge feeds the next machine.
function mill(p:Brush,x:number,y:number,i:number,{line}:Field,t:number) {
    const working=line.millProgress>0;
    sprite(p,shadow,x,y+115,258,48,.65);
    p.box(x-111,y+26,222,102,16,'#623e23');
    for(const a of [-101,-10,81])p.box(x+a,y+57,20,64,5,'#c17a3a');
    const shake=working?Math.sin(t*25)*2:0;
    p.box(x-110,y-73+shake,48,73,9,'#364249');
    p.box(x-106,y-70+shake,40,68,6,'#788991');
    p.box(x-118,y-80+shake,62,21,7,'#47545b');
    p.box(x-113,y-77+shake,52,11,5,'#d5ebed');
    if(working) {
        const q=t*1.6%1;
        sprite(p,44,x-97-13*q,y-82-34*q,23+12*q,27+16*q,1-q);
    }
    p.path?.([[x-58,y-65],[x+111,y-65],[x+78,y-8],[x-28,y-8]],'#914722',0);
    p.path?.([[x-50,y-62],[x+103,y-62],[x+73,y-15],[x-22,y-15]],'#ffbc4f',0);
    p.box(x-63,y-71,176,26,13,'#ffdb84');
    p.box(x-56,y-67,162,17,8,'#894318');
    for(let n=0;n<Math.min(4,line.input);n++)
        produce(p,i,x-28+n*36,y-60-(n%2)*4+(working?4*Math.cos(t*9+n):0),46);
    p.box(x-114,y-29,228,118,22,'#16453f');
    p.box(x-108,y-23,216,106,17,'#2b917e');
    p.box(x-105,y-17,210,63,16,'#5ccbb1');
    p.box(x-121,y+60,242,25,9,'#834926');
    p.box(x-116,y+64,232,14,5,'#ffce63');
    p.box(x-123,y-32,246,26,10,'#915421');
    p.box(x-118,y-28,236,15,6,'#ffdd89');
    p.box(x-44,y+84,88,39,7,'#502d1a');
    p.box(x-34,y+91,68,11,5,'#ab703e');
    p.box(x-42,y-10,84,84,42,'#194842');
    p.box(x-36,y-4,72,72,36,'#fff5d5');
    produce(p,i,x,y+32,65);
    for(const s of [-1,1])for(let j=0;j<3;j++)
        p.box(x+s*75-14,y+13+j*14,28,8,4,working&&j===Math.floor(t*7)%3?'#f6fa64':'#1d6458');
    const full=line.output===recipe.capacity;
    const stock='原料 '+line.input+(line.input<recipe.raw?' / '+recipe.raw:'');
    meter(p,x,y-115,full?'出料已满':stock,line.millProgress,full);
    const packets=Math.min(5,line.output);
    if(packets){
        for(let j=0;j<packets;j++)packet(p,i,x-35+(j-(packets-1)/2)*26,y+106,44);
        p.box(x+41,y+89,74,34,10,full?'#a53c1a':'#502d1a');
        p.text(line.output+'/'+recipe.capacity,x+78,y+106,21,'#fff6ce',true,'center',68);
    }
}

function packer(p:Brush,x:number,y:number,{line}:Field) {
    const press=Math.sin(line.packProgress*Math.PI)*16;
    sprite(p,shadow,x,y+112,238,36,.64);
    p.box(x-111,y-68,222,186,20,'#783923');
    p.box(x-104,y-60,208,170,15,'#ef8d3b');
    p.box(x-88,y-30,176,126,8,'#a8542b');
    p.box(x-83,y-24,166,113,6,'#633827');
    p.box(x-23,y-43,46,34+press,6,'#b0c8ce');
    p.box(x-70,y-14+press,140,21,8,'#773c27');
    p.box(x-66,y-10+press,132,13,6,'#fbc149');
    p.box(x-118,y-72,236,45,16,'#883e20');
    p.box(x-111,y-67,222,33,13,'#ffd36b');
    p.box(x-101,y-64,202,9,4,'#fff5be');
    for(const s of [-1,1])p.box(x+s*88-7,y-54,14,14,7,'#bd6626');
    if(line.packing)parcel(p,x,y+78);
    p.box(x-120,y+78,240,40,16,'#35444e');
    for(let k=-3;k<=3;k++) {
        p.box(x+32*k-13,y+84,26,26,13,'#95afb8');
        p.box(x+32*k-6,y+91,12,12,6,'#445367');
    }
    const stock=line.packing<recipe.box?'装箱 '+line.packing+' / '+recipe.box:'待装 '+line.packing;
    meter(p,x,y-105,stock,line.packProgress);
}

function ghost(p:Brush,x:number,y:number,wide:boolean,label:string) {
    const w=wide?236:214;
    p.box(x-w/2-4,y-90,w+8,209,22,'#66442470');
    p.box(x-w/2,y-86,w,201,20,'#fff2c38a');
    if(wide) {
        p.box(x-98,y-136,43,69,7,'#77523872');
        p.path?.([[x-42,y-125],[x+95,y-125],[x+75,y-78],[x-23,y-78]],'#bf8423ac',0);
    }
    p.box(x-w/2-7,y-81,w+14,28,11,'#fff4bbae');
    p.box(x-49,y+61,98,57,10,'#7e492660');
    p.text(label,x,y+1,30,'#77421e');
}

function conveyor(p:Brush,field:Field,i:number,ox:number,oy:number,overview:boolean) {
    const {mill:a,packer:b}=layout.fields[i];
    const dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
    const start=(dx?a.w:a.h)/2, end=(dx?b.w:b.h)/2;
    const length=Math.hypot(b.x-a.x,b.y-a.y)-start-end;
    const x=ox+a.x+dx*start,y=oy+a.y+dy*start;
    // Along-track distances always increase from mill to packer. Extend the
    // frame under the two housings, but draw moving packets only in the gap.
    function strip(at:number,len:number,width:number,r:number,color:string) {
        const w=dx?len:width,h=dx?width:len;
        p.box(x+dx*at-w/2,y+dy*at-h/2,w,h,r,color);
    }
    strip(length/2,length+70,66,12,'#273844');
    if(!overview) {
        strip(length/2,length+60,56,8,'#f5c65d');
        strip(length/2,length+56,43,7,'#576c75');
        for(let at=-10;at<length+24;at+=22)strip(at,12,38,5,'#91a4ae');
    }
    for(const u of field.line.beltProgress) {
        const at=22+u*(length-44);
        if(overview)strip(at,44,44,7,'#ffe5a5');
        else packet(p,i,x+dx*at,y+dy*at,45);
    }
}

export function machines(p:Brush,field:Field,i:number,ox:number,oy:number,t:number,_shipped:number,overview=false) {
    const {mill:a,packer:b}=layout.fields[i];
    const {line}=field;
    if(line.belt)conveyor(p,field,i,ox,oy,overview);
    if(overview) {
        for(const pack of [false,true]){
            const machine=pack?b:a, built=pack?line.packer:line.mill;
            const u=machine.x+ox,v=machine.y+oy;
            p.box(u-116,v-98,232,210,25,built?'#623d1b':'#73562a70');
            p.box(u-102,v-76,204,161,18,!built?'#ffe8b898':pack?'#e88134':'#258a78');
            if(!built)continue;
            p.box(u-120,v-109,240,59,18,'#ffcd62');
            p.box(u-56,v+54,112,49,6,'#552d19');
            if(pack)parcel(p,u,v+35);
            else produce(p,i,u,v+3,99);
        }
        return;
    }
    if(line.mill)mill(p,a.x+ox,a.y+oy,i,field,t);
    else ghost(p,a.x+ox,a.y+oy,true,'加工机');
    if(line.packer)packer(p,b.x+ox,b.y+oy,field);
    else ghost(p,b.x+ox,b.y+oy,false,line.mill?'装箱机':'装箱机 · 锁定');
}

// Drawing the routes together keeps boxes visible when their source field
// has scrolled off-screen. Every line can send a box on the same frame.
const routes=layout.fields.map(({transfer})=>{
    let length=0;
    const nodes=transfer.map(({x,y},k)=>{
        if(k)length+=Math.hypot(x-transfer[k-1].x,y-transfer[k-1].y);
        return {x,y,at:length};
    });
    return {nodes,length};
});

export function drawTransfers(p:Brush,ox:number,oy:number,t:number,shipped:readonly number[],overview:boolean) {
    for(const [area,{nodes,length}] of routes.entries()){
        const u=(t-shipped[area])/.56;
        if(!(u>=0 && u<1))continue;
        const d=u*length;
        let k=1;
        while(k<nodes.length-1 && d>nodes[k].at)k++;
        const a=nodes[k-1],b=nodes[k],mix=(d-a.at)/(b.at-a.at);
        const x=ox+a.x+(b.x-a.x)*mix,y=oy+a.y+(b.y-a.y)*mix;
        if(!overview)sprite(p,shadow,x,y+21,71,23,.45);
        parcel(p,x,y+24-Math.sin(u*Math.PI)*22);
        if(!overview)sprite(p,spark,x+34,y-32,32,32,1-u,u*6);
    }
}

// This queue only drives the animation; it never holds up another box.
export function truck(p:Brush,x:number,y:number,area:number,phase:number) {
    p.box(x-160,y-45,320,95,28,'#8047214d');
    p.box(x-158,y-50,316,92,27,'#cf975c');
    for(let i=-3;i<=3;i++)p.box(x+i*42-12,y+26,24,7,3,'#f8dfa5');

    // The cab faces west. Wait for the incoming box, drive beyond the
    // western camera margin, then reverse an empty truck back into the bay.
    const loaded=phase>=.30 && phase<.69;
    const offset=phase<.69?Math.max(0,(phase-.34)/.35)**2:((1-phase)/.31)**2;
    x-=offset*(layout.dispatch.x+520);
    y+=66;
    sprite(p,shadow,x,y,287,48,.67);
    p.box(x-122,y-62,248,55,16,'#3d3f44');
    p.box(x-103,y-127,91,110,18,'#8d331e');
    p.box(x-98,y-121,81,96,14,'#ed5736');
    p.box(x-103,y-134,96,19,10,'#ff8561');
    p.box(x-97,y-111,67,50,9,'#642b25');
    p.box(x-92,y-106,57,40,7,'#6acee4');
    p.path?.([[x-82,y-76],[x-65,y-99]],'#d2ffff',6);
    p.box(x-67,y-110,6,49,2,'#803923');
    p.box(x-128,y-71,36,47,11,'#ec4f32');
    p.box(x-130,y-62,16,19,5,'#ffef90');
    p.box(x-139,y-36,34,14,5,'#dfdbbd');
    p.box(x-10,y-122,138,99,8,'#8d461e');
    for(let j=0;j<3;j++) {
        p.box(x-6,y-118+j*30,130,27,4,'#ec9f39');
        p.box(x-5,y-117+j*30,128,8,3,'#ffde84');
    }
    for(const u of [2,105])p.box(x+u,y-124,11,94,3,'#a7602b');
    if(loaded) {
        parcel(p,x+59,y-111);
        produce(p,area,x+59,y-78,59);
    }
    for(const u of [-74,78]) {
        p.box(x+u-25,y-37,50,50,25,'#312a30');
        p.box(x+u-15,y-27,30,30,15,'#d4d1c1');
        p.box(x+u-8,y-20,16,16,8,'#655962');
    }
}
