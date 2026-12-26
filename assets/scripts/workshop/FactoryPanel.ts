import { supplies as crops, machineNames, machineProducts as productTitles } from '../Config';
import type { Game } from '../Game';
import { factoryGoodsArt as goodsArt, machineIcon, numberText, supplyIcon } from '../Paint';
import type { Effect, Paint } from '../Paint';
import { caramel, closeButton, cocoa, ivory, leaf, meter } from '../Ui';
import type { Hit } from '../Ui';
import { capacity, maxGene, recipe } from './Factory';
import type { Upgrade } from './Factory';
import { flavour, seriesOf } from './WorkshopLayout';
import type { WorkshopMotion } from './WorkshopMotion';

export type Panel = { id: number; amount?: number; product?: number; returnTo?: number };
type Feedback = (message: string, sound?: Effect) => void;
type Actions = {
    motion?: WorkshopMotion;
    focus?: (id: number) => void;
    visitFarm?: () => void;
    locate?: (product: number) => void;
    boost?: (id: number) => void;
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
        return;
    }
    hit(x, y + 8, 233, 82, () => {
        const previous = f.state.units[id].speed;
        if (!g.upgrade(id, k)) return;
        c.actions.motion?.install(id, k, previous);
        feedback(name + '已升级', 'buy');
    });
}

// The recipe is for the next batch. The job and its in-flight products keep
// the grade they had when work started.
function ingredients({ p, panel: { id }, g, y, actions, hit }: Card) {
    const { supplies, genes } = g.factory.state, inputs = recipe(id);
    const top = y + 177, single = inputs.length === 1;
    const slot = single ? 242 : 176;
    const spacing = single ? 302 : 213;
    const start = 375 - spacing * inputs.length/2;
    for (let i = 0; i <= inputs.length; ++i) {
        const x = start + i*spacing, ingredient = inputs[i], output = i === inputs.length;
        const rank = single ? 1 : genes[flavour(id)];
        const missing = !output && !supplies[ingredient];
        plate(p, 'socket', x - slot/2, top, slot, 164);
        if (i) p.text(output ? '→' : '+', x - spacing/2, top + 75, 31, caramel);
        if (output) goodsArt(p, id, rank, x, top + 52, 83);
        else {
            supplyIcon(p, ingredient, x, top + 52, 81);
            if (ingredient >= 8 && actions.focus) hit(x - slot/2, top, slot, 164, () => actions.focus!(ingredient - 8));
            else if (ingredient < 8 && actions.visitFarm) hit(x - slot/2, top, slot, 164, actions.visitFarm);
        }
        p.text(output ? productTitles[id] : crops[ingredient], x, top + 108, 22, cocoa, true, 'center', slot-13);
        const value = output ? (single ? '1 份' : rank + ' 级 × 1') : '库存 ' + numberText(supplies[ingredient]);
        p.text(value, x, top + 138, 22, missing ? warning : leaf, true, 'center', slot-14);
    }
}

function divider(p: Paint, y: number) {
    p.box(left + 6, y, width - 12, 2, 1, '#c58b464d');
    p.box(left + 6, y + 2, width - 12, 2, 1, '#fffff3bb');
}

function production(c: Card) {
    const { g, p, y, panel, feedback } = c, { id } = panel;
    const f = g.factory, { job, queued } = f.state.units[id];
    const available = f.maxFill(id), amount = panel.amount ?? 1;
    const missing = recipe(id).filter(s => f.state.supplies[s] === 0);
    const status = !job ? (missing.length ? '缺料' : '待填料') : job.progress >= 1 ? '等待转运' :
        '加工中  ' + Math.floor(job.progress * 100) + '%';
    title(c, id, status + '  ·  未开工 ' + queued + ' 份', job?.progress ?? 0);
    ingredients(c);
    const used = queued + Number(!!job);
    p.text('已填料  ' + used + ' / ' + capacity, left + 4, y + 374, 25, cocoa, true, 'left');
    const detail = used >= capacity ? '已填满' : missing.length ? '缺' + missing.map(s => crops[s]).join('、') :
        '可填 ' + available + ' 份';
    p.text(detail, right - 4, y + 374, 24, !available && used < capacity ? warning : leaf, true, 'right', 301);

    const top = y + 404;
    plate(p, 'cubby', left, top, width, 86);
    p.text(amount + ' 份', 375, top + 41, 33, ivory, true, 'center', 158);
    for (const [x, delta] of [[left + 10, -10], [left + 114, -1], [right - 208, 1], [right - 104, 10]]) {
        const next = Math.max(1, Math.min(capacity, amount + delta));
        control(c, (delta < 0 ? '−' : '+') + Math.abs(delta), x, top + 10, 94,
            () => { panel.amount = next; }, next !== amount, 'return', 26, 66);
    }

    // A running job leaves the queue before this panel can refund anything.
    const fill = (n: number) => {
        if (n > 0 && f.fill(id, n)) feedback('已填料 ' + n + ' 份', 'pop');
    };
    const refund = (n: number) => {
        if (n > 0 && f.refund(id, n)) feedback('已取回 ' + n + ' 份', 'pop');
        else feedback('可取回 ' + f.state.units[id].queued + ' 份');
    };
    const { focus, visitFarm, locate, boost } = c.actions;
    const base = missing.find(s => s >= 8);
    const needCrop = missing.some(s => s < 8);
    if (used < capacity && base !== undefined && focus)
        control(c, '前往' + machineNames[base - 8], left, y + 503, 292, () => focus(base - 8), true);
    else control(c, '填料  ' + amount + ' 份', left, y + 503, 292, () => fill(amount), amount <= available);
    if (used < capacity && needCrop && visitFarm)
        control(c, '前往农庄', right - 292, y + 503, 292, visitFarm, true);
    else control(c, '一键填满', right - 292, y + 503, 292, () => fill(f.maxFill(id)), available > 0);
    control(c, '取回  ' + amount + ' 份', left, y + 592, 292, () => refund(amount), amount <= queued, 'return');
    control(c, '全部取回', right - 292, y + 592, 292, () => refund(f.state.units[id].queued), queued > 0, 'return');
    divider(p, y + 683);
    upgrade(c, id, 'speed', y + 690);
    upgrade(c, id, 'click', y + 791);
    if (boost) control(c, '点击加速', left, y + 893, 292, () => boost(id), !!job && job.progress < 1);
    if (panel.returnTo !== undefined && focus) {
        const target = panel.returnTo;
        control(c, '返回' + machineNames[target], right - 292, y + 893, 292, () => focus(target), true, 'return', 23);
    } else if (id >= 2 && locate)
        control(c, '定位发射器', right - 292, y + 893, 292, () => locate(id - 2), true, 'return');
    else {
        const n = id < 2 ? f.state.supplies[id + 8] : count(f.state.stock[id]);
        p.text('库存 ' + numberText(n) + ' 份', right - 140, y + 931, 24, cocoa, true, 'center', 264);
    }
}

function packaging(c: Card) {
    const { p, panel, y, g } = c, { state } = g.factory;
    const packer = panel.id >= 16 ? panel.id - 2 : panel.id, belt = packer + 2;
    const job = state.units[packer].job;
    const status = job ? '包装中  ·  ' + productTitles[job.id] + '  ' + job.rank + ' 级' : '等待包装';
    title(c, packer, status, job?.progress ?? 0);
    upgrade(c, packer, 'speed', y + 175);
    upgrade(c, packer, 'click', y + 278);
    plate(p, 'socket', left, y + 398, width, 102);
    portrait(c, belt, left + 60, y + 449, 88);
    p.text(machineNames[belt], left + 118, y + 449, 28, cocoa, true, 'left', 270);
    p.text('在途 ' + state.lanes[packer - 14].length + ' 件', right - 22, y + 449, 23, caramel, true, 'right', 180);
    upgrade(c, belt, 'speed', y + 511);
    const { boost } = c.actions;
    if (boost) control(c, '点击加速', left, y + 620, width, () => boost(packer), !!job);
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
        const n = count(f.state.stock[id]), focus = id === selected;
        if (focus) plate(p, 'selected', x, top, 294, 82);
        goodsArt(p, id, 1, x + 42, top + 41, 70);
        p.text(productTitles[id], x + 82, top + 24, 22, cocoa, true, 'left', 201);
        p.text(numberText(n), x + 82, top + 56, 25, n ? leaf : muted, true, 'left', 164);
        if (focus) p.workshopArt?.('check', x + 264, top + 56, 35, 35);
        hit(x, top, 294, 82, () => { panel.product = id; });
    }

    const bins = f.state.stock[selected], w = width / maxGene;
    p.text(productTitles[selected], left + 2, y + 677, 25, cocoa, true, 'left', 380);
    p.text('分级库存', right - 2, y + 677, 22, caramel, true, 'right');
    plate(p, 'cubby', left, y + 704, width, 158);
    bins.forEach((n, i) => {
        const x = left + (i + .5) * w;
        p.text((i + 1) + '级', x, y + 730, 20, '#ffe5a8');
        goodsArt(p, selected, i + 1, x, y + 777, 68);
        p.text(numberText(n), x, y + 832, 22, ivory, true, 'center', w - 12);
    });
    const { locate } = actions;
    if (locate) control(c, '定位发射器', left, y + 879, width,
        () => locate(selected - 2), f.state.open[selected], 'invest', 26, 80);
}

export function drawPanel(p: Paint, g: Game, panel: Panel, bottom: number, hit: Hit, close: () => void,
    feedback: Feedback, actions: Actions = {}): void {
    const { id } = panel;
    const height = id === 19 ? 1001 : id === 18 ? 798 : id >= 14 ? 736 : 1006;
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
    if (p.workshopArt) p.workshopArt('dismiss', 639, y + 73, 70, 70);
    else closeButton(p, 639, y + 73);
    hit(597, y + 31, 84, 84, close);
}
