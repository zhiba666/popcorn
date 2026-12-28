import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decorated } from '../../cocos/assets/scripts/Decor';
import { Game } from '../../cocos/assets/scripts/Game';
import { Play } from '../../cocos/assets/scripts/Play';
import { H, Viewport, W } from '../../cocos/assets/scripts/Viewport';
import { cx, cy } from '../../cocos/assets/scripts/board/BoardMotion';
import { loaderStation, workerStations } from '../../cocos/assets/scripts/farm/Farm';
import { FarmScreen } from '../../cocos/assets/scripts/farm/FarmScreen';
import { FarmUpgrades } from '../../cocos/assets/scripts/farm/FarmUpgrades';
import { DebugPanel } from '../../cocos/assets/scripts/ui/DebugPanel';
import { createStage } from './stage';
import { hall } from './scenes';
import type { Textures } from './textures';

export type Recordings = Record<string, {frames: string[]; logs: unknown[]}>;
const host = { save() {}, sound() {}, music() {} };

export function reviewStage(textures: Textures, view = new Viewport()) {
    const top = Math.ceil(view.menuRow?.bleed ?? 0);
    const canvas = createCanvas(W, Math.ceil(H + view.extra) + top);
    const ctx = canvas.getContext('2d');
    ctx.translate(0, top);
    const seen = new Set<string>(), logs: unknown[] = [];
    const stage = createStage(canvas, textures, seen, logs);
    const labels = new Map<string, [number,number]>();
    const { text, image, translated } = stage;
    let shift = 0;
    stage.translated = (dy, draw) => {
        shift += dy;
        try { translated!(dy, draw); } finally { shift -= dy; }
    };
    stage.image = (...args) => {
        const [id, x, y] = args;
        if (id === 'uiClose' || id === 'uiGrip') labels.set(id, [x, (y + shift) * H / (H + view.extra)]);
        image(...args);
    };
    stage.text = (...args) => {
        const [label, x, y] = args;
        labels.set(label, [x, (y + shift) * H / (H + view.extra)]);
        text(...args);
    };
    const paint = decorated(stage);
    function clear() {
        ctx.fillStyle = '#352324';
        ctx.fillRect(0, -top, W, canvas.height);
        seen.clear();
        logs.length = 0;
        labels.clear();
    }
    function play(game: Game) {
        const p = new Play(host, game.save(), view);
        if (p.game.loadFailed) throw Error('Invalid review game: ' + game.day);
        p.openFarm = () => {};
        return p;
    }
    function tap(input: Pick<Play, 'down' | 'up'>, name: string) {
        const pt = labels.get(name);
        if (!pt) throw Error('Missing control: ' + name);
        input.down(...pt);
        input.up(...pt);
    }
    return { canvas, stage, paint, clear, play, seen, logs, tap, labels };
}

// Match the outer extent of the Cocos mask, including the extra space
// beyond its edges on a tablet and on an unusually tall notched phone.
export async function renderDevices(textures: Textures, out: string, rec: Recordings) {
    for (const [device, width, height] of [['tablet', 900, 1200], ['edge', 720, 1900]] as const) {
        const view = new Viewport();
        if (device === 'tablet') view.fit(width, height);
        else view.fitDouyin(width, height, {left: 0, top: 56, right: width, bottom: 1860},
            {left: 509, top: 65, right: 706, bottom: 122});
        const { stage, paint, clear, canvas, play, seen, logs } = reviewStage(textures, view);
        const full = createCanvas(width, height), c = full.getContext('2d');
        const surround = createStage(full, textures, seen);
        const base = Math.min(width / W, height / H), unit = base * view.scale;
        const x = (width - unit * W) / 2 + base * view.dx;
        const y = (height - unit * (H + view.extra)) / 2 - base * view.dy;
        const bleed = view.menuRow?.bleed ?? 0;
        const p = play(Game.preset('late'));
        for (const page of ['board', 'factory', 'farm'] as const) {
            clear();
            p.selectPage(page);
            if (page === 'farm') {
                const farm = new FarmScreen(view, p, async () => {});
                await farm.enter();
                farm.tick(.6);
                farm.render(stage, paint);
            } else {
                p.tick(.6);
                p.render(paint);
            }
            const size = Math.max(width, height * 1.5) * 1.05;
            surround.image('backdrop', width / 2, height / 2, size, size / 1.5);
            // reviewStage rounds outward on fractional safe areas.
            c.drawImage(canvas, 0, Math.ceil(bleed)-bleed, W, H+view.extra+bleed,
                x, y-bleed*unit, W*unit, (H+view.extra+bleed)*unit);
            const id = device + '-' + page;
            rec[id] = {frames: [...seen], logs: [{ x, y, unit, bleed }, ...logs]};
            writeFileSync(join(out, id + '.png'), full.toBuffer('image/png'));
        }
    }
}

export async function renderFlows(textures: Textures, out: string, rec: Recordings) {
    await renderDevices(textures, out, rec);
    for (const mode of ['short', 'tall', 'capsule'] as const) {
        const view = new Viewport();
        if (mode === 'tall') view.fit(375, 900);
        if (mode === 'capsule') view.fitDouyin(375, 812, {left: 0, top: 24, right: 375, bottom: 796},
            {left: 276, top: 28, right: 368, bottom: 54});
        const { stage, paint, clear, canvas, play, seen, logs, tap } = reviewStage(textures, view);
        function capture(name: string, draw: () => void) {
            clear();
            draw();
            if (!seen.size) throw Error('Empty scene ' + name);
            const id = mode + '-' + name;
            rec[id] = {frames: [...seen], logs: logs.slice()};
            writeFileSync(join(out, id + '.png'), canvas.toBuffer('image/png'));
        }
        const p = play(Game.preset('middle'));
        p.game.coins = 123456789;
        const debug = new DebugPanel(p, view);
        const page = (name: string) => capture(name, () => {
            p.render(paint);
            debug.render(stage, p.headerVisible);
        });
        p.tick(.47);
        page('board');
        if (mode === 'short') {
            tap(debug, '调试');
            page('debug');
            tap(debug, '自定义');
            page('keypad');
            tap(debug, '取消');
            clear();
            debug.render(stage, true);
            tap(debug, '全解封');
            page('preset');
            tap(debug, '取消');
            clear();
            debug.render(stage, true);
            tap(debug, 'uiClose');
        }
        for (const modal of ['chain','restart','config','calendar','demand'] as const) {
            if (mode !== 'short' && modal !== 'chain') continue;
            p['open'](modal);
            p.tick(.32);
            page(modal);
        }
        p['open']('');
        if (mode !== 'tall') capture('board-retry', () => p.render(paint, { failed: true, retry() {} }));
        p.selectPage('factory');
        p.tick(.47);
        page('factory');
        const studio = play(new Game());
        studio.selectPage('factory');
        studio.tick(.2);
        capture('planning', () => studio.render(paint));
        if (mode === 'short') {
            const panel = new DebugPanel(p, view);
            capture('factory-debug', () => {
                p.render(paint);
                panel.render(stage, true);
                tap(panel, '调试');
                panel.render(stage, true);
            });
        }
        p.floor.focus(p.game, 2, H + view.extra - 123 - p.dockRoom);
        p.tick(.32);
        page('factory-load');
        if (mode !== 'short') capture('factory-retry', () => p.render(paint, { failed: true, retry() {} }));
        p.selectPage('farm');
        const farm = new FarmScreen(view, p, async () => {});
        await farm.enter();
        farm.tick(.4);
        const ranch = (name: string) => capture(name, () => {
            farm.render(stage, paint);
            debug.render(stage, farm.ready);
        });
        ranch('farm');
        if (mode === 'short') {
            const panel = new DebugPanel(p, view);
            capture('farm-debug', () => {
                farm.render(stage, paint);
                panel.render(stage, true);
                tap(panel, '调试');
                panel.render(stage, true);
            });
            const retry = new FarmScreen(view, p, async () => {});
            retry['base'].state = 'failed';
            capture('farm-retry', () => retry.render(stage, paint));
        }
        const machine = p.game.farm.fields[1].stations.find(s => s.action === 'mill')!;
        const south = p.game.farm.fields[4].stations.find(s => s.action === 'mill')!;
        for (const station of [machine, south, workerStations[0], loaderStation]) {
            Object.assign(p.game.farm.player, { x: station.x, y: station.y });
            farm.view.relocate(p.game.farm);
            farm['upgrades'] = new FarmUpgrades(station);
            farm['upgrades'].advance(.36);
            ranch(station === south ? 'millSouth' : station.action);
        }
        const sale = play(hall(9));
        for (const order of sale.game.current()) {
            if (!sale.game.prepareTicket(order)) throw Error('Failed to prepare: ' + order.id);
            if (sale.game.current().length > 1 && !sale.game.deliver(order)) throw Error('Failed sale: ' + order.id);
        }
        capture('ready', () => sale.render(paint));
        tap(sale, '交付');
        if (!sale.game.settling) throw Error('Missed the delivery button');
        sale.tick(.54);
        capture('reward', () => sale.render(paint));
        if (mode === 'short') {
            sale.tick(.96);
            capture('settled', () => sale.render(paint));
            tap(sale, '领取并进入第 10 天');
            sale.tick(.21);
            capture('unseal', () => sale.render(paint));
            const g = sale.game;
            g.board[16] = {kind:'goods',product:0,level:2};
            g.board[17] = {kind:'goods',product:0,level:2};
            sale.down(cx(16), cy(16));
            sale.move(cx(17), cy(17));
            sale.tick(.1);
            capture('drag', () => sale.render(paint));
            sale.up(cx(17), cy(17));
            sale.tick(.16);
            capture('merge', () => sale.render(paint));
        }
    }
}
