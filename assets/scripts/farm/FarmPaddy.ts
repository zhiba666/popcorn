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

export function paddy(p: Brush, x: number, y: number, w: number, h: number, overview: boolean, flip: boolean, time: number) {
    p.image('riceBed', x, y - 8, w + 92, h + 108, 1, 0, flip);
    if (overview) return;
    // Mirror only the bank. The second bed starts on an odd planting row.
    const first = flip ? rows / 2 : 0;
    for (let i = 0; i < rows / 2; i++) {
        const shift = (first + i) % 2 * oddRowShiftX;
        const wave = Math.sin(time * 2.1 - (first + i) * 1.2);
        p.image('riceRipples', x + shift, y - h / 2 + (i + .5) * dy,
            w, 16 + 3 * wave, .78 + .21 * wave, 0, i % 3 === 1);
    }
}

export function boardwalk(p: Brush, x: number, y: number, w: number, h: number) {
    p.image('riceBoardwalk', x, y, w + 34, h + 12);
}
