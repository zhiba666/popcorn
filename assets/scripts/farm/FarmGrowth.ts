import type { Farm, Field, Job, Worker } from './Farm';
import { depth } from './FarmMap';

// Both the menus and the simulation read the same tables. Index zero is the
// starting value, whereas price zero buys the first level.
const percentages = [100,110,120,130,140,150];
export const playerValues = {
    bag: [128,192,256,320,384,512,576,640,768,896,1024],
    speed: percentages,
    reach: [140,152,164,176,188,200],
    swing: percentages,
    pickup: [160,180,200,220,240,260],
};
export type PlayerKey = keyof typeof playerValues;
export type StaffKey = 'speed'|'skill';
const playerPrices = [60,100,165,250,380];
const bagPrices = [45,70,100,140,190,250,320,400,490,600];
const staffPrices = [20,35,55,85,130];
const rangePrices = [90,210,420];
export const harvestTimes = [.22,.20,.18,.16,.14,.12];
export const carrierBags = [32,48,64,80,96,128];
const pickupRadii = [100,115,135,160];

function info(level:number,prices:number[],values:number[]) {
    const max=prices.length;
    return {level,max,current:values[level],next:values[Math.min(level+1,max)],cost:prices[level]??0};
}
export function playerInfo(farm:Farm,key:PlayerKey) {
    return info(farm.skills[key],key==='bag'?bagPrices:playerPrices,playerValues[key]);
}
export function staffInfo(w:Worker,key:StaffKey) {
    return key==='speed'?info(w.speedLevel,staffPrices,percentages):
        info(w.skillLevel,staffPrices,w.job===0?harvestTimes:carrierBags);
}
export function workerSpeed(w:Worker) {
    return (w.job===0?168:219)*percentages[w.speedLevel]/100;
}
export function workerSkill(w:Worker) {
    return (w.job===0?harvestTimes:carrierBags)[w.skillLevel];
}

// A radius based on each grid's spacing works for orchards and dense rows alike.
// The three steps include nearby plants, the near diagonal and the far diagonal.
export function harvestRadii({dx,dy,oddRowShiftX}:Field['plot']) {
    const row=dy/depth;
    return [0,Math.ceil(Math.min(dx,Math.hypot(row,oddRowShiftX))),
        Math.ceil(Math.max(dx,Math.hypot(row,dx-oddRowShiftX))),
        Math.ceil(Math.hypot(row,dx+oddRowShiftX))];
}
export function fieldRadius(f:Field,job:Job) {
    return (job===0?f.radii:pickupRadii)[f.training[job]];
}
export function rangeInfo(f:Field,job:Job) {
    return info(f.training[job],rangePrices,job===0?f.radii:pickupRadii);
}
