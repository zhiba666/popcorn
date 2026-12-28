import { staffPortrait } from './FarmCrew';
import { meter } from '../Ui';
import type { Brush as Drawing } from './FarmSprites';
import { loaderStation, workerStations, type Farm, type FarmStation } from './Farm';
import { construction } from './FarmGrowth';
import { produce, shadow, sprite } from './FarmSprites';
import { plate } from './FarmPanel';
import { balanceText } from '../Paint';

const skills: Record<string, string> = {
    speed: 'skillSpeed', bag: 'skillBag', swing: 'skillSwing',
};

// Match the two rows of plots. The shared loader spans both rows.
const cols = 4, dx = 136, dy = 86;
export const teamsHeight = 2 * dy + 18;
const teams = [...workerStations, loaderStation].map(station => {
    const { area, action } = station, loader = action === 'loader';
    const x = 103 + dx * (loader ? cols : area % cols);
    const y = 9 + dy * (loader ? 1 : Math.floor(area / cols) + .5);
    return { station, loader, x, y, h: loader ? 2 * dy : dy };
});

export function teamAt(x: number, y: number) {
    return teams.find(t => Math.abs(x - t.x) < dx / 2 && Math.abs(y - t.y) < t.h / 2)?.station;
}

export function teamPicker(p: Drawing, farm: Farm, top: number, current: FarmStation, pressed?: FarmStation) {
    for (const tab of teams) {
        const { station, x, h, loader } = tab;
        const field = farm.fields[station.area], locked = !field.open;
        const selected = station === current, down = station === pressed && !locked;
        const y = top + tab.y + (down ? 3 : 0);
        plate(p, locked ? 'upgradeDisabled' : selected ? 'upgradeComplete' : 'upgradeInset',
            x, y, dx - 6, h - (down ? 12 : 6));
        const ink = locked ? '#685741' : selected ? '#612b0a' : '#1c6344';
        if (loader) {
            sprite(p, 'rgBasket', x, y - 34, 74);
            p.text('发货区', x, y + 16, 26, ink);
            p.text(farm.loader ? '1/1' : '0/1', x, y + 48, 22, ink);
        } else {
            produce(p, station.area, x - 23, y - 15, 45, locked ? .58 : 1);
            if (locked) p.art('icons', 3, x + 23, y - 15, 26);
            else p.text(field.workers.length + '/' + construction.worker.length, x + 24, y - 14, 21, ink);
            p.text(field.plot.name, x, y + 17, 23, ink, true, 'center', dx - 25);
        }
        // The shared door cannot show eight separate deposits at once.
        const paid = farm.paid(station), total = paid && farm.cost(station);
        if (total) {
            const left = loader ? x - 24 : x, barY = y + (loader ? 62 : -1);
            meter(p, left + 1, barY + 1, 46, paid / total, 4);
        }
    }
}

export function queueSummary(p: Drawing, farm: Farm, y: number, height: number) {
    plate(p, 'upgradeInset', 375, y, 670, height);
    p.text('待发货  ' + balanceText(farm.waiting, 155) + ' 份', 375, y - height / 2 + 32, 27, '#186447');
    farm.pending.forEach((qty, i) => {
        const x = 135 + 160 * (i % cols);
        const cy = y + 20 + (i < cols ? -1 : 1) * height * .16;
        produce(p, i, x - 35, cy, 54, qty ? 1 : .48);
        p.text(balanceText(qty, 68), x + 23, cy, 25, qty ? '#1a603c' : '#6e7e58', true, 'center', 72);
    });
}

export function trainingIcon(p: Drawing, key: string, x: number, y: number) {
    sprite(p, shadow, x, y + 36, 80, 14, .42);
    sprite(p, skills[key], x, y - 2, 88);
}

export function teamRow(p: Drawing, count: number, cy: number, time: number, cheer?: number) {
    const limit = construction.worker.length;
    plate(p, 'upgradeInset', 278, cy, 496, 96);
    const gap = 34;
    for (let i = 0; i < limit; i++) {
        const x = 113 + (i - (limit - 1) / 2) * gap;
        staffPortrait(p, x, cy + (i % 2 ? -7 : 5), 65, time + i * .72,
            i < count && cheer !== undefined ? cheer - i * .053 : undefined, i < count ? 1 : .28);
    }
    p.text('本田工人', 193, cy - 19, 28, '#186447', true, 'left');
    p.text(count + ' / ' + limit + ' 人', 423, cy - 19, 26, '#186447');
    p.text('全员共享升级', 193, cy + 19, 24, '#426947', true, 'left');
}
