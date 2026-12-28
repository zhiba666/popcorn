import { meter } from '../Ui';
import { clamp, depth, flightSeconds, harvestKinds, pickupSeconds } from './Farm';
import type { Farm, Field, Reward, Spot } from './Farm';
import { cropSizes, pivots } from './FarmData';
import { fields, gridIndex } from './FarmMap';
import { fieldArt, milkOffset, stripId } from './FarmFieldArt';
import { anchored, produce, riceHeight, riceStalk, riceStrip, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';
import { W } from '../Viewport';
import { reachHeight, type Handful } from './FarmRaccoon';

const scythe=48, slash=49, straw=50, leaf=55;

// Fixed source rectangles let Creator reuse the same few frames. Rotate each
// moving part around a joint in atlas pixels, leaving feet and roots planted.
type Rect = [number,number,number,number];
const hazelTrunk:Rect=[58,120,50,40], hazelCrown:Rect=[0,0,158,126];
const cocoaTrunk:Rect=[58,115,50,40], cocoaCrown:Rect=[0,0,160,121];
// Attachment points on the ripe artwork, in the same coordinates as the crown.
const nutClusters=[[43,94],[125,82],[78,41]];
const cocoaPods=[[48,94],[109,93],[70,73]];
const podTilts=[.37,-.35,-.07];

// Buds use the same attachment points as the fruit that will drop. Keep them
// smaller and quieter than the ripe clusters until the harvest actually resets.
function fruitBuds(p:Brush,hazel:boolean,x:number,y:number,size:number,flip:boolean,alpha:number,growth:number) {
    const points=hazel?nutClusters:cocoaPods;
    const scale=size/160,side=flip?-1:1;
    const id=hazel?'rgHazel':'rgCocoa';
    const root=cropSizes[id][1]*pivots[id][1];
    for(const [i,[u,v]] of points.entries()) {
        const phase=clamp(growth*1.4-i*.2,0,1);
        if(phase<=0)continue;
        const k=scale*(.2+.48*phase);
        p.image(hazel?'hazelCluster':'cacaoPod',x+side*(u-80)*scale,y+(v-root)*scale,
            (hazel?38:31)*k,(hazel?37:50)*k,alpha*phase*.88,
            hazel?0:side*podTilts[i],hazel?(i===1)!==flip:flip);
    }
}

function variation(row:number,col:number) {
    return Math.sin(row*171+col*37+7+Math.sin(3*row+col*5)*6);
}

function part(p:Brush,id:string,x:number,y:number,size:number,alpha:number,flip:boolean,
    rect:Rect,angle=0,jointX=0,jointY=0) {
    const [w,h]=cropSizes[id], [u,v,a,b]=rect, [px,py]=pivots[id];
    const scale=size/w, sign=flip?-1:1;
    const dx=u+a/2-jointX, dy=v+b/2-jointY;
    const c=Math.cos(angle),s=Math.sin(angle);
    const cx=jointX-px*w+dx*c-dy*s, cy=jointY-py*h+dx*s+dy*c;
    p.image(id,x+sign*scale*cx,y+scale*cy,a*scale,b*scale,alpha,angle*sign,flip,undefined,rect);
}

// Use the same hoof anchor as rgCow. Each expression is a complete head
// rotating around (103, 57) on the body, nine pixels left of the face centre.
function calf(p: Brush, x: number, y: number, size: number, alpha: number, flip: boolean,
              head: 'cowHead' | 'cowSleep' | 'cowGraze' | 'cowSmile', turn: number) {
    const scale = size / 160, side = flip ? -1 : 1;
    const cy = y - 123 * (pivots.rgCow[1] - .5) * scale;
    const angle = turn * side, c = Math.cos(angle), s = Math.sin(angle);
    sprite(p, 'cowBody', x, cy, size, 123 * scale, alpha, 0, flip);
    sprite(p, head, x + (23 * side + 9 * side * c + 14 * s) * scale,
        cy + (-4.5 + 9 * side * s - 14 * c) * scale, 94 * scale, 79 * scale, alpha, angle, flip);
}

function cowReaction(p:Brush,x:number,y:number,size:number,alpha:number,flip:boolean,age:number) {
    const u=age/.5, nod=Math.sin(3*Math.PI*u)*(1-u);
    const turn=.29*nod-.11*Math.sin(Math.PI*u);
    // Both layers scale about the hooves. The head follows a second joint at the neck.
    const body=size*(1-.048*nod);
    calf(p, x, y, body, alpha, flip, u > .17 && u < .84 ? 'cowSmile' : 'cowHead', turn);
    if(u<.75) {
        const side=flip?-1:1, glint=Math.sin(Math.PI*u/.75);
        sprite(p,spark,x+side*size*(.37+.12*u),y-size*(.57+.31*u),19,24,glint,3*u);
    }
}

// Work from both ends of the milk timer. Returning to this field, or loading
// a save, resumes the right pose without scheduling a separate animation.
function restCalf(p: Brush, x: number, y: number, size: number, alpha: number, flip: boolean,
                  elapsed: number, left: number, rhythm: number) {
    const age = Math.min(elapsed - .5, left);
    const chew = rhythm > 4.9 && rhythm < 7.15;
    const id = age < .16 ? 'cowKneel' : age < .39 ? 'cowSit' : chew ? 'cowNibble' : 'cowNap';
    const [, , w, h] = fieldArt[id].rect;
    const settle = clamp(age / .39, 0, 1);
    const breath = Math.sin(rhythm * Math.PI * 2 / 2.9);
    const width = size * (id === 'cowSit' ? .93 : .97);
    const height = width * h / w * (1 + .021 * breath - .06 * Math.sin(Math.PI * settle));
    sprite(p, id, x, y - .49 * height, width, height, alpha, 0, flip);
}

function crownAngle(hazel:boolean,age:number) {
    const u=age/flightSeconds;
    // Nuts rattle loose. A heavier pod pulls the branch down before it springs back.
    if(hazel)return .24*Math.sin(6*Math.PI*u)*(1-u)**1.4;
    if(u<.2)return .19*Math.sin(u*2.5*Math.PI);
    return .19*Math.cos((u-.2)*14)*((1-u)/.8)**1.65;
}

function treeReaction(p:Brush,id:string,x:number,y:number,size:number,alpha:number,flip:boolean,age:number) {
    const hazel=id==='rgHazelBare';
    const angle=crownAngle(hazel,age);
    part(p,id,x,y,size,alpha,flip,hazel?hazelTrunk:cocoaTrunk);
    part(p,id,x,y,size,alpha,flip,hazel?hazelCrown:cocoaCrown,angle,80,hazel?123:118);
}

// Save slots and workers follow the original planting order. Draw back to front
// instead, and reuse the same index for the crop, drop and durability passes.
const paintOrders=new WeakMap<Field['plants'],number[]>();
function paintOrder(plants:Field['plants']) {
    let order=paintOrders.get(plants);
    if(!order) {
        order=plants.map((_,i)=>i).sort((i,j)=>plants[i].y-plants[j].y || plants[i].x-plants[j].x);
        paintOrders.set(plants,order);
    }
    return order;
}
function firstVisible(plants:Field['plants'],order:number[],y:number) {
    let lo=0,hi=order.length;
    while(lo<hi) {
        const mid=(lo+hi)>>>1;
        if(plants[order[mid]].y<y)lo=mid+1;
        else hi=mid;
    }
    return lo;
}

export function crops(p:Brush,farm:Farm,field:Field,area:number,ox:number,oy:number,top:number,bottom:number,width=W) {
    const {plot,plants}=field, {player,clock}=farm, crop=fields[area].crop;
    const sparse=plot.dx>100,rice=plot.kind==='rice';
    const secondary=plot.kind==='cane'||plot.kind==='wheat'||plot.kind==='berry';
    // Longer cycles spend their last third unfurling.
    const sproutTime=secondary?plot.grow/3:8;
    const order=paintOrder(plants);
    const start=firstVisible(plants,order,top-oy-24);
    const end=firstVisible(plants,order,bottom-oy+crop.width+24);
    for(let i=start;i<end;i++) {
        const j=order[i],a=plants[j],x=a.x+ox,y=a.y+oy;
        if(x>width+crop.width)continue;
        const row=Math.floor(j/plot.cols),col=j%plot.cols;
        const left=Math.max(0,a.readyAt-clock);
        const distant=Math.abs(a.y-player.y)>150 || Math.abs(a.x+plot.dx*1.5-player.x)>270;
        // Plant indices increase to the right. A partial last group cannot
        // borrow the first plants of the following row across an aisle.
        if(!sparse && col%4===0 && col+3<plot.cols && distant && (!left || left>sproutTime)) {
            const cut=left>0;
            let same=true;
            for(let n=1;n<4;n++)if(cut?plants[j+n].readyAt<=clock+sproutTime:plants[j+n].readyAt>clock)same=false;
            if(same) {
                const id=rice?riceStrip(row,col,!cut):stripId(area,!cut);
                const w=rice?4*plot.dx:cropSizes[id][0];
                let h=rice?riceHeight(!cut):cropSizes[id][1];
                if(!cut&&plot.kind==='wheat')
                    h*=1+.038*Math.sin(clock*3-col*.35-row*.5);
                const cx=x+plot.dx*1.5;
                if(cx+w*.5>=0)p.image(id,cx,y-h*.5,w,h);
                i+=3;
                continue;
            }
        }
        if(x < -crop.width)continue;
        const hitAge=clock-a.hitAt;
        const recoil=!left&&a.damage&&hitAge>=0&&hitAge<.21
            ? Math.sin(hitAge*30)*(1-hitAge/.21)*(a.x<player.x?-1:1) : 0;
        if(rice) {
            const growing=left>0 && left<8;
            const size=growing?.22+.78*(1-left/8):1;
            const sway=distant||left>=8?0:.075*Math.sin(clock*3-col*.6-row*.4);
            riceStalk(p,x,y,row,col,left,sway+.19*recoil,size);
            continue;
        }
        const elapsed=Math.max(0,a.cycle-left);
        if(sparse) {
            const mix=variation(row,col);
            const cow=plot.kind==='milk';
            const px=x+(cow?Math.sin(row*43+col*7)*11:0);
            const py=y+(cow?Math.sin(col*71+row*4)*7:0);
            const size=crop.width*(1+mix*(cow ? .1 : .052));
            const covers=player.y<a.y && a.y-player.y<size && Math.abs(player.x-a.x)<size*.52;
            const recovery=clamp(1-left/(a.cycle*.5),0,1);
            const alpha=covers ? .44 : 1;
            sprite(p,shadow,px,py,size*1.15,size*.28);
            const rhythm = (farm.visualClock + j * 2.19) % 8.7;
            const blink = rhythm > 2.37 && rhythm < 2.52;
            const chew = rhythm > 5.12 && rhythm < 6.56;
            if(cow && elapsed<.5) {
                cowReaction(p,px,py,size,alpha,mix<0,elapsed);
            } else if (cow && left) {
                restCalf(p, px, py, size, alpha, mix < 0, elapsed, left, rhythm);
            } else if (cow && (blink || chew) && !a.damage) {
                const dip = blink ? .08 : .19 + .08 * Math.sin((rhythm - 5.12) * 16);
                calf(p, px, py, size, alpha, mix < 0, blink ? 'cowSleep' : 'cowGraze', dip);
            } else if(!cow && elapsed<flightSeconds) treeReaction(p,crop.cut,px,py,size,alpha,mix<0,elapsed);
            else anchored(p,left?crop.cut:crop.ripe,px,py,size,alpha,recoil*(cow ? .034 : .067),mix<0);
            if(!cow && left && recovery>0)
                fruitBuds(p,plot.kind==='nut',px,py,size,mix<0,alpha,recovery);
            if(cow&&!left&&!a.ground) {
                produce(p,area,x+milkOffset.x,y+milkOffset.y,33);
            }
        } else if(left) {
            if(left<sproutTime) {
                const t=1-left/sproutTime;
                const variant=((row*13)^(col*7))%3;
                const id=plot.kind+'Sprout'+variant;
                const [, , sw, sh]=fieldArt[id].rect;
                const w=plot.kind==='berry'?58+9*t:plot.kind==='corn'?14+29*t:26+24*t;
                const h=w*sh/sw;
                p.image(id,x,y-h/2,w,h,1,0,secondary&&!!(col%2));
            } else if(plot.kind==='berry' && elapsed<.32) {
                const u=elapsed/.32, pulse=Math.sin(2*Math.PI*u)*(1-u);
                anchored(p,crop.cut,x,y,crop.cutWidth*(1-.14*pulse),1,.12*pulse,!!(col%2));
            } else anchored(p,crop.cut,x,y,crop.cutWidth,crop.cutOpacity,0,!!(col%2));
        } else {
            const near=Math.abs(a.y-player.y)<147 && Math.abs(a.x-player.x)<159;
            const sway=plot.kind==='wheat' ? .14*Math.sin(clock*4-col*.7-row*.4) :
                near ? Math.sin(clock*3+j)*.032 : 0;
            anchored(p,crop.ripe,x,y,crop.width,1,sway+recoil*(plot.kind==='berry' ? .11 : .19),!!(col%2));
        }
    }
    // Draw after the whole canopy, including four-plant strips. Group shadows
    // separately so a full field does not swap sprite sheets at every plant.
    for(let pass=0;pass<2;pass++)for(let i=start;i<end;i++) {
        const j=order[i],plant=plants[j];
        if(!plant.ground)continue;
        const x=plant.x+ox,y=plant.y+oy;
        if(x < -90 || x>width+90 || y>bottom+176)continue;
        const size=dropSize(area,plant.ground);
        if(!pass) {
            sprite(p,shadow,x,y+1,size*1.26,size*.41);
            continue;
        }
        const age=Math.max(0,clock+plant.cycle-plant.readyAt);
        // A partial pickup leaves a pile, but only the collected share breaks free.
        if(age<settled && !inFlight(farm,plant)) {
            const detail=Math.abs(plant.x-player.x)<280 && Math.abs(plant.y-player.y)<220;
            drop(p,area,Math.floor(j/plot.cols),j%plot.cols,x,y,age,size,detail);
        } else produce(p,area,x,y-size*.36,size);
    }
    // Draw bars above the whole canopy, including plants batched into one strip.
    const bar=sparse?60:Math.min(38,plot.dx-6);
    for(let i=start;i<end;i++) {
        const plant=plants[order[i]],x=plant.x+ox;
        if(plant.readyAt>clock || x < -bar || x>width+bar)continue;
        const health=farm.durability(plant);
        if(health<=0 || health>=1)continue;
        const y=plant.y+oy-(sparse ? crop.width*.9 : crop.width*.77);
        meter(p,x-bar/2,y,bar,health,6,health<.34?'Coral':'Gold');
    }
}

// A pile remains a single ingredient even after several growth cycles.
function dropSize(area:number,count=1) {
    const limit=Math.min(54,fields[area].plot.dy+1);
    return limit * (count === 1 ? .76 : count === 2 ? .9 : 1);
}

export function drawTool(p: Brush, farm: Farm, x: number, y: number) {
    if (!farm.toolTime) return;
    const kind=farm.toolKind;
    if(kind!=='corn' && kind!=='cane' && kind!=='wheat' && kind!=='rice')return;
    const a = farm.bladeAngle, ca = Math.cos(a), sa = Math.sin(a)*depth;
    const angle = Math.atan2(sa,ca), forward = Math.cos(farm.swing)>0;
    const fade = Math.min(1,farm.toolTime*8);
    const reach = farm.reach, d = reach*.59;
    const speed = Math.abs(Math.cos(farm.swing));
    const size = reach*2.15;
    if (speed>.1) {
        sprite(p,slash,x,y,size,size*depth,(.39+.6*speed)*fade,angle+(forward?-.39:.39));
    }
    // Mirror across the shaft at the end of each stroke so the cutting edge leads.
    sprite(p,scythe,x+ca*d,y+sa*d,reach,reach,fade,angle+(forward?Math.PI:0),forward);
}

// Each pickup stays in world space until it flies to the moving basket.
function fly(p:Brush,area:number,bag:Spot,x:number,y:number,t:number,size:number,lift:number,bend:number) {
    if(t<0 || t>=1)return;
    const u=t*t, arc=4*t*(1-t);
    produce(p,area,x+(bag.x-x)*u+bend*arc,y+(bag.y-y)*u-lift*arc,size*(1-.49*u));
}

const settled=.5;

// A freshly cut plant can have a real pickup and a remainder at the same time.
// Only check new piles, with no persistent state to reset when loading a save.
function inFlight(farm:Farm,plant:Spot) {
    for(let i=farm.rewards.length-1;i>=0;i--) {
        const r=farm.rewards[i];
        if(!r.pickupOnly && r.x===plant.x && r.y===plant.y)return true;
    }
    return false;
}

function scatter(p:Brush,area:number,row:number,col:number,x:number,y:number,age:number,dir:number,seed:number) {
    const kind=harvestKinds[area];
    if(kind==='milk')return;
    if(kind==='nut'||kind==='cocoa') {
        // A second, smaller leaf follows the return stroke of the branch.
        for(let n=0;n<2;n++) {
            const t=(age-n*.1)/.4;
            if(t<0||t>=1)continue;
            const side=n?-dir:dir, wave=Math.sin(9*t+seed);
            const px=x+side*(26+36*t+13*wave), py=y-96-13*n+92*t*t;
            sprite(p,leaf,px,py,(n?19:26)*(1-.38*wave),n?16:22,1-t*t,side*(t*4+wave),!!n);
        }
        return;
    }
    if(kind==='berry') {
        if(age>=.32)return;
        const t=age/.32, arc=4*t*(1-t);
        sprite(p,leaf,x-dir*32*t,y-25-28*arc+14*t,18,15,1-t*t,-dir*t*4);
        sprite(p,spark,x+dir*(12+19*t),y-40-16*arc,13,19,arc,t*2);
        return;
    }
    const cane=kind==='cane', rice=kind==='rice', grain=kind==='wheat'||rice;
    // The ripe corn sprite contains the ear itself. Clear it as the loose ear rises.
    const fall=cane ? .29 : grain ? .15 : .105;
    if(age<fall) {
        const {crop}=fields[area], u=Math.max(0,age/fall), bend=cane?u*u:u;
        if(rice)riceStalk(p,x,y,row,col,0,dir*bend*1.28,1-.33*u,1-u*u);
        else anchored(p,crop.ripe,x,y,crop.width*(1-u*(cane ? .12 : .34)),1-u*u,
            dir*bend*(grain?1.08:1.56),!!(col%2));
    }
    if(age<0 || age>=.34)return;
    const u=age/.34, arc=4*u*(1-u), dx=dir*(39+seed*17)*u;
    const py=y-24-(grain?51:29)*arc+15*u;
    if(grain) {
        sprite(p,straw,x+dx,py,28,24,1-u*u,u*4+seed);
        if(rice) {
            const w=28+64*u;
            p.image('pondRipple',x,y,w,w*.32,1-u*u);
            if(u<.55)p.image('pondSplash',x,y-6,39+w*.4,23,1-u/.55);
            for(let s=-1;s<=1;s+=2) {
                if(s*seed>.4)continue;
                const d=(7+seed*s)*(1-u*u);
                p.image('dewDrop',x+s*(9+29*u),y-(26+seed*s*10)*arc-d*.4,d*1.4,d*2,1-u*u,s*(u-.5));
            }
        }else sprite(p,spark,x-dx*.6,py+13,10,19,1-u,seed+u*2);
    }else if(cane) {
        sprite(p,'caneChip',x+dx,py,13,22,1-u*u,dir*u*5);
    }else {
        sprite(p,leaf,x+dir*10+dx,py,27,32,1-u*u,dir*u*5+seed);
        if(seed>0)sprite(p,leaf,x-dir*10-dx*.84,y-18-21*arc+11*u,20,16,1-u,-dir*(u*4+.5),true);
    }
}

function treeAttachment(area: number, row: number, col: number, age: number) {
    const nut = harvestKinds[area] === 'nut', { crop } = fields[area];
    const release = nut ? 0 : .085;
    const mix = variation(row, col), side = mix < 0 ? -1 : 1;
    const [width, h] = cropSizes[crop.ripe], scale = crop.width * (1 + mix * .052) / width;
    const [cx, cy] = (nut ? nutClusters : cocoaPods)[(row + col) % 3];
    const joint = nut ? 123 : 118, angle = crownAngle(nut, Math.min(age, release));
    const a = Math.cos(angle), b = Math.sin(angle);
    return {
        x: side * scale * ((cx - 80) * a - (cy - joint) * b),
        y: scale * (joint + (cx - 80) * b + (cy - joint) * a - h * pivots[crop.ripe][1]),
        release,
    };
}

// Both destinations share the same release, arc and first contact with the soil.
// Only an actual Reward supplies a basket. A later pickup can catch the moving
// object in midair without restarting the cut or jumping to the row's centre.
function drop(p:Brush,area:number,row:number,col:number,x:number,y:number,age:number,size:number,
              detail:boolean,r?:Reward,bag?:Spot) {
    const kind=harvestKinds[area], seed=Math.sin(row*37+col*71+11);
    const dir=r&&!r.pickupOnly ? (Math.cos(r.angle)>=0?1:-1) : (seed<0?-1:1);
    const stagger=kind==='cane' ? .016*(col%5) : 0;
    if(detail && age<settled)scatter(p,area,row,col,x,y,age-stagger,dir,seed);

    let release=stagger, fall=.19+.032*seed, fromX=0, height=31, rise=21, drift=seed*9;
    let lift=52, bend=seed*22;
    if(kind==='milk') {
        release=.18; fall=.17; fromX=14; height=145; rise=0; drift=0; lift=32; bend=-23;
    }else if(kind==='nut'||kind==='cocoa') {
        const nut = kind === 'nut', pos = treeAttachment(area, row, col, age);
        release = pos.release; fall = nut ? .19 : .21;
        fromX = pos.x; height = -pos.y;
        drift=Math.sign(fromX)*(nut?12:7); rise=nut?0:3; lift=nut?42:30; bend=drift*1.8;
    }else if(kind==='berry') {
        height=30; rise=36+7*seed; fall=.17; lift=66+seed*14;
    }else if(kind==='corn') {
        height=42; rise=28+5*seed;
    }else if(kind==='cane') {
        height=43; rise=16;
    }else {
        rise=28; lift=62;
    }

    const t=age-release, u=clamp(t/fall,0,1), arc=4*u*(1-u);
    let px=x+fromX*(1-u*u)+drift*arc;
    let py=y-height+(height-size*.36)*u*u-rise*arc;
    let span=size*(.79+.21*u+arc*(kind==='berry' ? .23 : .1));
    if(kind==='milk') {
        if(t<0) {
            const k=age/release, ease=1-(1-k)**2;
            px=x+milkOffset.x+(fromX-milkOffset.x)*ease;
            py=y+milkOffset.y-(height+milkOffset.y)*ease;
            span=33+13*ease+8*Math.sin(Math.PI*k);
            if(detail)sprite(p,spark,px+19+k*12,py-13,18,18,Math.sin(Math.PI*k),k*2);
        }else span=46+(size-46)*u;
    }
    const after=t-fall;
    if(r && bag && !r.pickupOnly && after>=0) {
        fly(p,area,bag,px,py,after/(flightSeconds-release-fall),span,lift,bend);
        return;
    }
    if(after>=0 && after<.14) {
        const v=after/.14;
        py-=4*v*(1-v)*(kind==='berry'?12:kind==='milk'?5:8);
    }
    if(r && bag && r.pickupOnly)fly(p,area,bag,px,py,r.age/pickupSeconds,span,42,0);
    else produce(p,area,px,py,span);
}

// Painted hands already contain the strawberry. Tree fruit travels from
// the swaying branch into the raised paw and follows the catch on landing.
export function carryFruit(p: Brush, held: Handful, ox: number, oy: number, bag: Spot) {
    const { crop, side, release } = held, { area, age } = crop;
    const t = Math.min(age, release);
    const berry = harvestKinds[area] === 'berry';
    let x = held.x + ox, y = held.y + oy;
    let size = 19;
    if (berry) {
        if (age < release) return;
        x += side * (t < .168 ? 22 : 16);
        y -= t < .168 ? 10 : 32;
    } else {
        const { row, col } = gridIndex(area, crop.x, crop.y);
        const branch = treeAttachment(area, row, col, t);
        const reach = clamp((t - branch.release) / (.142 - branch.release), 0, 1);
        const land = clamp((t - .177) / .088, 0, 1);
        const catchX = x + side * (33 - 22 * land);
        const catchY = y - 54 - reachHeight(t) + 22 * land;
        x = (crop.x + ox + branch.x) * (1 - reach) + catchX * reach;
        y = (crop.y + oy + branch.y) * (1 - reach) + catchY * reach - 36 * reach * (1 - reach);
        size += 10 * (1 - reach);
    }
    // Clear the brim and meet the moving basket at the normal pickup time.
    const u = clamp((age - release) / (flightSeconds - release), 0, 1), arc = 4 * u * (1 - u);
    const lateral = side * (47 - 21 * u) * Math.sin(2 * Math.PI * u);
    const travel = u * u * (3 - 2 * u);
    produce(p, area, x + (bag.x - x) * travel + lateral,
        y + (bag.y - y) * u - 66 * arc, size + 10 * arc + 5 * u);
}

export function harvestEffects(p:Brush,farm:Farm,ox:number,oy:number,bag:Spot,height:number,width=W,held?:Handful) {
    for(const r of farm.rewards) {
        if(r.age>=(r.pickupOnly?pickupSeconds:flightSeconds))continue;
        const x=r.x+ox,y=r.y+oy;
        if(x < -170 || x>width+170 || y < -180 || y>height+190)continue;
        const {row,col}=gridIndex(r.area,r.x,r.y);
        if (r === held?.crop) {
            const dir = Math.cos(r.angle) >= 0 ? 1 : -1;
            scatter(p, r.area, row, col, x, y, r.age, dir, Math.sin(row * 37 + col * 71 + 11));
            continue;
        }
        const size=dropSize(r.area,r.pile);
        if(r.pickupOnly) {
            const field=farm.fields[r.area], plant=field.plants[row*field.plot.cols+col];
            const age=plant?Math.max(0,farm.clock+plant.cycle-plant.readyAt):settled;
            if(age<settled)drop(p,r.area,row,col,x,y,age,size,!plant.ground,r,bag);
            else fly(p,r.area,bag,x,y-size*.36,r.age/pickupSeconds,size,42,0);
        }else drop(p,r.area,row,col,x,y,r.age,size,true,r,bag);
    }
}
