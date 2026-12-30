import { crops } from '../Config';
import { fields, clamp, compactPosition, depth, distance, insideInstitute, layout, withinReach, nearPlants, onRoad, plantPosition, walkable } from './FarmMap';
import type { Machine, Shelf, Spot } from './FarmMap';
import { construction, harvest, hitPower, newSkills, playerValues, startingCoins, startingCash, spendableCash, trainingOptions,
    workerHitPower, workerSpeed, workerValues, option, loadingValues, loadingPrices } from './FarmGrowth';
import type { PlayerKey, Skills, Option } from './FarmGrowth';
import { FarmLine, lineValues } from './FarmLine';

export { clamp, depth, distance } from './FarmMap';
export type { Spot } from './FarmMap';

export const gateRadius=86, ringDepth=.77, flightSeconds=.58, pickupSeconds=.34;
export const cashFlightSeconds=.3, cargoFlightSeconds=.34;
export const playerCapacity=playerValues.bag[0];
const stationSeconds=1.5, roadMultiplier=1.5;
export const workerStep=.25, handoffSeconds=.35;
export const harvestKinds = ['corn','milk','cane','berry','rice','nut','wheat','cocoa'] as const;
// Plots and cargo use the farm's unlock order. At dispatch the two
// staples move to the first two warehouse slots, followed by the six flavours.
export const farmToSupply = [0,2,3,4,1,5,6,7];
export type HarvestKind = typeof harvestKinds[number];
type Action = typeof layout.fields[number]['stations'][number]['action'] | 'office' | 'worker' | 'loader' | 'research';
export type FarmStation = Spot & { area:number; action:Action; radius:number };
export const officeStation:FarmStation={...layout.office,area:0,action:'office',radius:78};
export const researchStation:FarmStation={...layout.institute,area:0,action:'research',radius:70};
// One office serves every team. Stable keys also preserve credit from older saves.
export const loaderStation:FarmStation={...officeStation,action:'loader'};
export const workerStations:FarmStation[]=fields.map(({area})=>({...officeStation,area,action:'worker'}));
function entrance(s:FarmStation) {
    return s===loaderStation||s===workerStations[s.area]?officeStation:s;
}
export const dock={...layout.dispatch,radius:112,kind:'dispatch' as const};
function inRing(p:Spot,ring:Spot & {radius:number}) {
    return Math.hypot(p.x-ring.x,(p.y-ring.y)/ringDepth)<=ring.radius;
}
export type Wallet={coins:number; cash:number};
type Snapshot=ReturnType<Farm['snapshot']>;
type Dwell={station:FarmStation;elapsed:number;seconds:number};
type Funding=Dwell & {amount:number;paid:number;bundle:number};
type StationVisit={station:FarmStation;outcome:'constructed'|'panel'|'denied'};
type Parcel={area:number;arrival:number};
type CargoTarget=Machine|Shelf|typeof dock;
type Cargo={target:CargoTarget;elapsed:number;next:number;parcels:Parcel[]};
type BeforeLanding=(remaining:number)=>void;

// Start with distinct beats, then speed up long runs without bundling items.
// The same arrival time drives the arc, stock counters and production clock.
function arrival(index:number) {
    return .4+Math.min(index,3)/10+clamp(index-3,0,12)/15+
        clamp(index-15,0,44)/20+Math.max(0,index-59)/30;
}
export function unloadSeconds(amount:number) {
    return amount<=1?.45:arrival(amount-1);
}

function cargoPlan(target:CargoTarget,farm:Farm):Cargo|undefined {
    const parcels:Parcel[]=[];
    const add=(area:number,n:number)=>{
        for(let i=0;i<n;i++)parcels.push({area,arrival:arrival(parcels.length)});
    };
    if(target.kind==='shelf')add(target.area,Math.min(farm.capacity-farm.pack,farm.fields[target.area].line.output));
    else if(target.kind==='mill')add(target.area,farm.bags[target.area]);
    else farm.goods.forEach((qty,i)=>add(i,qty));
    if(!parcels.length)return;
    if(parcels.length===1)parcels[0].arrival=unloadSeconds(1);
    return {target,elapsed:0,next:0,parcels};
}

// A visit can end between launch and landing. Only the visible parcels finish.
function launchedEnd(visit:Cargo) {
    let end=visit.next;
    while(end<visit.parcels.length&&visit.parcels[end].arrival<=visit.elapsed+cargoFlightSeconds+1e-8)end++;
    return end;
}

export const plots=fields.map(({area,plot,name,units})=>({
    ...plot,area,grow:harvest.regrow[harvestKinds[area]],
    units,name,crop:crops[area],kind:harvestKinds[area],
}));
export type Worker=Spot & {bag:number;cursor:number;right:boolean;returning:boolean;actionTime:number};
export type Plant=Spot & {readyAt:number;cycle:number;ground:number;damage:number;hitAt:number};
export type Field={
    plot:typeof plots[number]; gate:Spot; stations:FarmStation[]; plants:Plant[];
    open:boolean; canBuild:()=>boolean; canUnlock:()=>boolean;
    gathered:number; workers:Worker[]; training:Skills; line:FarmLine;
};
export type Reward=Spot & {area:number;age:number;angle:number;pickupOnly?:boolean;pile?:number;amount?:number};

function createField(plot:Field['plot'],area:number,available:()=>boolean):Field {
    const scene=layout.fields[area];
    const plants=Array.from({length:plot.rows*plot.cols},(_,j)=>{
        return {...plantPosition(area,j),
            readyAt:0,cycle:plot.grow,ground:0,damage:0,hitAt:0};
    });
    return {plot,gate:scene.gate,stations:scene.stations.map(s=>({...s,area})),plants,
        open:false,gathered:0,workers:[],training:newSkills(),line:new FarmLine(area),
        canBuild(){return !this.line.mill && available()},
        canUnlock(){return !this.open && this.line.mill && available()}};
}

export function stationVisible(f:Field,action:Action) {
    if(action==='research')return true;
    if(action==='unlock')return f.canUnlock();
    if(action==='mill' && f.canBuild())return true;
    return f.open && f.line.mill;
}

export function insidePlot(plot:Field['plot'],x:number,y:number) {
    return x>=plot.left && x<=plot.left+plot.width && y>=plot.top && y<=plot.top+plot.height;
}

// Within a fixed worker step, keep the remaining time after each arrival.
function walk(w:Worker,dest:Spot,seconds:number,speed:number,plot:Field['plot']) {
    const d=distance(w,dest);
    if(!d)return seconds;
    if(onRoad(w.x,w.y)&&!insidePlot(plot,w.x,w.y))speed*=roadMultiplier;
    if(dest.x!==w.x)w.right=dest.x>w.x;
    if(seconds*speed>=d){
        w.x=dest.x; w.y=dest.y;
        return seconds-d/speed;
    }
    const k=speed*seconds/d;
    w.x+=(dest.x-w.x)*k; w.y+=(dest.y-w.y)*k;
    return 0;
}

function target(f:Field,cursor:number) {
    const cols=f.plot.cols,row=Math.floor(cursor/cols);
    return f.plants[row%2?(row+1)*cols-1-cursor%cols:cursor];
}
export function newWorker(f:Field,index:number):Worker {
    const cursor=Math.floor(f.plot.rows*index/(index+1))*f.plot.cols;
    return {...f.gate,bag:0,cursor,right:true,returning:false,actionTime:0};
}
const counts=()=>crops.map(()=>0);
const count=(x:number)=>Number.isSafeInteger(x)&&x>=0;

export class Farm {
    // Each area has two distinct visits: build its mill, then open its land.
    readonly fields:Field[]=plots.map((p,i)=>createField(p,i,()=>i===0||this.fields[i-1].open));
    readonly player={...layout.spawn};
    readonly skills=newSkills();
    readonly rewards:Reward[]=[];
    readonly bags=counts();
    readonly goods=counts();
    readonly incoming=counts();
    readonly pending=counts();
    readonly shipped=counts();
    private readonly queue:{area:number;qty:number}[]=[];
    loader=false;
    loadLevel=0;
    loadProgress=0;
    get waiting(){return this.pending.reduce((a,b)=>a+b,0)}
    get loadingArea(){return this.queue[0]?.area??-1}
    get atDock(){return inRing(this.player,dock)}
    packProcessed=false;
    private hitWait=0;
    constructor(private readonly wallet:Wallet={coins:startingCoins,cash:startingCash}) {}
    get coins() { return this.wallet.coins; }
    get cash() { return this.wallet.cash; }
    clock = 0;
    visualClock = 0;
    steps = 0;
    moving = false;
    heading = Math.PI/2;
    swing = 0;
    toolTime = 0;
    packArea = 0;
    lastCatch = -Infinity;
    facing: 'front'|'back'|'left'|'right'='front';
    dwell?: Dwell;
    funding?: Funding;
    cargo?: Cargo;
    private readonly deposits=new Map<FarmStation,number>();
    private finished?:FarmStation;
    get pack(){return this.bags.reduce((a,b,i)=>a+b+this.goods[i],0)}
    get capacity() {return playerValues.bag[this.skills.bag]}
    private toolArea=0;
    get toolKind() { return harvestKinds[this.toolArea]; }
    get reach() { return harvest.reach; }
    get pickupReach() { return harvest.pickup; }
    get bladeAngle() { return this.heading + 1.31 * Math.sin(this.swing); }
    get station() {
        if(inRing(this.player,researchStation))return researchStation;
        if(stationVisible(this.fields[0],'office')&&inRing(this.player,officeStation))return officeStation;
        for(const field of this.fields)for(const s of field.stations) {
            if(inRing(this.player,s) && stationVisible(field,s.action))return s;
        }
    }
    private get interaction() {
        if(this.atDock)return dock;
        const station=this.station;
        if(station)return station;
        for(const f of this.fields) {
            if(!f.open||!f.line.mill)continue;
            const {mill,shelf}=layout.fields[f.plot.area];
            // In the gap, deliver the matching crop first to free bag space.
            if(this.bags[mill.area]&&withinReach(this.player,mill))return mill;
            if(withinReach(this.player,shelf))return shelf;
        }
    }
    get staffed() {return this.fields.some(f=>f.workers.length>0)}
    stop() {this.moving=false;this.toolTime=0}

    cost({area,action}:FarmStation) {
        const f=this.fields[area];
        if(!f||!stationVisible(f,action))return;
        switch(action) {
            case 'unlock':return construction.unlock[area];
            case 'worker':return construction.worker[f.workers.length];
            case 'mill':return f.line.mill?undefined:construction.mill;
            case 'loader':return this.loader?undefined:construction.loader;
        }
    }

    paid(s:FarmStation) {return this.deposits.get(s)??0}
    price(s:FarmStation) {
        const cost=this.cost(s);
        return cost===undefined?undefined:cost-this.paid(s);
    }

    options({area,action}:FarmStation):Option[] {
        const f=this.fields[area];
        if(!f||!stationVisible(f,action))return [];
        switch(action) {
            case 'loader': return [option('loadLevel','装货耗时',this.loadLevel,loadingValues,loadingPrices,'秒/份')];
            case 'worker': return f.workers.length?trainingOptions(f.training,true):[];
            case 'mill': return f.line.mill?[f.line.option('millLevel'),f.line.option('priceLevel')]:[];
            default: return [];
        }
    }
    private pay(cost?:number,building?:FarmStation) {
        if(cost===undefined||spendableCash(this.cash,this.fields[0].line,building)<cost)return false;
        this.wallet.cash-=cost;
        return true;
    }
    purchase(s:FarmStation) {
        if(this.station!==entrance(s)||!this.pay(this.price(s),s))return false;
        this.deposits.delete(s);
        this.funding=undefined;
        this.finished=entrance(s);
        const f=this.fields[s.area];
        switch(s.action) {
            case 'unlock': f.open=true; break;
            case 'worker': f.workers.push(newWorker(f,f.workers.length)); break;
            case 'mill': f.line.mill=true; break;
            case 'loader': this.loader=true; break;
        }
        return true;
    }

    // Only construction pads take partial payments. The office uses purchase() directly.
    private startFunding(s:FarmStation) {
        if(s.action!=='mill'&&s.action!=='unlock')return false;
        if(this.station!==s||this.funding)return false;
        const total=this.cost(s);
        if(!total)return false;
        const amount=Math.min(total-this.paid(s),spendableCash(this.cash,this.fields[0].line,s));
        if(!amount)return false;
        this.finished=undefined;
        this.dwell=undefined;
        const seconds=cashFlightSeconds+(stationSeconds-cashFlightSeconds)*amount/total;
        // Limit the visible stream to about one note per 60 ms. Each note
        // counts as a whole bundle, even at the most expensive field.
        const bundle=Math.max(1,Math.round(total*.06/(stationSeconds-cashFlightSeconds)));
        this.funding={station:s,elapsed:0,seconds,amount,paid:0,bundle};
        return true;
    }

    private construct(station:FarmStation):StationVisit {
        return {station,outcome:this.purchase(station)?'constructed':'denied'};
    }

    private fund(s:FarmStation,dt:number) {
        if(!this.funding&&!this.startFunding(s))return;
        const v=this.funding!;
        v.elapsed+=dt;
        const t=(v.elapsed-cashFlightSeconds)/(v.seconds-cashFlightSeconds);
        if(t<=0)return;
        const due=v.elapsed+1e-8>=v.seconds?v.amount:
            v.amount-Math.ceil((v.amount*(1-t)-1e-8)/v.bundle)*v.bundle;
        if(due<=v.paid)return;
        const amount=Math.min(due-v.paid,spendableCash(this.cash,this.fields[0].line,s));
        if(amount){
            // Commit the final payment and building together. Only partial credit is saveable.
            if(amount===this.price(s))return this.construct(s);
            this.wallet.cash-=amount;
            this.deposits.set(s,this.paid(s)+amount);
            v.paid+=amount;
        }
        if(v.paid===v.amount||!amount)this.funding=undefined;
    }
    upgrade(s:FarmStation,key:string) {
        const item=this.options(s).find(o=>o.key===key);
        if(this.station!==entrance(s)||!item||item.level>=item.max||!this.pay(item.cost))return false;
        const f=this.fields[s.area];
        if(s.action==='loader')this.loadLevel++;
        else if(s.action==='worker')f.training[key as PlayerKey]++;
        else f.line[key as keyof typeof lineValues]++;
        return true;
    }

    // Whole-game presets are built on a fresh farm. The fifth field supplies
    // the first rice-cake line. Secondary lines have fewer upgrade tiers.
    applyPreset(stage:0|1|2|3) {
        if(!stage)return;
        const level=(max:number)=>Math.round(max*stage/3);
        this.loader=true;
        this.loadLevel=level(loadingValues.length-1);
        for(const key of Object.keys(playerValues) as PlayerKey[])this.skills[key]=level(playerValues[key].length-1);
        for(const f of this.fields.slice(0,stage===1?5:this.fields.length)){
            f.open=true;
            f.line.mill=true;
            for(const key of Object.keys(lineValues) as (keyof typeof lineValues)[])
                f.line[key]=level(f.line.option(key).max);
            for(const key of Object.keys(workerValues) as PlayerKey[])f.training[key]=level(workerValues[key].length-1);
            f.workers=Array.from({length:stage},(_,i)=>newWorker(f,i));
        }
    }
    jumpTo(area:number) {
        const f=this.fields[area];
        if(!f)return false;
        this.stop();
        this.interruptDwell();
        this.dwell=undefined;
        this.rewards.length=0;
        this.player.x=f.gate.x+155;
        this.player.y=f.gate.y+(area<4?105:-105);
        if(!this.canWalk(this.player.x,this.player.y))Object.assign(this.player,f.gate);
        return true;
    }

    interruptDwell() {
        // Page changes have no farm animation clock. Settle only what already took off.
        this.stopLaunching();
        this.advanceCargo(cargoFlightSeconds);
        this.funding=undefined;
        if(this.dwell && this.dwell.elapsed<this.dwell.seconds)this.dwell=undefined;
    }
    private refreshBag() {
        if((this.packProcessed?this.goods:this.bags)[this.packArea])return;
        this.packProcessed=this.goods.some(Boolean);
        this.packArea=Math.max(0,(this.packProcessed?this.goods:this.bags).findIndex(Boolean));
    }

    private stopLaunching() {
        const visit=this.cargo;
        if(!visit)return;
        visit.parcels.length=launchedEnd(visit);
        if(visit.next===visit.parcels.length)this.cargo=undefined;
    }

    private land(kind:CargoTarget['kind'],area:number) {
        const line=this.fields[area].line;
        if(kind==='shelf'){
            if(!line.output||this.pack>=this.capacity)return false;
            line.output--;
            this.goods[area]++;
            this.packProcessed=true;
            this.packArea=area;
        }else{
            if(kind==='mill'){
                if(!this.bags[area])return false;
                this.bags[area]--;
                line.feed(1);
            }else{
                if(!this.goods[area])return false;
                const last=this.queue[this.queue.length-1];
                if(last?.area===area)last.qty++;
                else this.queue.push({area,qty:1});
                this.pending[area]++;
                this.goods[area]--;
            }
            this.refreshBag();
        }
        return true;
    }

    private advanceCargo(dt:number,beforeLanding?:BeforeLanding) {
        const visit=this.cargo;
        if(!visit)return;
        visit.elapsed+=dt;
        while(visit.next<visit.parcels.length){
            const {area,arrival}=visit.parcels[visit.next];
            if(visit.elapsed+1e-8<arrival)break;
            // Advance both machines and loaders to the instant of this landing.
            beforeLanding?.(Math.max(0,visit.elapsed-arrival));
            this.land(visit.target.kind,area);
            visit.next++;
        }
        if(visit.next===visit.parcels.length)this.cargo=undefined;
    }

    finishFlights(dt:number,beforeLanding?:BeforeLanding) {
        this.stopLaunching();
        this.advanceCargo(dt,beforeLanding);
    }

    private stay(target:FarmStation|CargoTarget|undefined,dt:number):StationVisit|undefined {
        if(target!==this.dwell?.station)this.dwell=undefined;
        if(this.funding&&target!==this.funding.station)this.funding=undefined;
        if(target!==this.finished)this.finished=undefined;
        if(!target||'kind' in target||this.finished===target)return;
        if(this.funding)return this.fund(this.funding.station,dt);
        const cost=this.cost(target);
        if(cost&&!this.options(target).length){
            // Do not buy a building just by running across its pad.
            if(!this.moving&&dt>0)return this.fund(target,dt);
            return;
        }
        const visit=this.dwell ??= {station:target,elapsed:0,seconds:stationSeconds};
        if(visit.elapsed>=visit.seconds)return;
        visit.elapsed+=dt;
        if(visit.elapsed+1e-8>=visit.seconds){
            visit.elapsed=visit.seconds;
            return cost===0?this.construct(target):{station:target,outcome:'panel'};
        }
    }

    private loadRate(active:boolean) {
        return (Number(this.loader)+Number(active&&this.atDock))/loadingValues[this.loadLevel];
    }

    nextLoad(active:boolean) {
        const rate=this.queue.length?this.loadRate(active):0;
        return rate?(1-this.loadProgress)/rate:Infinity;
    }

    private loadCargo(dt:number,active:boolean) {
        if(!this.queue.length)return;
        const rate=this.loadRate(active);
        if(!rate)return;
        this.loadProgress+=dt*rate;
        while(this.queue.length&&this.loadProgress>=1-1e-8){
            const batch=this.queue[0],area=batch.area;
            const amount=Math.min(batch.qty,Math.floor(this.loadProgress+1e-8));
            const cash=amount*this.fields[area].line.unitPrice;
            this.wallet.cash+=cash;
            this.incoming[farmToSupply[area]]+=amount;
            this.shipped[area]+=amount;
            this.pending[area]-=amount;
            this.loadProgress=Math.max(0,this.loadProgress-amount);
            batch.qty-=amount;
            if(!batch.qty)this.queue.shift();
        }
        if(!this.queue.length)this.loadProgress=0;
    }

    private damage(a:Plant) {
        const healing=Math.max(0,this.clock-a.hitAt-harvest.recoveryDelay);
        return Math.max(0,a.damage-healing*harvest.recoveryPerSecond);
    }
    durability(a:Plant) {return 1-this.damage(a)/harvest.durability}

    private hit(f:Field,a:Plant,power:number) {
        if(a.readyAt>this.clock+1e-8)return false;
        a.damage=this.damage(a)+power;
        a.hitAt=this.clock;
        if(a.damage<harvest.durability)return false;
        a.damage=0;
        a.cycle=f.plot.grow;
        a.readyAt=this.clock+a.cycle;
        a.ground+=f.plot.units;
        f.gathered+=f.plot.units;
        return true;
    }

    // A worker visits ripe plants and unclaimed piles in serpentine order.
    // Work is shared through the plant, even when two tools land on the same beat.
    private work(f:Field,w:Worker,index:number) {
        // Each worker owns whole rows. New hires repartition the next visit;
        // a returning worker still delivers the cargo already in their bag.
        const {rows,cols}=f.plot;
        const first=Math.floor(rows*index/f.workers.length)*cols;
        const end=Math.floor(rows*(index+1)/f.workers.length)*cols;
        if(w.cursor<first || w.cursor>=end) {w.cursor=first;w.actionTime=0;}
        const levels=f.training, capacity=workerValues.bag[levels.bag], speed=workerSpeed(levels);
        let left=workerStep;
        while(left>1e-8){
            if(w.returning||w.bag>=capacity){
                w.returning=true;
                left=walk(w,layout.fields[f.plot.area].intake,left,speed,f.plot);
                if(!left)return;
                const wait=w.actionTime||handoffSeconds;
                w.actionTime=Math.max(0,wait-left);
                if(w.actionTime>1e-8)return;
                left-=wait;
                f.line.feed(w.bag);
                w.bag=0;
                w.returning=false;
                w.actionTime=0;
                continue;
            }
            let a=target(f,w.cursor), skipped=0;
            while(!a.ground&&a.readyAt>this.clock+1e-8){
                w.actionTime=0;
                if(++skipped>=end-first)break;
                w.cursor=w.cursor+1<end?w.cursor+1:first;
                a=target(f,w.cursor);
            }
            if(skipped>=end-first){
                if(!w.bag)return;
                w.returning=true;
                continue;
            }
            left=walk(w,a,left,speed,f.plot);
            if(!left)return;
            const reach=harvest.workerReach, pickup=harvest.workerPickup;
            const cut=a.readyAt<=this.clock+1e-8;
            if(cut&&!a.ground){
                const wait=w.actionTime||harvest.workerBeat*100/workerValues.swing[levels.swing];
                w.actionTime=Math.max(0,wait-left);
                if(w.actionTime>1e-8)return;
                w.actionTime=0;
                left-=wait;
            }
            const strike=cut&&!a.ground;
            const power=workerHitPower(levels.swing);
            this.near(f,w,Math.max(reach,pickup),(b,d2,j)=>{
                if(j<first||j>=end)return;
                if(strike&&d2<=reach*reach)this.hit(f,b,power);
                if(b.ground&&d2<=pickup*pickup){
                    const n=Math.min(capacity-w.bag,b.ground);
                    b.ground-=n;
                    w.bag+=n;
                }
            });
            if(w.bag===capacity){ w.returning=true; w.actionTime=0; }
            if(!a.ground&&a.readyAt>this.clock+1e-8){
                w.cursor=w.cursor+1<end?w.cursor+1:first;
                w.actionTime=0;
            }
        }
    }

    // Machines advance up to the worker boundary before newly delivered items are added.
    // Offline replay uses these same boundaries and never supplies player input.
    elapse(dt:number,active=false,rate=1) {
        const next=(Math.floor(this.clock/workerStep+1e-7)+1)*workerStep;
        const step=this.staffed?Math.min(dt,next-this.clock):dt;
        this.clock+=step;
        this.visualClock+=step/rate;
        const beat=this.clock>=next-1e-8;
        for(const f of this.fields){
            if(!f.open||!f.line.mill)continue;
            f.line.advance(step);
            if(beat)for(let j=0;j<f.workers.length;j++)this.work(f,f.workers[j],j);
        }
        this.loadCargo(step,active);
        return step;
    }

    *offline(seconds:number) {
        let steps=0;
        while(seconds>1e-8){
            seconds-=this.elapse(seconds);
            if(++steps%256===0)yield;
        }
    }

    advanceRewards(dt:number) {
        for(const r of this.rewards) {
            const arrival=r.pickupOnly?pickupSeconds:flightSeconds;
            if(r.age<arrival && r.age+dt>=arrival)this.lastCatch=this.visualClock+arrival-r.age;
            r.age+=dt;
        }
        while(this.rewards[0]?.age>=flightSeconds)this.rewards.shift();
    }

    control(dt:number,dx=0,dy=0,beforeLanding?:BeforeLanding) {
        this.advanceRewards(dt);
        let hit=false,harvested=false,target=this.interaction,held=dx||dy?0:dt;
        if(this.cargo&&this.cargo.target!==target)this.stopLaunching();
        for(let left=Math.min(dt,.25);left>1e-8;left-=1/60){
            const t=Math.min(left,1/60);
            this.move(t,dx,dy);
            this.toolTime=Math.max(0,this.toolTime-t);
            this.hitWait=Math.max(0,this.hitWait-t);
            if(this.toolTime)this.swing+=t*15*playerValues.swing[this.skills.swing]/100;
            for(const f of this.fields)if(f.open){
                const result=this.visitPlants(f);
                if(result)hit=true;
                if(result==='harvest')harvested=true;
            }
            if(dx||dy){
                const next=this.interaction;
                if(next!==target&&this.cargo)this.stopLaunching();
                held=next===target?held+t:0;
                target=next;
            }
        }
        const continuing=!!this.cargo;
        if(!continuing&&held>0&&target&&'kind' in target)this.cargo=cargoPlan(target,this);
        this.advanceCargo(continuing?dt:held,beforeLanding);
        const visit=this.stay(target,held);
        return {hit,harvested,completed:visit?.station,outcome:visit?.outcome};
    }
    canWalk(x:number,y:number) {
        return walkable(x,y,this.fields)&&!this.fields.some(f=>!f.open&&insidePlot(f.plot,x,y));
    }
    private move(t: number, dx: number, dy: number) {
        this.moving = false;
        if (!dx && !dy) return;
        const p = this.player, x = p.x, y = p.y;
        const road=onRoad(x,y)&&!this.fields.some(f=>insidePlot(f.plot,x,y));
        const speed = 309 * playerValues.speed[this.skills.speed]/100 * (road?roadMultiplier:1) * t / Math.max(1, Math.hypot(dx, dy / depth));
        if (this.canWalk(x + dx * speed, y)) p.x += dx * speed;
        if (this.canWalk(p.x, y + dy * speed)) p.y += dy * speed;
        const vx = p.x - x, vy = (p.y - y) / depth;
        if (!vx && !vy) return;
        this.moving = true;
        this.steps += Math.hypot(vx, vy);
        this.heading = Math.atan2(vy, vx);
        this.facing = Math.abs(vx) > Math.abs(vy) ? vx > 0 ? 'right' : 'left' : vy > 0 ? 'front' : 'back';
    }


    private near(f:Field,p:Spot,r:number,visit:(a:Plant,d2:number,j:number)=>void) {
        nearPlants(f.plot,p,r,j=>{
            const a=f.plants[j],u=a.x-p.x,v=(a.y-p.y)/depth,d2=u*u+v*v;
            if(d2<=r*r)visit(a,d2,j);
        });
    }
    private visitPlants(f:Field):'hit'|'harvest'|undefined {
        const i=f.plot.area, reach=this.reach, pickup=this.pickupReach;
        const strike=this.hitWait<=1e-8, power=hitPower(this.skills.swing);
        // Never let nearby ground pickups consume space promised to airborne sacks.
        const visit=this.cargo;
        const reserved=visit?.target.kind==='shelf'?visit.parcels.length-visit.next:0;
        let space=Math.max(0,this.capacity-this.pack-reserved), harvested=false, swung=false;
        if(!strike&&!space)return;
        this.near(f,this.player,Math.max(reach,pickup),(a,d2)=>{
            let fresh=false;
            if(strike&&a.readyAt<=this.clock+1e-8&&d2<=reach*reach){
                swung=true;
                fresh=this.hit(f,a,power);
                if(fresh)harvested=true;
            }
            if(!space||!a.ground||d2>pickup*pickup)return;
            const n=Math.min(space,a.ground);
            a.ground-=n;
            this.bags[i]+=n;
            space-=n;
            this.packArea=i;
            this.packProcessed=false;
            this.rewards.push({x:a.x,y:a.y,age:0,area:i,angle:this.bladeAngle,pickupOnly:!fresh,
                pile:fresh?undefined:a.ground+n,amount:n});
        });
        if(swung){
            this.hitWait=harvest.playerBeat*100/playerValues.swing[this.skills.swing];
            this.toolArea=i;
            this.swing=-1.13;
            this.toolTime=this.hitWait;
            return harvested?'harvest':'hit';
        }
    }

    snapshot() {
        const v=this.cargo;
        const transit=v?.parcels.slice(v.next,launchedEnd(v)).map(p=>p.area);
        return {layoutVersion:2,player:{...this.player},clock:this.clock,skills:{...this.skills},hitWait:this.hitWait,
            ...(v&&transit?.length?{transit:{kind:v.target.kind,areas:transit}}:{}),
            bags:this.bags.slice(),goods:this.goods.slice(),incoming:this.incoming.slice(),
            loader:this.loader,loadLevel:this.loadLevel,loadProgress:this.loadProgress,
            ...(this.deposits.size?{deposits:Array.from(this.deposits,([s,paid])=>({area:s.area,action:s.action,paid}))}:{}),
            queue:this.queue.map(b=>({...b})),shipped:this.shipped.slice(),
            packArea:this.packArea,packProcessed:this.packProcessed,
            fields:this.fields.map(f=>({open:f.open,gathered:f.gathered,workers:f.workers.map(w=>({...w})),
                training:{...f.training},line:f.line.snapshot(),
                ground:f.plants.map(a=>a.ground),crops:f.plants.map(a=>Math.max(0,a.readyAt-this.clock)),
                damage:f.plants.map(a=>a.damage),hitAt:f.plants.map(a=>a.hitAt)}))};
    }

    static load(state:Snapshot,wallet:Wallet={coins:startingCoins,cash:startingCash}):Farm {
        const farm=new Farm(wallet);
        const legacy=state.layoutVersion===undefined;
        if(!legacy&&state.layoutVersion!==2)throw Error('农庄地图异常');
        const validPoint=(p:Spot)=>walkable(p.x,p.y,farm.fields);
        const time=(n:number,max:number)=>Number.isFinite(n)&&n>=0&&n<=max;
        const train=(dest:Skills,src:Skills,values:typeof playerValues)=>{
            for(const k of Object.keys(values) as PlayerKey[]){
                if(!count(src[k])||src[k]>=values[k].length)throw Error('农庄等级异常');
                dest[k]=src[k];
            }
        };
        if(!time(state.clock,1e12)||!time(state.hitWait,harvest.playerBeat)||!Array.isArray(state.fields)||
            state.fields.length!==plots.length||typeof state.packProcessed!=='boolean'||
            !count(state.packArea)||!plots[state.packArea])throw Error('农庄存档异常');
        farm.clock=state.clock;
        farm.visualClock=state.clock;
        farm.hitWait=state.hitWait;
        train(farm.skills,state.skills,playerValues);
        for(const k of ['bags','goods','incoming','shipped'] as const){
            const a=state[k];
            if(!Array.isArray(a)||a.length!==plots.length||!a.every(count))throw Error('背包异常');
            farm[k].splice(0,a.length,...a);
        }
        if(farm.pack>farm.capacity)throw Error('背包容量异常');
        if(typeof state.loader!=='boolean'||!count(state.loadLevel)||state.loadLevel>=loadingValues.length||
            !time(state.loadProgress,1)||state.loadProgress>=1||!Array.isArray(state.queue)||
            (!state.queue.length&&state.loadProgress))throw Error('发货存档异常');
        farm.loader=state.loader;
        farm.loadLevel=state.loadLevel;
        farm.loadProgress=state.loadProgress;
        for(const {area,qty} of state.queue){
            if(!count(area)||area>=plots.length||!count(qty)||!qty||!count(farm.pending[area]+qty))
                throw Error('待发货物异常');
            farm.queue.push({area,qty});
            farm.pending[area]+=qty;
        }
        farm.packArea=state.packArea;
        farm.packProcessed=state.packProcessed;
        farm.refreshBag();
        for(const [i,f] of farm.fields.entries()){
            const d=state.fields[i];
            if(typeof d.open!=='boolean'||(i&&(d.open||d.line.mill)&&!farm.fields[i-1].open)||
                !count(d.gathered)||!Array.isArray(d.workers)||d.workers.length>construction.worker.length)
                throw Error('田地存档异常');
            f.open=d.open;
            f.gathered=d.gathered;
            f.line=FarmLine.load(d.line,i);
            train(f.training,d.training,workerValues);
            if((!f.open&&(farm.bags[i]||f.gathered||f.line.input||f.line.output||f.line.priceLevel||f.line.millLevel||f.line.researched))||
                ((!f.open||!f.line.mill)&&(d.workers.length||
                farm.goods[i]||farm.pending[i]||farm.shipped[i]||(!i&&(farm.loader||farm.loadLevel))))||
                farm.incoming[farmToSupply[i]]>farm.shipped[i]||
                (!d.workers.length&&Object.values(f.training).some(Boolean)))throw Error('农庄设施异常');
            f.workers=d.workers.map(w=>{
                const point=legacy?compactPosition(w,i):w;
                if(!validPoint(point)||typeof w.right!=='boolean'||typeof w.returning!=='boolean'||
                    !count(w.bag)||w.bag>workerValues.bag[f.training.bag]||(!w.bag&&w.returning)||
                    !count(w.cursor)||w.cursor>=f.plants.length||!time(w.actionTime,harvest.workerBeat))
                    throw Error('工人存档异常');
                return {...w,x:point.x,y:point.y};
            });
            const arrays=[d.ground,d.crops,d.damage,d.hitAt];
            if(arrays.some(a=>!Array.isArray(a)||a.length!==f.plants.length))throw Error('作物数量异常');
            f.plants.forEach((a,j)=>{
                if(!count(d.ground[j])||!time(d.crops[j],a.cycle+1e-6)||!time(d.hitAt[j],farm.clock)||
                    !time(d.damage[j],harvest.durability)||d.damage[j]>=harvest.durability||
                    (d.crops[j]&&d.damage[j]))throw Error('作物状态异常');
                const remaining=d.crops[j];
                a.readyAt=remaining?farm.clock+remaining:0;
                a.ground=d.ground[j];
                a.damage=d.damage[j];
                a.hitAt=d.hitAt[j];
            });
        }
        if(state.deposits!==undefined){
            if(!Array.isArray(state.deposits))throw Error('解锁进度异常');
            for(const {area,action,paid} of state.deposits){
                const s=action==='worker'?workerStations[area]:
                    action==='loader'&&area===0?loaderStation:
                    farm.fields[area]?.stations.find(a=>a.action===action);
                if(!count(area)||!s||!count(paid)||!paid||paid>=(farm.cost(s)??0)||farm.deposits.has(s))
                    throw Error('解锁进度异常');
                farm.deposits.set(s,paid);
            }
        }
        // Only launched items are committed. Settle them once before offline production.
        if(state.transit!==undefined){
            const {kind,areas}=state.transit;
            if(!['mill','shelf','dispatch'].includes(kind)||!Array.isArray(areas)||
                !areas.length||areas.length>Math.ceil(cargoFlightSeconds*30))throw Error('搬运存档异常');
            for(const [i,area] of areas.entries()){
                if(!count(area)||!farm.fields[area]?.open||!farm.fields[area].line.mill||
                    (kind==='dispatch'?i>0&&area<areas[i-1]:area!==areas[0])||!farm.land(kind,area))
                    throw Error('搬运存档异常');
            }
        }
        let player=legacy?compactPosition(state.player):state.player;
        if(Number.isFinite(player.x)&&Number.isFinite(player.y)&&insideInstitute(player.x,player.y))
            player=layout.institute;
        if(legacy&&!farm.canWalk(player.x,player.y)){
            // A closed plot can now cover the former corn or rice path.
            // Avoid spawning on a construction pad and spending the player's cash.
            const field=farm.fields.find(f=>!f.open&&insidePlot(f.plot,player.x,player.y));
            const exit=field&&{x:field.plot.left-24,y:player.y};
            player=exit&&farm.canWalk(exit.x,exit.y)?exit:layout.spawn;
        }
        if(!validPoint(player)||!farm.canWalk(player.x,player.y))
            throw Error('玩家位置异常');
        farm.player.x=player.x;
        farm.player.y=player.y;
        return farm;
    }
}
