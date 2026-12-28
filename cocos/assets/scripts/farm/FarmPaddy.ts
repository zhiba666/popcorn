import type { SkinAtlas } from '../Decor';
import { harvestKinds } from './Farm';
import { fields } from './FarmMap';
import type { Brush } from './FarmSprites';

export const paddyArt: SkinAtlas = {
    riceBed: { page: 'rice-land', rect: [0, 0, 1280, 542] },
    riceRipples: { page: 'rice-land', rect: [0, 717, 1200, 16] },
};

const { rows, dy, oddRowShiftX } = fields[harvestKinds.indexOf('rice')].plot;

export function paddy(p: Brush, x: number, y: number, w: number, h: number, time: number) {
    p.image('riceBed', x, y, w + 32, h + 44);
    // Follow the roots, including the offset of every other row.
    for (let i = 0; i < rows; i++) {
        const shift = i % 2 * oddRowShiftX;
        const wave = Math.sin(time * 2.1 - i * 1.2);
        p.image('riceRipples', x + shift, y - h / 2 + (i + .5) * dy,
            w, 16 + 3 * wave, .78 + .21 * wave, 0, i % 3 === 1);
    }
}
