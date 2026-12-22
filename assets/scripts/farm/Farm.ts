import { crops } from '../Config';
import { terrain } from './FarmData';
import { atOutput, clamp, depth, distance, layout, nearMachine, onRoad, plantPosition, walkable } from './FarmMap';
import type { Machine, Spot } from './FarmMap';
import { construction, harvest, hitPower, newSkills, option, playerValues, startingCoins, trainingOptions,
    workerSpeed, workerValues } from './FarmGrowth';
import type { PlayerKey, Skills, Option } from './FarmGrowth';
import { FarmLine, linePrices, lineValues, recipe } from './FarmLine';
import { migrateLegacy } from './FarmLegacy';
import type { Legacy } from './FarmLegacy';

export { clamp, depth, distance, walkable } from './FarmMap';
export type { Spot } from './FarmMap';

export const gateRadius=80, ringDepth=.77, flightSeconds=.58;
export const playerCapacity=playerValues.bag[0];
const stationSeconds=1.5, workerStep=.25;
export const harvestKinds = ['corn','milk','cane','berry','nut','wheat','cocoa'] as const;
export type HarvestKind = typeof harvestKinds[number];
type Action = typeof layout.fields[number]['stations'][number]['action'] | 'player';
export type FarmStation = Spot & { area:number; action:Action; radius:number };
export const playerStation:FarmStation={...layout.playerStation,area:0,action:'player',radius:56};
export type Wallet={coins:number; cash:number};
type Snapshot=ReturnType<Farm['snapshot']>;
type Dwell={station:FarmStation;elapsed:number;seconds:number};
type Delivery={machine:Machine;elapsed:number;seconds:number;amount:number;sent:number};

export function unloadSeconds(amount:number) {
    return amount<=10 ? .6 : amount<=30 ? .6+(amount-10)/50 :
        amount<=60?1+(amount-30)/60:Math.min(2,1.5+(amount-60)/80);
}

export const plots=terrain.fields.map(({area,plot,name})=>({
    ...plot,...layout.fields[area].plot,area,grow:harvest.regrow,units:1,name,crop:crops[area],kind:harvestKinds[area],
}));
export type Worker=Spot & {bag:number;cursor:number;right:boolean;returning:boolean;actionTime:number};
export type Plant=Spot & {readyAt:number;cycle:number;ground:number;damage:number;hitAt:number};
export type Field={
    plot:typeof plots[number]; gate:Spot; stations:FarmStation[]; plants:Plant[];
    open:boolean; canUnlock:()=>boolean; gathered:number; workers:Worker[]; training:Skills; line:FarmLine;
};
export type Reward=Spot & {area:number;age:number;angle:number;pickupOnly?:boolean};

function createField(plot:Field['plot'],area:number,canUnlock:()=>boolean):Field {
    const scene=layout.fields[area];
    const plants=Array.from({length:plot.rows*plot.cols},(_,j)=>{
        return {...plantPosition(area,j),
            readyAt:0,cycle:plot.grow,ground:0,damage:0,hitAt:0};
    });
    return {plot,gate:scene.gate,stations:scene.stations.map(s=>({...s,area})),plants,
        open:area===0,canUnlock,gathered:0,workers:[],training:newSkills(),line:new FarmLine()};
}

export function stationVisible(f:Field,action:Action) {
    if(action==='unlock')return !f.open && f.canUnlock();
    if(!f.open)return false;
    switch(action) {
        case 'mill': case 'player': return true;
        case 'worker': case 'packer': return f.line.mill;
        case 'belt': return f.line.packer;
    }
}

export function insidePlot(plot:Field['plot'],x:number,y:number) {
    return x>=plot.left && x<=plot.left+plot.width && y>=plot.top && y<=plot.top+plot.height;
}

// Within a fixed worker step, keep the remaining time after each arrival.
function walk(w:Worker,dest:Spot,seconds:number,speed:number) {
    const d=distance(w,dest);
    if(!d)return seconds;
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
    const cursor=Math.floor(f.plot.rows*[0,.5,.25][index])*f.plot.cols;
    return {...f.gate,bag:0,cursor,right:true,returning:false,actionTime:0};
}
const counts=()=>crops.map(()=>0);
const count=(x:number)=>Number.isSafeInteger(x)&&x>=0;

export class Farm {
    readonly fields:Field[]=plots.map((p,i)=>createField(p,i,()=>i>0&&this.fields[i-1].open));
    readonly player={...layout.spawn};
    readonly skills=newSkills();
    readonly rewards:Reward[]=[];
    readonly bags=counts();
    readonly goods=counts();
    readonly incoming=counts();
    lastBox?:{area:number;at:number;count:number};
    packProcessed=false;
    private hitWait=0;
    constructor(private readonly wallet:Wallet={coins:startingCoins,cash:0}) {}
    get coins() { return this.wallet.coins; }
    set coins(value: number) { this.wallet.coins = value; }
    get cash() { return this.wallet.cash; }
    clock = 0;
    // Production can be accelerated. Player feedback stays in real seconds.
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
    dwell?: Dwell;
    private delivery?: Delivery;
    get pack(){return this.bags.reduce((a,b,i)=>a+b+this.goods[i],0)}
    get capacity() {return playerValues.bag[this.skills.bag]}
    private toolArea=0;
    get toolKind() { return harvestKinds[this.toolArea]; }
    get reach() { return playerValues.reach[this.skills.reach]; }
    get pickupReach() { return harvest.pickup; }
    get bladeAngle() { return this.heading + 1.31 * Math.sin(this.swing); }
    get station() {
        const {x,y}=this.player;
        if(Math.hypot(x-playerStation.x,(y-playerStation.y)/ringDepth)<=playerStation.radius)return playerStation;
        for(const field of this.fields)for(const s of field.stations) {
            const dx=x-s.x,dy=(y-s.y)/ringDepth;
            if(dx*dx+dy*dy<=s.radius*s.radius && stationVisible(field,s.action))return s;
        }
    }
    private get interaction() {
        // The belt upgrade ring can just overlap the reach of the machine.
        const station=this.station;
        if(station)return station;
        for(const f of this.fields) {
            if(!f.open||!f.line.mill)continue;
            const {mill,packer}=layout.fields[f.plot.area];
            if(nearMachine(this.player,mill))return mill;
            if(f.line.packer&&nearMachine(this.player,packer))return packer;
        }
    }
    get bagTop() {
        const dx=Math.cos(this.heading),dy=Math.sin(this.heading);
        const side=this.facing==='left'||this.facing==='right';
        const left=Math.abs(dx)>.38 && Math.abs(dy)>.22 ? dx<0 : this.facing==='left';
        const bounce=this.moving?Math.abs(Math.sin(this.steps*Math.PI/36))*3.5:Math.sin(this.visualClock*3)*.8;
        const layers=Math.ceil(this.pack/5);
        return {x:this.player.x+(left?1:-1)*(side?37:34),y:this.player.y-16-bounce,layers:Math.min(6,layers)};
    }
    get staffed() {return this.fields.some(f=>f.workers.length>0)}
    say(s:string) {this.message=s;this.messageUntil=this.visualClock+2.5}
    stop() {this.moving=false;this.toolTime=0}


    price({area,action}:FarmStation) {
        const f=this.fields[area];
        if(!f||!stationVisible(f,action))return;
        switch(action) {
            case 'unlock':return construction.unlock[area];
            case 'worker':return construction.worker[f.workers.length];
            case 'mill':case 'packer':case 'belt':
                return f.line[action]?undefined:construction[action];
        }
    }

    options({area,action}:FarmStation):Option[] {
        const f=this.fields[area];
        if(!f||!stationVisible(f,action))return [];
        const machine=(key:keyof typeof lineValues,label:string,unit:string)=>
            option(key,label,f.line[key],lineValues[key],linePrices[key],unit);
        switch(action) {
            case 'player': return trainingOptions(this.skills);
            case 'worker': return f.workers.length?trainingOptions(f.training,true):[];
            case 'mill': return f.line.mill?[machine('millLevel','加工耗时','秒/份'),machine('priceLevel','产品单价','钞票/份')]:[];
            case 'packer': return f.line.packer?[machine('packLevel','装箱耗时','秒/箱')]:[];
            case 'belt': return f.line.belt?[machine('beltLevel','运输量','份/秒')]:[];
            default: return [];
        }
    }
    private pay(cost?:number) {
        if(!cost||this.coins<cost)return false;
        this.coins-=cost;
        return true;
    }
    purchase(s:FarmStation) {
        if(this.station!==s||!this.pay(this.price(s)))return false;
        const f=this.fields[s.area];
        switch(s.action) {
            case 'unlock': f.open=true; break;
            case 'worker': f.workers.push(newWorker(f,f.workers.length)); break;
            case 'mill':case 'packer':case 'belt': f.line[s.action]=true; break;
        }
        return true;
    }
    upgrade(s:FarmStation,key:string) {
        const item=this.options(s).find(o=>o.key===key);
        if(this.station!==s||!item||item.level>=item.max||!this.pay(item.cost))return false;
        const f=this.fields[s.area];
        if(s.action==='player')this.skills[key as PlayerKey]++;
        else if(s.action==='worker')f.training[key as PlayerKey]++;
        else f.line[key as keyof typeof lineValues]++;
        return true;
    }

    // Whole-game debug presets are built on a fresh farm.
    applyPreset(stage:0|1|2|3) {
        if(!stage)return;
        const level=(values:number[])=>Math.round((values.length-1)*stage/3);
        for(const k of Object.keys(playerValues) as PlayerKey[])this.skills[k]=level(playerValues[k]);
        for(const f of this.fields.slice(0,stage===1?4:this.fields.length)){
            f.open=true;
            f.line.mill=f.line.packer=f.line.belt=true;
            for(const k of Object.keys(lineValues) as (keyof typeof lineValues)[])f.line[k]=level(lineValues[k]);
            for(const k of Object.keys(workerValues) as PlayerKey[])f.training[k]=level(workerValues[k]);
            f.workers=Array.from({length:stage},(_,i)=>newWorker(f,i));
        }
    }
    jumpTo(area:number) {
        const f=this.fields[area];
        if(!f)return false;
        this.stop();
        this.dwell=undefined;
        this.delivery=undefined;
        this.rewards.length=0;
        this.player.x=f.gate.x;
        this.player.y=f.gate.y+110;
        return true;
    }

    interruptDwell() {
        this.delivery=undefined;
        if(this.dwell && this.dwell.elapsed<this.dwell.seconds)this.dwell=undefined;
    }
    private refreshBag() {
        if((this.packProcessed?this.goods:this.bags)[this.packArea])return;
        this.packProcessed=this.goods.some(Boolean);
        this.packArea=Math.max(0,(this.packProcessed?this.goods:this.bags).findIndex(Boolean));
    }

    private transfer(machine:Machine,dt:number) {
        const {area,kind}=machine, line=this.fields[area].line;
        const cargo=kind==='mill'?this.bags:this.goods;
        if(cargo[area]){
            const amount=cargo[area];
            const visit=this.delivery ??= {machine,elapsed:0,seconds:unloadSeconds(amount),amount,sent:0};
            visit.elapsed+=dt;
            const done=visit.elapsed+1e-8>=visit.seconds;
            const sent=done?visit.amount:Math.floor(visit.amount*visit.elapsed/visit.seconds);
            const n=sent-visit.sent;
            if(n>0){
                cargo[area]-=n;
                visit.sent=sent;
                if(kind==='mill')line.input+=n;
                else line.packing+=n;
                this.refreshBag();
            }
            if(!done)return;
            this.delivery=undefined;
        }
        // Free bag space first, then take only products still on the shelf.
        if(kind!=='mill'||!line.packer||!line.output||!atOutput(this.player,machine))return;
        const n=Math.min(line.output,this.capacity-this.pack);
        if(!n)return;
        line.output-=n;
        this.goods[area]+=n;
        this.packProcessed=true;
        this.packArea=area;
        this.lastPickup=this.visualClock;
    }

    private stay(target:FarmStation|Machine|undefined,dt:number) {
        if(target!==this.dwell?.station)this.dwell=undefined;
        if(target!==this.delivery?.machine)this.delivery=undefined;
        if(!target)return;
        if('kind' in target){
            this.transfer(target,dt);
            return;
        }
        const visit=this.dwell ??= {station:target,elapsed:0,seconds:stationSeconds};
        if(visit.elapsed>=visit.seconds)return;
        visit.elapsed+=dt;
        if(visit.elapsed+1e-8>=visit.seconds){
            visit.elapsed=visit.seconds;
            return target;
        }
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
    private work(f:Field,w:Worker) {
        const levels=f.training, capacity=workerValues.bag[levels.bag], speed=workerSpeed(levels);
        let left=workerStep;
        while(left>1e-8){
            if(w.returning||w.bag>=capacity){
                w.returning=true;
                left=walk(w,layout.fields[f.plot.area].intake,left,speed);
                if(!left)return;
                const wait=w.actionTime||.35;
                w.actionTime=Math.max(0,wait-left);
                if(w.actionTime>1e-8)return;
                left-=wait;
                f.line.input+=w.bag;
                w.bag=0;
                w.returning=false;
                w.actionTime=0;
                continue;
            }
            let a=target(f,w.cursor), skipped=0;
            while(!a.ground&&a.readyAt>this.clock+1e-8){
                w.actionTime=0;
                if(++skipped>=f.plants.length)break;
                w.cursor=(w.cursor+1)%f.plants.length;
                a=target(f,w.cursor);
            }
            if(skipped>=f.plants.length){
                if(!w.bag)return;
                w.returning=true;
                continue;
            }
            left=walk(w,a,left,speed);
            if(!left)return;
            const reach=workerValues.reach[levels.reach], pickup=harvest.workerPickup;
            const cut=a.readyAt<=this.clock+1e-8;
            if(cut&&!a.ground){
                const wait=w.actionTime||harvest.workerBeat*100/workerValues.swing[levels.swing];
                w.actionTime=Math.max(0,wait-left);
                if(w.actionTime>1e-8)return;
                w.actionTime=0;
                left-=wait;
            }
            const strike=cut&&!a.ground;
            const power=hitPower(levels.swing);
            this.near(f,w,Math.max(reach,pickup),(b,d2)=>{
                if(strike&&d2<=reach*reach)this.hit(f,b,power);
                if(b.ground&&d2<=pickup*pickup){
                    const n=Math.min(capacity-w.bag,b.ground);
                    b.ground-=n;
                    w.bag+=n;
                }
            });
            if(w.bag===capacity){ w.returning=true; w.actionTime=0; }
            if(!a.ground&&a.readyAt>this.clock+1e-8){
                w.cursor=(w.cursor+1)%f.plants.length;
                w.actionTime=0;
            }
        }
    }

    // Machines advance up to the worker boundary before newly delivered items are added.
    // Offline replay uses these same boundaries and never supplies player input.
    elapse(dt:number,active=false,rate=1) {
        const next=(Math.floor(this.clock/workerStep+1e-7)+1)*workerStep;
        let step=this.staffed?Math.min(dt,next-this.clock):dt;
        for(const f of this.fields)step=Math.min(step,f.line.dispatchBoundary);
        // Fractional packing periods can leave a few nanoseconds before the
        // worker beat. Land on the beat exactly whenever it is counted.
        if(Math.abs(next-this.clock-step)<1e-8)step=next-this.clock;
        this.clock+=step;
        this.visualClock+=step/rate;
        const beat=this.clock>=next-1e-8;
        for(const f of this.fields){
            if(!f.open||!f.line.mill)continue;
            const area=f.plot.area, boxes=f.line.advance(step);
            if(boxes){
                const units=boxes*recipe.box;
                this.incoming[area]+=units;
                this.wallet.cash+=units*f.line.unitPrice;
                if(active)this.lastBox={area,at:this.visualClock,count:boxes};
            }
            if(beat)for(const w of f.workers)this.work(f,w);
        }
        return step;
    }

    *offline(seconds:number) {
        let steps=0;
        while(seconds>1e-8){
            seconds-=this.elapse(seconds);
            if(++steps%256===0)yield;
        }
    }

    control(dt:number,dx=0,dy=0) {
        for(const r of this.rewards)r.age+=dt;
        while(this.rewards[0]?.age>=flightSeconds)this.rewards.shift();
        let harvested=false,target=this.interaction,held=dx||dy?0:dt;
        for(let left=Math.min(dt,.25);left>1e-8;left-=1/60){
            const t=Math.min(left,1/60);
            this.move(t,dx,dy);
            this.toolTime=Math.max(0,this.toolTime-t);
            this.hitWait=Math.max(0,this.hitWait-t);
            if(this.toolTime)this.swing+=t*15*playerValues.swing[this.skills.swing]/100;
            for(const f of this.fields)if(f.open&&this.visitPlants(f))harvested=true;
            if(dx||dy){
                const next=this.interaction;
                held=next===target?held+t:0;
                target=next;
            }
        }
        return {harvested,completed:this.stay(target,held)};
    }
    canWalk(x:number,y:number) {
        return walkable(x,y,this.fields)&&!this.fields.some(f=>!f.open&&insidePlot(f.plot,x,y));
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


    private near(f:Field,p:Spot,r:number,visit:(a:Plant,d2:number)=>void) {
        const {top,left,width,height,vertical,cols,rows,dx,dy,oddRowShiftX}=f.plot;
        if(p.x<left-r||p.x>left+width+r||p.y<top-r||p.y>top+height+r)return;
        // Bound candidates along the rotated row/column axes. Distance and
        // hit circles still use world-space depth, just like character motion.
        const across=vertical?left+width-p.x:top+height-p.y;
        const along=vertical?p.y-top:left+width-p.x;
        const acrossRadius=vertical?r:r*depth, alongRadius=vertical?r*depth:r;
        const first=Math.max(0,Math.ceil((across-acrossRadius)/dy-.5));
        const end=Math.min(rows-1,Math.floor((across+acrossRadius)/dy-.5));
        const min=Math.max(0,Math.ceil((along-alongRadius-oddRowShiftX)/dx-.5));
        const max=Math.min(cols-1,Math.floor((along+alongRadius)/dx-.5));
        for(let row=first;row<=end;row++)for(let col=min;col<=max;col++){
            const a=f.plants[row*cols+col];
            const x=a.x-p.x,y=(a.y-p.y)/depth,d2=x*x+y*y;
            if(d2<=r*r)visit(a,d2);
        }
    }
    private visitPlants(f:Field) {
        const i=f.plot.area, reach=this.reach, pickup=this.pickupReach;
        const strike=this.hitWait<=1e-8, power=hitPower(this.skills.swing);
        let space=f.line.mill?this.capacity-this.pack:0, harvested=false, swung=false;
        if(!strike&&!space)return false;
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
            this.lastPickup=this.visualClock;
            this.rewards.push({x:a.x,y:a.y,age:0,area:i,angle:this.bladeAngle,pickupOnly:!fresh});
        });
        if(swung){
            this.hitWait=harvest.playerBeat*100/playerValues.swing[this.skills.swing];
            this.toolArea=i;
            this.swing=-1.13;
            this.toolTime=this.hitWait;
        }
        return harvested;
    }

    snapshot() {
        return {v:12 as const,player:{...this.player},clock:this.clock,skills:{...this.skills},hitWait:this.hitWait,
            bags:this.bags.slice(),goods:this.goods.slice(),incoming:this.incoming.slice(),
            packArea:this.packArea,packProcessed:this.packProcessed,
            fields:this.fields.map(f=>({open:f.open,gathered:f.gathered,workers:f.workers.map(w=>({...w})),
                training:{...f.training},line:f.line.snapshot(),
                ground:f.plants.map(a=>a.ground),crops:f.plants.map(a=>Math.max(0,a.readyAt-this.clock)),
                damage:f.plants.map(a=>a.damage),hitAt:f.plants.map(a=>a.hitAt)}))};
    }

    static load(saved:Snapshot|Legacy,wallet:Wallet={coins:startingCoins,cash:0}):Farm {
        const farm=new Farm(wallet);
        // Commit refunds and unsettled cargo only after validating the entire farm.
        const balance={...wallet};
        const state=saved.v===12?saved:migrateLegacy(farm,saved,balance,newWorker);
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
        farm.visualClock=farm.clock=state.clock;
        farm.hitWait=state.hitWait;
        train(farm.skills,state.skills,playerValues);
        for(const k of ['bags','goods','incoming'] as const){
            const a=state[k];
            if(!Array.isArray(a)||a.length!==plots.length||!a.every(count))throw Error('背包异常');
            farm[k].splice(0,a.length,...a);
        }
        if(farm.pack>farm.capacity)throw Error('背包容量异常');
        farm.packArea=state.packArea;
        farm.packProcessed=state.packProcessed;
        farm.refreshBag();
        for(const [i,f] of farm.fields.entries()){
            const d=state.fields[i];
            if(typeof d.open!=='boolean'||(!i&&!d.open)||(i&&d.open&&!farm.fields[i-1].open)||
                !count(d.gathered)||!Array.isArray(d.workers)||d.workers.length>construction.worker.length)
                throw Error('田地存档异常');
            f.open=d.open;
            f.gathered=d.gathered;
            f.line=FarmLine.load(d.line);
            train(f.training,d.training,workerValues);
            if((!f.open&&f.line.mill)||(!f.line.mill&&(d.workers.length||farm.bags[i]))||
                (!f.line.packer&&(farm.goods[i]||farm.incoming[i]))||
                (!d.workers.length&&Object.values(f.training).some(Boolean)))throw Error('农庄设施异常');
            f.workers=d.workers.map(w=>{
                if(typeof w.right!=='boolean'||typeof w.returning!=='boolean'||
                    !count(w.bag)||w.bag>workerValues.bag[f.training.bag]||(!w.bag&&w.returning)||
                    !count(w.cursor)||w.cursor>=f.plants.length||!time(w.actionTime,harvest.workerBeat))
                    throw Error('工人存档异常');
                return {...w};
            });
            const arrays=[d.ground,d.crops,d.damage,d.hitAt];
            if(arrays.some(a=>!Array.isArray(a)||a.length!==f.plants.length))throw Error('作物数量异常');
            f.plants.forEach((a,j)=>{
                if(!count(d.ground[j])||!time(d.crops[j],a.cycle+1e-6)||!time(d.hitAt[j],farm.clock)||
                    !time(d.damage[j],harvest.durability)||d.damage[j]>=harvest.durability||
                    (d.crops[j]&&d.damage[j]))throw Error('作物状态异常');
                a.readyAt=d.crops[j]?farm.clock+d.crops[j]:0;
                a.ground=d.ground[j];
                a.damage=d.damage[j];
                a.hitAt=d.hitAt[j];
            });
        }
        if(farm.fields.some(f=>f.workers.some(w=>!farm.canWalk(w.x,w.y))))
            throw Error('工人位置异常');
        if(!farm.canWalk(state.player.x,state.player.y))
            throw Error('玩家位置异常');
        farm.player.x=state.player.x;
        farm.player.y=state.player.y;
        Object.assign(wallet,balance);
        return farm;
    }
}
