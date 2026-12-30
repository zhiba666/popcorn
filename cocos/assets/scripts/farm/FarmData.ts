import type { SkinAtlas } from '../Decor';
import type { HarvestKind } from './Farm';
import { mapTiles, plotFrames, renderArt } from './FarmRenders';
export const sceneFarmPages = new Set([...mapTiles.map(tile => renderArt[tile.id].page), renderArt.milkLocked.page]);
export const farmArt: SkinAtlas = {
    flutter0: { page: 'farm-hud', rect: [124, 146, 84, 70] },
    flutter1: { page: 'farm-hud', rect: [216, 146, 84, 70] },
    flutter2: { page: 'farm-hud', rect: [308, 146, 84, 70] },
    pondRipple: { page: 'farm-hud', rect: [124, 4, 378, 134] },
    millLight: { page: 'farm-hud', rect: [400, 146, 92, 9] },
    truckDust: { page: 'farm-controls', rect: [132, 332, 196, 100] },
    soilDust: { page: 'farm-controls', rect: [620, 356, 128, 93] },
    dewDrop: { page: 'farm-controls', rect: [772, 204, 52, 78] },
    pondSplash: { page: 'farm-controls', rect: [304, 653, 184, 82] },
    farm32: { page: 'farm-controls', rect: [620, 204, 144, 144] },
    farm37: { page: 'farm-controls', rect: [604, 555, 84, 84] },
    farm44: { page: 'farm-controls', rect: [604, 647, 84, 84] },
    farm49: { page: 'farm-controls', rect: [132, 212, 112, 112] },
};
function crop(ripe: string, cut: string, width: number, cutWidth = width) {
    return { ripe, cut, width, cutWidth, cutOpacity: 1 };
}
// Rice shares corn's culling bounds and uses its own animated stalks.
const grain = crop('rgCorn', 'rgCornCut', 71, 32);
export const cropSkins: Record<HarvestKind, ReturnType<typeof crop>> = {
    corn: grain,
    milk: crop('rgCow', 'rgCow', 111),
    cane: crop('rgCane', 'rgCaneCut', 73, 37),
    berry: crop('rgBerry', 'rgBerryBare', 86, 78),
    rice: grain,
    nut: crop('rgHazel', 'rgHazelBare', 137),
    wheat: crop('rgWheat', 'rgWheatCut', 69, 33),
    cocoa: crop('rgCocoa', 'rgCocoaBare', 138),
};
export const cropSizes: Record<string, [number, number]> = {
    rgCorn: [147,160],
    rgCow: [160,123],
    rgCane: [157,160],
    rgBerry: [160,131],
    rgBerryBare: [160,137],
    rgHazel: [200,220],
    rgHazelBare: [200,220],
    rgWheat: [160,144],
    rgCocoa: [200,220],
    rgCocoaBare: [200,220],
    row0ripe: [221,77],
    row0cut: [182,21],
    row2ripe: [259,74],
    row2cut: [223,24],
    row3ripe: [287,70],
    row3cut: [279,67],
    row5ripe: [231,62],
    row5cut: [195,21]
};
export const pivots: Record<string, number[]> = {
    rgCorn: [0.5,0.993827],
    rgCow: [0.5,103/123],
    cowKneel: [.5,81/94],
    cowSit: [.5,92/97],
    cowNap: [.5,75/79],
    cowNibble: [.5,77/81],
    rgCane: [0.5,0.99359],
    rgBerry: [0.5,0.992126],
    rgHazel: [0.5,210/220],
    rgWheat: [0.5,0.993399],
    rgCocoa: [0.5,210/220],
    rgHazelBare: [0.5,210/220],
    rgCocoaBare: [0.5,210/220],
    rgBerryBare: [0.5,0.992509],
};
// These stems share geometry, while each points at its own four-plant strip.
for (const { cut: id } of [cropSkins.corn, cropSkins.cane, cropSkins.wheat]) {
    cropSizes[id] = [160,104];
    pivots[id] = [0.5,0.987097];
}
for (const [kind, plot] of Object.entries(plotFrames)) {
    plot.rails.forEach((_, i) => { pivots[kind + (i ? 'RailR' : 'RailL')] = [.5, 1]; });
}
