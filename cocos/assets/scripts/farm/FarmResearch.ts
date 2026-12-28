import type { SkinAtlas } from '../Decor';
import type { Game } from '../Game';
import { numberText } from '../Paint';
import { cashIcon, cream, ink, leaf, meter } from '../Ui';
import { sign } from './FarmControls';
import { researchCost } from './FarmGrowth';
import { plate } from './FarmPanel';
import { produce, shadow, spark, sprite, type Brush } from './FarmSprites';

export const researchArt: SkinAtlas = {
    researchInstitute: { page: 'research-institute', rect: [0, 0, 352, 352] },
};
const rise = 60;
export const instituteSize = 264, instituteRoof = rise + instituteSize / 2;

export function drawInstitute(p: Brush, game: Game, x: number, y: number, behind: boolean) {
    const alpha = behind ? .26 : 1;
    sprite(p, shadow, x, y + 43, 254, 55, .74 * alpha);
    sprite(p, 'researchInstitute', x, y - rise, instituteSize, instituteSize, alpha);
    const opacity = (p.labelOpacity?.(x, 156) ?? 1) * alpha;
    if (opacity > .02) {
        sign(p, 'signTeal', x, y + 54, 156, 49, opacity);
        p.text('研究院', x, y + 54, 28, cream + Math.round(255 * opacity).toString(16).padStart(2, '0'));
    }
    if (!behind && game.coins >= researchCost && game.farm.fields.some(f => f.open && f.line.mill && !f.line.researched)) {
        const t = game.farm.visualClock, shine = Math.max(0, Math.cos(t * 2.7)) ** 6;
        if (shine > .02) sprite(p, spark, x + 57, y - 123, 42 * shine, 42 * shine, shine, t * 1.5);
    }
}

// Keep the two rows in map order, as in the employee drawer.
const columns = 4, dx = 168, dy = 113, left = 39, inset = 68;
export const researchHeight = inset + 2 * dy + 14;

export function researchAt(x: number, y: number) {
    const col = Math.floor((x - left) / dx), row = Math.floor((y - inset) / dy);
    if (col >= 0 && col < columns && row >= 0 && row < 2) return row * columns + col;
}

export function researchPicker(p: Brush, game: Game, top: number, area: number, pressed?: number) {
    const { fields } = game.farm;
    const count = fields.filter(f => f.line.researched).length;
    p.text('产品售价 ×2', 53, top + 32, 30, ink, true, 'left', 210);
    meter(p, 291, top + 27, 228, count / fields.length, 11, 'Jade');
    p.text('已研发 ' + count + '/' + fields.length, 692, top + 32, 25, leaf, true, 'right', 152);
    fields.forEach(({ line, open, plot }, i) => {
        const locked = !open || !line.mill, selected = area === i, down = pressed === i && !locked;
        const x = left + dx * (i % columns + .5);
        const y = top + inset + dy * (Math.floor(i / columns) + .5) + (down ? 3 : 0);
        plate(p, locked ? 'upgradeDisabled' : selected ? 'upgradeComplete' : 'upgradeInset',
            x, y, dx - 7, dy - (down ? 14 : 7));
        produce(p, i, x - 6, y - 16, 62, locked ? .62 : 1);
        if (locked) p.art('icons', 3, x + 46, y - 22, 34);
        else if (line.researched) sprite(p, 'uiDone', x + 46, y - 22, 39);
        p.text(plot.name, x, y + 23, 24, locked ? '#54371f' : selected ? '#612b0a' : leaf, true, 'center', dx - 25);
    });
}

export function pricePreview(p: Brush, game: Game, area: number, y: number) {
    const { plot, line } = game.farm.fields[area];
    plate(p, 'upgradeInset', 274, y, 478, 123);
    produce(p, area, 100, y, 92);
    p.text(plot.name, 165, y - 24, 30, ink, true, 'left', 173);
    if (line.researched) sprite(p, 'uiDone', 460, y - 24, 41);
    cashIcon(p, 184, y + 24, 43);
    p.text(numberText(line.basePrice), 267, y + 24, 27, ink, true, 'center', 115);
    sprite(p, 'uiNext', 349, y + 24, 29, 24);
    p.text(numberText(line.researchPrice), 432, y + 24, 29, leaf, true, 'center', 119);
}
