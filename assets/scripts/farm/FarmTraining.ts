import type { Brush as Drawing } from './FarmSprites';
import { construction } from './FarmGrowth';
import { shadow, sprite } from './FarmSprites';
import { plate } from './FarmPanel';

// Player skills and the whole field's worker skills share the same four icons.
const skills: Record<string, string> = {
    speed: 'skillSpeed', bag: 'skillBag', reach: 'skillReach', swing: 'skillSwing',
};

export function trainingIcon(p: Drawing, key: string, x: number, y: number) {
    sprite(p, shadow, x, y + 46, 97, 17, .42);
    sprite(p, skills[key], x, y - 2, 112);
}

export function teamRow(p: Drawing, count: number, cy: number) {
    const limit = construction.worker.length;
    plate(p, 'upgradeInset', 375, cy, 644, 154);
    const gap = 39;
    for (let i = 0; i < limit; i++) {
        const x = 127 + (i - (limit - 1) / 2) * gap;
        sprite(p, 'farmWorker0', x, cy - (i % 2 ? 15 : 0), 78, 78, i < count ? 1 : .28);
    }
    p.text('本田工人', 214, cy - 26, 31, '#186447', true, 'left');
    p.text(count + ' / ' + limit + ' 人', 438, cy - 26, 27, '#186447');
    p.text('全员共享升级', 214, cy + 28, 26, '#426947', true, 'left');
}
