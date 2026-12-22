// Growth tables are shared by simulation, upgrade quotes and save validation.
export const construction = {
    unlock:[0,150,240,380,560,760,1000],
    mill:60, packer:80, belt:90, worker:[48,90,155],
};
// The first workshop recipe needs corn and milk. Fund both manual lines
// before the player has earned any order rewards.
export const startingCoins = construction.unlock[1] + 2 * (construction.mill + construction.packer);
export const harvest = {
    durability:100, recoveryDelay:3, recoveryPerSecond:18, regrow:32,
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
const playerPrices=[60,100,165,250,380], staffPrices=[20,35,55,85,130];
export const trainingPrices={
    speed:playerPrices,bag:[45,70,100,140,190,250,320,400,490,600],swing:playerPrices,reach:playerPrices,
};
export const workerPrices={speed:staffPrices,bag:staffPrices,swing:staffPrices,reach:staffPrices};
// Each step improves hit speed and strength. Early upgrades cross the 3-to-2 hit threshold.
export const hitPower = (level:number) => 44*percentages[level]/100;
export const workerSpeed = (levels:Skills) => 168*workerValues.speed[levels.speed]/100;
export type Option = { key:string; label:string; level:number; max:number; cost:number; current:string; next:string };
export function option(key:string,label:string,level:number,values:number[],prices:number[],unit:string):Option {
    const max=values.length-1;
    return {key,label,level,max,cost:prices[level]??0,current:values[level]+unit,next:values[Math.min(max,level+1)]+unit};
}
const names={speed:'移动速度',bag:'背包容量',swing:'收割效率',reach:'收割范围'};
const units={speed:'%',bag:'份',swing:'%',reach:''};
export function trainingOptions(levels:Skills,worker=false) {
    const prices=worker?workerPrices:trainingPrices, values=worker?workerValues:playerValues;
    return (Object.keys(values) as PlayerKey[]).map(k=>option(k,names[k],levels[k],values[k],prices[k],units[k]));
}
