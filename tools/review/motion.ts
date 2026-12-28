import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { reviewStage, type Recordings } from './flows';
import type { Textures } from './textures';

type Crop = [x: number, y: number, width: number, height: number];

// Capture complete gameplay renders and group the interesting area into a strip.
// An atlas reference belongs to the source render, even if outside the cropped detail.
export function sequences(textures: Textures, out: string, rec: Recordings) {
    const view = reviewStage(textures);
    function sequence(name: string, cols: number, rows: number, crop: Crop, draw: (i: number) => void) {
        const [x, y, w, h] = crop;
        const id = 'motion-' + name;
        if (rec[id] || x < 0 || y < 0 || x + w > view.canvas.width || y + h > view.canvas.height)
            throw Error('Invalid strip ' + id);
        const sheet = createCanvas(w * cols, h * rows), c = sheet.getContext('2d');
        const frames = new Set<string>(), samples: string[][] = [];
        for (let i = 0; i < cols * rows; i++) {
            view.clear();
            draw(i);
            if (!view.seen.size) throw Error('Empty render ' + id + ' ' + i);
            samples.push([...view.seen]);
            for (const key of view.seen) frames.add(key);
            c.drawImage(view.canvas, x, y, w, h, w * (i % cols), h * Math.floor(i / cols), w, h);
        }
        rec[id] = { frames: [...frames], logs: [{ cols, rows, crop, samples }] };
        writeFileSync(join(out, id + '.png'), sheet.toBuffer('image/png'));
        // Native pixel buffers can outlive JS references for the whole audit.
        sheet.width = sheet.height = 1;
        return frames;
    }
    return { ...view, sequence };
}
export type Sequences = ReturnType<typeof sequences>;

