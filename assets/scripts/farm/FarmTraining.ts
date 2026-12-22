import type { Brush } from './FarmSprites';
import type { Game } from '../Game';
import { hirePrice, jobs } from './Farm';
import type { Job } from './Farm';
import { playerInfo, rangeInfo, staffInfo } from './FarmGrowth';
import type { PlayerKey } from './FarmGrowth';
import { produce, shadow, spark, sprite } from './FarmSprites';
import { UpgradePanel, upgradeButton, upgradeRow } from './FarmUpgrades';

const playerRows = [
    ['bag', '背包容量', '份'],
    ['speed', '移动速度', '%'],
    ['reach', '收割范围', ''],
    ['swing', '收割速度', '%'],
    ['pickup', '拾取范围', ''],
] as const;
const playerButtons = playerRows.map((_, i) => 214 + i * 168);
const staffButtons = [220, 366, 530, 676, 884];
// The hire target sits between the two future buttons so a second tap cannot buy an upgrade.
const hireButtons = [staffButtons[0], staffButtons[1], (staffButtons[2] + staffButtons[3]) / 2, staffButtons[4]];

function playerIcon(p: Brush, key: PlayerKey, x: number, y: number) {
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
        case 'pickup':
            sprite(p, 'stationActive', x, y + 14, 105, 68);
            produce(p, 0, x - 23, y + 6, 49);
            produce(p, 3, x + 19, y - 6, 58);
            sprite(p, spark, x - 7, y - 34, 28);
            break;
    }
}

function workerPortrait(p: Brush, job: Job, index: number, center: number, present: boolean) {
    const x = 116, y = center - 28;
    p.box(x - 58, y - 58, 116, 116, 58, present ? '#f9e2a6' : '#edddbc');
    sprite(p, shadow, x, y + 40, 100, 21, .5);
    sprite(p, 'farmWorker' + job * 2, x, y - 2, 102, 102, present ? 1 : .45);
    p.text(jobs[job] + (index + 1), x, center + 66, 27, present ? '#75401f' : '#856f52');
}

export class FarmTraining extends UpgradePanel {
    constructor(readonly area: number, readonly job: Job | 'player') { super(); }

    protected buttons(game: Game) {
        if (this.job === 'player') return playerButtons;
        const team = game.farm.fields[this.area].workers.filter(w => w.job === this.job);
        return team.length === 1 ? hireButtons : staffButtons;
    }

    protected buy(game: Game, row: number) {
        const { area, job } = this, { farm } = game;
        if (job === 'player') return farm.trainPlayer(playerRows[row][0]);
        const buttons = this.buttons(game);
        if (row === buttons.length - 1) return farm.trainField(area, job);
        if (buttons === hireButtons && row === 2) return farm.hire(area, job);
        return farm.trainWorker(area, job, Math.floor(row / 2), row % 2 ? 'skill' : 'speed');
    }

    render(drawing: Brush, game: Game, height: number, bleed: number) {
        const { area, job } = this, { farm, coins } = game;
        if (job === 'player') {
            const { p, top, pressed } = this.frame(drawing, game, height, bleed, '玩家升级',
                (brush, x, y) => sprite(brush, 16, x, y, 85));
            playerRows.forEach(([key, name, unit], i) => {
                const cy = top + playerButtons[i];
                if (i) p.box(70, cy - 84, 610, 3, 1, '#efd7a9');
                playerIcon(p, key, 116, cy);
                upgradeRow(p, cy, name, unit, playerInfo(farm, key), coins, pressed === i);
            });
            return;
        }

        const field = farm.fields[area], team = field.workers.filter(w => w.job === job);
        const { p, top, pressed } = this.frame(drawing, game, height, bleed, field.plot.name,
            (brush, x, y) => produce(brush, area, x, y, 80));
        for (let index = 0; index < 2; index++) {
            const worker = team[index], i = index * 2;
            const y = top + staffButtons[i], y2 = top + staffButtons[i + 1], cy = (y + y2) / 2;
            if (index) p.box(57, cy - 156, 636, 3, 1, '#efd7a9');
            workerPortrait(p, job, index, cy, !!worker);
            if (worker) {
                p.box(192, cy - 1, 488, 2, 1, '#efd7a9');
                upgradeRow(p, y, '移动速度', '%', staffInfo(worker, 'speed'), coins, pressed === i);
                upgradeRow(p, y2, job ? '背包容量' : '收割速度', job ? '份' : '秒',
                    staffInfo(worker, 'skill'), coins, pressed === i + 1);
            } else {
                const count = field.workers.length, vacant = count < field.level;
                p.text('农舍岗位', 212, cy - 32, 32, '#704120', true, 'left');
                p.text(count + ' / ' + field.level, 212, cy + 29, 30, '#805b3c', true, 'left');
                upgradeButton(p, cy, vacant ? hirePrice[job] : 0, vacant && coins >= hirePrice[job],
                    pressed === i, '雇佣', '岗位已满');
            }
        }

        const y = top + staffButtons[4];
        p.box(49, y - 92, 652, 177, 22, '#e1eed0');
        sprite(p, 'rgRail', 116, y - 18, 96, 54);
        sprite(p, 'rgFlowers', 85, y - 5, 47, 37);
        p.text('本田培养', 116, y + 45, 27, '#186447');
        upgradeRow(p, y, job ? '拾取范围' : '收割范围', '', rangeInfo(field, job),
            coins, pressed === (team.length === 1 ? 3 : 4));
    }
}
