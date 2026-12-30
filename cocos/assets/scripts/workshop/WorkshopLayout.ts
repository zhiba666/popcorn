import { halls } from './FactoryRenders';
export { capacityByStage, sides, seriesOf, flavour, lineLayout } from './FactoryRoutes';

export type Point = [number, number];
export const storeModel = (id: number) => id === 18 ? 'granary' : 'shipping_0';
export const machineModel = (id: number) => 'machine' + id;
export const stationPoint = (stage: number, id: number): Point => halls[stage].sites[id];

export function interpolate(a: Point, b: Point, t: number): Point {
    return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t];
}

// The Blender paths have different sample rates on the chute, the main
// conveyor and the tipping arm. Sample by arc length within each section.
function path(points: Point[], receiver: Point) {
    const distances = [0];
    let nearest = Infinity, join = 0;
    for (let i=1; i<points.length; i++) {
        const a=points[i-1], b=points[i], x=b[0]-a[0], y=b[1]-a[1];
        const length=Math.hypot(x,y);
        const u=Math.min(1,Math.max(0,((receiver[0]-a[0])*x+(receiver[1]-a[1])*y)/(length*length || 1)));
        const gap=Math.hypot(a[0]+u*x-receiver[0],a[1]+u*y-receiver[1]);
        if (gap<nearest) { nearest=gap; join=distances[i-1]+u*length; }
        distances.push(distances[i-1]+length);
    }
    const length=distances[points.length-1];
    // Remaining distance, just like Parcel.distance. Zero is the final tip.
    function at(remaining:number):Point {
        const d=Math.max(0,Math.min(length,length-remaining));
        let lo=0, hi=distances.length-1;
        while (hi>lo+1) {
            const mid=(lo+hi)>>1;
            if (distances[mid]<d) lo=mid; else hi=mid;
        }
        return interpolate(points[lo],points[hi],(d-distances[lo])/(distances[hi]-distances[lo] || 1));
    }
    return { points, length, merge:length-join, at };
}
const routes=halls.map(hall=>{
    const result:ReturnType<typeof path>[]=[];
    for (const line of hall.lines) for (const key of Object.keys(line.paths)) {
        const id=Number(key);
        result[id]=path(line.paths[id],hall.chutes[id].receiver);
    }
    return result;
});
export const cargoPath=(stage:number,id:number)=>routes[stage][id];
