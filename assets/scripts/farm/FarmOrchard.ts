import type { SkinAtlas } from '../Decor';
import { cropSizes } from './FarmData';

const page = 'grove-dairy';
export const orchardArt: Record<string, SkinAtlas[string] & { mapFrame?: string }> = {
    rgCow: { page, rect: [6, 346, 160, 123], mapFrame: 'rgCowMap' },
    rgCowMap: { page, rect: [342, 432, 38, 29] },
    // The resting calf uses these same layers with its head centred on (112, 43).
    cowBody: { page, rect: [174, 346, 160, 123] },
    cowHead: { page, rect: [342, 346, 94, 79] },
    hazelCluster: { page, rect: [746, 346, 72, 70] },
    cacaoPod: { page, rect: [828, 346, 52, 88] },
};

// Each ripe tree shares its crown and trunk with the bare frame to its right.
// Retain the original crop dimensions for the branch pivots and harvest cuts.
for (const [row, tree] of ['rgHazel', 'rgCocoa'].entries()) {
    for (let col = 0; col < 6; col++) {
        const base = col % 2 ? tree + 'Bare' : tree;
        const [w, h] = cropSizes[base];
        const id = base + Math.floor(col / 2), mapFrame = id + 'Map';
        orchardArt[id] = { page, rect: [6 + col * 168, 6 + row * 168, w, h], mapFrame };
        orchardArt[mapFrame] = { page, rect: [458 + col * 45, 346 + row * 44, 38, 38] };
    }
}
