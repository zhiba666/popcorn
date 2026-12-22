import type { Farm, Field, Spot, Wallet, Worker } from './Farm';
import type { Skills } from './FarmGrowth';
import { legacyTerrain } from './FarmData';

// Formal game v9 used a v10 farm: a centred, expandable grid, two worker
// roles and individual shipments that had left the backpack but not landed.
export type Legacy = {
    v:10; player:Spot; clock:number; bags:number[]; incoming:number[];
    skills:Skills & {pickup:number}; packArea?:number;
    shipments:(Spot & {area:number;crop:number;amount:number;arrival:number;side:number})[];
    fields:{
        open:boolean; level:number; gathered:number; soil:number; variety:number; expansion:number; quality:number;
        ground:number[]; crops:number[]; cycles:number[]; training:number[];
        workers:(Spot & {job:0|1;bag:number;speedLevel:number;skillLevel:number;cursor:number;right:boolean;
            returning?:boolean;approaching?:boolean;actionTime:number})[];
    }[];
};
const growthSeconds=[32,29,26,24,22,20];
const widths:Record<number,number[]> = {
    24:[12,16,20,24], 19:[9,13,15,19], 17:[9,11,15,17], 8:[4,5,6,8],
};
function count(n:number,max=Number.MAX_SAFE_INTEGER) {
    if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('旧农庄存档异常');
    return n;
}
function refund(level:number,prices:number[]) {
    return prices.slice(0,count(level,prices.length)).reduce((a,b)=>a+b,0);
}

// Check old positions against the old terrain before discarding them. The
// new machines and locked fields use a different coordinate system.
function validPoint({x,y}:Spot) {
    if(!Number.isFinite(x)||!Number.isFinite(y))return false;
    function contains(points:number[][]) {
        let inside=false;
        for(let i=0,j=points.length-1;i<points.length;j=i++){
            const a=points[i],b=points[j];
            if((a[1]>y)!==(b[1]>y)&&x<a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))inside=!inside;
        }
        return inside;
    }
    if(!contains(legacyTerrain.outline))return false;
    for(const [left,top,w,h] of legacyTerrain.footprints){
        if(x>=left&&x<=left+w&&y>=top&&y<=top+h)return false;
    }
    return !legacyTerrain.water.some(contains)||contains(legacyTerrain.deck);
}

// Migrate into a new record first. The current validator checks the result.
export function migrateLegacy(farm:Farm,old:Legacy,wallet:Wallet,worker:(f:Field,i:number)=>Worker) {
    if(old.v!==10||!validPoint(old.player)||
        [old.fields,old.bags,old.incoming].some(a=>!Array.isArray(a)||a.length!==farm.fields.length)||
        !Array.isArray(old.shipments))throw Error('旧农庄版本异常');
    const saved=farm.snapshot();
    saved.clock=old.clock;
    saved.bags=old.bags.slice();
    saved.incoming=old.incoming.map(n=>count(n));
    saved.packArea=old.packArea!==undefined&&saved.bags[old.packArea]?old.packArea:0;
    let coins=wallet.coins, cash=wallet.cash;
    const {speed,bag,swing,reach,pickup}=old.skills;
    saved.skills={speed,bag,swing,reach};
    coins+=refund(pickup,[60,100,165,250,380]);
    // Released loads were already subtracted from backpacks, but not yet paid.
    let arrival=old.clock;
    for(const s of old.shipments){
        if(s.crop!==s.area||!count(s.amount)||!Number.isFinite(s.x)||!Number.isFinite(s.y)||
            (s.side!==1&&s.side!==-1)||!Number.isFinite(s.arrival)||s.arrival<arrival||
            s.arrival>old.clock+.28+1e-6)throw Error('旧农庄在途记录异常');
        arrival=s.arrival;
        saved.incoming[count(s.area,saved.fields.length-1)]+=s.amount;
    }
    saved.fields.forEach((d,i)=>{
        const src=old.fields[i], f=farm.fields[i], {cols,rows}=f.plot;
        const width=widths[cols][count(src.expansion,3)];
        if(src.open!==true||[src.ground,src.crops,src.cycles].some(a=>!Array.isArray(a)||a.length!==width*rows)||
            !Array.isArray(src.training)||src.training.length!==2||
            !Array.isArray(src.workers)||src.workers.length>count(src.level,4))throw Error('旧田地异常');
        const offset=Math.ceil((cols-width)/2);
        src.ground.forEach((n,j)=>{
            const cycle=src.cycles[j],remaining=src.crops[j];
            if(!growthSeconds.includes(cycle)||cycle<growthSeconds[src.soil]||
                !Number.isFinite(remaining)||remaining<0||remaining>cycle+.0001)throw Error('旧作物周期异常');
            const dest=Math.floor(j/width)*cols+offset+j%width;
            d.ground[dest]=n;
            d.crops[dest]=Math.min(cycle,remaining);
        });
        d.open=src.open;
        d.gathered=src.gathered;
        coins+=refund(src.level,[48,182,490,735])+refund(src.expansion,[80,180,360])+
            refund(src.soil,[30,65,120,200,320])+refund(src.variety,[90,220,480]);
        // Preserve existing sales access. The first carrier becomes the belt;
        // a second carrier joins the harvesting team (at most three workers).
        d.line.mill=d.line.packer=src.open;
        d.line.priceLevel=count(src.quality,3);
        cash+=count(saved.incoming[i])*(1+src.quality);
        let carriers=0,harvesters=0;
        for(const w of src.workers){
            count(w.job,1);
            count(w.cursor,width*rows-1);
            if(!validPoint(w)||typeof w.right!=='boolean'||(w.returning&&!w.bag)||
                (w.returning!==undefined&&typeof w.returning!=='boolean')||
                (w.approaching!==undefined&&typeof w.approaching!=='boolean')||
                !Number.isFinite(w.actionTime)||w.actionTime<0||w.actionTime>(w.job===0?.22:w.returning?.35:.15))
                throw Error('旧工人存档异常');
            const speed=count(w.speedLevel,5),skill=count(w.skillLevel,5);
            if(w.job===1){
                d.line.input+=count(w.bag,[32,48,64,80,96,128][skill]);
                if(carriers>=2)throw Error('旧搬运工人数异常');
                d.line.beltLevel=Math.max(d.line.beltLevel,speed,skill);
                if(++carriers===1){d.line.belt=true;continue}
            }else if(w.bag!==0||++harvesters>2)throw Error('旧收割工异常');
            d.training.speed=Math.max(d.training.speed,speed);
            if(w.job===0)d.training.swing=Math.max(d.training.swing,skill);
            else d.training.bag=skill;
            d.workers.push(worker(f,d.workers.length));
        }
        if((src.training[0]&&!harvesters)||(src.training[1]&&!carriers))throw Error('旧工人培训异常');
        d.training.reach=count(src.training[0],3);
        coins+=refund(src.training[1],[90,210,420]);
    });
    wallet.coins=count(coins);
    wallet.cash=count(cash);
    return saved;
}
