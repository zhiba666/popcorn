// Growth tables are shared by simulation, upgrade quotes and save validation.
export const startingCoins = 0;
export const progression = (base: number, ratio: number, levels: number) =>
    Array.from({ length: levels }, (_, i) => Math.round(base * ratio ** i));
export const construction = {
    unlock:[0, ...progression(40, 5, 7)],
    mill:20, packer:20, belt:20, worker:progression(60, 2.5, 3),
};
export const startingCash = construction.mill + construction.packer;

// The first working corn line is the only way to earn cash in a new game.
// A purchase may use its own reservation but not the other machine's.
export function spendableCash(cash: number, firstLine: { mill: boolean; packer: boolean },
                              buying?: { area: number; action: string }) {
    const action = buying?.area === 0 ? buying.action : undefined;
    const mill = firstLine.mill || action === 'mill' ? 0 : construction.mill;
    const packer = firstLine.packer || action === 'packer' ? 0 : construction.packer;
    return Math.max(0, cash - mill - packer);
}
export const harvest = {
    durability:100, recoveryDelay:3, recoveryPerSecond:18,
    // A short cycle for sparse pasture and orchard plots offsets their smaller
    // harvests. Dense secondary crops recover more slowly than the two staples.
    regrow:{corn:32, milk:19, cane:84, berry:45, rice:32, nut:15, wheat:80, cocoa:13},
    pickup:160, workerPickup:105, playerBeat:.36, workerBeat:.42,
};
const percentages = [100,110,120,130,140,150];
export const playerValues = {
    speed: percentages,
    bag: [128,192,256,320,384,512,576,640,768,896,1024],
    swing: percentages,
    reach: [140,152,164,176,188,200],
};
export type PlayerKey = keyof typeof playerValues;
export type Skills = Record<PlayerKey, number>;
export function newSkills():Skills {return {speed:0,bag:0,swing:0,reach:0}}
export const workerValues = {
    speed:percentages,
    bag:[32,48,64,80,96,128],
    swing:percentages,
    reach:[24,56,82,110,140,168],
};
const playerPrices = progression(40, 2, 5), staffPrices = progression(40, 2, 5);
export const trainingPrices={
    speed:playerPrices,bag:progression(40, 2, playerValues.bag.length - 1),swing:playerPrices,reach:playerPrices,
};
export const workerPrices={speed:staffPrices,bag:staffPrices,swing:staffPrices,reach:staffPrices};
// Each step improves hit speed and strength. Early upgrades cross the 3-to-2 hit threshold.
export const hitPower = (level:number) => 44*percentages[level]/100;
export const workerSpeed = (levels:Skills) => 168*workerValues.speed[levels.speed]/100;
export type Option = { key:string; label:string; level:number; max:number; cost:number; current:string; next:string };
export function option(key:string,label:string,level:number,values:number[],prices:number[],unit:string):Option {
    const max=values.length-1;
    return {key,label,level,max,cost:level < max ? prices[level] : 0,current:values[level]+unit,next:values[Math.min(max,level+1)]+unit};
}
const names={speed:'移动速度',bag:'背包容量',swing:'收割效率',reach:'收割范围'};
const units={speed:'%',bag:'份',swing:'%',reach:''};
export function trainingOptions(levels:Skills,worker=false) {
    const prices=worker?workerPrices:trainingPrices, values=worker?workerValues:playerValues;
    return (Object.keys(values) as PlayerKey[]).map(k=>option(k,names[k],levels[k],values[k],prices[k],units[k]));
}
