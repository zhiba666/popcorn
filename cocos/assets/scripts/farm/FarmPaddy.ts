import type { SkinAtlas } from '../Decor';
import { harvestKinds } from './Farm';
import { fields } from './FarmMap';
import type { Brush } from './FarmSprites';

export const paddyArt: SkinAtlas = {
    riceBed: { page: 'rice-land', rect: [0, 0, 1280, 542] },
    riceBoardwalk: { page: 'rice-land', rect: [0, 548, 1280, 164] },
    riceRipples: { page: 'rice-land', rect: [0, 717, 1200, 16] },
};

const { rows, dy, oddRowShiftX } = fields[harvestKinds.indexOf('rice')].plot;

export function paddy(p: Brush, x: number, y: number, w: number, h: number, flip: boolean, time: number) {
    p.image('riceBed', x, y, h + 48, w + 30, 1, Math.PI/2, flip);
    // Each bank now runs the full length of the field. Draw the ripples
    // along the actual rows, including the offset of every other row.
    for (let i = 0; i < rows; i++) {
        const shift = i % 2 * oddRowShiftX;
        const wave = Math.sin(time * 2.1 - i * 1.2 + (flip ? 1 : 0));
        p.image('riceRipples', x + shift, y - h / 2 + (i + .5) * dy,
            w, 16 + 3 * wave, .78 + .21 * wave, 0, i % 3 === 1);
    }
}

export function boardwalk(p: Brush, x: number, y: number, w: number, h: number) {
    // Eight complete planks preserve the wood grain on the short bridge.
    p.image('riceBoardwalk', x, y, w + 6, h + 6, 1, Math.PI/2, false, undefined, [0,0,465,164]);
}
