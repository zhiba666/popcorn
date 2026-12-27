import type { Brush } from './FarmSprites';
import type { Drawing } from '../Decor';
import type { Game } from '../Game';
import { geneCost, shotOdds } from '../BoardSupply';
import { numberText } from '../Paint';
import { cashIcon, closeButton } from '../Ui';
import { W } from '../Viewport';
import { maxGene } from '../workshop/Factory';
import { farmToSupply, workerStations, type FarmStation } from './Farm';
import { farmBrush } from './FarmFieldArt';
import { spendableCash, trainingOptions } from './FarmGrowth';
import type { Option } from './FarmGrowth';
import { rawCosts, recipe } from './FarmLine';
import { machineIcon } from './FarmMachines';
import { produce, shadow, spark, sprite } from './FarmSprites';
import { queueSummary, teamAt, teamPicker, teamRow, teamsHeight, trainingIcon } from './FarmTraining';
import { plate } from './FarmPanel';

const buttonX = 615, buttonW = 182, buttonH = 94, closeX = 681, header = 96;
const ink = '#542f1e', green = '#186447', cream = '#fff7df';
type Action = 'close' | 'outside' | 'hire' | 'gene' | Option | FarmStation;

function geneUpgrade(game: Game, station: FarmStation) {
    if (station.action !== 'mill' || !game.farm.fields[station.area].line.mill) return;
    // Corn and rice supply the two plain products. The six other ingredients
    // each share one set of shot probabilities between popcorn and rice cakes.
    const flavour = farmToSupply[station.area] - 2;
    if (flavour < 0) return;
    const level = game.supply.state.genes[flavour];
    const locked = !game.supply.canModify(flavour, game.day) ? '第 2 天开放' : game.settling ? '请先结算' : undefined;
    const cost = level < maxGene ? geneCost[level - 1] : undefined;
    return { flavour, level, cost, locked };
}

// Show the marker only when a button in this mill's drawer is actionable.
export function canUpgradeMill(game: Game, station: FarmStation) {
    const farm = game.farm;
    if (station.action !== 'mill' || !farm.fields[station.area].open) return false;
    const budget = spendableCash(game.cash, farm.fields[0].line);
    if (farm.options(station).some(o => o.level < o.max && o.cost <= budget)) return true;
    const gene = geneUpgrade(game, station);
    return !!gene && !gene.locked && gene.cost !== undefined && gene.cost <= game.genes;
}

function panel(game: Game, station: FarmStation, bottom: number, progress: number) {
    const farm = game.farm, field = farm.fields[station.area];
    const office = station.action === 'worker' || station.action === 'loader';
    const preview = station.action === 'worker' && !field.workers.length;
    const options = preview ? trainingOptions(field.training, true) : farm.options(station);
    const price = farm.price(station);
    const offset = 1;
    const budget = spendableCash(game.cash, farm.fields[0].line);
    const head = header + 4 + (budget < game.cash ? 38 : 0);
    const inset = head + (office ? teamsHeight : 0);
    const gene = geneUpgrade(game, station);
    // Do not move the selector or camera when switching between crews and dispatch.
    const rows = office ? 4 : options.length + offset + Number(!!gene);
    const spacing = Math.max(104, Math.min(138, Math.floor((bottom * (office ? .58 : .51) - inset - 12) / rows)));
    const size = inset + rows * spacing + 12;
    const top = bottom - size * progress;
    return { progress, top, bottom, size, options, price, offset, budget, spacing, gene, office, preview,
        teamsTop: top + head,
        firstRow: top + inset + spacing / 2 };
}
type Panel = ReturnType<typeof panel>;

function hit(x: number, y: number, layout: Panel): Action | undefined {
    if (x < 0 || x > W || y < 0 || y >= layout.bottom) return;
    if (y < layout.top) return 'outside';
    if (Math.abs(x - closeX) <= 44 && Math.abs(y - layout.top - header / 2) <= 44) return 'close';
    if (layout.progress < 1) return;
    if (layout.office && y >= layout.teamsTop && y < layout.teamsTop + teamsHeight)
        return teamAt(x, y - layout.teamsTop);
    if (Math.abs(x - buttonX) > buttonW / 2) return;
    const { firstRow, spacing } = layout;
    const row = Math.round((y - firstRow) / spacing);
    if (Math.abs(y - (firstRow + row * spacing)) > buttonH / 2) return;
    if (row === 0 && layout.price !== undefined) return 'hire';
    if (layout.preview) return;
    if (layout.gene && row === layout.offset + layout.options.length) return 'gene';
    return layout.options[row - layout.offset];
}

function button(p: Brush, y: number, cost: number | undefined, budget: number,
                label: string, pressed: boolean, currency: 'cash' | 'genes' | 'deposit' = 'cash', locked?: string) {
    const x = buttonX, w = buttonW;
    const enabled = !locked && cost !== undefined && (currency === 'deposit' ? budget > 0 : budget >= cost);
    const complete = cost === undefined;
    const down = enabled && pressed;
    const face = complete ? 'upgradeComplete' : !enabled ? 'upgradeDisabled'
        : down ? 'upgradePressed' : 'upgradeAction';
    const color = enabled ? cream : complete ? '#692f0b' : '#5d4935';
    plate(p, face, x, y + (down ? 3 : 0), w, down ? buttonH - 6 : buttonH);
    if (down) y += 4;
    if (cost === undefined || locked) {
        p.text(locked ?? label, x, y, locked ? 26 : 31, color, true, 'center', w - 26);
        return;
    }
    const shortage = currency === 'genes' ? '道具不足' : '钞票不足';
    p.text(enabled ? label : shortage, x, y - 17, 28, color, true, 'center', 138);
    const price = numberText(cost), dx = Math.min(42, price.length * 8);
    const cy = y + 18;
    if (currency === 'genes') p.art('navigation', 1, x - dx - 10, cy, 32);
    else cashIcon(p, x - dx - 10, cy, 31);
    p.text(price, x + 18, cy, 26, enabled ? '#ffed99' : color, true, 'center', 106);
}

function rowTitle(p: Brush, label: string, titleY: number, level: number, max: number) {
    p.text(label, 165, titleY, 31, ink, true, 'left', 168);
    p.box(350, titleY - 18, 134, 36, 18, level >= max ? '#ffe096' : '#f2dfb6');
    p.text(level + ' / ' + max + ' 级', 417, titleY, 23, '#79491e');
}

function geneRow(p: Brush, cy: number, gene: NonNullable<Panel['gene']>, balance: number, pressed: boolean) {
    const { level, cost, locked } = gene;
    p.art('navigation', 1, 94, cy, 92);
    rowTitle(p, '基因改造', cy - 37, level, maxGene);
    const current = shotOdds(level), next = cost === undefined ? current : shotOdds(level + 1);
    // Show the newly unlocked tier, or the chance increase at the current cap.
    let tier = next.length - 1;
    while (tier > 0 && !next[tier]) --tier;
    const chance = current[tier] + '%' + (cost === undefined ? '' : ' → ' + next[tier] + '%');
    p.text((tier + 1) + '级发射概率  ' + chance, 165, cy + 5, 24, ink, true, 'left', 340);
    const usage = rawCosts[level - 1] + (cost === undefined ? '' : ' → ' + rawCosts[level]);
    p.text('每份耗料 ' + usage, 165, cy + 39, 23, green, true, 'left', 174);
    p.text('道具 ' + numberText(balance), 505, cy + 39, 23, green, true, 'right', 152);
    button(p, cy, cost, balance, cost === undefined ? '满级' : '改造', pressed, 'genes', locked);
}

function optionRow(p: Brush, cy: number, option: Option, budget: number, pressed: boolean,
                   training: boolean, preview: boolean) {
    const { key, label, level, max, current, next, cost } = option;
    if (training) trainingIcon(p, key, 94, cy);
    else if (key === 'priceLevel') {
        cashIcon(p, 94, cy, 88);
        sprite(p, spark, 128, cy - 32, 30);
    } else sprite(p, 'skillTimer', 94, cy, 96);
    const full = level >= max;
    const titleY = cy - (key === 'priceLevel' ? 37 : 21);
    rowTitle(p, label, titleY, level, max);
    if (key === 'priceLevel') {
        const price = full ? current : current + ' → ' + next;
        p.text('单价  ' + price, 165, cy + 5, 25, ink, true, 'left', 340);
        p.text(full ? '售价已满级' : '第 ' + (Math.floor(level / 10) + 1) * 10 + ' 级售价 ×2',
            165, cy + 40, 25, green, true, 'left', 340);
    } else {
        p.text(current, 165, cy + 22, 26, full ? green : '#805b3c', true, 'left', full ? 330 : 143);
        if (!full) {
            p.text('→', 326, cy + 21, 32, '#aa8247');
            p.text(next, 358, cy + 22, 27, green, true, 'left', 146);
        }
    }
    button(p, cy, full ? undefined : cost, budget, full ? '满级' : '升级', pressed, 'cash', preview ? '待雇佣' : undefined);
}

export class FarmUpgrades {
    private press?: { action: Action; x: number; y: number };
    private slide = 0;
    closing = false;
    private station: FarmStation;
    constructor(station: FarmStation) {
        this.station = station.action === 'office' ? workerStations[0] : station;
    }

    advance(dt: number) {
        this.slide = Math.max(0, Math.min(1, this.slide + dt / (this.closing ? -.20 : .26)));
        return this.closing && this.slide === 0;
    }

    layout(game: Game, bottom: number) {
        const t = this.slide;
        return panel(game, this.station, bottom, t * t * (3 - 2 * t));
    }

    down(x: number, y: number, bottom: number, game: Game) {
        const action = !this.closing && hit(x, y, this.layout(game, bottom));
        this.press = action ? { action, x, y } : undefined;
    }

    move(x: number, y: number) {
        const start = this.press;
        if (start?.action === 'outside' && Math.hypot(start.x - x, start.y - y) > 18) this.cancel();
        if (start?.action === 'close') {
            start.x = x;
            start.y = y;
        }
    }

    cancel() {
        this.press = undefined;
    }

    up(x: number, y: number, bottom: number, game: Game): 'changed' | 'gene' | 'denied' | 'close' | 'touch' | undefined {
        this.move(x, y);
        const pressed = this.press?.action;
        this.cancel();
        if (!pressed) return;
        const layout = this.layout(game, bottom);
        const target = hit(x, y, layout);
        if (typeof target === 'object') {
            if ('area' in target) {
                if (target !== pressed || target === this.station) return;
                if (!game.farm.fields[target.area].open) return 'denied';
                this.station = target;
                return 'touch';
            }
            if (typeof pressed !== 'object' || !('key' in pressed) || pressed.key !== target.key || target.level >= target.max) return;
            if (target.cost <= layout.budget && game.farm.upgrade(this.station, target.key)) return 'changed';
            return 'denied';
        }
        if (pressed !== target) return;
        if (target === 'gene') {
            if (layout.gene && game.farm.station === this.station && game.modify(layout.gene.flavour)) return 'gene';
            return 'denied';
        }
        if (target === 'close' || target === 'outside') {
            this.closing = true;
            return 'close';
        }
        if (layout.price === undefined || !game.farm.startFunding(this.station)) return 'denied';
        this.closing = true;
        return 'close';
    }

    render(drawing: Drawing, game: Game, layout: Panel) {
        const { top, bottom, progress } = layout;
        if (!progress) return;
        if (progress < 1 && drawing.reveal) {
            drawing.reveal([[0, top], [W, top], [W, bottom], [0, bottom]], 0,
                p => this.draw(p, game, layout));
        } else this.draw(drawing, game, layout);
    }

    private draw(drawing: Brush, game: Game, layout: Panel) {
        const { area, action } = this.station;
        const { options, price, offset, budget, size, top, spacing, firstRow: cy } = layout;
        const p = farmBrush(drawing), pressed = this.press?.action;
        const field = game.farm.fields[area], loader = action === 'loader', worker = action === 'worker';
        const title = layout.office ? '员工管理间' : field.plot.name;
        // Continue the wooden sides behind the tab rail, with the top edge under the title.
        plate(p, 'upgradePanel', W / 2, top + size / 2 + 46, W + 16, size);
        const y = top + header / 2;
        plate(p, 'upgradeTitle', W / 2, y, W + 6, header);
        plate(p, 'upgradeWallet', 499, y, 236, 64);
        const closing = this.press?.action === 'close' && hit(this.press.x, this.press.y, layout) === 'close';
        closeButton(p, closeX, y, closing);
        if (layout.office) sprite(p, 'farmWorker0', 88, y, 72);
        else produce(p, area, 88, y, 70);
        p.text(title, 143, y, 36, cream, true, 'left', 226);
        const balance = numberText(game.cash);
        cashIcon(p, 488 - Math.min(68, balance.length * 9), y, 46);
        p.text(balance, 522, y, 29, '#ffeb9a', true, 'center', 142);
        if (budget < game.cash) {
            p.text('已为玉米加工机预留 ' + (game.cash - budget) + ' 钞票', W / 2, top + header + 23,
                24, '#8e4c1a', true, 'center', W - 104);
        }
        if (layout.office) teamPicker(p, game.farm, layout.teamsTop, this.station,
            typeof pressed === 'object' && 'area' in pressed ? pressed : undefined);
        if (worker) {
            teamRow(p, field.workers.length, cy);
            button(p, cy, price, budget, price === undefined ? '已满员' : '雇佣', pressed === 'hire', 'deposit');
        } else if (loader) {
            plate(p, 'upgradeInset', 278, cy, 496, 104);
            sprite(p, 'farmWorker0', 105, cy, 84);
            p.text('装货员', 175, cy - 19, 31, ink, true, 'left');
            p.text(game.farm.loader ? '自动装货' : '手动装货', 175, cy + 21, 25, green, true, 'left', 330);
            button(p, cy, price, budget, game.farm.loader ? '已雇佣' : '雇佣', pressed === 'hire', 'deposit');
            queueSummary(p, game.farm, cy + 2.5 * spacing, 2 * spacing - 15);
        } else if (action === 'mill') {
            const line = field.line;
            plate(p, 'upgradeInset', W / 2, cy, 690, 124);
            sprite(p, shadow, 107, cy + 41, 108, 19, .5);
            machineIcon(p, area, action, 107, cy - 3, 98);
            p.text('加工机', 183, cy - 23, 32, ink, true, 'left');
            p.text('每份耗料 ' + line.raw, 680, cy - 23, 25, ink, true, 'right', 250);
            p.text('原料 ' + numberText(line.input) + '　加工品 ' + line.output + ' / ' + recipe.capacity,
                183, cy + 23, 26, green, true, 'left', 510);
        }
        options.forEach((option, i) => {
            const y = cy + (offset + i) * spacing;
            if (i) p.box(52, y - spacing / 2, W - 104, 3, 1, '#efd7a9');
            optionRow(p, y, option, budget, typeof pressed === 'object' && 'key' in pressed && pressed.key === option.key,
                worker, layout.preview);
        });
        if (layout.gene) {
            const y = cy + (offset + options.length) * spacing;
            p.box(52, y - spacing / 2, W - 104, 3, 1, '#efd7a9');
            geneRow(p, y, layout.gene, game.genes, pressed === 'gene');
        }
    }
}
