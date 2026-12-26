import sharp from 'sharp';
import { atlas } from '../../../assets/scripts/Paint';

// Hand-painted rows don't always sit exactly on the grid. Find the solid runs
// between transparent gutters, ignoring faint edge pixels and isolated specks.
function spans(counts: Uint32Array, expected: number, file: string) {
    const runs: [number, number][] = [];
    for (let i = 0; i < counts.length; i++) {
        if (counts[i] < 2) continue;
        const start = i;
        while (counts[i] >= 2) i++;
        if (i - start >= 8) runs.push([start, i]);
    }
    if (runs.length !== expected) throw Error(`Expected ${expected} strips, found ${runs.length} in ${file}`);
    return runs;
}

// Supplemental sheets replace specific slots in the original rows.
type Source = [path: string, cols: number, rows: number, slots?: number[]];

async function sprites(file: string, cols: number, rows: number) {
    const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    if (channels !== 4) throw Error('Missing transparency in ' + file);
    const lines = new Uint32Array(height);
    const solid = (x: number, y: number) => data[4 * (y * width + x) + 3] >= 85;
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) if (solid(x, y)) lines[y]++;
    const frames = [];
    for (const [start, end] of spans(lines, rows, file)) {
        const columns = new Uint32Array(width);
        for (let y = start; y < end; y++)
            for (let x = 0; x < width; x++) if (solid(x, y)) columns[x]++;
        for (const [left, right] of spans(columns, cols, file)) {
            let top = end, bottom = start, area = 0, moment = 0;
            for (let y = start; y < end; y++) for (let x = left; x < right; x++) {
                if (!solid(x, y)) continue;
                top = Math.min(top, y);
                bottom = y + 1;
                area++;
                moment += y + .5;
            }
            // Keep the antialiased outline outside the solid silhouette.
            const crop = { left: left - 3, top: top - 3, width: right - left + 6, height: bottom - top + 6 };
            frames.push({ image: sharp(data, { raw: info }).extract(crop), area,
                side: Math.max(crop.width, crop.height), bias: moment / area - (top + bottom) / 2 });
        }
    }
    return frames;
}

// A compact stack fills more of its bounds than a fan of crackers in a tray.
// Limit the solid area by grade and preserve the aspect ratio of open silhouettes.
const riceCoverage = [.35, .39, .43, .46, .48, .49, .50, .51, .52, .54, .56, .58];

export async function spriteSheet(artDir: string, boardDir: string, sheet: 'riceCakes' | 'dispensers' | 'navigation',
                                  size: number, sources: Source[], options: sharp.PngOptions) {
    const [cols, rows] = atlas[sheet];
    const parts: sharp.OverlayOptions[] = [];
    const rice = sheet === 'riceCakes';
    if (rice && cols !== riceCoverage.length) throw Error('Missing rice cake grade sizes');
    const replaced = new Set<number>();
    for (const [name, nx, ny, slots] of sources) {
        const frames = await sprites(artDir + '/' + name + '.png', nx, ny);
        if (slots && slots.length !== frames.length) throw Error('Wrong replacement count for ' + name);
        for (const [i, { image, area, side, bias }] of frames.entries()) {
            const slot = slots ? slots[i] : parts.length;
            if (slots) {
                if (!parts[slot] || replaced.has(slot)) throw Error('Invalid replacement slot ' + slot + ' in ' + name);
                replaced.add(slot);
            }
            const ratio = rice ? Math.min(.96, side * Math.sqrt(riceCoverage[slot % cols] / area)) : .93;
            const extent = Math.round(size * ratio);
            const { data, info } = await image.resize(extent, extent, { fit: 'inside' })
                .png().toBuffer({ resolveWithObject: true });
            // Lift bottom-heavy displays away from the grade plate without trimming the top.
            const lift = rice ? Math.max(0, bias) * extent / side * .6 : 0;
            const left = slot % cols * size + Math.round((size - info.width) / 2);
            const top = Math.floor(slot / cols) * size + Math.max(3, Math.round((size - info.height) / 2 - lift));
            parts[slot] = { input: data, left, top };
        }
    }
    if (parts.length !== cols * rows) throw Error('Wrong frame count for ' + sheet);
    const create = { width: cols * size, height: rows * size, channels: 4 as const, background: '#00000000' };
    const result = await sharp({ create }).composite(parts).png(options).toFile(boardDir + '/' + sheet + '.png');
    console.log(sheet, result.width, result.height, result.size);
}
