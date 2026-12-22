import type { Brush } from './FarmSprites';
import type { Game } from '../Game';
import { cashIcon } from '../Ui';
import { numberText } from '../Paint';
import { W } from '../Viewport';
import type { FarmStation, Field } from './Farm';
import { farmBrush } from './FarmFieldArt';
import { construction, type Option } from './FarmGrowth';
import { recipe } from './FarmLine';
import { packet } from './FarmMachines';
import { produce, shadow, spark, sprite } from './FarmSprites';
import { teamRow, trainingIcon } from './FarmTraining';

const buttonX = 604, closeX = 652, closeY = 70, left = 28;
const ink = '#542f1e', green = '#186447', cream = '#fff7df';
const spacing = 166, firstRow = 217;
const names = {
    unlock: '解锁区域', worker: '雇佣工人', mill: '加工机', packer: '装箱机', belt: '传送带',
    player: '玩家升级',
};
type Action = 'close' | 'outside' | 'purchase' | Option;

function panel(game: Game, station: FarmStation, height: number) {
    const options = game.farm.options(station), price = game.farm.price(station);
    const purchase = !options.length;
    const offset = station.action === 'player' ? 0 : 1;
    const size = purchase ? 452 : 164 + (options.length + offset) * spacing;
    return { options, price, purchase, offset, size, top: (height - size) / 2 };
}
type Panel = ReturnType<typeof panel>;

function hit(x: number, y: number, layout: Panel): Action | undefined {
    y -= layout.top;
    if (x < left || x > W - left || y < 0 || y > layout.size) return 'outside';
    if (Math.abs(x - closeX) <= 44 && Math.abs(y - closeY) <= 43) return 'close';
    // Keep the initial hire confirmation clear of all subsequent upgrade buttons.
    if (layout.purchase) {
        if (Math.abs(x - W / 2) <= 147 && Math.abs(y - 355) <= 57) return 'purchase';
        return;
    }
    if (Math.abs(x - buttonX) > 80) return;
    const row = Math.round((y - firstRow) / spacing);
    if (Math.abs(y - (firstRow + row * spacing)) > 56) return;
    if (row === 0 && layout.price !== undefined) return 'purchase';
    return layout.options[row - layout.offset];
}

function button(p: Brush, y: number, cost: number | undefined, coins: number,
                label: string, pressed: boolean, wide = false) {
    const x = wide ? W / 2 : buttonX, w = wide ? 294 : 160;
    const enabled = cost !== undefined && coins >= cost;
    const color = enabled ? cream : '#69563d';
    p.box(x - w / 2, y - 52, w, 108, 25, enabled ? '#155a3d' : '#9e8666');
    if (enabled && pressed) y += 5;
    p.box(x - w / 2 + 3, y - 49, w - 6, 96, 22, enabled ? '#7ce09a' : '#f7ebd0');
    p.box(x - w / 2 + 3, y - 43, w - 6, 90, 20, enabled ? '#27855a' : '#d9ccaf');
    if (cost === undefined) {
        p.text(label, x, y, 31, color);
        return;
    }
    p.text(enabled ? label : '金币不足', wide ? x - 62 : x, wide ? y : y - 21, wide ? 32 : 30, color);
    const price = numberText(cost), dx = Math.min(45, price.length * 8);
    const cx = wide ? x + 75 : x, cy = wide ? y : y + 21;
    p.art('icons', 0, cx - dx - 7, cy - 4, wide ? 45 : 40);
    p.text(price, cx + 19, cy, wide ? 30 : 27, color, true, 'center', 90);
}

function machine(p: Brush, area: number, action: FarmStation['action'], x: number, y: number) {
    sprite(p, shadow, x, y + 42, 116, 20, .5);
    if (action === 'worker') return sprite(p, 'farmWorker0', x, y, 105);
    if (action === 'unlock') return produce(p, area, x, y, 99);
    if (action === 'belt') {
        packet(p, area, x, y - 18, 57);
        p.box(x - 59, y + 10, 118, 38, 18, '#344b5d');
        for (let i = -1; i <= 1; i++) {
            p.box(x - 13 + i * 35, y + 15, 26, 26, 13, '#b4d6e4');
            p.box(x - 6 + i * 35, y + 22, 12, 12, 6, '#537687');
        }
        return;
    }
    const mill = action === 'mill';
    p.box(x - 47, y - 18, 94, 63, 11, mill ? '#185c46' : '#a44a28');
    p.box(x - 43, y - 14, 86, 50, 8, mill ? '#39af7d' : '#ef8143');
    p.box(x - 35, y + 4, 70, 25, 7, '#593623');
    p.box(x - 26, y + 10, 52, 12, 5, '#ffe198');
    if (mill) {
        produce(p, area, x, y - 30, 62);
        p.path?.([[x - 42,y - 31],[x + 42,y - 31],[x + 24,y - 9],[x - 24,y - 9]], '#dfa035', 0);
        p.box(x - 46, y - 37, 92, 11, 5, '#ffdc6a');
    } else {
        p.box(x - 35, y - 53, 70, 46, 5, '#a56a31');
        p.box(x - 32, y - 50, 64, 40, 3, '#f3bf79');
        p.box(x - 7, y - 50, 14, 24, 1, '#ffe3ac');
    }
}

function detail(field: Field, action: FarmStation['action'], buying: boolean) {
    const { plot, line } = field;
    switch (action) {
        case 'unlock': return '第 ' + (plot.area + 1) + ' 区 · ' + plot.crop;
        case 'worker': return field.workers.length + ' / ' + construction.worker.length + ' 人';
        case 'mill': return buying ? recipe.raw + ' 份' + plot.crop + ' → 1 份加工品'
            : '原料 ' + numberText(line.input) + '　加工品 ' + line.output + ' / ' + recipe.capacity;
        case 'packer': return buying ? recipe.box + ' 份加工品 → 1 箱'
            : '待装 ' + numberText(line.packing) + ' 份　已发 ' + numberText(line.boxes) + ' 箱';
        case 'belt': return buying ? '加工机 → 装箱机' : '运输中 ' + line.beltProgress.length + ' 份';
        default: return '';
    }
}

function optionRow(p: Brush, cy: number, option: Option, coins: number, pressed: boolean, training: boolean) {
    const { key, label, level, max, current, next, cost } = option;
    if (training) trainingIcon(p, key, 116, cy);
    else {
        const price = key === 'priceLevel';
        p.box(63, cy - 53, 106, 106, 53, '#f8e8bd');
        if (price) {
            cashIcon(p, 116, cy, 87);
            sprite(p, spark, 142, cy - 33, 34);
        } else {
            p.box(79, cy - 37, 74, 74, 37, green);
            p.box(86, cy - 30, 60, 60, 30, cream);
            p.path?.([[116,cy - 21],[116,cy],[132,cy + 9]], green, 6);
        }
    }
    const full = level >= max;
    p.box(365, cy - 54, 130, 42, 21, full ? '#ffe096' : '#f2dfb6');
    p.text(label, 189, cy - 33, 32, ink, true, 'left', 168);
    p.text(level + ' / ' + max + ' 级', 430, cy - 33, 24, '#79491e');
    p.text(current, 189, cy + 30, 26, full ? green : '#805b3c', true, 'left', full ? 310 : 133);
    if (!full) {
        p.text('→', 344, cy + 30, 32, '#aa8247');
        p.text(next, 370, cy + 30, 27, green, true, 'left', 136);
    }
    button(p, cy, full ? undefined : cost, coins, full ? '满级' : '升级', pressed);
}

export class FarmUpgrades {
    private press?: Action;
    constructor(private readonly station: FarmStation) {}

    down(x: number, y: number, height: number, game: Game) {
        this.press = hit(x, y, panel(game, this.station, height));
    }

    cancel() {
        this.press = undefined;
    }

    up(x: number, y: number, height: number, game: Game) {
        const pressed = this.press, layout = panel(game, this.station, height);
        this.cancel();
        if (!pressed) return;
        const target = hit(x, y, layout);
        if (typeof target === 'object') {
            if (typeof pressed !== 'object' || pressed.key !== target.key || target.level >= target.max) return;
            if (target.cost <= game.coins && game.farm.upgrade(this.station, target.key)) return 'changed';
            return;
        }
        if (pressed !== target) return;
        if (target === 'close' || target === 'outside') return 'close';
        if (layout.price === undefined || layout.price > game.coins || !game.farm.purchase(this.station)) return;
        return this.station.action === 'worker' ? 'changed' : 'built';
    }

    render(drawing: Brush, game: Game, height: number, bleed: number) {
        const { area, action } = this.station;
        const { options, price, purchase, offset, size: panelHeight, top } = panel(game, this.station, height);
        const p = farmBrush(drawing), pressed = this.press;
        const field = game.farm.fields[area], player = action === 'player', worker = action === 'worker';
        const title = player || action === 'unlock' ? names[action] : field.plot.name;
        const w = W - 2 * left;
        p.box(0, -bleed, W, height + bleed, 0, '#092b23b8');
        p.box(left, top + 9, w, panelHeight, 38, '#492414');
        p.box(left, top, w, panelHeight, 38, '#904722');
        p.box(left + 5, top + 5, w - 10, panelHeight - 10, 33, '#f6bb66');
        p.box(left + 11, top + 11, w - 22, panelHeight - 22, 27, cream);

        const y = top + closeY;
        p.box(49, y - 49, W - 98, 102, 22, '#134834');
        p.box(49, y - 49, W - 98, 96, 22, green);
        p.box(376, y - 29, 210, 58, 29, '#103f31');
        p.box(closeX - 33, y - 34, 66, 69, 21, '#82341f');
        p.box(closeX - 33, y - 34, 66, 63, 21, '#ffb06f');
        p.box(closeX - 33, y - 30, 66, 60, 20, pressed === 'close' ? '#b64227' : '#d85833');
        if (player) sprite(p, 16, 106, y - 1, 85);
        else produce(p, area, 106, y - 1, 80);
        p.text(title, 166, y, 38, cream, true, 'left', 201);
        p.art('icons', 0, 399, y - 6, 69);
        p.text(numberText(game.coins), 499, y, 29, '#ffeb9a', true, 'center', 146);
        p.text('×', closeX, y - 2, 47, cream);

        const cy = top + firstRow;
        if (worker && !purchase) {
            teamRow(p, field.workers.length, cy);
            button(p, cy, price, game.coins, price === undefined ? '已满员' : '雇佣', pressed === 'purchase');
        } else if (!player) {
            p.box(49, cy - 74, 652, 148, 22, '#e1eed0');
            machine(p, area, action, 139, cy);
            p.text(action === 'unlock' ? field.plot.name : names[action], 231, cy - 29, 34, ink, true, 'left');
            p.text(detail(field, action, purchase), 231, cy + 28, 27, green, true, 'left', 450);
            if (purchase) {
                const label = worker ? '确认雇佣' : action === 'unlock' ? '确认解锁' : '确认购买';
                button(p, top + 355, price, game.coins, price === undefined ? '暂不可用' : label, pressed === 'purchase', true);
            }
        }
        options.forEach((option, i) => {
            const y = cy + (offset + i) * spacing;
            if (i) p.box(70, y - spacing / 2, W - 140, 3, 1, '#efd7a9');
            optionRow(p, y, option, game.coins, typeof pressed === 'object' && pressed.key === option.key, player || worker);
        });
    }
}
