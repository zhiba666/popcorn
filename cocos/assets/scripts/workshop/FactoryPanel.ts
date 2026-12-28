import { supplies as crops, machineNames, machineProducts as productTitles } from '../Config';
import { shotOdds } from '../BoardSupply';
import type { Game } from '../Game';
import { factoryGoodsArt as goodsArt, machineIcon, numberText, productPin, supplyIcon } from '../Paint';
import type { Paint } from '../Paint';
import type { GameCue } from '../SoundDesign';
import { buttonFace, caramel, closeButton, cocoa, ivory, leaf, meter, panelLift, paperSlip, divider as rule, enamel as glaze, type Enamel } from '../Ui';
import type { Hit } from '../Ui';
import { recipe } from './Factory';
import { flavour, seriesOf } from './WorkshopLayout';
import type { WorkshopMotion } from './WorkshopMotion';

type Load = { running: boolean; position: number; amount: number };
export type Panel = {
    id: number; load?: Load; product?: number; returnTo?: number;
    activity?: { kind: 'feed' | 'refund' | 'select'; age: number };
};
export type Slide = (x: number, y: number, w: number, h: number, move: (x: number) => void) => void;
type Feedback = (message: string) => void;
type Actions = {
    age?: number;
    receivedAt?: readonly number[];
    drop?: number;
    unveilAt?: number;
    reveal?: () => void;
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
const finishes: Partial<Record<keyof typeof enamel, Enamel>> = {
    load: 'jade', return: 'custard', invest: 'honey', unavailable: 'stone', cubby: 'cocoa', socket: 'custard',
};
function plate(p: Paint, key: keyof typeof enamel, x: number, y: number, w: number, h: number) {
    const finish = finishes[key];
    if (finish && p.image) return glaze(p, finish, x + w/2, y + h/2, w, h);
    if (key === 'selected') return paperSlip(p, x, y, w, h, true);
    if (key === 'console' && p.image) return p.image('ledgerPage', x + w/2, y + h/2,
        w + 10, h + 10, 1, 0, false, [72, 72, 55]);
    if (p.workshopArt && (key === 'redHeader' || key === 'tealHeader'))
        p.workshopArt(key, x + w/2, y + h/2, w, h);
    else p.box(x, y, w, h, Math.min(20, h/2), enamel[key]);
}

function control(c: Card, label: string, x: number, y: number, w: number, run: () => void,
    enabled: boolean, tone: 'load' | 'return' | 'invest' = 'load', size = 26, h = 78, product?: number) {
    const face = buttonFace(c.p, x, y, w, h, enabled);
    plate(c.p, enabled ? tone : 'unavailable', face.x, face.y, face.w, face.h);
    const ink = !enabled ? muted : tone === 'load' ? '#fffef3' : cocoa;
    const pin = product !== undefined && c.p.image && enabled;
    const cy = y + h/2 - 3 + face.drop;
    if (pin) productPin(c.p, 'factory', product, x + w/2 - size * label.length / 2 - 9, cy,
        h * .59 - face.drop * .55);
    c.p.text(label, x + w/2 + (pin ? 27 : 0), cy, size, ink, true, 'center', w - (pin ? 78 : 24));
    if (enabled) c.hit(x, y, w, h, run);
    else if (c.actions.cue) c.hit(x, y, w, h, () => c.actions.cue?.('denied'));
}

function portrait(c: Card, id: number, x: number, y: number, size: number) {
    const { p, g, actions: { motion } } = c, speed = g.factory.state.units[id]?.speed ?? 0;
    const pose = motion?.pose(id, speed, 'portrait');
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
    const timing = progress !== undefined && progress > 0 && !!p.image;
    if (timing) p.image?.('uiTime', 227, y + 95, 32, 32);
    p.text(description, timing ? 250 : 212, y + 96, 23, '#ffe7a1', true, 'left', timing ? 325 : 363);
    if (progress !== undefined) meter(p, left + 8, y + 145, width - 16, progress, 14,
        progress >= 1 ? 'Coral' : 'Jade');
}

function pace(c: Card, id: number, cy: number) {
    const { p, g: {factory} } = c;
    p.workshopArt?.('speedDial', left + 40, cy, 54, 56, true);
    p.text(rounded(factory.rate(id)) + ' 秒/件', left + 85, cy, 25, cocoa, true, 'left', 207);
    p.workshopArt?.('tapHand', left + 340, cy, 54, 56, true);
    p.text('单击 +' + Math.round(factory.clickRate(id) * 100) + '%', left + 382, cy, 25, leaf, true, 'left', 214);
}

// Follow the same shallow arc in reverse for a refund. Keep the base food
// and flavour separated as they meet the portrait, even in a one-frame fill.
function ingredientFlight(p: Paint, item: number, index: number, x: number, top: number,
                          event: NonNullable<Panel['activity']>) {
    const returning = event.kind === 'refund';
    const t = (event.age - .086 * index) / .38;
    if (t < 0 || t > 1.36) return;
    if (t > 1) {
        const d = 36 * Math.sin((t - 1) * Math.PI / .36);
        p.image?.('uiSpark', returning ? x + 24 : 159 + index * 8,
            returning ? top + 31 : top - 129 + 10 * index, d, d);
        return;
    }
    const u = returning ? 1 - t : t;
    const k = u * u * (3 - 2 * u), arc = Math.sin(u * Math.PI);
    const px = x + (128 - x) * k - (index ? 37 : 45) * arc;
    const py = top + 52 - 157 * k - (index ? 14 : 23) * arc;
    const size = 18 + 40 * Math.sin(Math.PI * t);
    supplyIcon(p, item, px, py, size);
}

// Production creates one unit. Its board level is rolled only when fired.
function ingredients({ p, panel: { id, activity }, g, y, actions, hit }: Card) {
    const { supplies } = g.factory.state, inputs = recipe(id);
    const top = y + 177, single = inputs.length === 1;
    const slot = single ? 242 : 176;
    const spacing = single ? 302 : 213;
    const start = 375 - spacing * inputs.length/2;
    for (let i = 0; i <= inputs.length; ++i) {
        const x = start + i*spacing, ingredient = inputs[i], output = i === inputs.length;
        const missing = !output && !supplies[ingredient];
        const face = buttonFace(p, x - slot/2, top, slot, 164, !output);
        plate(p, 'socket', face.x, face.y, face.w, face.h);
        if (i && p.image) p.image(output ? 'uiNext' : 'uiPlus', x - spacing/2, top + 79, 30, 30);
        else if (i) p.text(output ? '→' : '+', x - spacing/2, top + 75, 31, caramel);
        if (output) goodsArt(p, id, 1, x, top + 52, 83);
        else {
            supplyIcon(p, ingredient, x, top + 52 + face.drop, 81 - face.drop);
            if (ingredient >= 8 && actions.focus) hit(x - slot/2, top, slot, 164, () => actions.focus!(ingredient - 8));
            else if (ingredient < 8 && actions.visitFarm) hit(x - slot/2, top, slot, 164, actions.visitFarm);
        }
        p.text(output ? productTitles[id] : crops[ingredient], x, top + 108, 22, cocoa, true, 'center', slot-13);
        const value = output ? (single ? '1 份' : '1 件') : '库存 ' + numberText(supplies[ingredient]);
        p.text(value, x, top + 138, 22, missing ? warning : leaf, true, 'center', slot-14);
    }
    if (activity && activity.kind !== 'select') {
        for (const [i, item] of inputs.entries())
            ingredientFlight(p, item, i, start + i * spacing, top, activity);
    }
}

function divider(p: Paint, y: number) {
    rule(p, left + 6, y, width - 12);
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
    meter(p, start, cy - 12, length, position, 24, take ? 'Coral' : 'Jade');
    if (running && p.image) p.image('uiRivet', 375, cy, 26, 36);
    else if (running) p.box(373, cy - 17, 4, 34, 2, '#ffedb0');
    if (p.image) p.image('uiGrip', cx, cy, 65, 67);
    else p.box(cx - 28, cy - 28, 56, 56, 28, '#ffb421');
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
        panel.activity = { kind: take ? 'refund' : 'feed', age: 0 };
        c.actions.cue?.(panel.activity.kind);
        feedback('已' + label + ' ' + amount + ' 份');
    }, amount > 0, take ? 'return' : 'load', 29);
}

function production(c: Card, summary = false) {
    const { g, p, y, panel } = c, { id } = panel;
    const f = g.factory, { job } = f.state.units[id], automatic = id < 2;
    const missing = recipe(id).filter(s => f.state.supplies[s] === 0);
    const status = !job ? (missing.length ? '缺' + missing.map(s => crops[s]).join('、') : '待填料') :
        job.progress >= 1 ? '等待转运' : '加工中  ' + Math.floor(job.progress * 100) + '%';
    title(c, id, automatic ? (job ? '自动' + status : status + ' · 到货自动加工') : status, job?.progress ?? 0);
    if (summary) return;
    ingredients(c);
    if (!automatic) loadSlider(c);
    const line = y + (automatic ? 360 : 550), footer = line + 103;
    divider(p, line);
    pace(c, id, line + 49);
    const { focus, visitFarm, locate } = c.actions;
    const base = missing.find(s => s >= 8);
    const target = panel.returnTo;
    const source = base !== undefined && focus ?
        { label: '前往' + machineNames[base - 8], run: () => focus(base - 8) } :
        missing.length && visitFarm ? { label: '前往农庄', run: visitFarm } : undefined;
    const destination = target !== undefined && focus ?
        { label: '返回' + machineNames[target], run: () => focus(target), product: undefined } :
        !automatic && locate ? { label: '定位发射器', run: () => locate(id - 2), product: id - 2 } : undefined;
    if (source) control(c, source.label, left, footer, 292, source.run, true, 'return', 24);
    if (destination) control(c, destination.label, right - 292, footer, 292, destination.run, true, 'return', 24, 78, destination.product);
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
    pace(c, packer, y + 217);
    plate(p, 'socket', left, y + 272, width, 120);
    portrait(c, belt, left + 60, y + 332, 88);
    p.text(machineNames[belt], left + 118, y + 311, 28, cocoa, true, 'left', 270);
    p.text(rounded(g.factory.rate(belt)) + ' 像素/秒', left + 118, y + 352, 22, caramel, true, 'left', 270);
    p.text('在途 ' + state.lanes[packer - 14].length + ' 件', right - 22, y + 332, 23, caramel, true, 'right', 180);
}

// An incoming batch moves the food, never its readout or touch target.
function arrival(c: Card, id: number, x: number, y: number) {
    const { p, actions } = c;
    const at = actions.receivedAt?.[id];
    if (at === undefined || !p.workshopArt) return 0;
    const t = ((actions.age ?? 1) - at) / .42;
    if (t < 0 || t >= 1) return 0;
    const flash = Math.sin(t * Math.PI);
    const d = 4 + 24 * flash;
    p.workshopArt('spark', x + 28, y - 19 - 16 * t, d, d);
    return Math.sin(Math.min(1, t * 1.36) * Math.PI);
}

function supplies(c: Card) {
    const { p, g, y, actions } = c, f = g.factory;
    title(c, 18, '共 ' + numberText(count(f.state.supplies)) + ' 份');
    for (let i = 1; i < 4; ++i) divider(p, y + 158 + i * 100);
    plate(p, 'socket', left, y + 558, width, 100);
    const trays = ['grainBin', 'grainBin', 'grainBin', 'grainBin', 'willow', 'willow', 'grainBin', 'willow', 'cornSaucer', 'riceSaucer'];
    crops.forEach((name, i) => {
        const x = left + (i % 2) * 308, top = y + 158 + Math.floor(i / 2) * 100;
        const n = f.state.supplies[i];
        const cx = x + 52, cy = top + 50;
        const t = Math.max(0, Math.min(1, ((actions.age ?? 1) - .023 * i) / .23));
        const lift = Math.sin(t * Math.PI);
        p.workshopArt?.(trays[i], cx, cy, 88, 86);
        const jump = arrival(c, i, cx, cy);
        supplyIcon(p, i, cx, cy - 6 * lift + 8 * (1 - t) - 7 * jump - (i < 8 ? 4 : 1),
            p.workshopArt ? 67 * (.73 + .27 * t + .21 * lift + .14 * jump) : 80);
        p.text(name, x + 103, top + 31, 23, cocoa, true, 'left', 180);
        p.text(numberText(n), x + 103, top + 68, 29, n ? leaf : muted, true, 'left', 180);
    });
    if (actions.visitFarm) control(c, '前往农庄', left, y + 679, width, actions.visitFarm, true, 'load', 26, 80);
}

function stock(c: Card) {
    const { p, y, g, panel, hit, actions } = c, f = g.factory;
    const selected = panel.product ?? 2, age = panel.activity?.age ?? actions.age ?? 1;
    const bounce = Math.sin(Math.PI * Math.min(1, age / .23));
    title(c, 19, '共 ' + numberText(f.totalStock) + ' 件');
    // Put the two products sharing each ingredient on the same row.
    for (let i = 1; i < 6; ++i) divider(p, y + 155 + i * 82);
    for (let id = 2; id < 14; ++id) {
        const x = left + (id >= 8 ? 308 : 0), top = y + 156 + flavour(id) * 82;
        const n = f.info(id - 2).stock, focus = id === selected;
        const down = p.pressDepth?.(x, top, 294, 82) ?? 0;
        if (focus) plate(p, 'selected', x, top, 294, 82);
        else if (down) paperSlip(p, x + 4, top + 4, 286, 74);
        const size = 70 + (focus ? 5 * bounce : 0) - down * 7;
        const cy = top + 41 + down * 3 - (focus ? 3 * bounce : 0);
        p.workshopArt?.(id >= 8 ? 'riceSaucer' : 'cornSaucer', x + 42, cy, size, size);
        const jump = arrival(c, id, x + 42, cy);
        goodsArt(p, id, 1, x + 42, cy - 6 * jump, p.workshopArt ? size * (.83 + .11 * jump) : size);
        p.text(productTitles[id], x + 82, top + 24, 22, cocoa, true, 'left', 201);
        p.text(numberText(n), x + 82, top + 56, 25, n ? leaf : muted, true, 'left', 164);
        if (focus) {
            const tick = 35 + 7 * bounce;
            p.image?.('uiDone', x + 264, top + 56 - 3 * bounce, tick, tick, 1, -.18 * bounce);
        }
        hit(x, top, 294, 82, () => {
            if (selected !== id) {
                actions.cue?.('select');
                panel.activity = { kind: 'select', age: 0 };
            }
            panel.product = id;
        });
    }

    const odds = shotOdds(f.state.genes[flavour(selected)]), w = width / odds.length;
    p.text(productTitles[selected], left + 2, y + 677, 25, cocoa, true, 'left', 380);
    p.text('发射概率', right - 2, y + 677, 22, caramel, true, 'right');
    if (!p.workshopArt) plate(p, 'cubby', left, y + 704, width, 158);
    odds.forEach((chance, i) => {
        const x = left + (i + .5) * w;
        // The odds and destination change on release. Only the painted samples
        // settle in sequence, so a second selection can replace them immediately.
        const t = Math.max(0, Math.min(1, (age - .052 * i) / .26));
        const lift = Math.sin(t * Math.PI), size = 72 * (.69 + .31 * t + .23 * lift);
        p.workshopArt?.(selected >= 8 ? 'riceShelf' : 'cornShelf', x, y + 785, w - 3, 176);
        p.text((i + 1) + '级', x, y + 728, 20, '#ffe5a8');
        goodsArt(p, selected, i + 1, x, y + 781 + (1 - t) * 12 - 5 * lift, size);
        p.text(chance + '%', x, y + (p.workshopArt ? 850 : 832), 21, ivory, true, 'center', w - 26);
    });
    const { locate } = actions;
    if (locate) control(c, '定位发射器', left, y + 879, width,
        () => locate(selected - 2), f.state.open[selected], 'invest', 26, 80, selected - 2);
}

export function drawPanel(p: Paint, g: Game, panel: Panel, bottom: number, hit: Hit, close: () => void,
    feedback: Feedback, actions: Actions = {}): void {
    const { id } = panel;
    const height = id === 19 ? 1001 : id === 18 ? 798 : id >= 14 ? 434 : id < 2 ? 582 : 772;
    const age = actions.age ?? 1, launch = id < 14 ? actions.unveilAt ?? 0 : 0;
    const u = launch ? Math.min(1, Math.max(0, (age - launch) / .26)) : 1;
    const opened = u * u * (3 - 2 * u);
    const full = (bottom + 94 - height) / 2;
    const y = Math.round(full + (actions.drop ?? 0) + (launch ? (bottom - 282 - full) * (1 - opened) : panelLift(age)));
    const h = Math.round(182 + (height - 182) * opened);
    const shade = Math.round((112 + 41 * Math.min(1, age/.15)) * opened);
    if (shade) p.box(0, 94, 750, bottom - 94, 0, '#261708' + shade.toString(16).padStart(2, '0'));
    hit(0, 94, 750, bottom - 94, close);
    plate(p, 'console', 38, y, 674, h);
    // The header can be opened or dismissed immediately. Nothing hidden
    // under the moving edge can feed a machine or grab a drag.
    hit(32, y, 686, h, opened < 1 && actions.reveal ? actions.reveal : () => {});
    const card = { p, g, panel, hit, feedback, y, actions };
    if (opened === 0) production(card, true);
    else if (opened < 1) {
        p.clip(26, y - 7, 698, h - 16, inside =>
            production({ ...card, p: inside, hit() {}, actions: { ...actions, slide: undefined } }));
    } else if (id === 19) stock(card);
    else if (id === 18) supplies(card);
    else if (id >= 14) packaging(card);
    else production(card);
    closeButton(p, 639, y + 73, actions.closePressed);
    hit(597, y + 31, 84, 84, close, 'close');
}
