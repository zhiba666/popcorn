import { supplies as crops, machineNames, machineProducts as productTitles } from '../Config';
import { shotOdds } from '../BoardSupply';
import type { Game } from '../Game';
import { factoryGoodsArt as goodsArt, machineIcon, numberText, supplyIcon } from '../Paint';
import type { Paint } from '../Paint';
import type { GameCue } from '../SoundDesign';
import { caramel, closeButton, cocoa, ivory, leaf, meter } from '../Ui';
import type { Hit } from '../Ui';
import { recipe } from './Factory';
import type { Upgrade } from './Factory';
import { flavour, seriesOf } from './WorkshopLayout';
import type { WorkshopMotion } from './WorkshopMotion';

type Load = { running: boolean; position: number; amount: number };
export type Panel = { id: number; load?: Load; product?: number; returnTo?: number };
export type Slide = (x: number, y: number, w: number, h: number, move: (x: number) => void) => void;
type Feedback = (message: string) => void;
type Actions = {
    closePressed?: boolean;
    cue?(event: GameCue, variant?: number): void;
    motion?: WorkshopMotion;
    focus?: (id: number) => void;
    visitFarm?: () => void;
    locate?: (product: number) => void;
    slide?: Slide;
};
type Card = { p: Paint; g: Game; panel: Panel; hit: Hit; feedback: Feedback; y: number; actions: Actions };

const left = 74, width = 602, right = left + width;
const muted = '#806347', warning = '#ad341c';
const count = (values: number[]) => values.reduce((sum, n) => sum + n, 0);
const rounded = (n: number) => Math.round(n * 100) / 100;

// The same geometry is also used by the plain Paint host without sprites.
const enamel = {
    console: '#fff3ce', socket: '#f7da9d', cubby: '#7c381e', selected: '#e3f9bd',
    load: '#087859', return: '#ffdfa1', invest: '#ffbd32', unavailable: '#e3cfaf',
    tealHeader: '#075550', redHeader: '#971f14',
};
function plate(p: Paint, key: keyof typeof enamel, x: number, y: number, w: number, h: number) {
    if (p.workshopArt) p.workshopArt(key, x + w/2, y + h/2, w, h);
    else p.box(x, y, w, h, Math.min(20, h/2), enamel[key]);
}

function control(c: Card, label: string, x: number, y: number, w: number, run: () => void,
    enabled: boolean, tone: 'load' | 'return' | 'invest' = 'load', size = 26, h = 78) {
    plate(c.p, enabled ? tone : 'unavailable', x, y, w, h);
    const ink = !enabled ? muted : tone === 'load' ? '#fffef3' : cocoa;
    c.p.text(label, x + w/2, y + h/2 - 3, size, ink, true, 'center', w - 24);
    if (enabled) c.hit(x, y, w, h, run);
    else if (c.actions.cue) c.hit(x, y, w, h, () => c.actions.cue?.('denied'));
}

function portrait(c: Card, id: number, x: number, y: number, size: number) {
    const { p, g, actions: { motion } } = c, speed = g.factory.state.units[id]?.speed ?? 0;
    const pose = motion?.pose(id, speed);
    const w = size * (pose?.scale ?? 1);
    const cy = y + (size-w)/2 - (pose?.lift ?? 0)*.44;
    if (p.workshopArt && (id === 16 || id === 17)) p.workshopArt('parcelBelt', x, cy, w, w*.88, true);
    else machineIcon(p, id, x, cy, w, pose?.speed ?? speed);
    if (pose && pose.shine > .01 && p.workshopArt) {
        const r = pose.shine * 56;
        p.workshopArt('spark', x + size*.34, y - size*.31, r, r);
        p.workshopArt('spark', x - size*.42, y + size*.16, r*.65, r*.65);
    }
}

function title(c: Card, id: number, description: string, progress?: number) {
    const { p, y } = c;
    const teal = id === 18 || (id !== 19 && seriesOf(id) === 1);
    plate(p, teal ? 'tealHeader' : 'redHeader', 32, y + 8, 686, 129);
    p.workshopArt?.('port', 128, y + 73, 134, 134);
    portrait(c, id, 128, y + 72, 101);
    p.text(machineNames[id], 211, y + 53, 36, ivory, true, 'left', 363);
    p.text(description, 212, y + 96, 23, '#ffe7a1', true, 'left', 363);
    if (progress !== undefined) meter(p, left + 8, y + 145, width - 16, progress, 14);
}

function upgrade(c: Card, id: number, k: Upgrade, y: number) {
    const { p, g, hit, feedback } = c, f = g.factory;
    const cost = f.cost(id, k), maxed = !Number.isFinite(cost), enough = g.coins >= cost;
    const click = k === 'click', belt = id >= 16;
    const name = click ? '点击效率' : belt ? '传送速度' : id >= 14 ? '包装速度' : '加工速度';
    const rate = (step: number) => click ? rounded(f.clickRate(id, step) * 100) + '%' :
        String(rounded(f.rate(id, step)));
    const detail = rate(0) + (maxed ? '' : ' → ' + rate(1)) +
        (click ? ' / 次' : belt ? ' 像素/秒' : ' 秒/件');
    p.workshopArt?.(click ? 'tapHand' : 'speedDial', left + 33, y + 49, 58, 61, true);
    p.text(name, left + 75, y + 27, 23, caramel, true, 'left');
    p.text(detail, left + 75, y + 65, 25, cocoa, true, 'left', 279);
    if (maxed) {
        p.workshopArt?.('check', right - 172, y + 48, 42, 42);
        p.text('已满级', right - 97, y + 48, 26, leaf);
        return;
    }
    const x = right - 233;
    plate(p, enough ? 'invest' : 'unavailable', x, y + 8, 233, 82);
    const cy = y + (enough ? 46 : 33);
    p.art('icons', 0, x + 32, cy, 39);
    p.text(numberText(cost), x + 103, cy, 25, cocoa, true, 'center', 100);
    p.text(click ? '强化' : '提速', x + 187, cy, 24, cocoa);
    if (!enough) {
        p.text('还差 ' + numberText(cost - g.coins) + ' 金币', x + 116, y + 65, 20, warning,
            true, 'center', 213);
        if (c.actions.cue) hit(x, y + 8, 233, 82, () => c.actions.cue?.('denied'));
        return;
    }
    hit(x, y + 8, 233, 82, () => {
        const previous = f.state.units[id].speed;
        if (!g.upgrade(id, k)) return c.actions.cue?.('denied');
        c.actions.motion?.install(id, k, previous);
        c.actions.cue?.('enhance');
        feedback(name + '已升级');
    });
}

// Production creates one unit. Its board level is rolled only when fired.
function ingredients({ p, panel: { id }, g, y, actions, hit }: Card) {
    const { supplies } = g.factory.state, inputs = recipe(id);
    const top = y + 177, single = inputs.length === 1;
    const slot = single ? 242 : 176;
    const spacing = single ? 302 : 213;
    const start = 375 - spacing * inputs.length/2;
    for (let i = 0; i <= inputs.length; ++i) {
        const x = start + i*spacing, ingredient = inputs[i], output = i === inputs.length;
        const missing = !output && !supplies[ingredient];
        plate(p, 'socket', x - slot/2, top, slot, 164);
        if (i) p.text(output ? '→' : '+', x - spacing/2, top + 75, 31, caramel);
        if (output) goodsArt(p, id, 1, x, top + 52, 83);
        else {
            supplyIcon(p, ingredient, x, top + 52, 81);
            if (ingredient >= 8 && actions.focus) hit(x - slot/2, top, slot, 164, () => actions.focus!(ingredient - 8));
            else if (ingredient < 8 && actions.visitFarm) hit(x - slot/2, top, slot, 164, actions.visitFarm);
        }
        p.text(output ? productTitles[id] : crops[ingredient], x, top + 108, 22, cocoa, true, 'center', slot-13);
        const value = output ? (single ? '1 份' : '1 件') : '库存 ' + numberText(supplies[ingredient]);
        p.text(value, x, top + 138, 22, missing ? warning : leaf, true, 'center', slot-14);
    }
}

function divider(p: Paint, y: number) {
    p.box(left + 6, y, width - 12, 2, 1, '#c58b464d');
    p.box(left + 6, y + 2, width - 12, 2, 1, '#fffff3bb');
}

function loadSlider(c: Card) {
    const { g, p, y, panel, feedback } = c, { id } = panel;
    const f = g.factory, unit = f.state.units[id], running = !!unit.job;
    const available = f.maxFill(id), queued = unit.queued;
    // While running, the two halves use independent limits. Only unstarted
    // portions can be returned. An empty machine uses the full rail for filling.
    const selection = panel.load?.running === running ? panel.load : undefined;
    const position = selection?.position ?? (running ? .5 : 1);
    const take = running && position < .5, neutral = running && position === .5;
    const limit = take ? queued : available;
    const amount = neutral ? queued + 1 : position === 1 ? limit : Math.min(limit, selection?.amount ?? limit);
    const top = y + 357, start = left + 41, length = width - 82;
    const cy = top + 46, cx = start + position * length;
    plate(p, 'cubby', left, top, width, 94);
    meter(p, start, cy - 12, length, position, 24);
    if (running) p.box(373, cy - 17, 4, 34, 2, '#ffedb0');
    p.box(cx - 31, cy - 29, 62, 64, 30, '#532611');
    p.box(cx - 28, cy - 28, 56, 57, 28, '#d17513');
    p.box(cx - 28, cy - 29, 56, 53, 26, '#fff4a9');
    p.box(cx - 24, cy - 23, 48, 45, 22, '#ffbf37');
    for (const dx of [-8, 0, 8]) p.box(cx + dx - 2, cy - 11, 4, 22, 2, '#904914');
    c.actions.slide?.(left, top, width, 94, x => {
        if (running !== !!unit.job) return;
        const snap = 10, distance = Math.max(0, Math.min(length, x - start));
        const offset = distance - length / 2;
        const previous = panel.load?.running === running ? panel.load.position : running ? .5 : 1;
        if (running && Math.abs(offset) <= snap) {
            if (previous !== .5) c.actions.cue?.('touch');
            panel.load = undefined;
            return;
        }
        // Start at one portion just outside the centre snap zone, even at 99 in reserve.
        const ratio = running ? (Math.abs(offset) - snap) / (length / 2 - snap) : distance / length;
        const max = running && offset < 0 ? queued : available;
        // Tick the physical stops, not every quantity crossed during a swipe.
        if (max && (distance === length || distance === 0) && previous !== distance / length)
            c.actions.cue?.('touch');
        panel.load = { running, position: distance / length, amount: Math.max(1, Math.round(ratio * max)) };
    });

    p.text(amount + ' 份', neutral ? 375 : 287, y + 497, 34, cocoa);
    if (neutral) return;
    const label = take ? '取料' : running ? '加料' : '填料';
    control(c, label, 375, y + 460, 195, () => {
        // Production continues between pressing the button and releasing it.
        if (running !== !!unit.job) return c.actions.cue?.('denied');
        const changed = take ? f.refund(id, amount) : f.fill(id, amount);
        if (!changed) {
            c.actions.cue?.('denied');
            return feedback(take ? '可取回 ' + unit.queued + ' 份' : '可填 ' + f.maxFill(id) + ' 份');
        }
        panel.load = undefined;
        c.actions.cue?.(take ? 'refund' : 'feed');
        feedback('已' + label + ' ' + amount + ' 份');
    }, amount > 0, take ? 'return' : 'load', 29);
}

function production(c: Card) {
    const { g, p, y, panel } = c, { id } = panel;
    const f = g.factory, { job } = f.state.units[id], automatic = id < 2;
    const missing = recipe(id).filter(s => f.state.supplies[s] === 0);
    const status = !job ? (missing.length ? '缺' + missing.map(s => crops[s]).join('、') : '待填料') :
        job.progress >= 1 ? '等待转运' : '加工中  ' + Math.floor(job.progress * 100) + '%';
    title(c, id, automatic ? (job ? '自动' + status : status + ' · 到货自动加工') : status, job?.progress ?? 0);
    ingredients(c);
    if (!automatic) loadSlider(c);
    const line = y + (automatic ? 360 : 550), footer = line + 217;
    divider(p, line);
    upgrade(c, id, 'speed', line + 7);
    upgrade(c, id, 'click', line + 108);
    const { focus, visitFarm, locate } = c.actions;
    const base = missing.find(s => s >= 8);
    const target = panel.returnTo;
    const source = base !== undefined && focus ?
        { label: '前往' + machineNames[base - 8], run: () => focus(base - 8) } :
        missing.length && visitFarm ? { label: '前往农庄', run: visitFarm } : undefined;
    const destination = target !== undefined && focus ?
        { label: '返回' + machineNames[target], run: () => focus(target) } :
        !automatic && locate ? { label: '定位发射器', run: () => locate(id - 2) } : undefined;
    if (source) control(c, source.label, left, footer, 292, source.run, true, 'return', 24);
    if (destination) control(c, destination.label, right - 292, footer, 292, destination.run, true, 'return', 24);
    if (!source || !destination) {
        const stock = automatic ? f.state.supplies[id + 8] : f.info(id - 2).stock;
        const x = source ? right - 146 : destination ? left + 146 : 375;
        p.text('库存 ' + numberText(stock) + (automatic ? ' 份' : ' 件'), x, footer + 38, 24, cocoa, true, 'center', 264);
    }
}

function packaging(c: Card) {
    const { p, panel, y, g } = c, { state } = g.factory;
    const packer = panel.id >= 16 ? panel.id - 2 : panel.id, belt = packer + 2;
    const job = state.units[packer].job;
    const status = job ? '包装中  ·  ' + productTitles[job.id] : '等待包装';
    title(c, packer, status, job?.progress ?? 0);
    upgrade(c, packer, 'speed', y + 175);
    upgrade(c, packer, 'click', y + 278);
    plate(p, 'socket', left, y + 398, width, 102);
    portrait(c, belt, left + 60, y + 449, 88);
    p.text(machineNames[belt], left + 118, y + 449, 28, cocoa, true, 'left', 270);
    p.text('在途 ' + state.lanes[packer - 14].length + ' 件', right - 22, y + 449, 23, caramel, true, 'right', 180);
    upgrade(c, belt, 'speed', y + 511);
}

function supplies(c: Card) {
    const { p, g, y, actions } = c, f = g.factory;
    title(c, 18, '共 ' + numberText(count(f.state.supplies)) + ' 份');
    for (let i = 1; i < 4; ++i) divider(p, y + 158 + i * 100);
    plate(p, 'socket', left, y + 558, width, 100);
    crops.forEach((name, i) => {
        const x = left + (i % 2) * 308, top = y + 158 + Math.floor(i / 2) * 100;
        const n = f.state.supplies[i];
        supplyIcon(p, i, x + 52, top + 50, 80);
        p.text(name, x + 103, top + 31, 23, cocoa, true, 'left', 180);
        p.text(numberText(n), x + 103, top + 68, 29, n ? leaf : muted, true, 'left', 180);
    });
    if (actions.visitFarm) control(c, '前往农庄', left, y + 679, width, actions.visitFarm, true, 'load', 26, 80);
}

function stock(c: Card) {
    const { p, y, g, panel, hit, actions } = c, f = g.factory;
    const selected = panel.product ?? 2;
    title(c, 19, '共 ' + numberText(f.totalStock) + ' 件');
    // Put the two products sharing each ingredient on the same row.
    for (let i = 1; i < 6; ++i) divider(p, y + 155 + i * 82);
    for (let id = 2; id < 14; ++id) {
        const x = left + (id >= 8 ? 308 : 0), top = y + 156 + flavour(id) * 82;
        const n = f.info(id - 2).stock, focus = id === selected;
        if (focus) plate(p, 'selected', x, top, 294, 82);
        goodsArt(p, id, 1, x + 42, top + 41, 70);
        p.text(productTitles[id], x + 82, top + 24, 22, cocoa, true, 'left', 201);
        p.text(numberText(n), x + 82, top + 56, 25, n ? leaf : muted, true, 'left', 164);
        if (focus) p.workshopArt?.('check', x + 264, top + 56, 35, 35);
        hit(x, top, 294, 82, () => {
            if (selected !== id) actions.cue?.('select');
            panel.product = id;
        });
    }

    const odds = shotOdds(f.state.genes[flavour(selected)]), w = width / odds.length;
    p.text(productTitles[selected], left + 2, y + 677, 25, cocoa, true, 'left', 380);
    p.text('发射概率', right - 2, y + 677, 22, caramel, true, 'right');
    plate(p, 'cubby', left, y + 704, width, 158);
    odds.forEach((chance, i) => {
        const x = left + (i + .5) * w;
        p.text((i + 1) + '级', x, y + 730, 20, '#ffe5a8');
        goodsArt(p, selected, i + 1, x, y + 777, 68);
        p.text(chance + '%', x, y + 832, 22, ivory, true, 'center', w - 12);
    });
    const { locate } = actions;
    if (locate) control(c, '定位发射器', left, y + 879, width,
        () => locate(selected - 2), f.state.open[selected], 'invest', 26, 80);
}

export function drawPanel(p: Paint, g: Game, panel: Panel, bottom: number, hit: Hit, close: () => void,
    feedback: Feedback, actions: Actions = {}): void {
    const { id } = panel;
    const height = id === 19 ? 1001 : id === 18 ? 798 : id >= 14 ? 646 : id < 2 ? 696 : 886;
    const y = Math.round((bottom + 94 - height) / 2);
    p.box(0, 94, 750, bottom - 94, 0, '#26170899');
    hit(0, 94, 750, bottom - 94, close);
    plate(p, 'console', 38, y, 674, height);
    hit(32, y, 686, height, () => {});
    const card = { p, g, panel, hit, feedback, y, actions };
    if (id === 19) stock(card);
    else if (id === 18) supplies(card);
    else if (id >= 14) packaging(card);
    else production(card);
    closeButton(p, 639, y + 73, actions.closePressed);
    hit(597, y + 31, 84, 84, close, 'close');
}
