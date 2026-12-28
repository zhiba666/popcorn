import type { SkinAtlas } from '../Decor';
import { layout, roads } from './FarmMap';
import type { Field, Spot } from './Farm';
import type { Brush } from './FarmSprites';
import { valleyEdge, edgeArt } from './FarmEdge';
import { paddy, boardwalk, paddyArt } from './FarmPaddy';
import { fallow, fallowArt } from './FarmFallow';

export const valleyArt: SkinAtlas = {
    ...edgeArt, ...paddyArt, ...fallowArt,
    pondRipple: {page:'duck-pond',rect:[4,4,378,134]},
    harvestPlaza: {page:'harvest-plaza',rect:[0,0,896,896]},
    cornBed:   {page:'corn-land',rect:[12,4,1256,505]},
    farmTrack: {page:'corn-land',rect:[4,516,1272,278]},
    cornApron: {page:'corn-land',rect:[4,800,368,368]},
    farmBend: {page:'corn-land',rect:[380,800,315,315]},
    cornVerge: {page:'corn-land',rect:[832,805,422,60]},
    farmJunction: {page:'corn-land',rect:[832,880,252,220]},
    mainJunction: {page:'corn-land',rect:[1091,1014,184,115]},
    meadowDaisies: {page:'corn-land',rect:[1091,887,184,114]},
};

type Visible = (x:number,y:number,size:number)=>boolean;
type Place = (id:string,x:number,y:number,width:number)=>void;
const {dispatch,truck}=layout;
const corn=layout.fields[0];
const rice=layout.fields[4];
const pond={x:230,y:rice.plot.top+77,width:389};
const garden:{id:string;x:number;y:number;size:number}[]=[];

// The open west end brackets the truck lane with a grove and a small pond.
for(const [x,y,size] of [[69,222,160],[357,182,177],[209,156,146],[31,452,129],
    [412,324,125],[99,2091,169],[312,2166,177],[411,2075,119],
    [layout.width-105,302,130],[layout.fields[2].plot.x-156,206,132],
    [layout.fields[6].plot.x+134,2118,121]]) {
    garden.push({id:'rgTree',x,y,size},{id:'rgBush',x:x-size*.33,y:y+8,size:size*.48},
        {id:'rgFlowers',x:x+size*.23,y:y+22,size:size*.37});
}
for(const [x,y] of [[121,truck.y-170],[87,layout.office.y+45],[pond.x+162,pond.y+68],
    [pond.x-47,pond.y+184],[layout.width-45,truck.y+57],[layout.width-36,layout.office.y-42]]) {
    garden.push({id:'rgStone',x:x-12,y,size:65},{id:'rgFlowers',x:x+30,y:y+8,size:56});
}

// Keep the working props on the outer bank even when a bed changes size.
function landmark(area:number,id:string,w:number,dx=0) {
    const {plot}=layout.fields[area];
    const y=plot.y<dispatch.y?plot.top-58:plot.top+plot.height+w+14;
    return {area,id,w,x:plot.x+dx,y};
}
const landmarks = [
    landmark(0,'cornRack',156,-130),landmark(1,'dairyTrough',159),
    landmark(2,'caneSpout',147,18),landmark(3,'berryStand',154),
    landmark(4,'riceRack',158,-130),landmark(5,'nutBasket',143),
    landmark(6,'wheatCart',136,-24),landmark(7,'cocoaTable',147,-35),
    landmark(7,'hibiscus',95,91),
];
for(const [i,{id}] of landmarks.entries()) {
    valleyArt[id]={page:'harvest-decor',rect:[6+i%3*320,6+Math.floor(i/3)*320,308,308]};
}

// Plan the road sprites once in world space. The painted surface and the
// movement bonus use the same centre lines, including the sloped office path.
type Track = {
    id: string; x: number; y: number; w: number; h: number;
    angle: number; flip: boolean; rx: number; ry: number;
    crop?: [number, number, number, number];
};
const tracks: Track[] = [];
function track(id: string, x: number, y: number, w: number, h: number, angle = 0, flip = false, crop?: Track['crop']) {
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    tracks.push({ id, x, y, w, h, angle, flip, crop, rx: (c*w + s*h)/2, ry: (c*h + s*w)/2 });
}

const [, avenue, ...lanes] = roads;
const [west, east] = avenue.points;
for (const lane of lanes) {
    const [[x, y], [u, v]] = lane.points, d = lane.width;
    const length = Math.hypot(u-x, v-y), angle = Math.atan2(v-y, u-x);
    // The centres of the wheel ruts are just below the sprite midpoint.
    // Pin them to the bonus lanes in both orientations. Crop the grassy cap
    // at every junction so it cannot stick through the crossing road.
    const shift = .09 * d;
    const branch = x === u;
    const cross = y === v;
    const joined = (at: number) => lanes.some(r => r.points.every(q => q[1] === at));
    const cutLeft = cross || (branch && joined(y));
    const cutRight = branch && joined(v);
    const cells = Math.max(1, Math.round(length / (d * 6)));
    for (let i = 0; i < cells; i++) {
        const left = i || cutLeft ? 158 : 0, right = i + 1 < cells || cutRight ? 158 : 0;
        const a = i * length / cells + (i ? -1 : cutLeft ? (cross ? 54 : 78) : -d * .58);
        const b = (i + 1) * length / cells + (i + 1 < cells ? 1 : cutRight ? -78 : d * .58);
        const q = (a + b) / (2 * length);
        const flip = !!(i % 2);
        track('farmTrack', x + (u-x)*q + shift * Math.sin(angle), y + (v-y)*q - shift * Math.cos(angle),
            b - a, d*1.42, angle, flip, [flip ? right : left, 0, 1272 - left - right, 278]);
    }
}
const end = east[0] + avenue.width*.52;
track('cartWay', (west[0]+end)/2, west[1], end-west[0], avenue.width*1.25);
// The T pieces keep both sets of ruts aligned. Their anchor is the
// centre of the horizontal lane, not the middle of the rectangular frame.
for (const {points:[[x,y],[u,v]], width} of lanes) {
    if (y === v || x !== u) continue;
    for (const {points:[[a,b],[c,e]],width:cross} of lanes) {
        if (b !== e || x < a || x > c || b < y || b > v) continue;
        const side = b === y ? 1 : -1;
        if (x === a) {
            // The bend opens to the right, with its axle at (33%,34%).
            const w = width * 2.43, h = cross * 2.24;
            track('farmBend', x + w * .175, b + side * h * .164, w, h,
                side === 1 ? 0 : Math.PI, side === -1);
        } else {
            const h = cross * 2.04;
            track('farmJunction', x, b + side * h * .286, width * 2.54, h,
                side > 0 ? Math.PI : 0, side > 0);
        }
    }
    if (y < west[1] && v > west[1]) for (const side of [-1,1])
        track('mainJunction', x, west[1]+side*avenue.width*.54, width * 2.38, 184, side>0 ? Math.PI : 0);
}
for (const [x,y,w] of [[467,623,88],[475,1596,81],[987,916,72],[1496,1328,78],
    [2022,910,71],[2446,1312,96],[592,1384,62],[1571,510,83],[2073,1723,93]]) {
    track('meadowDaisies', x, y, w, w * .62, .16 * Math.sin(x), x % 2 === 0);
}
track('loadingDeck', truck.x - 199, truck.y-20, 736, 236);

function roadsAndTrails(p:Brush, ox:number, oy:number, w:number, h:number, bleed:number, t:number) {
    for (const a of tracks) {
        const x = a.x + ox, y = a.y + oy;
        if (x + a.rx < 0 || x - a.rx > w || y + a.ry < -bleed || y - a.ry > h) continue;
        p.image(a.id, x, y, a.w, a.h, 1, a.angle, a.flip, undefined, a.crop);
    }
    const x = truck.x - 207 + ox, y = truck.y + oy;
    if (x < -75 || x > w+75 || y < -bleed-40 || y > h+40) return;
    const pulse = Math.sin(t * 3.4);
    for (const side of [-1, 1]) {
        p.image('compassArrow', x+side*22-5*pulse, y, 52, 58, .83-.17*side*pulse, Math.PI);
    }
}

const wings = [0, 1, 2, 1];
function butterfly(p: Brush, x: number, y: number, t: number) {
    const cycle = t * 1.23, lift = Math.sin(2.1*cycle);
    const dx = 48 * Math.sin(cycle), dy = 22 * Math.sin(2*cycle);
    const h = 26 + 8 * lift;
    const angle = Math.atan2(Math.cos(cycle)*48, -Math.cos(2*cycle)*44);
    p.image('farm32', x + dx, y + dy, 26, 11, .32);
    p.image('flutter' + wings[Math.floor(t * 16) % 4], x + dx, y + dy - h, 39, 32, 1, angle);
}

// The decorative pond is shallow enough to cross. Its outer stones stay dry.
export function pondDepth(spot: Spot) {
    const dx = (spot.x - pond.x) / 157, dy = (spot.y - pond.y - 12) / 96;
    return Math.min(1, Math.max(0, (1 - dx * dx - dy * dy) * 2.25));
}

function pondLife(p: Brush, x: number, y: number, t: number, visitor: Spot) {
    p.image('millPond', x, y, pond.width, pond.width * 326 / 448);
    const phase = t * .71, dive = t % 7.7;
    const dx = x - 20 + Math.sin(phase) * 55, dy = y + 20 + 12 * Math.sin(2*phase);
    const swimming = Math.cos(phase) > 0;
    // Submerge as the farmer wades past. Keep the wake running underneath.
    const distance = Math.hypot(visitor.x - pond.x - (dx - x), visitor.y - pond.y - (dy - y));
    const surface = Math.min(1, Math.max(0, (distance - 48) / 56));
    const frame = distance < 95 ? 3 : distance < 120 ? 2 : dive > 4.9 && dive < 5.96 ? (dive < 5.18 || dive > 5.79 ? 2 : 3)
        : dive % 3.51 > 3.33 ? 1 : 0;
    for (const offset of [0, .5]) {
        const age = (t * .93 + offset) % 1;
        const size = 42 + age * 61;
        p.image('pondRipple', dx - (swimming ? 15 : -15)*age, dy, size, size*.29, .8*Math.sin(Math.PI*age));
    }
    const bob = Math.sin(phase*6) * 1.8;
    // Submerge from the bottom up. Reuse a small set of crops across visits.
    const rows = frame === 3 ? Math.round(6 * surface) * 9 : frame === 2 ? 62 : 70;
    if (rows >= 18) {
        const h = rows * 54 / 78;
        p.image('swim' + frame, dx, dy + 2 + bob - h/2, 58, h, 1, 0, !swimming,
            undefined, [0, 0, 84, rows]);
    }
    p.image('pondRipple', dx, dy, 74, 16, .83);
    // A dip and a resurfacing push separate wave fronts across the pond.
    const water = dive < 5.66 ? dive - 5.07 : dive - 5.77;
    if (surface === 1 && water > 0 && water < .49) {
        const u = water / .49, splash = Math.sin(Math.PI * u);
        p.image('pondSplash', dx, dy - 8, 48 + 63*u, 26 + 23*splash, 1 - u*u);
        for (const side of [-1, 1]) {
            p.image('dewDrop', dx + side * (20 + 41*u), dy - 7 - (34 + side*7)*splash,
                9, 14, 1-u*u, side*(u*2.6-1.2));
        }
    }
}

export function valley(p:Brush,ox:number,oy:number,w:number,h:number,bleed:number,
                       t:number,fields:readonly Field[],visible:Visible,place:Place,player:Spot) {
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
        // The mill pad becomes available one visit before the crop plot.
        const field=fields[mill.area],open=field.line.mill||field.canBuild();
        const pad=mill.area===0||mill.area===4?'cornApron':'rgApron';
        p.image(pad,x+ox,y+oy,320,323,open?1:.22);
        if(!open){
            place('rgBush',x+54,y+54,122);
            place('rgStone',x-61,y+10,80);
        }
    }
    roadsAndTrails(p,ox,oy,w,h,bleed,t);
    if(inView(dispatch.x,dispatch.y,250,250))
        p.image('harvestPlaza',dispatch.x+ox,dispatch.y+oy,500,500);
    if(inView(pond.x,pond.y,pond.width/2,pond.width/2)) pondLife(p,pond.x+ox,pond.y+oy,t,player);
    if(inView(277,526,80,90)) butterfly(p,277+ox,526+oy,t);
    if(inView(2350,2140,80,90)) butterfly(p,2350+ox,2140+oy,t+1.7);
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
const fences=layout.fields.map(({plot,mill},area)=>{
    const {x,left,top,width,height,gap}=plot;
    const l=left-12,r=left+width+12,n=top-17,s=top+height+21;
    const rails:Rail[]=[];
    function span(x:number,y:number,length:number,vertical:boolean) {
        // End a gate at the corner post if there is no room for a half rail.
        if(length>=50)rails.push({x,y,length,vertical});
    }
    for(const side of [l,r])span(side,n,s-n,true);
    for(const y of [n,s]) {
        const interior=area<4?y===s:y===n;
        // The inbound edge opens directly onto the intake. Narrow plots
        // leave the corner unobstructed for the gate.
        const cuts:{lo:number;hi:number}[]=[];
        if(gap)cuts.push({lo:x-gap/2-8,hi:x+gap/2+8});
        if(interior){
            const end=mill.x+80;
            cuts.push({lo:gap?x:mill.x-80,hi:end});
        }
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
    const beam: [number, number, number, number] = [45, 22, 70, 22];
    for(const {x,y,length,vertical} of fences[i]) {
        const u=x+ox,v=y+oy;
        if(vertical) {
            p.image(rail,u,v+length/2-23,length,18,1,Math.PI/2,false,undefined,beam);
            const n=Math.max(1,Math.round(length/110));
            for(let j=0;j<=n;j++)p.image(rail,u,v+j*length/n-24,20,52,1,0,false,undefined,post);
        } else {
            const n=Math.max(1,Math.round(length/75));
            // Weather a short stretch of the rear fence until the plot is reclaimed.
            const broken=y<layout.fields[i].plot.y ? Math.floor((n-2)*(i%2 ? .67 : .33)) : -1;
            for(let j=0;j<n;j++) {
                if(j===broken && (!open || age<.26)) {
                    const w=length/n*2.26;
                    const old=white?'rgBrokenWhiteRail':'rgBrokenRail',cx=x+ox+(j+1)*length/n;
                    const h=w*96/308;
                    if(!open||age<=0) p.image(old,cx,v-h*.45,w,h);
                    else {
                        // The posts loosen and tip away from the break. Only
                        // two fixed cutouts are needed throughout the repair.
                        for(const side of [-1,1]) {
                            const u=Math.min(1,age/(side<0?.23:.26));
                            if(u>=1)continue;
                            p.image(old,cx+side*w*(.25+.07*u),v-h*.45-10*u+24*u*u,
                                w*.5,h,1-u*u,side*u*.41,false,undefined,[side<0?0:154,0,154,96]);
                        }
                    }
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
    if(!planted)fallow(p,field,ox,oy,0,time);
    else if(gap) {
        const bed=(w-gap)/2;
        for(const side of [-1,1]) {
            const center=cx+side*(bed+gap)/2;
            if(kind==='rice')paddy(p,center,cy,bed,h,side>0,time);
            else {
                // Rotate the old wide soil artwork only. Plants stay upright.
                p.image('cornBed',center,cy,h+36,bed+22,1,Math.PI/2,side>0);
                for(const edge of [-1,1])
                    p.image('cornVerge',center,cy+edge*(h/2+12),bed+4,27,.92,
                        edge>0?Math.PI:0,side>0);
            }
        }
    } else {
        const turf=kind==='milk'||kind==='nut'||kind==='cocoa';
        const ground=kind==='milk'?'rgTurf':kind+(turf?'Turf':'Soil');
        p.image(ground,cx,cy-5,w+48,h+51);
    }
    if(kind==='rice'&&planted)boardwalk(p,cx,cy,h+34,gap);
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
