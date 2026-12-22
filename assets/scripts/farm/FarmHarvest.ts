import { clamp, depth, flightSeconds, harvestKinds } from './Farm';
import type { Farm, Field, Reward, Spot } from './Farm';
import { cropSizes, pivots, terrain } from './FarmData';
import { gridIndex } from './FarmMap';
import { milkOffset } from './FarmFieldArt';
import { anchored, produce, shadow, spark, sprite } from './FarmSprites';
import type { Brush } from './FarmSprites';
import { W } from '../Viewport';

const scythe=48, slash=49, straw=50, leaf=55;

// Fixed source rectangles let Creator reuse the same few frames. Rotate each
// moving part around a joint in atlas pixels, leaving feet and roots planted.
type Rect = [number,number,number,number];
const cowBody:Rect=[0,0,84,123], cowShoulder:Rect=[82,38,20,85];
const cowLegs:Rect=[100,62,60,61], cowHead:Rect=[80,0,80,66];
const hazelTrunk:Rect=[58,120,50,40], hazelCrown:Rect=[0,0,158,126];
const cocoaTrunk:Rect=[58,115,50,40], cocoaCrown:Rect=[0,0,160,121];
// Attachment points on the ripe artwork, in the same coordinates as the crown.
const nutClusters=[[43,94],[125,82],[78,41]];
const cocoaPods=[[48,94],[109,93],[70,73]];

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

function cowReaction(p:Brush,x:number,y:number,size:number,alpha:number,flip:boolean,age:number) {
    const u=age/.5;
    const turn=.16*Math.sin(2*Math.PI*u)-.06*Math.sin(Math.PI*u);
    part(p,'rgCow',x,y,size,alpha,flip,cowBody);
    part(p,'rgCow',x,y,size,alpha,flip,cowShoulder);
    part(p,'rgCow',x,y,size,alpha,flip,cowLegs);
    part(p,'rgCow',x,y,size,alpha,flip,cowHead,turn,103,57);
    const glint=Math.sin(Math.PI*u);
    sprite(p,spark,x+(flip?-1:1)*size*.32,y-size*.31,20,20,glint,3*u);
}

function crownAngle(hazel:boolean,age:number) {
    const u=age/flightSeconds;
    // Nuts rattle loose. A heavier pod pulls the branch down before it springs back.
    if(hazel)return .23*Math.sin(6*Math.PI*u)*(1-u)**1.5;
    if(u<.2)return .17*Math.sin(u*2.5*Math.PI);
    return .17*Math.cos((u-.2)*13)*((1-u)/.8)**2;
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

export function crops(p:Brush,farm:Farm,field:Field,area:number,ox:number,oy:number,top:number,bottom:number,width=W,overview=false) {
    const {plot,plants}=field, {player,clock}=farm, crop=terrain.fields[area].crop;
    const sparse=plot.dx>100;
    const order=paintOrder(plants);
    const start=firstVisible(plants,order,top-oy-24);
    const end=firstVisible(plants,order,bottom-oy+crop.width+24);
    for(let i=start;i<end;i++) {
        const j=order[i],a=plants[j],x=a.x+ox,y=a.y+oy;
        if(x>width+crop.width)continue;
        const row=Math.floor(j/plot.cols),col=j%plot.cols;
        const left=Math.max(0,a.readyAt-clock);
        const distant=overview || Math.abs(a.y-player.y)>150 || Math.abs(a.x+plot.dx*1.5-player.x)>270;
        // Only the horizontal beds have four roots at the same y. Their
        // leftmost plant has the highest index in the group after rotation.
        if(!sparse && !plot.vertical && col%4===3 && distant && (overview || !left || left>8)) {
            const cut=left>0;
            let same=true;
            for(let n=1;n<4;n++)if(cut?plants[j-n].readyAt<=clock+(overview?0:8):plants[j-n].readyAt>clock)same=false;
            if(same) {
                const id='row'+area+(cut?'cut':'ripe');
                const [w,h]=cropSizes[id];
                const cx=x+plot.dx*1.5;
                if(cx+w*.5>=0)p.image(id,cx,y-h*.5,w,h);
                i+=3;
                continue;
            }
        }
        if(x < -crop.width)continue;
        const mix=variation(row,col);
        const near=Math.abs(a.y-player.y)<147 && Math.abs(a.x-player.x)<159;
        const elapsed=a.cycle-left;
        if(sparse) {
            const cow=plot.kind==='milk';
            const px=x+(cow?Math.sin(row*43+col*7)*11:0);
            const py=y+(cow?Math.sin(col*71+row*4)*7+Math.sin(farm.visualClock*2+j)*2:0);
            const size=crop.width*(1+mix*(cow ? .1 : .052));
            const covers=player.y<a.y && a.y-player.y<size && Math.abs(player.x-a.x)<size*.52;
            const alpha=covers ? .44 : left ? crop.cutOpacity : 1;
            if(overview) {
                anchored(p,left?crop.cut:crop.ripe,px,py,size,alpha,0,mix<0);
                continue;
            }
            sprite(p,shadow,px,py,size*1.15,size*.28);
            if(cow && elapsed<.5) {
                const fade=clamp((elapsed-.36)/.14,0,1);
                cowReaction(p,px,py,size,covers?alpha:1-(1-alpha)*fade,mix<0,elapsed);
            } else if(!cow && elapsed<flightSeconds) treeReaction(p,crop.cut,px,py,size,alpha,mix<0,elapsed);
            else anchored(p,left?crop.cut:crop.ripe,px,py,size,alpha,0,mix<0);
            if(cow&&!left&&!a.ground) {
                produce(p,area,x+milkOffset.x,y+milkOffset.y,33);
            }
        } else if(left) {
            if(crop.sprout && crop.sproutWidth && left<8)
                anchored(p,crop.sprout,x,y,14+(crop.sproutWidth-14)*(1-left/8));
            else if(plot.kind==='berry' && elapsed<.32) {
                const u=elapsed/.32, pulse=Math.sin(2*Math.PI*u)*(1-u);
                anchored(p,crop.cut,x,y,crop.cutWidth*(1-.14*pulse),1,.12*pulse,!!(col%2));
            } else anchored(p,crop.cut,x,y,crop.cutWidth,crop.cutOpacity,0,!!(col%2));
        } else {
            const sway=plot.kind==='wheat' ? .14*Math.sin(farm.visualClock*4-col*.7-row*.4) :
                near ? Math.sin(farm.visualClock*3+j)*.032 : 0;
            anchored(p,crop.ripe,x,y,crop.width,1,sway,!!(col%2));
        }
    }
    // At map scale don't allocate a sprite and shadow per loose item.
    if(overview)return;
    // Draw after the whole canopy, including four-plant strips. Group shadows
    // separately so a full field does not swap sprite sheets at every plant.
    for(const shadows of [true,false])for(let i=start;i<end;i++) {
        const plant=plants[order[i]];
        if(!plant.ground)continue;
        const x=plant.x+ox,y=plant.y+oy;
        if(x < -90 || x>width+34 || y>bottom+104)continue;
        const size=dropSize(area,plant.ground);
        if(shadows) {
            sprite(p,shadow,x,y+1,size*1.26,size*.41);
            continue;
        }
        const age=clock+plant.cycle-plant.readyAt;
        const base=y-size*.36;
        if(age<.38) {
            const milk=plot.kind==='milk';
            const from=milk ? milkOffset.y : sparse ? -76 : -34;
            const u=clamp(age/.23,0,1);
            const hop=age<.23?4*u*(1-u)*(sparse?12:22):7*Math.sin(Math.PI*(age-.23)/.15);
            produce(p,area,x+(milk?milkOffset.x:0)*(1-u),base+(y+from-base)*(1-u*u)-hop,size);
        } else produce(p,area,x,base,size);
    }
    // Draw bars above the whole canopy, including plants batched into one strip.
    const bar=sparse?60:Math.min(38,(plot.vertical?plot.dy:plot.dx)-6);
    for(let i=start;i<end;i++) {
        const plant=plants[order[i]],x=plant.x+ox;
        if(plant.readyAt>clock || x < -bar || x>width+bar)continue;
        const health=farm.durability(plant);
        if(health<=0 || health>=1)continue;
        const y=plant.y+oy-(sparse ? crop.width*.9 : crop.width*.77);
        p.box(x-bar/2-2,y-2,bar+4,10,5,'#573829');
        p.box(x-bar/2,y,bar*health,6,3,health<.34?'#ff9951':'#ffea69');
    }
}

// A pile remains a single ingredient even after several growth cycles.
function dropSize(area:number,count=1) {
    const limit=Math.min(54,terrain.fields[area].plot.dy+1);
    return limit * (count === 1 ? .76 : count === 2 ? .9 : 1);
}

export function drawTool(p: Brush, farm: Farm, x: number, y: number) {
    if (!farm.toolTime) return;
    const kind=farm.toolKind;
    if(kind!=='corn' && kind!=='cane' && kind!=='wheat')return;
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

// Newly collected produce touches down at the plant before the basket pulls it in.
function collect(p:Brush,r:Reward,bag:Spot,x:number,y:number,delay:number,size:number,
                 height:number,rise:number,lift:number,bend:number) {
    const age=r.age-delay, fall=.17, base=y-size*.36;
    if(age<0)return;
    if(age<fall) {
        const u=age/fall;
        produce(p,r.area,x,base-(height-size*.36)*(1-u*u)-4*rise*u*(1-u),size);
    }else fly(p,r.area,bag,x,base,(age-fall)/(flightSeconds-delay-fall),size,lift,bend);
}

function stalks(p:Brush,r:Reward,x:number,y:number,bag:Spot,seed:number) {
    const {crop}=terrain.fields[r.area], kind=harvestKinds[r.area];
    const cane=kind==='cane', wheat=kind==='wheat';
    const dir=Math.cos(r.angle)>=0?1:-1;
    // Give adjacent cane stems a staggered hinge even when cut in one slow frame.
    const {col}=gridIndex(r.area,r.x,r.y);
    const delay=cane ? .016*(col%5) : 0;
    const age=r.age-delay;
    const fall=cane ? .29 : wheat ? .15 : .19;
    if(age<fall) {
        const u=Math.max(0,age/fall), bend=cane?u*u:u;
        anchored(p,crop.ripe,x,y,crop.width*(1-u*(cane ? .12 : .34)),1-u*u,
            dir*bend*(wheat?1.08:1.56),!!(col%2));
    }
    if(age<0)return;
    if(age<.3) {
        const u=age/.3, arc=4*u*(1-u), dx=(seed*32+dir*25)*u;
        const py=y-24-(wheat?51:29)*arc+15*u;
        if(wheat) {
            sprite(p,straw,x+dx,py,32,27,1-u*u,u*4+seed);
            sprite(p,spark,x-dx*.6,py+13,10,19,1-u,seed+u*2);
        }else if(cane) {
            // A short joint breaks away from the centre cane.
            p.image('rgCane',x+dx,py,9,24,1-u*u,dir*u*5,false,undefined,[66,101,16,43]);
        }else {
            sprite(p,leaf,x+dx,py,33,33,1-u*u,u*5+seed);
            if(u<.45)sprite(p,spark,x-dx,y-19,26,26,1-u/.45,seed);
        }
    }
    collect(p,r,bag,x,y,delay,dropSize(r.area),cane?43:30,wheat?28:16,wheat?62:45,seed*23);
}

function milk(p:Brush,r:Reward,x:number,y:number,bag:Spot) {
    const u=clamp(r.age/.18,0,1);
    const lift=1-(1-u)**2;
    // Lift from the bottle beside the cow before joining the basket arc.
    const offset=milkOffset;
    const px=x+offset.x+(14-offset.x)*lift, py=y+offset.y+(-145-offset.y)*lift;
    const size=33+13*lift+8*Math.sin(Math.PI*u);
    if(u<1) {
        produce(p,r.area,px,py,size);
        sprite(p,spark,px+19+u*12,py-13,18,18,Math.sin(Math.PI*u),u*2);
    }else collect(p,r,bag,px,y,.18,size,145,0,32,-23);
}

function orchard(p:Brush,r:Reward,x:number,y:number,bag:Spot,seed:number) {
    const nut=harvestKinds[r.area]==='nut';
    const {crop}=terrain.fields[r.area];
    const {row,col}=gridIndex(r.area,r.x,r.y);
    const mix=variation(row,col);
    const side=mix<0?-1:1;
    const [width,height]=cropSizes[crop.ripe];
    const scale=crop.width*(1+mix*.052)/width;
    const fruit=nut?nutClusters:cocoaPods, jointY=nut?123:118;
    // Vary the attachment point across trees, but drop only one fruit.
    const index=(row+col)%fruit.length;
    const [cx,cy]=fruit[index];
    const dir=index===2?seed*.5:side*Math.sign(cx-80);
    const delay=nut ? 0 : .085;
    const angle=crownAngle(nut,Math.min(r.age,delay));
    const dx=(cx-80)*Math.cos(angle)-(cy-jointY)*Math.sin(angle);
    const dy=(cx-80)*Math.sin(angle)+(cy-jointY)*Math.cos(angle);
    const fromY=(height*pivots[crop.ripe][1]-jointY-dy)*scale;
    const age=Math.max(0,r.age-delay);
    const fall=nut ? .19 : .21;
    const u=Math.min(age/fall,1), v=(age-fall)/(flightSeconds-fall-delay);
    const px=x+side*scale*dx+dir*(nut?13:8)*u;
    const py=y-fromY+(fromY-12)*u*u;
    const size=dropSize(r.area);
    if(u<1)produce(p,r.area,px,py,size);
    else fly(p,r.area,bag,px,py,v,size,nut?42:26,dir*17);
    if(v>=0 && v<.35)sprite(p,spark,px+dir*12,y-10,19,15,1-v/.35,v*5);
    if(r.age<.39) {
        const t=r.age/.39;
        sprite(p,leaf,x-side*(30+40*t),y-90+62*t*t,26,21,1-t*t,side*t*4);
    }
}

export function harvestEffects(p:Brush,farm:Farm,ox:number,oy:number,bag:Spot,height:number,width=W) {
    for(const r of farm.rewards) {
        const x=r.x+ox,y=r.y+oy;
        if(x < -170 || x>width+170 || y < -180 || y>height+190)continue;
        if(r.pickupOnly) {
            const size=dropSize(r.area);
            fly(p,r.area,bag,x,y-size*.36,r.age/.34,size,42,0);
            continue;
        }
        const seed=Math.sin(r.x*3+r.y*5);
        switch(harvestKinds[r.area]) {
            case 'corn': case 'cane': case 'wheat':
                stalks(p,r,x,y,bag,seed);
                break;
            case 'milk':
                milk(p,r,x,y,bag);
                break;
            case 'berry':
                collect(p,r,bag,x,y,0,dropSize(r.area),25,30,66+seed*14,seed*17);
                break;
            case 'nut': case 'cocoa':
                orchard(p,r,x,y,bag,seed);
                break;
        }
    }
}
