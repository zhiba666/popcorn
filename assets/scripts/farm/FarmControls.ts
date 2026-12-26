import type { SkinAtlas } from '../Decor';
import type { Brush } from './FarmSprites';

const page = 'farm-controls';
const signs = ['signTimber', 'signTeal', 'signGold', 'signFaded', 'signCream', 'packLeather'] as const;
export const controlArt: SkinAtlas = {
    farm36: { page, rect: [4, 4, 192, 192] },
    stationActive: { page, rect: [204, 4, 192, 192] },
    upgradeArrow: { page, rect: [404, 4, 192, 192] },
    rgBasket: { page, rect: [4, 204, 192, 192] },
    areaMedal: { page, rect: [404, 204, 192, 192] },
    compassArrow: { page, rect: [4, 404, 192, 192] },
    farm35: { page, rect: [204, 404, 192, 192] },
    farm34: { page, rect: [404, 404, 192, 192] },
};
signs.forEach((id, i) => {
    controlArt[id] = { page, rect: [4 + i % 2 * 300, 605 + Math.floor(i / 2) * 100, 292, 90] };
});

// Stretch the grain between the brass studs, preserving the width of both ends.
export function sign(p: Brush, id: typeof signs[number], x: number, y: number,
                     w: number, h: number, opacity = 1) {
    p.image(id, x, y, w, h, opacity, 0, false, [30, 0, h / 3]);
}
