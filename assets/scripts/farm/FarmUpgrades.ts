import type { Brush as Drawing } from './FarmSprites';
import type { Game } from '../Game';
import { numberText } from '../Paint';
import { cashIcon } from '../Ui';
import { W } from '../Viewport';
import type { FarmStation, Field } from './Farm';
import { farmBrush } from './FarmFieldArt';
import { spendableCash } from './FarmGrowth';
import type { Option } from './FarmGrowth';
import { rawCosts, recipe } from './FarmLine';
import { machineIcon } from './FarmMachines';
import { produce, shadow, spark, sprite } from './FarmSprites';
import { teamRow, trainingIcon } from './FarmTraining';
import { plate } from './FarmPanel';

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
    const budget = spendableCash(game.cash, game.farm.fields[0].line, purchase ? station : undefined);
    return { options, price, purchase, offset, budget, size, top: (height - size) / 2 };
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

function button(p: Drawing, y: number, cost: number | undefined, budget: number,
                label: string, pressed: boolean, wide = false) {
    const x = wide ? W / 2 : buttonX, w = wide ? 294 : 160;
    const enabled = cost !== undefined && budget >= cost;
    const complete = cost === undefined && !wide;
    const down = enabled && pressed;
    const face = complete ? 'upgradeComplete' : !enabled ? 'upgradeDisabled'
        : down ? 'upgradePressed' : 'upgradeAction';
    const color = enabled ? cream : complete ? '#692f0b' : '#5d4935';
    plate(p, face, x, y + (down ? 5 : 0), w, down ? 100 : 112);
    if (down) y += 6;
    if (cost === undefined) {
        p.text(label, x, y, 31, color, true, 'center', w - 26);
        return;
    }
    p.text(enabled ? label : '钞票不足', wide ? x - 65 : x, wide ? y : y - 16,
        wide ? 30 : 29, color, true, 'center', wide ? 118 : 126);
    const price = numberText(cost), dx = Math.min(42, price.length * 8);
    const cx = wide ? x + 71 : x, cy = wide ? y : y + 18;
    cashIcon(p, cx - dx - 10, cy, wide ? 38 : 33);
    p.text(price, cx + 18, cy, wide ? 29 : 27, enabled ? '#ffed99' : color, true, 'center', 86);
}

function machine(p: Drawing, area: number, action: FarmStation['action'], x: number, y: number) {
    sprite(p, shadow, x, y + 42, 116, 20, .5);
    if (action === 'worker') return sprite(p, 'farmWorker0', x, y, 105);
    if (action === 'unlock') return produce(p, area, x, y, 99);
    if (action !== 'player') machineIcon(p, area, action, x, y - 3, 116);
}

function detail(field: Field, action: FarmStation['action'], buying: boolean) {
    const { plot, line } = field;
    switch (action) {
        case 'unlock': return '第 ' + (plot.area + 1) + ' 区 · ' + plot.crop;
        case 'worker': return '收割、拾取和运送原料';
        case 'mill': return buying ? line.raw + ' 份' + plot.crop + ' → 1 份加工品'
            : '原料 ' + numberText(line.input) + '　加工品 ' + line.output + ' / ' + recipe.capacity;
        case 'packer': return buying ? recipe.box + ' 份加工品装一箱，获得 ' + recipe.box * line.unitPrice + ' 钞票'
            : '待装 ' + numberText(line.packing) + ' 份　已发 ' + numberText(line.boxes) + ' 箱';
        case 'belt': return buying ? '加工机 → 装箱机' : '运输中 ' + line.beltProgress.length + ' 份';
        default: return '';
    }
}

function optionRow(p: Drawing, cy: number, option: Option, budget: number, pressed: boolean, training: boolean) {
    const { key, label, level, max, current, next, cost } = option;
    if (training) trainingIcon(p, key, 116, cy);
    else if (key === 'priceLevel') {
        cashIcon(p, 116, cy, 96);
        sprite(p, spark, 149, cy - 37, 34);
    } else sprite(p, 'skillTimer', 116, cy, 111);
    const full = level >= max;
    p.box(365, cy - 54, 130, 42, 21, full ? '#ffe096' : '#f2dfb6');
    p.text(label, 189, cy - 33, 32, ink, true, 'left', 168);
    p.text(level + ' / ' + max + ' 级', 430, cy - 33, 24, '#79491e');
    if (key === 'priceLevel') {
        const cost = rawCosts[level] + (full ? '' : ' → ' + rawCosts[level + 1]);
        const price = full ? current : current + ' → ' + next;
        p.text('每份耗料  ' + cost, 189, cy + 10, 25, ink, true, 'left', 313);
        p.text('单价  ' + price, 189, cy + 47, 25, green, true, 'left', 313);
    } else {
        p.text(current, 189, cy + 30, 26, full ? green : '#805b3c', true, 'left', full ? 310 : 133);
        if (!full) {
            p.text('→', 344, cy + 30, 32, '#aa8247');
            p.text(next, 370, cy + 30, 27, green, true, 'left', 136);
        }
    }
    button(p, cy, full ? undefined : cost, budget, full ? '满级' : '升级', pressed);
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
            if (target.cost <= layout.budget && game.farm.upgrade(this.station, target.key)) return 'changed';
            return;
        }
        if (pressed !== target) return;
        if (target === 'close' || target === 'outside') return 'close';
        if (layout.price === undefined || layout.price > layout.budget || !game.farm.purchase(this.station)) return;
        return this.station.action === 'worker' ? 'changed' : 'built';
    }

    render(drawing: Drawing, game: Game, height: number, bleed: number) {
        const { area, action } = this.station;
        const { options, price, purchase, offset, budget, size: panelHeight, top } = panel(game, this.station, height);
        const p = farmBrush(drawing), pressed = this.press;
        const field = game.farm.fields[area], player = action === 'player', worker = action === 'worker';
        const title = player || action === 'unlock' ? names[action] : field.plot.name;
        const w = W - 2 * left;
        p.box(0, -bleed, W, height + bleed, 0, '#092b23b8');
        if (budget < game.cash) {
            const first = game.farm.fields[0].line;
            const reserve = first.mill || (area === 0 && action === 'mill') ? '玉米装箱机' : '玉米加工机和装箱机';
            plate(p, 'upgradeWallet', W / 2, top - 50, W - 108, 68);
            p.text('已为' + reserve + '预留 ' + (game.cash - budget) + ' 钞票', W / 2, top - 50, 27,
                cream, true, 'center', W - 164);
        }
        p.box(left + 5, top + 10, w - 10, panelHeight - 1, 24, '#23130770');
        plate(p, 'upgradePanel', W / 2, top + panelHeight / 2, w, panelHeight);

        const y = top + closeY;
        plate(p, 'upgradeTitle', W / 2, y + 3, W - 104, 103);
        plate(p, 'upgradeWallet', 486, y, 222, 68);
        const closing = pressed === 'close';
        sprite(p, 'upgradeClose', closeX, y + (closing ? 4 : 0), closing ? 61 : 71);
        if (player) sprite(p, 16, 117, y, 81);
        else produce(p, area, 117, y, 76);
        p.text(title, 166, y, 38, cream, true, 'left', 201);
        const balance = numberText(game.cash);
        cashIcon(p, 479 - Math.min(69, balance.length * 9), y, 46);
        p.text(balance, 510, y, 29, '#ffeb9a', true, 'center', 142);
        p.text('×', closeX, y + (closing ? 2 : -2), closing ? 42 : 48, cream);

        const cy = top + firstRow;
        if (worker && !purchase) {
            teamRow(p, field.workers.length, cy);
            button(p, cy, price, budget, price === undefined ? '已满员' : '雇佣', pressed === 'purchase');
        } else if (!player) {
            plate(p, 'upgradeInset', W / 2, cy, 644, 154);
            machine(p, area, action, 139, cy);
            p.text(action === 'unlock' ? field.plot.name : names[action], 231, cy - 29, 34, ink, true, 'left');
            p.text(detail(field, action, purchase), 231, cy + 28, 27, green, true, 'left', 450);
            if (purchase) {
                const label = worker ? '确认雇佣' : action === 'unlock' ? '确认解锁' : '确认购买';
                button(p, top + 355, price, budget, price === undefined ? '暂不可用' : label, pressed === 'purchase', true);
            }
        }
        options.forEach((option, i) => {
            const y = cy + (offset + i) * spacing;
            if (i) p.box(70, y - spacing / 2, W - 140, 3, 1, '#efd7a9');
            optionRow(p, y, option, budget, typeof pressed === 'object' && pressed.key === option.key, player || worker);
        });
    }
}
