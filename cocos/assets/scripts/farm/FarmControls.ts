import type { SkinAtlas } from '../Decor';
import type { Brush } from './FarmSprites';

const page = 'farm-controls';
const signs = { signTimber: 0, signTeal: 1, signFaded: 3, signCream: 4, packLeather: 5 };
export const controlArt: SkinAtlas = {
    farm36: { page, rect: [4, 4, 192, 192] },
    stationActive: { page, rect: [204, 4, 192, 192] },
    fundMeter: { page, rect: [4, 1414, 200, 200] },
    workMeter: { page, rect: [212, 1414, 200, 200] },
    millIdle: { page, rect: [6, 706, 88, 88] },
    millMaster: { page, rect: [102, 706, 88, 88] },
    upgradeArrow: { page, rect: [404, 4, 192, 192] },
    rgBasket: { page, rect: [4, 204, 192, 192] },
    compassDial: { page, rect: [316, 1141, 100, 100] },
    compassNeedle: { page, rect: [423, 1141, 144, 44] },
    compassArrow: { page, rect: [4, 404, 192, 192] },
    farm35: { page, rect: [204, 404, 192, 192] },
    farm34: { page, rect: [404, 404, 192, 192] },
};
for (const [id, i] of Object.entries(signs)) {
    controlArt[id] = { page, rect: [4 + i % 2 * 300, 605 + Math.floor(i / 2) * 100, 292, 90] };
}

// Stretch the grain between the brass studs, preserving the width of both ends.
export function sign(p: Brush, id: keyof typeof signs, x: number, y: number, w: number, h: number, opacity = 1) {
    p.image(id, x, y, w, h, opacity, 0, false, [30, 0, h / 3]);
}
