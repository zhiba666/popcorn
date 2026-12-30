export const capacityByStage = [2, 6, 10, 12];
export const sides = [[2, 0], [4, 2], [5, 5], [6, 6]];
export const seriesOf = (id: number) => id < 2 || id >= 14 ? id % 2 : id >= 8 ? 1 : 0;
export const flavour = (id: number) => (id - 2) % 6;

// Distances in the save format are measured backwards from the packer.
// Preserve the exact old lengths, shared junctions and round-robin order.
// Changing these to screen pixels would retime jobs and reject old queues.
const short = 568.2099347086427, long = 798.2099347086423;
const shortPorts = [short-275, short-45, short-45, short-275];
const longPorts = [long-505, long-275, long-275, long-505, long-45];
const finalPorts = [1301.0445150971664, 1031.14892531873, 808.0686970232076,
    611.1420928896372, 390.04583527036766, 122.0575115418369];
const lines = sides.map((counts, stage) => counts.map(count => {
    const ports = stage === 3 ? finalPorts : stage === 2 ? longPorts : shortPorts;
    return {
        length: [short, short, long, 1374.096060910876][stage],
        ports: Array.from({length:6}, (_,i) => i<count ? ports[i] : -1),
    };
}));
export function lineLayout(stage: number, series: number) { return lines[stage][series]; }
