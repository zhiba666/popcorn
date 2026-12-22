import { crops } from '../Config';
import { terrain } from './FarmData';
import { clamp, depth, distance, onRoad, walkable } from './FarmMap';
import type { Spot } from './FarmMap';
import { carrierBags, fieldRadius, harvestRadii, harvestTimes, playerInfo, playerValues,
    rangeInfo, staffInfo, workerSkill, workerSpeed } from './FarmGrowth';
import type { PlayerKey, StaffKey } from './FarmGrowth';

export { clamp, depth, distance, walkable } from './FarmMap';
export type { Spot } from './FarmMap';

export const gateRadius = 80, ringDepth = .77, flightSeconds = .58;
export const playerCapacity = playerValues.bag[0], carrierCapacity = carrierBags[0];
const nearbyRadius = 200, stationSeconds = 1.5;
// Same order as crops and the raw ingredient bins. Used for animation and sound only.
export const harvestKinds = ['corn','milk','cane','berry','nut','wheat','cocoa'] as const;
export type HarvestKind = typeof harvestKinds[number];
export const jobs = ['收割工','搬运工'];
export type Job = 0 | 1;
export type FarmStation = Spot & { area:number; action:'unload'|'build'|'player'|Job; radius:number };
export const playerStation:FarmStation = {area:0,action:'player',x:2622,y:1983,radius:56};
export type Wallet = { coins: number; cash: number };
type Snapshot = ReturnType<Farm['snapshot']>;
export const tossSeconds=.28;
type Shipment = Spot & { crop:number; area:number; amount:number; arrival:number; side:number };
type Dwell = {station:FarmStation; elapsed:number; seconds:number; blocked?:boolean;
    cargo?:{total:number; sent:number; batches:number; launched:number}};

export function unloadSeconds(amount:number) {
    return amount<=10 ? .6 : amount<=30 ? .6+(amount-10)/50 :
        amount<=60?1+(amount-30)/60:Math.min(2,1.5+(amount-60)/80);
}
type StationCheck = (station:FarmStation)=>boolean;
export const hirePrice = [48,60];
const jobLimit = 2;
export const upgradePrices = {
    soil:[30,65,120,200,320], variety:[90,220,480], expansion:[80,180,360],
    house:[48,182,490,735], quality:[100,250,500],
} as const;
export type UpgradeKey = keyof typeof upgradePrices;
export const growthSeconds = [32,29,26,24,22,20] as const;
// Preserve the original grid coordinates at every level, including odd row offsets.
const widths:Record<number,number[]> = {
    24:[12,16,20,24], 19:[9,13,15,19], 17:[9,11,15,17], 8:[4,5,6,8],
};
export const plots = terrain.fields.map(({area,plot,name,house})=>({
    ...plot,area,grow:Number(growthSeconds[0]),units:1,name,house,crop:crops[area],kind:harvestKinds[area],
}));

export type Worker = Spot & {job:Job; bag:number; cursor:number; right:boolean; returning?:boolean; approaching?:boolean;
    speedLevel:number; skillLevel:number; actionTime:number};
export type Plant = Spot & {readyAt:number; cycle:number; ground:number};
export type Field = { plot: typeof plots[number]; gate: Spot; stations:FarmStation[]; plants:Plant[]; open:boolean;
    training:[number,number]; radii:number[]; pileRows?:Uint32Array;
    level:number; soil:number; variety:number; expansion:number; quality:number; gathered:number; workers:Worker[] };
export type Reward = Spot & { area:number; age:number; angle:number; pickupOnly?:boolean };

export function upgradeValue(area:number,key:UpgradeKey,level:number) {
    const full=plots[area];
    switch(key) {
        case 'soil': return growthSeconds[level];
        case 'expansion': return widths[full.cols][level]*full.rows;
        case 'house': return level;
        default: return level+1;
    }
}

function growingArea(full:Field['plot'],level:number) {
    const cols=widths[full.cols][level];
    return {...full,cols,left:full.left+Math.ceil((full.cols-cols)/2)*full.dx};
}
function plantGrid(plot:Field['plot'],previous?:Field) {
    const shift=previous?Math.round((previous.plot.left-plot.left)/plot.dx):0;
    return Array.from({length:plot.cols*plot.rows},(_,j)=>{
        const row=Math.floor(j/plot.cols),col=j%plot.cols;
        if(previous && col>=shift && col<shift+previous.plot.cols)
            return previous.plants[row*previous.plot.cols+col-shift];
        return {x:plot.left+col*plot.dx+row%2*plot.oddRowShiftX,y:plot.top+row*plot.dy,
            readyAt:0,cycle:plot.grow,ground:0};
    });
}
function createField(full:typeof plots[number], i:number): Field {
    const plot=growingArea(full,0),plants=plantGrid(plot);
    const layout=terrain.fields[i];
    const gate={...layout.gate};
    const stations=layout.stations.map(s=>({area:i,action:s.action as FarmStation['action'],x:s.x,y:s.y,radius:s.radius}));
    return {plot,gate,stations,plants,open:true,level:0,soil:0,variety:0,expansion:0,quality:0,gathered:0,
        training:[0,0],radii:harvestRadii(plot),workers:[]};
}
function expand(f:Field,level:number) {
    const old=f.plot;
    const plot={...growingArea(plots[old.area],level),grow:old.grow,units:old.units};
    const plants=plantGrid(plot,f);
    // Cursors count in walking order, right-to-left on odd rows.
    const leftAdded=Math.round((old.left-plot.left)/plot.dx);
    for(const worker of f.workers)if(worker.job===0) {
        const row=Math.floor(worker.cursor/old.cols);
        const offset=row%2?plot.cols-old.cols-leftAdded:leftAdded;
        worker.cursor=row*plot.cols+worker.cursor%old.cols+offset;
    }
    f.expansion=level;
    f.plot=plot;
    f.plants=plants;
}

function jobCount(f:Field, job:Job) {
    return f.workers.filter(w=>w.job===job).length;
}

export function stationVisible(f:Field, action:FarmStation['action']) {
    if(!f.open)return false;
    if(typeof action!=='number')return true;
    return f.workers.length<f.level || f.workers.some(w=>w.job===action);
}

export function insidePlot(plot:Field['plot'],x:number,y:number) {
    return x>=plot.left-plot.dx/2 && x<=plot.left+(plot.cols-.5)*plot.dx &&
        y>=plot.top-plot.dy/2 && y<=plot.top+(plot.rows-.5)*plot.dy;
}

// Spend a quarter-second beat in hundredths. Keep the unused portion after each
// arrival so a small speed upgrade can't suddenly save an entire beat per plant.
// A negative return means we are still en route, zero means we just arrived.
function walk(worker:Worker,dest:Spot,left:number,reach=0) {
    const d=distance(worker,dest);
    if(d<=reach)return left;
    worker.right=dest.x===worker.x?worker.right:dest.x>worker.x;
    const travel=Math.max(1,Math.round((d-reach)*100/workerSpeed(worker)));
    if(left>=travel && !reach){
        worker.x=dest.x;
        worker.y=dest.y;
    }else{
        // Stop just inside pickup range, including when rounding the last step.
        const k=(1-(reach?reach-.01:0)/d)*Math.min(1,left/travel);
        worker.x+=(dest.x-worker.x)*k;
        worker.y+=(dest.y-worker.y)*k;
    }
    return left-travel;
}

function spendAction(w:Worker,left:number,seconds:number) {
    const remaining=Math.round((w.actionTime||seconds)*100);
    w.actionTime=Math.max(0,remaining-left)/100;
    return left-remaining;
}

function nearestPile(f:Field, w:Worker, radius:number) {
    const {plants,plot:{cols,rows,top,dy}}=f;
    let best=radius*radius, index=-1;
    // Search the closest rows first. Once the vertical gap alone exceeds
    // the best distance, no farther row on that side can improve the route.
    const start=clamp(Math.round((w.y-top)/dy),0,rows-1);
    for(const step of [1,-1]) {
        for(let row=step===1?start:start-1;row>=0 && row<rows;row+=step) {
            const dy2=((plants[row*cols].y-w.y)/depth)**2;
            if(dy2>best)break;
            const base=row*cols;
            // Offline runs visit only occupied columns, in the same left-to-right order.
            let bits=f.pileRows?.[row]??0;
            for(let col=0;col<cols;col++) {
                if(f.pileRows) {
                    if(!bits)break;
                    col=31-Math.clz32(bits&-bits);
                    bits&=bits-1;
                }
                const j=base+col,a=plants[j];
                if(!a.ground)continue;
                const d=(a.x-w.x)**2+dy2;
                if(d<best || (d===best && index<0)) {
                    index=j;
                    best=d;
                }
            }
        }
    }
    return index;
}
const counts = () => crops.map(()=>0);
export class Farm {
    readonly fields = plots.map(createField);
    readonly player = {...terrain.spawn};
    readonly skills:Record<PlayerKey,number> = {bag:0,speed:0,reach:0,swing:0,pickup:0};
    readonly rewards: Reward[] = [];
    readonly shipments:Shipment[]=[];
    lastArrival?:{area:number;at:number;last:boolean};
    readonly bags = counts();
    readonly incoming = counts();
    constructor(private readonly wallet: Wallet = { coins: 0, cash: 0 }) {}
    get coins() { return this.wallet.coins; }
    set coins(value: number) { this.wallet.coins = value; }
    get cash() { return this.wallet.cash; }
    clock = 0;
    // The simulation may run at a debug multiple, but gestures, feedback
    // and the player's already launched cargo use real seconds.
    visualClock = 0;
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
    get capacity() {return playerValues.bag[this.skills.bag]}
    private toolArea=0;
    get toolKind() { return harvestKinds[this.toolArea]; }
    get reach() { return playerValues.reach[this.skills.reach]; }
    get pickupReach() { return playerValues.pickup[this.skills.pickup]; }
    get bladeAngle() { return this.heading + 1.31 * Math.sin(this.swing); }
    get station() {
        const {x,y}=this.player;
        if(Math.hypot(x-playerStation.x,(y-playerStation.y)/ringDepth)<=playerStation.radius)return playerStation;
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
        const bounce=this.moving?Math.abs(Math.sin(this.steps*Math.PI/36))*3.5:Math.sin(this.visualClock*3)*.8;
        const cargo=this.dwell?.cargo;
        const layers=Math.ceil(this.pack/(cargo?Math.max(5,cargo.total/6):5));
        return {x:this.player.x+(left?1:-1)*(side?37:34),y:this.player.y-16-bounce,layers:Math.min(6,layers)};
    }
    get staffed() {return this.fields.some(f=>f.workers.length>0)}
    say(s:string) {this.message=s;this.messageUntil=this.visualClock+2.5}
    stop() {this.moving=false;this.toolTime=0}

    upgrade(area:number,key:UpgradeKey) {
        const f=this.fields[area],station=this.station;
        if(!f?.open || station?.area!==area || station.action!=='build')return false;
        const level=key==='house'?f.level:f[key];
        const cost=upgradePrices[key]?.[level];
        if(!cost || this.coins<cost)return false;
        this.coins-=cost;
        switch(key) {
            case 'house':
                f.level++;
                this.celebration={area,start:this.visualClock};
                break;
            case 'expansion': expand(f,level+1); break;
            case 'soil': f.plot.grow=growthSeconds[++f.soil]; break;
            case 'variety': f.plot.units=1+(++f.variety); break;
            case 'quality': f.quality++; break;
        }
        return true;
    }

    private pay(cost:number) {
        if(!cost||this.coins<cost)return false;
        this.coins-=cost;
        return true;
    }
    trainPlayer(key:PlayerKey) {
        if(this.station!==playerStation || !this.pay(playerInfo(this,key).cost))return false;
        this.skills[key]++;
        return true;
    }
    private team(area:number,job:Job) {
        const station=this.station;
        if(station?.area!==area||station.action!==job)return [];
        return this.fields[area].workers.filter(w=>w.job===job);
    }
    trainWorker(area:number,job:Job,index:number,key:StaffKey) {
        const w=this.team(area,job)[index];
        if(!w || !this.pay(staffInfo(w,key).cost))return false;
        if(key==='speed')w.speedLevel++;
        else w.skillLevel++;
        return true;
    }
    trainField(area:number,job:Job) {
        const f=this.fields[area];
        if(!this.team(area,job).length || !this.pay(rangeInfo(f,job).cost))return false;
        f.training[job]++;
        return true;
    }
    hire(i:number, job:Job) {
        const f=this.fields[i];
        const station=this.station;
        if(!f || station?.area!==i || station.action!==job || !jobs[job]) return false;
        if(f.workers.length>=f.level||jobCount(f,job)>=jobLimit||!this.pay(hirePrice[job]))return false;
        this.addWorker(f,job);
        return true;
    }
    private addWorker(f:Field, job:Job) {
        const cursor=job===0 && jobCount(f,0) ? Math.floor(f.plot.rows/2)*f.plot.cols : 0;
        const worker={...f.gate,job,bag:0,cursor,right:true,speedLevel:0,skillLevel:0,actionTime:0};
        f.workers.push(worker);
        return worker;
    }

    // Starting states for whole-game debug presets. Only used on a fresh farm.
    applyPreset(stage:0|1|2|3) {
        if(!stage)return;
        const level=(max:number)=>Math.round(max*stage/3);
        for(const key of Object.keys(this.skills) as PlayerKey[])this.skills[key]=level(playerInfo(this,key).max);
        for(const f of this.fields.slice(0,stage===1?4:this.fields.length)) {
            f.soil=level(upgradePrices.soil.length);
            f.quality=level(upgradePrices.quality.length);
            f.variety=level(upgradePrices.variety.length);
            f.plot.units=1+f.variety;
            f.plot.grow=growthSeconds[f.soil];
            expand(f,level(upgradePrices.expansion.length));
            f.level=stage+1;
            for(let i=0;i<f.level;i++){
                const job=(i%2) as Job;
                const worker=this.addWorker(f,job);
                worker.speedLevel=level(staffInfo(worker,'speed').max);
                worker.skillLevel=level(staffInfo(worker,'skill').max);
                f.training[job]=level(rangeInfo(f,job).max);
            }
        }
    }
    jumpTo(area:number) {
        const f=this.fields[area];
        if(!f)return false;
        this.stop();
        this.dwell=undefined;
        this.rewards.length=0;
        this.player.x=f.gate.x;
        this.player.y=f.gate.y+110;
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
            const crop=visit.station.area;
            const amount=Math.min(this.bags[crop],target-cargo.sent);
            if(amount>0) {
                const bag=this.bagTop;
                this.shipments.push({crop,amount,arrival,area:visit.station.area,
                    x:bag.x,y:bag.y-9-bag.layers*11,side:cargo.launched%2?1:-1});
                this.bags[crop]-=amount;
                cargo.sent+=amount;
                if(!this.bags[this.packArea])this.packArea=Math.max(0,this.bags.findIndex(Boolean));
            }
        }
    }
    private isFirstHire(station:FarmStation) {
        return typeof station.action==='number' && !jobCount(this.fields[station.area],station.action);
    }
    private stay(station:FarmStation|undefined,dt:number,end:number,check?:StationCheck) {
        if(station!==this.dwell?.station)this.dwell=undefined;
        if(!station)return;
        if(!this.dwell) {
            if(station.action==='unload') {
                const total=this.bags[station.area];
                if(!total)return;
                this.packArea=station.area;
                const seconds=unloadSeconds(total);
                const batches=Math.min(total,Math.max(1,Math.round((seconds-tossSeconds)/.12)));
                this.dwell={station,elapsed:0,seconds,cargo:{total,sent:0,batches,launched:0}};
            }else {
                // Only the first hire costs coins on entry. Viewing upgrades is always free.
                this.dwell={station,elapsed:0,seconds:stationSeconds,blocked:this.isFirstHire(station) && check?.(station)===false};
            }
        }
        const visit=this.dwell;
        if(visit.blocked)return;
        const before=visit.elapsed;
        visit.elapsed+=dt;
        if(before>=visit.seconds)return;
        if(visit.cargo)this.launch(visit,end);
        if(visit.elapsed+1e-8<visit.seconds)return;
        // A panel pauses this timer. Don't flash the finished ring again when it closes.
        visit.elapsed=visit.cargo||this.isFirstHire(station) ? Math.max(visit.elapsed,visit.seconds) : Infinity;
        return station;
    }
    private harvest(f:Field, index:number) {
        const a=f.plants[index];
        a.cycle=f.plot.grow;
        a.readyAt=this.clock+a.cycle;
        if(f.pileRows && !a.ground) {
            const cols=f.plot.cols;
            f.pileRows[Math.floor(index/cols)]|=1<<(index%cols);
        }
        a.ground+=f.plot.units;
        f.gathered+=f.plot.units;
    }

    private receive(crop:number,amount:number) {
        this.incoming[crop]+=amount;
    }

    // The cursor counts steps along alternating rows, including the entrance row.
    private cutRow(f:Field,w:Worker,left:number) {
        const {plants,plot:{cols,rows,dy}}=f;
        for(let n=0;n<plants.length && left>0;n++) {
            const row=Math.floor(w.cursor/cols);
            const index=row%2 ? (row+1)*cols-1-w.cursor%cols : w.cursor;
            const a=plants[index];
            if(a.readyAt<=this.clock) {
                left=walk(w,a,left);
                if(left<0)return;
                left=spendAction(w,left,workerSkill(w));
                if(left<0)return;
                this.harvest(f,index);
                const radius=fieldRadius(f,0);
                if(radius>0) {
                    const span=Math.floor(radius*depth/dy);
                    const col=index%cols,across=Math.ceil((radius+f.plot.oddRowShiftX)/f.plot.dx);
                    for(let r=Math.max(0,row-span);r<=Math.min(row+span,rows-1);r++){
                        const last=r*cols+Math.min(col+across+1,cols);
                        for(let j=r*cols+Math.max(0,col-across);j<last;j++){
                            const b=plants[j];
                            if(b.readyAt<=this.clock && (b.x-a.x)**2+((b.y-a.y)/depth)**2<=radius*radius)this.harvest(f,j);
                        }
                    }
                }
            }else w.actionTime=0; // Another worker or the player cut this target.
            w.cursor=(w.cursor+1)%plants.length;
        }
    }

    // Return the time left at first contact with a pile, or -1 if no pickup
    // is possible this beat. A carrier stays committed once the return starts.
    private carry(i:number,f:Field,w:Worker,left:number):number {
        if(!w.returning) {
            if(w.actionTime)left=spendAction(w,left,0);
            if(left<=0)return -1;
            const capacity=workerSkill(w);
            if(w.bag<capacity) {
                const j=nearestPile(f,w,w.bag?nearbyRadius:Infinity);
                if(j!==-1) {
                    const a=f.plants[j],reach=fieldRadius(f,1);
                    if(!w.approaching && distance(w,a)<=reach)return left;
                    // A long approach should end inside the cluster. Stopping
                    // at the extreme edge of an upgraded reach can put every
                    // other pile beyond the fixed return-search radius.
                    const remaining=walk(w,a,left,reach/4);
                    w.approaching=remaining<0;
                    return remaining;
                }
            }
            w.approaching=false;
            if(!w.bag)return -1;
            w.returning=true;
        }
        left=walk(w,f.gate,left);
        if(left<0)return -1;
        left=spendAction(w,left,.35);
        if(left<0)return -1;
        this.receive(i,w.bag);
        w.bag=0;
        w.returning=false;
        return left?this.carry(i,f,w,left):-1;
    }

    // Transfer the whole nearby batch on contact, then hold the carrier still
    // while loading. A saved game never needs a reservation on a ground pile.
    private loadBatch(f:Field,w:Worker,low?:number[]) {
        const capacity=workerSkill(w),reach=fieldRadius(f,1);
        while(w.bag<capacity){
            const j=nearestPile(f,w,reach);
            if(j===-1)break;
            const a=f.plants[j];
            const amount=Math.min(a.ground,capacity-w.bag);
            w.bag+=amount;
            a.ground-=amount;
            if(f.pileRows && !a.ground)f.pileRows[Math.floor(j/f.plot.cols)]&=~(1<<(j%f.plot.cols));
            if(low)low[j]=Math.min(low[j],a.ground);
            w.actionTime=.15;
        }
    }

    // Real and offline workers share one clock. Resolve simultaneous actions by
    // role, independent of the order the crew were hired.
    private work(i:number, f:Field, dt:number, active:boolean, low?:number[]) {
        const budget=Math.round(dt*100);
        let first:Worker|undefined,second:Worker|undefined;
        for(const w of f.workers) {
            if(w.job===0)this.cutRow(f,w,budget);
            else if(!first)first=w;
            else second=w;
        }
        if(active)this.visitPlants(f,i,false);
        if(!first)return;
        // The earlier arrival has more time left. Recheck the actual piles on
        // each pickup, since a competing carrier may already have cleared one.
        let a=this.carry(i,f,first,budget),b=second?this.carry(i,f,second,budget):-1;
        while(a>=0 || b>=0) {
            if(second && b>a){
                this.loadBatch(f,second,low);
                b=this.carry(i,f,second,b);
            }else{
                this.loadBatch(f,first,low);
                a=this.carry(i,f,first,a);
            }
        }
    }

    // Offline, fields run independently. Compare at doubling intervals so even a
    // year away needs only one checkpoint per field. A changing pile can only
    // affect a route when it empties, so record its minimum after every pickup.
    private *catchUp(i:number, f:Field, start:number, end:number) {
        let at=0, delivered=0, gathered=0, checkpoint=1;
        const hauling=f.workers.some(w=>w.job===1);
        const {rows,cols}=f.plot;
        // Use one bit per column for the duration of this pass. A skipped cycle
        // must keep every changing pile nonempty, so masks remain valid.
        if(hauling && cols<=32) {
            const masks=f.pileRows=new Uint32Array(rows);
            for(let j=0;j<f.plants.length;j++)if(f.plants[j].ground)masks[Math.floor(j/cols)]|=1<<(j%cols);
        }
        let crew:Worker[]=[], growth:number[]=[], ground:number[]=[], low:number[]=[];
        for(let time=start,tick=1,beats=0;time<=end+1e-8;time+=.25,tick++) {
            this.clock=time;
            this.work(i,f,.25,false,low);
            if(++beats%512===0)yield;
            if(tick===checkpoint) {
                at=time;
                delivered=this.incoming[i];
                gathered=f.gathered;
                crew=f.workers.map(w=>({...w}));
                growth=f.plants.map(a=>Math.max(0,a.readyAt-time));
                ground=f.plants.map(a=>a.ground);
                low=ground.slice();
                checkpoint*=2;
                continue;
            }
            if(!crew.every((w,j)=>{
                const other=f.workers[j];
                return w.x===other.x && w.y===other.y && w.cursor===other.cursor &&
                    w.bag===other.bag && w.right===other.right && w.returning===other.returning &&
                    w.actionTime===other.actionTime && w.approaching===other.approaching;
            }) || !growth.every((remaining,j)=>remaining===Math.max(0,f.plants[j].readyAt-time)))continue;
            const period=time-at;
            let repeats=Math.floor((end-time+1e-8)/period);
            if(hauling)for(let j=0;j<ground.length && repeats>0;j++) {
                const delta=f.plants[j].ground-ground[j];
                if(!delta)continue;
                // Replay only while all changed piles stay positive throughout
                // every skipped cycle. Full/partial loads then match exactly.
                if(!low[j])repeats=0;
                else if(delta<0)repeats=Math.min(repeats,Math.floor((low[j]-1)/-delta));
            }
            if(repeats<=0)continue;
            this.incoming[i]+=(this.incoming[i]-delivered)*repeats;
            f.gathered+=(f.gathered-gathered)*repeats;
            const skip=period*repeats;
            f.plants.forEach((a,j)=>{
                if(a.readyAt>time)a.readyAt+=skip;
                a.ground+=(a.ground-ground[j])*repeats;
            });
            time+=skip;
            tick=0;
            checkpoint=1;
        }
        f.pileRows=undefined;
    }

    // Finish any already launched deliveries before simulating each field separately.
    *offline(dt:number) {
        while(this.shipments.length && dt>1e-8)dt-=this.elapse(dt);
        if(dt<=1e-8)return;
        const next=Math.floor(this.clock*4+1.0000001)/4,end=this.clock+dt;
        for(const [i,f] of this.fields.entries()) {
            if(f.workers.length)yield* this.catchUp(i,f,next,end);
        }
        this.clock=end;
        this.visualClock+=dt;
    }

    elapse(dt:number, active=false, rate=1) {
        const before=this.clock;
        const next=Math.floor(before*4+1.0000001)/4;
        let step=this.staffed?Math.min(dt,next-before):dt;
        // Land each shipment at its own time, even when a slow frame spans several batches.
        if(this.shipments.length)step=Math.min(step,Math.max(0,this.shipments[0].arrival-before)*rate);
        this.clock+=step;
        this.visualClock+=step/rate;
        if(rate!==1)for(const shipment of this.shipments)shipment.arrival+=step-step/rate;
        while(this.shipments.length && this.shipments[0].arrival<=this.clock+1e-8) {
            const {crop,amount,area}=this.shipments.shift()!;
            const last=!this.bags[crop] && !this.shipments.some(s=>s.crop===crop);
            this.receive(crop,amount);
            this.lastArrival={area,at:this.visualClock,last};
        }
        if(this.clock>=next-1e-8)
            this.fields.forEach((f,i)=>{if(f.workers.length)this.work(i,f,.25,active)});
        return step;
    }

    // Input is sampled separately from production. Never replay stick motion offline.
    control(dt:number, dx=0, dy=0, check?:StationCheck) {
        for(const r of this.rewards) r.age+=dt;
        while(this.rewards[0]?.age>=flightSeconds)this.rewards.shift();
        let harvested=false;
        let station=this.station, held=dx||dy?0:dt;
        for(let left=Math.min(dt,.25);left>1e-8;left-=1/60) {
            const t=Math.min(left,1/60);
            this.move(t,dx,dy);
            this.toolTime=Math.max(0,this.toolTime-t);
            if(this.moving && this.toolTime)this.swing+=t*15*playerValues.swing[this.skills.swing]/100;
            this.fields.forEach((f,i)=>{
                if(this.visitPlants(f,i,this.moving))harvested=true;
            });
            // A slow frame may cross a ring. Only count time spent inside it.
            if(dx||dy) {
                const next=this.station;
                held=next===station?held+t:0;
                station=next;
            }
        }
        return {harvested,completed:this.stay(station,held,this.clock+dt,check)};
    }
    private canWalk(x:number,y:number) {
        return walkable(x,y) && !this.fields.some((f,i)=>insidePlot(plots[i],x,y) &&
            (!f.open || !insidePlot(f.plot,x,y)));
    }
    private move(t: number, dx: number, dy: number) {
        this.moving = false;
        if (!dx && !dy) return;
        const p = this.player, x = p.x, y = p.y;
        const road=onRoad(x,y)&&!this.fields.some(f=>insidePlot(f.plot,x,y));
        const speed = 309 * playerValues.speed[this.skills.speed]/100 * (road?1.5:1) * t / Math.max(1, Math.hypot(dx, dy / depth));
        if (this.canWalk(x + dx * speed, y)) p.x += dx * speed;
        if (this.canWalk(p.x, y + dy * speed)) p.y += dy * speed;
        const vx = p.x - x, vy = (p.y - y) / depth;
        if (!vx && !vy) return;
        this.moving = true;
        this.steps += Math.hypot(vx, vy);
        this.heading = Math.atan2(vy, vx);
        this.facing = Math.abs(vx) > Math.abs(vy) ? vx > 0 ? 'right' : 'left' : vy > 0 ? 'front' : 'back';
    }


    private visitPlants(f:Field,i:number,cut:boolean) {
        if(!f.open)return false;
        const {plot,plants}=f, p=this.player, reach=this.reach, pickup=this.pickupReach;
        const radius=cut?Math.max(reach+20,pickup):pickup;
        if(p.x<plot.left-radius||p.x>plot.left+plot.cols*plot.dx+radius||
            p.y<plot.top-radius||p.y>plot.top+plot.rows*plot.dy+radius)return false;
        let space=this.capacity-this.pack;
        if(space<=0)return false;
        let harvested=false, ux=Math.cos(this.bladeAngle),uy=Math.sin(this.bladeAngle);
        const first=Math.max(0,Math.floor((p.y-radius-plot.top)/plot.dy))*plot.cols;
        const end=Math.min(plants.length,(1+Math.floor((p.y+radius-plot.top)/plot.dy))*plot.cols);
        for(let j=first;j<end;j++) {
            const crop=plants[j];
            const ripe=cut && crop.readyAt<=this.clock;
            if(!ripe && !crop.ground)continue;
            const x=crop.x-p.x,y=(crop.y-p.y)/depth;
            const d2=x*x+y*y;
            if(d2>radius*radius)continue;
            let fresh=false;
            if(ripe && d2<=(reach+20)**2) {
                if(!this.toolTime) {
                    this.swing=-1.13;
                    ux=Math.cos(this.bladeAngle);uy=Math.sin(this.bladeAngle);
                }
                this.toolArea=i;
                this.toolTime=.23;
                const along=x*ux+y*uy;
                if(d2<=reach*reach && (d2<=reach*reach*.52 || along>0 && along*along>=d2*.78)) {
                    this.harvest(f,j);
                    harvested=fresh=true;
                }
            }
            if(!crop.ground || d2>pickup*pickup)continue;
            const amount=Math.min(crop.ground,space);
            crop.ground-=amount;
            space-=amount;
            this.bags[i]+=amount;
            this.packArea=i;
            this.lastPickup=this.visualClock;
            this.rewards.push({x:crop.x,y:crop.y,age:0,area:i,angle:this.bladeAngle,pickupOnly:!fresh});
            if(!space) {
                this.toolTime=0;
                break;
            }
        }
        return harvested;
    }

    snapshot() {
        // Keep flights separate from landed batches. A reload must not pay them early.
        return {v:10 as const,player:this.player,clock:this.clock,bags:this.bags,incoming:this.incoming,skills:{...this.skills},
            shipments:this.shipments,packArea:this.packArea,
            fields:this.fields.map(f=>({open:f.open,level:f.level,gathered:f.gathered,workers:f.workers,training:f.training,
                soil:f.soil,variety:f.variety,expansion:f.expansion,quality:f.quality,
                ground:f.plants.map(a=>a.ground),
                cycles:f.plants.map(a=>a.cycle),
                crops:f.plants.map(a=>Math.max(0,a.readyAt-this.clock))}))};
    }
    static load(state:Snapshot, wallet?:Wallet) {
        const farm=new Farm(wallet);
        if(state.v!==10)throw Error('农庄存档版本异常');
        const count=(v:number)=>Number.isSafeInteger(v)&&v>=0;
        for(const key of Object.keys(playerValues) as PlayerKey[]) {
            const value=state.skills?.[key];
            if(!count(value)||value>=playerValues[key].length)throw Error('农庄存档异常');
            farm.skills[key]=value;
        }
        const point=(p:Spot)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&walkable(p.x,p.y);
        if(!Number.isFinite(state.clock)||state.clock<0||state.clock>1e12 ||
            !point(state.player)||state.fields.length!==plots.length)throw Error('农庄存档异常');
        farm.visualClock=farm.clock=state.clock;
        Object.assign(farm.player,state.player);
        for(const key of ['bags','incoming'] as const) {
            const a=state[key];
            if(!Array.isArray(a)||a.length!==plots.length||!a.every(count))throw Error('收获记录异常');
            farm[key].splice(0,a.length,...a);
        }
        if(farm.pack > farm.capacity)throw Error('背包容量异常');
        // Saves made before the visible cargo was recorded still have the complete bag.
        farm.packArea=count(state.packArea) && farm.bags[state.packArea] ? state.packArea :
            Math.max(0,farm.bags.findIndex(Boolean));
        if(!Array.isArray(state.shipments))throw Error('在途记录异常');
        let previous=farm.clock;
        for(const s of state.shipments) {
            if(!count(s.crop)||!plots[s.crop]||s.area!==s.crop||!count(s.amount)||!s.amount||
                !Number.isFinite(s.x)||!Number.isFinite(s.y)||(s.side!==1&&s.side!==-1)||
                !Number.isFinite(s.arrival)||s.arrival<previous||s.arrival>farm.clock+tossSeconds+1e-6)
                throw Error('在途记录异常');
            farm.shipments.push(s);
            previous=s.arrival;
        }
        farm.fields.forEach((f,i)=>{
            const d=state.fields[i];
            const validLevel=(key:UpgradeKey,n:number)=>count(n)&&n<=upgradePrices[key].length;
            if(d.open!==true || !validLevel('house',d.level)||!validLevel('soil',d.soil)||
                !validLevel('variety',d.variety)||!validLevel('expansion',d.expansion)||!validLevel('quality',d.quality))throw Error('田地存档异常');
            if(d.expansion)expand(f,d.expansion);
            const size=f.plants.length;
            if(!Array.isArray(d.ground)||d.ground.length!==size||!d.ground.every(count)||
                !Array.isArray(d.crops)||d.crops.length!==size||!Array.isArray(d.cycles)||d.cycles.length!==size)
                throw Error('收获记录异常');
            if(!count(d.gathered)||!Array.isArray(d.workers)||d.workers.length>d.level)throw Error('农舍存档异常');
            const workers = d.workers.map(w=>({...w}));
            const training = d.training;
            if(!Array.isArray(training)||training.length!==2||training.some((level,k)=>
                !count(level)||level>rangeInfo(f,k as Job).max||(level>0&&!workers.some(w=>w.job===k)))||
                jobs.some((_,k)=>workers.filter(w=>w.job===k).length>jobLimit)||workers.some(w=>
                    !point(w)||typeof w.right!=='boolean'||!count(w.bag)||(w.job!==0&&w.job!==1)||!count(w.cursor)||w.cursor>=size||
                    (w.returning!==undefined && typeof w.returning!=='boolean')||
                    (w.approaching!==undefined && typeof w.approaching!=='boolean')||
                    !count(w.speedLevel)||w.speedLevel>staffInfo(w,'speed').max||
                    !count(w.skillLevel)||w.skillLevel>staffInfo(w,'skill').max||
                    !Number.isFinite(w.actionTime)||w.actionTime<0||w.actionTime>(w.job===0 ? harvestTimes[0] : w.returning ? .35 : .15)||
                    w.bag>(w.job===0?0:workerSkill(w))||(w.returning&&!w.bag)))
                throw Error('农舍存档异常');
            f.open=d.open;f.level=d.level;f.gathered=d.gathered;
            f.soil=d.soil;f.variety=d.variety;f.quality=d.quality;
            f.plot.grow=growthSeconds[d.soil];f.plot.units=1+d.variety;
            f.training=[training[0],training[1]];
            f.workers=workers;
            f.plants.forEach((a,j)=>{
                const remaining=d.crops[j],cycle=d.cycles[j];
                if(!growthSeconds.some(seconds=>seconds===cycle)||cycle<f.plot.grow||
                    !Number.isFinite(remaining)||remaining<0||remaining>cycle+.0001)throw Error('田地存档异常');
                a.readyAt=remaining?farm.clock+remaining:0;
                a.cycle=cycle;
                a.ground=d.ground[j];
            });
        });
        if(!farm.canWalk(farm.player.x,farm.player.y))Object.assign(farm.player,terrain.spawn);
        // A saved position can restart a panel timer, but must never authorize a paid hire.
        const station=farm.station;
        if(station && farm.isFirstHire(station))farm.dwell={station,elapsed:Infinity,seconds:stationSeconds};
        return farm;
    }
}
