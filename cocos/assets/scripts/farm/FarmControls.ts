import type { SkinAtlas } from '../Decor';
import type { Brush } from './FarmSprites';

const page = 'farm-controls';
type Sign = 'signTimber' | 'signTeal' | 'signFaded' | 'signCream' | 'packLeather';
export const controlArt: SkinAtlas = {
    signTimber: { page, rect: [112, 440, 292, 90] },
    signTeal: { page, rect: [412, 457, 292, 90] },
    signFaded: { page, rect: [4, 538, 292, 90] },
    signCream: { page, rect: [304, 555, 292, 90] },
    packLeather: { page, rect: [4, 636, 292, 90] },
    farm36: { page, rect: [420, 4, 192, 192] },
    stationActive: { page, rect: [620, 4, 192, 192] },
    fundMeter: { page, rect: [4, 4, 200, 200] },
    workMeter: { page, rect: [212, 4, 200, 200] },
    millIdle: { page, rect: [712, 457, 88, 88] },
    millMaster: { page, rect: [712, 553, 88, 88] },
    upgradeArrow: { page, rect: [252, 212, 112, 112] },
    compassDial: { page, rect: [4, 340, 100, 100] },
    compassNeedle: { page, rect: [412, 404, 144, 44] },
    farm35: { page, rect: [4, 212, 120, 120] },
    farm34: { page, rect: [420, 204, 192, 192] },
};

// Stretch the grain between the brass studs, preserving the width of both ends.
export function sign(p: Brush, id: Sign, x: number, y: number, w: number, h: number, opacity = 1) {
    p.image(id, x, y, w, h, opacity, 0, false, [30, 0, h / 3]);
}
