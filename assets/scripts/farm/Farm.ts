import { crops } from '../Config';
import { terrain } from './FarmData';
import { clamp, depth, distance, onRoad, walkable } from './FarmMap';
import type { Spot } from './FarmMap';

export { clamp, depth, distance, walkable } from './FarmMap';
export type { Spot } from './FarmMap';
export const farmKey = 'golden-acres-demo-v1'; // import only
export const gateRadius = 80, ringDepth = .77, flightSeconds = .58;
// Same order as crops and the raw ingredient bins. Used for animation and sound only.
export const harvestKinds = ['corn','milk','cane','berry','nut','wheat','cocoa'] as const;
export type HarvestKind = typeof harvestKinds[number];
export const jobs = ['收割工','搬运工'];
export type Job = 0 | 1;
export type Wallet = { coins: number };
// Before the removal of rest/recall, even v6 saves could include off-duty workers.
type Snapshot = ReturnType<Farm['snapshot']>;
type SavedFarm = Omit<Snapshot, 'fields'> & { fields: (Snapshot['fields'][number] & { resting?: Worker[] })[] };
export type LegacyFarmSave = Omit<SavedFarm, 'v'> & { v: 3 | 4 | 5; coins: number };
export type FarmStation = Spot & { area:number; action:'unload'|'build'|Job; radius:number };
export const tossSeconds=.28;
type Shipment = Spot & { crop:number; area:number; amount:number; arrival:number; side:number };
type Dwell = {station:FarmStation; elapsed:number; seconds:number; reason?:string;
    cargo?:{total:number; sent:number; batches:number; launched:number}};

export function unloadSeconds(amount:number) {
    if(amount<=10)return .6;
    if(amount<=30)return .6+(amount-10)/50;
    if(amount<=60)return 1+(amount-30)/60;
    return Math.min(2,1.5+(amount-60)/80);
}
type StationCheck = (station:FarmStation)=>string;
export const hirePrice = [48,60];
export const supplyTarget = 512;
const jobLimit = 2;
export const plans = [
    [{material:0,level:2}],
    [{material:1,level:3}],
    [{material:2,level:4}],
    [{material:0,level:4},{material:1,level:4},{material:2,level:4}],
];

// Production and construction rules keep their original inventory IDs.
const economy = [
    {grow:32,price:1,cost:[48,182,490,735]},
    {grow:39,price:4,cost:[168,440,710,1065]},
    {grow:35,price:2,cost:[110,310,600,900]},
    {grow:30,price:2,cost:[160,395,720,1080]},
    {grow:42,price:4,cost:[260,490,820,1230]},
    {grow:37,price:1,cost:[306,592,920,1380]},
    {grow:45,price:4,cost:[360,650,980,1470]},
];
export const plots = terrain.fields.map(({area,plot,name,house})=>({
    ...plot,...economy[area],name,house,crop:crops[area],kind:harvestKinds[area],
}));

export type Worker = Spot & {job:Job; bag:number; cursor:number; right:boolean};
export type Plant = Spot & {readyAt:number};
export type Field = { plot: typeof plots[number]; gate: Spot; stations:FarmStation[]; plants:Plant[]; open:boolean;
    level:number; gathered:number; workers:Worker[] };
export type Reward = Spot & { area:number; age:number; angle:number };
function createField(plot:typeof plots[number], i:number): Field {
    const plants = Array.from({length:plot.cols*plot.rows},(_,j)=>{
        const row=Math.floor(j/plot.cols);
        return {x:plot.left+(j%plot.cols)*plot.dx+row%2*plot.oddRowShiftX,y:plot.top+row*plot.dy,readyAt:0};
    });
    const layout=terrain.fields[i];
    const gate={...layout.gate};
    const stations=layout.stations.map(s=>({area:i,action:s.action as FarmStation['action'],x:s.x,y:s.y,radius:s.radius}));
    return {plot,gate,stations,plants,open:i===0,level:0,gathered:0,workers:[]};
}

function jobCount(f:Field, job:Job) {
    return f.workers.filter(w=>w.job===job).length;
}

export function stationVisible(f:Field, action:FarmStation['action']) {
    if(!f.open)return false;
    if(action==='unload')return true;
    if(action==='build')return f.level<plans.length;
    return f.workers.length<f.level && jobCount(f,action)<jobLimit;
}

export function insidePlot(plot:Field['plot'],x:number,y:number) {
    return x>=plot.left-plot.dx/2 && x<=plot.left+(plot.cols-.5)*plot.dx &&
        y>=plot.top-plot.dy/2 && y<=plot.top+(plot.rows-.5)*plot.dy;
}

// Versions 3 and 4 use the old two-bank valley. Keep the exact service
// station offset in the yard and the fractional row/column in a field.
function valleyLayout(version:number) {
    const mid=version===3?2930:2818, south=version===3?4530:4306;
    return [
        [462,517,114,804,42,37], [1920,517,1580,829,129,124],
        [510,mid+517,114,mid+804,54,48], [1920,mid+517,1550,mid+804,60,54],
        [510,south+517,144,south+840,129,115], [564,1964,114,2262,42,37],
        [1920,south+517,1580,south+840,129,115],
    ].map(([x,y,left,top,dx,dy],i)=>({x,y,left,top,dx,dy,bottom:top+(plots[i].rows-1)*dy}));
}
function importValley(state:LegacyFarmSave,farm:Farm) {
    const old=valleyLayout(state.v);
    const check=({x,y}:Spot)=>{
        if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>2640||y<0||y>(state.v===3?6130:5906))
            throw Error('旧农庄坐标异常');
    };
    const relocate=<T extends Spot>(p:T,area:number):T=>{
        check(p);
        const a=old[area], {plot,gate}=farm.fields[area];
        let x=gate.x+p.x-a.x, y=gate.y+p.y-a.y;
        if(p.y>=a.top-a.dy/2) {
            x=plot.left+(p.x-a.left)*plot.dx/a.dx;
            y=plot.top+(p.y-a.top)*plot.dy/a.dy;
        }
        if(!walkable(x,y) || plots.some((other,i)=>i!==area && insidePlot(other,x,y)))({x,y}=gate);
        return {...p,x,y};
    };
    const p=state.player;
    check(p);
    // A field extends much farther below its gate than above it.
    const candidates=p.x<1320?[0,5,2,4]:[1,3,6];
    const gap=(i:number)=>Math.abs(p.y-clamp(p.y,old[i].y-220,old[i].bottom));
    const area=candidates.reduce((a,b)=>gap(a)<gap(b)?a:b);
    return {...state,player:relocate(p,area),fields:state.fields.map((d,i)=>{
        const brush=d.brush.map(b=>{
            const k=(b.x-old[i].x)/73;
            const spot=terrain.fields[i].brush[k+1];
            if(!Number.isInteger(k)||Math.abs(k)>1||b.y!==old[i].y+130+12*k*k||!spot)
                throw Error('旧农庄地块记录异常');
            return {x:spot.x,y:spot.y};
        });
        return {...d,brush,workers:d.workers.map(w=>relocate(w,i)),resting:(d.resting??[]).map(w=>relocate(w,i))};
    })};
}

function walk(worker:Worker, dest:Spot, distancePerTick:number) {
    const d=distance(worker,dest);
    const k=d?Math.min(1,distancePerTick/d):1;
    if(dest.x!==worker.x) worker.right=dest.x>worker.x;
    worker.x+=(dest.x-worker.x)*k;
    worker.y+=(dest.y-worker.y)*k;
    return k===1;
}
const counts = () => crops.map(()=>0);
export class Farm {
    readonly fields = plots.map(createField);
    readonly player = {...terrain.spawn};
    readonly rewards: Reward[] = [];
    readonly shipments:Shipment[]=[];
    lastArrival?:{area:number;at:number;last:boolean};
    readonly bags = counts();
    readonly incoming = counts();
    constructor(private readonly wallet: Wallet = { coins: 0 }) {}
    get coins() { return this.wallet.coins; }
    set coins(value: number) { this.wallet.coins = value; }
    clock = 0;
    steps = 0;
    moving = false;
    heading = Math.PI/2;
    swing = 0;
    toolTime = 0;
    packArea = 0;
    lastPickup = -Infinity;
    message='';
    messageUntil=0;
    facing: 'front'|'back'|'left'|'right'='front';
    celebration?: {area:number;start:number};
    dwell?: Dwell;
    get pack(){return this.bags.reduce((a,b)=>a+b,0)}
    // Corn rows are farther apart on the ring map. Keep the first harvest
    // sufficient for a repair and a worker on the same four-second pass.
    private harvestReach(area:number) { return (area===0?140:96) + 7*this.restored; }
    private toolArea=0;
    get toolKind() { return harvestKinds[this.toolArea]; }
    get reach() { return this.harvestReach(this.toolArea); }
    get bladeAngle() { return this.heading + 1.31 * Math.sin(this.swing); }
    get station() {
        const {x,y}=this.player;
        for(const field of this.fields)for(const s of field.stations) {
            const dx=x-s.x,dy=(y-s.y)/ringDepth;
            if(dx*dx+dy*dy<=s.radius*s.radius && stationVisible(field,s.action))return s;
        }
    }
    get gate() { return this.station?.area ?? -1; }
    get bagTop() {
        const dx=Math.cos(this.heading),dy=Math.sin(this.heading);
        const side=this.facing==='left'||this.facing==='right';
        const left=Math.abs(dx)>.38 && Math.abs(dy)>.22 ? dx<0 : this.facing==='left';
        const bounce=this.moving?Math.abs(Math.sin(this.steps*Math.PI/36))*3.5:Math.sin(this.clock*3)*.8;
        const cargo=this.dwell?.cargo;
        const layers=Math.ceil(this.pack/(cargo?Math.max(5,cargo.total/6):5));
        return {x:this.player.x+(left?1:-1)*(side?37:34),y:this.player.y-16-bounce,layers:Math.min(6,layers)};
    }
    get restored() { return this.fields.filter(f => f.level > 0).length; }
    get staffed() {return this.fields.some(f=>f.workers.length>0)}
    say(s:string) {this.message=s;this.messageUntil=this.clock+2.5}
    stop() {this.moving=false;this.toolTime=0}

    hire(i:number, job:Job) {
        const f=this.fields[i];
        const station=this.station;
        if(!f || station?.area!==i || station.action!==job || !jobs[job]) return false;
        if(this.coins<hirePrice[job])return false;
        this.coins-=hirePrice[job];
        const cursor=Math.floor(f.plants.length*f.workers.length/6);
        f.workers.push({...f.gate,job,bag:0,cursor,right:true});
        this.say(jobs[job]+'已到岗');
        return true;
    }

    // An interrupted stay never accumulates time in the background. A completed
    // station stays latched until the player leaves.
    interruptDwell() {
        if(this.dwell && this.dwell.elapsed<this.dwell.seconds)this.dwell=undefined;
    }
    private launch(visit:Dwell,end:number) {
        const cargo=visit.cargo!;
        const last=visit.seconds-tossSeconds;
        while(cargo.launched<cargo.batches) {
            const at=cargo.batches===1?last:.12+(last-.12)*cargo.launched/(cargo.batches-1);
            if(visit.elapsed+1e-8<at)break;
            const arrival=end-visit.elapsed+at+tossSeconds;
            const target=Math.round(cargo.total*(++cargo.launched)/cargo.batches);
            while(cargo.sent<target && this.pack) {
                const crop=this.bags[this.packArea]?this.packArea:this.bags.findIndex(Boolean);
                const amount=Math.min(this.bags[crop],target-cargo.sent);
                const bag=this.bagTop;
                this.shipments.push({crop,amount,arrival,area:visit.station.area,
                    x:bag.x,y:bag.y-9-bag.layers*11,side:cargo.launched%2?1:-1});
                this.bags[crop]-=amount;
                cargo.sent+=amount;
                if(!this.bags[crop])this.packArea=Math.max(0,this.bags.findIndex(Boolean));
            }
        }
    }
    private stay(station:FarmStation|undefined,dt:number,end:number,check?:StationCheck) {
        if(station!==this.dwell?.station)this.dwell=undefined;
        if(!station)return;
        if(!this.dwell) {
            if(station.action==='unload') {
                const total=this.pack;
                if(!total)return;
                const seconds=unloadSeconds(total);
                const batches=Math.min(total,1+Math.round((seconds-tossSeconds-.12)/.12));
                this.dwell={station,elapsed:0,seconds,cargo:{total,sent:0,batches,launched:0}};
            }else this.dwell={station,elapsed:0,seconds:1.5,reason:check?.(station)};
        }
        const visit=this.dwell;
        if(visit.reason)return;
        const before=visit.elapsed;
        visit.elapsed+=dt;
        if(before>=visit.seconds)return;
        if(visit.cargo)this.launch(visit,end);
        if(visit.elapsed+1e-8<visit.seconds)return;
        visit.elapsed=Math.max(visit.elapsed,visit.seconds);
        return station;
    }
    private harvest(i:number, a:Plant, worker?:Worker) {
        const f=this.fields[i];
        // One pickup represents a full basket for sparse pasture and orchard plots.
        const amount=f.plot.price;
        a.readyAt=this.clock+f.plot.grow;
        f.gathered++;
        if(worker) {worker.bag+=amount;return}
        this.coins+=amount;
        this.bags[i]+=amount;
        this.packArea=i;
        this.lastPickup=this.clock;
        this.rewards.push({x:a.x,y:a.y,age:0,area:i,angle:this.bladeAngle});
    }

    private receive(crop:number,amount:number,complete:boolean) {
        this.incoming[crop]+=amount;
        if(crop===0 && complete)this.fields[1].open=true;
    }

    // A short movement step is shared by visible work, background work and offline catch-up.
    // Each worker stays in its own yard and field.
    private work(i:number, f:Field, dt:number, active:boolean) {
        const {plants,gate,workers}=f;
        const local=active && this.player.x>=f.plot.left-80 &&
            this.player.x<=f.plot.left+(f.plot.cols-1)*f.plot.dx+80 && this.player.y>=gate.y-45 &&
            this.player.y<plants[plants.length-1].y+100;
        for(const w of workers) {
            if(w.job===0) {
                if(local && w.bag && distance(w,this.player)<75 && this.station?.action!=='unload') {
                    this.bags[i]+=w.bag;this.packArea=i;w.bag=0;
                }
                if(w.bag>=16)continue;
                // Leave the near edge ripe for a returning player.
                const start=f.plot.cols;
                if(w.cursor<start)w.cursor=start;
                for(let n=start;n<plants.length && plants[w.cursor].readyAt>this.clock;n++)
                    w.cursor=w.cursor+1<plants.length?w.cursor+1:start;
                const a=plants[w.cursor];
                if(a.readyAt<=this.clock && walk(w,a,168*dt))this.harvest(i,a,w);
                continue;
            }
            if(w.bag) {
                if(walk(w,gate,218*dt)){this.receive(i,w.bag,true);w.bag=0}
                continue;
            }
            const source=workers.find(b=>b.job===0 && b.bag>=8) ?? workers.find(b=>b.job===0 && b.bag);
            if(local && this.bags[i] && this.station?.action!=='unload' && (!source || source.bag<16)) {
                if(walk(w,this.player,275*dt)||distance(w,this.player)<58) {
                    w.bag=this.bags[i];this.bags[i]=0;
                    if(this.pack)this.packArea=this.bags.findIndex(Boolean);
                }
            } else if(source && (walk(w,source,219*dt)||distance(w,source)<48)) {
                w.bag=source.bag;source.bag=0;
            }
        }
    }

    // Advance only to the next worker beat. The caller interleaves deliveries
    // with factory events, so a late delivery never funds earlier production.
    elapse(dt:number, stock:number[], active=false, factoryIdle=false) {
        const before=this.clock;
        const next=Math.floor(before*4+1.0000001)/4;
        const hasWork=this.fields.some((f,i)=>f.workers.length && stock[i]<supplyTarget &&
            (active || f.workers.some(w=>w.bag && w.job===1 || w.job===0 && w.bag<16) ||
                f.workers.some(w=>w.job===0)&&f.workers.some(w=>w.job===1)));
        let step=hasWork?Math.min(dt,next-before):this.staffed&&!factoryIdle?Math.min(dt,60):dt;
        // Land each shipment at its own time, even when a slow frame spans several batches.
        if(this.shipments.length)step=Math.min(step,Math.max(0,this.shipments[0].arrival-before));
        this.clock+=step;
        while(this.shipments.length && this.shipments[0].arrival<=this.clock+1e-8) {
            const {crop,amount,area}=this.shipments.shift()!;
            this.receive(crop,amount,!this.bags[crop] && !this.shipments.some(s=>s.crop===crop));
            this.lastArrival={area,at:this.clock,last:!this.shipments.length&&!this.pack};
        }
        if(hasWork && this.clock>=next-1e-8)
            this.fields.forEach((f,i)=>{if(f.workers.length && stock[i]<supplyTarget)this.work(i,f,.25,active)});
        return step;
    }

    // Input is sampled separately from production. Never replay stick motion offline.
    control(dt:number, dx=0, dy=0, check?:StationCheck) {
        for(const r of this.rewards) r.age+=dt;
        while(this.rewards[0]?.age>=flightSeconds)this.rewards.shift();
        const n=this.rewards.length;
        let station=this.station, held=dx||dy?0:dt;
        for(let left=Math.min(dt,.25);left>1e-8;left-=1/60) {
            const t=Math.min(left,1/60);
            this.move(t,dx,dy);
            this.toolTime=Math.max(0,this.toolTime-t);
            if(this.moving && this.toolTime)this.swing+=t*15;
            if(this.moving)this.fields.forEach((f,i)=>this.reap(f,i));
            // A slow frame may cross a ring. Only count time spent inside it.
            if(dx||dy) {
                const next=this.station;
                held=next===station?held+t:0;
                station=next;
            }
        }
        return {harvested:this.rewards.length>n,completed:this.stay(station,held,this.clock+dt,check)};
    }
    private canWalk(x:number,y:number) {
        if(!walkable(x,y))return false;
        // An older save can be inside a now-fenced field. Always allow walking out.
        return !this.fields.some(f=>!f.open && insidePlot(f.plot,x,y) && !insidePlot(f.plot,this.player.x,this.player.y));
    }
    private move(t: number, dx: number, dy: number) {
        this.moving = false;
        if (!dx && !dy) return;
        const p = this.player, x = p.x, y = p.y;
        const road=onRoad(x,y)&&!this.fields.some(f=>insidePlot(f.plot,x,y));
        const speed = 309 * (road?1.5:1) * t / Math.max(1, Math.hypot(dx, dy / depth));
        if (this.canWalk(x + dx * speed, y)) p.x += dx * speed;
        if (this.canWalk(p.x, y + dy * speed)) p.y += dy * speed;
        const vx = p.x - x, vy = (p.y - y) / depth;
        if (!vx && !vy) return;
        this.moving = true;
        this.steps += Math.hypot(vx, vy);
        this.heading = Math.atan2(vy, vx);
        this.facing = Math.abs(vx) > Math.abs(vy) ? vx > 0 ? 'right' : 'left' : vy > 0 ? 'front' : 'back';
    }


    private reap(f:Field,i:number) {
        if(!f.open)return;
        const {plot,plants}=f, p=this.player, reach=this.harvestReach(i), radius=reach+19;
        if(p.x<plot.left-radius||p.x>plot.left+plot.cols*plot.dx+radius||
            p.y<f.gate.y||p.y>plot.top+plot.rows*plot.dy+radius)return;
        let ux=Math.cos(this.bladeAngle),uy=Math.sin(this.bladeAngle);
        const first=Math.max(0,Math.floor((p.y-radius-plot.top)/plot.dy))*plot.cols;
        const end=Math.min(plants.length,(1+Math.floor((p.y+radius-plot.top)/plot.dy))*plot.cols);
        for(let j=first;j<end;j++) {
            const crop=plants[j];
            if(crop.readyAt>this.clock)continue;
            const x=crop.x-p.x,y=(crop.y-p.y)/depth;
            const d2=x*x+y*y;
            if(d2>radius*radius)continue;
            if (!this.toolTime) {
                this.swing=-1.13;
                ux=Math.cos(this.bladeAngle);uy=Math.sin(this.bladeAngle);
            }
            this.toolArea=i;
            this.toolTime=.23;
            const along=x*ux+y*uy;
            if (d2<=reach*reach && (d2<=reach*reach*.52 || along>0 && along*along>=d2*.78)) this.harvest(i,crop);
        }
    }

    snapshot() {
        // Released goods stay committed across saves without replaying their animation.
        const incoming=this.incoming.slice();
        for(const s of this.shipments)incoming[s.crop]+=s.amount;
        return {v:6 as const,player:this.player,clock:this.clock,bags:this.bags,incoming,
            fields:this.fields.map((f,i)=>({open:f.open,level:f.level,gathered:f.gathered,workers:f.workers,
                // Older saves use missing brush as proof that a field was unlocked.
                brush:f.open?[]:terrain.fields[i].brush.map(({x,y})=>({x,y})),
                crops:f.plants.map(a=>Math.max(0,a.readyAt-this.clock))}))};
    }
    // Only credit a separate balance after the whole legacy farm has passed validation.
    private importCoins(amount:number) {
        if(!Number.isSafeInteger(amount)||amount<0||!Number.isSafeInteger(this.coins+amount))
            throw Error('旧农庄金币异常');
        this.coins+=amount;
    }

    static load(state:SavedFarm | LegacyFarmSave, wallet?:Wallet) {
        const farm=new Farm(wallet);
        if(state.v===3 || state.v===4)state=importValley(state,farm);
        else if(state.v!==5 && state.v!==6)throw Error('农庄存档版本异常');
        const count=(v:number)=>Number.isSafeInteger(v)&&v>=0;
        const point=(p:Spot)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&walkable(p.x,p.y);
        if(!Number.isFinite(state.clock)||state.clock<0||state.clock>1e12 ||
            !point(state.player)||state.fields.length!==plots.length)throw Error('农庄存档异常');
        farm.clock=state.clock;
        Object.assign(farm.player,state.player);
        for(const key of ['bags','incoming'] as const) {
            const a=state[key];
            if(!Array.isArray(a)||a.length!==plots.length||!a.every(count))throw Error('收获记录异常');
            farm[key].splice(0,a.length,...a);
        }
        let refund=0;
        farm.fields.forEach((f,i)=>{
            const d=state.fields[i], resting=d.resting??[], layout=terrain.fields[i].brush;
            if(!Array.isArray(d.workers)||!Array.isArray(resting))throw Error('岗位存档异常');
            const roster=d.workers.concat(resting);
            if(!count(d.level)||d.level>plans.length||!count(d.gathered)||
                d.crops.length!==f.plants.length||!Array.isArray(d.brush)||d.brush.some(b=>!layout.some(a=>a.x===b.x&&a.y===b.y))||
                d.workers.length>d.level||jobs.some((_,k)=>roster.filter(w=>w.job===k).length>d.level)||roster.some(w=>
                    !point(w)||typeof w.right!=='boolean'||!count(w.bag)||(w.job!==0&&w.job!==1)||!count(w.cursor)||w.cursor>=f.plants.length))
                throw Error('农舍存档异常');
            f.level=d.level;f.gathered=d.gathered;
            // Older farms could employ three of one trade. Keep the first two in slot order.
            const retired=resting.slice();
            for(const w of d.workers) {
                if(jobCount(f,w.job)<jobLimit)f.workers.push(w);
                else retired.push(w);
            }
            // Refund surplus and off-duty hires once, returning their loads to the player.
            for(const w of retired) {
                refund+=hirePrice[w.job];
                farm.bags[i]+=w.bag;
                if(!count(farm.bags[i]))throw Error('收获记录异常');
            }
            f.open=i===0 || d.open===true || d.level>0 || d.gathered>0 || d.brush.length<layout.length;
            f.plants.forEach((a,j)=>{
                const remaining=d.crops[j];
                if(!Number.isFinite(remaining)||remaining<0||remaining>f.plot.grow+.0001)throw Error('田地存档异常');
                a.readyAt=remaining?farm.clock+remaining:0;
            });
        });
        farm.packArea=Math.max(0,farm.bags.findIndex(Boolean));
        if(!state.bags[0] && (farm.incoming[0] || (state.v===3 && farm.fields[0].gathered)))
            farm.fields[1].open=true;
        if(farm.fields.some(f=>!f.open&&insidePlot(f.plot,farm.player.x,farm.player.y))) {
            Object.assign(farm.player,terrain.spawn);
        }
        // A saved position alone must not authorize a second purchase on reload.
        const station=farm.station;
        if(station && station.action!=='unload')farm.dwell={station,elapsed:Infinity,seconds:1.5};
        if(state.v!==6 && !count(state.coins))throw Error('旧农庄金币异常');
        farm.importCoins((state.v===6?0:state.coins)+refund);
        return farm;
    }

    // Import the separate demo once. No vehicles or free workers are carried forward.
    static fromDemo(raw:string, wallet?:Wallet) {
        const d=JSON.parse(raw);
        if(![1,2].includes(d.v)||d.fields.length!==3)
            throw Error('旧农庄存档异常');
        const farm=new Farm(wallet);
        [0,1,5].forEach((j,i)=>{
            const f=farm.fields[j], prev=d.fields[i];
            if(!Number.isInteger(prev.level)||prev.level<0||prev.level>plans.length||
                !Number.isSafeInteger(prev.gathered)||prev.gathered<0)throw Error('旧农庄区域异常');
            f.level=prev.level;f.gathered=prev.gathered;
            if(f.level || f.gathered)f.open=true;
            if(d.v===2 && Array.isArray(prev.crops))f.plants.forEach((a,k)=>{
                const n=prev.crops[k];if(Number.isFinite(n))a.readyAt=clamp(n,0,f.plot.grow);
            });
        });
        if(farm.fields[0].gathered)farm.fields[1].open=true;
        farm.importCoins(d.coins);
        return farm;
    }
}
