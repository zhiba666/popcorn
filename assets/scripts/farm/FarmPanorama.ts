import type { SkinAtlas } from '../Decor';
import { harvestKinds, type Field, type Plant } from './Farm';
import { cropSizes } from './FarmData';
import { fieldArt, stripId } from './FarmFieldArt';
import { fields } from './FarmMap';
import { riceHeight, type Brush } from './FarmSprites';

// The map sheet joins the same four-plant strips used at intermediate zoom.
// A partial last strip ends at the field boundary, including the ten-column beds.
export const panoramaArt: SkinAtlas = {};
type Row = { id: string; h: number };
const rows: Row[][] = [];
for (const [i, area] of [0, 2, 3, 4, 6].entries()) {
    const { plot } = fields[area];
    rows[area] = [];
    for (const cut of [false, true]) {
        const rice = harvestKinds[area] === 'rice';
        const key = rice ? (cut ? 'riceCut' : 'riceRipe') : stripId(area, !cut);
        const [, , w, h] = fieldArt[key + '0Map'].rect;
        for (let v = 0; v < 3; v++) {
            const id = key + 'Line' + v;
            panoramaArt[id] = { page: 'planting-rows', rect: [cut ? 260 : 4, 2 + i * 60 + v * 20, w * plot.cols / 4, h] };
            rows[area].push({ id, h: rice ? riceHeight(!cut) : cropSizes[key][1] });
        }
    }
}

const sprout = { id: 'riceSproutLine', h: 42 };
panoramaArt[sprout.id] = { page: 'planting-rows', rect: [4, 303, 240, 9] };

function state(plant: Plant, clock: number, rice: boolean) {
    const left = plant.readyAt - clock;
    return left <= 0 ? 0 : rice && left < 8 ? 2 : 1;
}

// Keep the whole field on one texture even across partly cut rows. Fixed
// runs of four cells and singletons bound the number of cached crop rects.
export function mapRow(p: Brush, field: Field, row: number, x: number, y: number, clock: number) {
    const { plants, plot } = field;
    const { cols, dx, area } = plot, start = row * cols, rice = plot.kind === 'rice';
    const first = state(plants[start], clock, rice);
    let same = first !== 2;
    for (let j = 1; same && j < cols; j++) same = state(plants[start + j], clock, rice) === first;
    if (same) {
        const { id, h } = rows[area][first * 3 + row % 3];
        p.image(id, x + (cols - 1) * dx / 2, y - h / 2, plot.width, h);
        return;
    }
    for (let col = 0; col < cols;) {
        const plant = plants[start + col], current = state(plant, clock, rice);
        const frame = current === 2 ? sprout : rows[area][current * 3 + row % 3];
        const [, , width, height] = panoramaArt[frame.id].rect;
        let n = 1;
        if (current !== 2 && col % 4 === 0 && col + 4 <= cols) {
            while (n < 4 && state(plants[start + col + n], clock, rice) === current) n++;
            if (n !== 4) n = 1;
        }
        const h = current === 2 ? frame.h * (1 - .78 * (plant.readyAt - clock) / 8) : frame.h;
        p.image(frame.id, x + (col + (n - 1) / 2) * dx, y - h / 2, n * dx, h, 1, 0, false,
            undefined, [col * width / cols, 0, n * width / cols, height]);
        col += n;
    }
}
