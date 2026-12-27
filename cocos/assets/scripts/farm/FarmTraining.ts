import type { Brush as Drawing } from './FarmSprites';
import { construction } from './FarmGrowth';
import { shadow, sprite } from './FarmSprites';
import { plate } from './FarmPanel';

// Player skills and the whole field's worker skills share the same four icons.
const skills: Record<string, string> = {
    speed: 'skillSpeed', bag: 'skillBag', reach: 'skillReach', swing: 'skillSwing',
};

export function trainingIcon(p: Drawing, key: string, x: number, y: number) {
    sprite(p, shadow, x, y + 36, 80, 14, .42);
    sprite(p, skills[key], x, y - 2, 88);
}

export function teamRow(p: Drawing, count: number, cy: number) {
    const limit = construction.worker.length;
    plate(p, 'upgradeInset', 278, cy, 496, 96);
    const gap = 34;
    for (let i = 0; i < limit; i++) {
        const x = 113 + (i - (limit - 1) / 2) * gap;
        sprite(p, 'farmWorker0', x, cy + (i % 2 ? -7 : 5), 65, 65, i < count ? 1 : .28);
    }
    p.text('本田工人', 193, cy - 19, 28, '#186447', true, 'left');
    p.text(count + ' / ' + limit + ' 人', 423, cy - 19, 26, '#186447');
    p.text('全员共享升级', 193, cy + 19, 24, '#426947', true, 'left');
}
