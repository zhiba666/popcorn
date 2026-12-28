import type { SkinAtlas } from '../Decor';
import { cropSizes } from './FarmData';

const page = 'grove-dairy';
export const orchardArt: SkinAtlas = {
    rgCow: { page, rect: [6, 346, 160, 123] },
    // The resting calf uses these same layers with its head centred on (112, 43).
    cowKneel: { page: 'field-harvest', rect: [922, 840, 126, 94] },
    cowSit: { page: 'field-harvest', rect: [908, 952, 140, 97] },
    cowNap: { page: 'field-harvest', rect: [766, 1056, 138, 79] },
    cowNibble: { page: 'field-harvest', rect: [910, 1056, 138, 81] },
    cowBody: { page, rect: [174, 346, 160, 123] },
    cowHead: { page, rect: [342, 346, 94, 79] },
    cowSleep: { page, rect: [444, 346, 94, 79] },
    cowGraze: { page, rect: [544, 346, 94, 79] },
    cowSmile: { page, rect: [644, 346, 94, 79] },
    hazelCluster: { page, rect: [746, 346, 72, 70] },
    cacaoPod: { page, rect: [828, 346, 52, 88] },
};

// Each ripe tree shares its crown and trunk with the bare frame to its right.
// Retain the original crop dimensions for the branch pivots and harvest cuts.
for (const [row, tree] of ['rgHazel', 'rgCocoa'].entries()) {
    for (let col = 0; col < 6; col++) {
        const base = col % 2 ? tree + 'Bare' : tree;
        const [w, h] = cropSizes[base];
        const id = base + Math.floor(col / 2);
        orchardArt[id] = { page, rect: [6 + col * 168, 6 + row * 168, w, h] };
    }
}
