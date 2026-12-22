import type { Brush } from './FarmSprites';
import { construction } from './FarmGrowth';
import { produce, shadow, spark, sprite } from './FarmSprites';

// Player skills and the whole field's worker skills share the same four icons.
export function trainingIcon(p: Brush, key: string, x: number, y: number) {
    p.box(x - 57, y - 57, 114, 114, 57, '#f8e8bd');
    sprite(p, shadow, x, y + 32, 96, 20, .45);
    switch (key) {
        case 'bag':
            sprite(p, 'stationBasket', x, y, 104);
            break;
        case 'speed':
            sprite(p, 44, x - 26, y + 15, 63);
            sprite(p, 21, x + 8, y - 1, 89);
            break;
        case 'reach':
            sprite(p, 36, x, y + 15, 102, 60);
            for (const offset of [-27, 0, 27]) produce(p, 5, x + offset, y - (offset ? 3 : 15), 56);
            break;
        case 'swing':
            sprite(p, 49, x, y, 110, 110, 1, -.75);
            sprite(p, 48, x - 5, y + 4, 91, 91, 1, -.3);
            sprite(p, spark, x - 25, y - 31, 26);
            break;
    }
}

export function teamRow(p: Brush, count: number, cy: number) {
    const limit = construction.worker.length;
    p.box(49, cy - 74, 652, 148, 22, '#e1eed0');
    const gap = 39;
    for (let i = 0; i < limit; i++) {
        const x = 127 + (i - (limit - 1) / 2) * gap;
        sprite(p, 'farmWorker0', x, cy - (i % 2 ? 15 : 0), 78, 78, i < count ? 1 : .28);
    }
    p.text('本田工人', 214, cy, 31, '#186447', true, 'left');
    p.text(count + ' / ' + limit + ' 人', 438, cy, 27, '#186447');
}
