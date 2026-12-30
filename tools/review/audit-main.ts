import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { columns, maxGoodsLevel, productTitles } from '../../cocos/assets/scripts/Config';
import { counterPaint, decorated } from '../../cocos/assets/scripts/Decor';
import { Game } from '../../cocos/assets/scripts/Game';
import { boardGoodsSize, goodsArt } from '../../cocos/assets/scripts/Paint';
import { cx, cy, tileSize } from '../../cocos/assets/scripts/board/BoardMotion';
import { Play } from '../../cocos/assets/scripts/Play';
import { H, Viewport, W } from '../../cocos/assets/scripts/Viewport';
import { layout } from '../../cocos/assets/scripts/farm/FarmMap';
import { unloadSeconds } from '../../cocos/assets/scripts/farm/Farm';
import { FarmScreen } from '../../cocos/assets/scripts/farm/FarmScreen';
import { tabTop } from '../../cocos/assets/scripts/ui/Navigation';
import { createStage, farmPhoto } from './stage';
import { loadTextures, type Textures } from './textures';
import { auditFiles } from './audit-files';
import { hall, renderScenes } from './scenes';
import { renderFlows, type Recordings } from './flows';
import { sequences } from './motion';
import { farmMotion } from './farm-motion';
import { factoryMotion } from './factory-motion';
import { shopMotion } from './shop-motion';

const [corn, dairy, , berry, rice, grove] = layout.fields;
const views = [
    ['overview', layout.width / 2, layout.height / 2, 'map'],
    ['dispatch', layout.dispatch.x, layout.dispatch.y, .768],
    ['fence39', corn.edge.x, corn.edge.y, .39], ['fence40', corn.edge.x, corn.edge.y, .4],
    ['corn', corn.plot.x, corn.plot.y, .832], ['line', dairy.pickup.x, dairy.pickup.y, .704],
    ['grove', grove.plot.x, grove.plot.y, .768], ['rice', rice.plot.x, rice.plot.y, .64],
    ['cow', dairy.plot.x, dairy.plot.y, .64], ['plaza', layout.office.x, layout.office.y, 1.12],
    ['worker', corn.intake.x, corn.intake.y, .896], ['berry', berry.plot.x, berry.plot.y, .64],
] as const;

export async function run(root: string) {
    const out = join(root, 'audit');
    mkdirSync(out, { recursive: true });
    const textures = await loadTextures();
    const rec: Recordings = {};
    const shots = await renderScenes(textures, root, rec);
    drawProducts(out, textures);
    const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
    const seen = new Set<string>(), logs: unknown[] = [];
    const stage = createStage(canvas, textures, seen, logs);
    const paint = decorated(stage);
    const viewport = new Viewport();
    const host = { save() {}, sound() {}, music() {} };
    function session(game: Game) {
        const play = new Play(host, game.save(), viewport);
        if (play.game.loadFailed) throw Error('Invalid audit save on day ' + game.day);
        play.openFarm = () => {};
        return play;
    }
    function draw(name: string, render: () => void | Canvas) {
        ctx.fillStyle = '#352324';
        ctx.fillRect(0, 0, W, H);
        seen.clear();
        logs.length = 0;
        const output = render() || canvas;
        if (!seen.size) throw Error('No art drawn in ' + name);
        for (const id of seen) if (!textures.frames[id]) throw Error(name + ': unknown frame ' + id);
        rec[name] = { frames: [...seen], logs: logs.slice() };
        writeFileSync(join(out, name + '.png'), output.toBuffer('image/png'));
    }

    for (const key of ['start', 'middle', 'late', 'complete'] as const) {
        const play = session(Game.preset(key));
        // The gallery paints the farm and board independently from the same state.
        const screen = new FarmScreen(viewport, {
            game: play.game, selectPage() {}, persist() {},
        }, async () => {});
        const { farm, board } = play.game;
        const ranch = (name: string) => draw(name, () => screen.render(stage, paint));
        const page = (name: string) => draw(name, () => play.render(paint));
        await screen.enter();
        ranch('farm-' + key);
        page('board-' + key);
        if (key === 'start') {
            draw('waiting', () => play.render(paint, { failed: false, retry() {} }));
            screen.sceneReady = false;
            ranch('farm-preview');
            screen.sceneReady = true;
            const field = farm.fields[0];
            const dwell = (point: {x: number, y: number}, seconds: number) => {
                Object.assign(farm.player, {x: point.x, y: point.y});
                for (let i = 0; i < Math.ceil(seconds * 20); ++i) screen.tick(.05);
            };
            for (const action of ['mill', 'unlock']) {
                dwell(field.stations.find(site => site.action === action)!, 1.5);
            }
            if (!field.open || !field.line.mill) throw Error('Cannot open the starting corn field');
            dwell(corn.plot, 1.5);
            if (!farm.bags[0]) throw Error('Cannot harvest the starting corn field');
            ranch('corn-harvest');
            dwell(corn.intake, unloadSeconds(farm.bags[0]) + field.line.millSeconds * 1.2);
            if (!field.line.output || farm.bags[0]) throw Error('Cannot process harvested corn');
            ranch('corn-production');
            Object.assign(farm.player, layout.office);
            await screen.enter();
            for (let i = 0; i < 40; ++i) screen.tick(.05);
            if (!screen.upgradeOpen) throw Error('Upgrade panel did not open');
            ranch('upgrade');
        }
        if (key === 'middle') {
            for (const modal of ['demand', 'calendar', 'config', 'warehouse'] as const) {
                play['open'](modal);
                play.tick(.32);
                page('dialog-' + modal);
            }
            play.game.sound = false;
            play['open']('config');
            page('muted');
            play['open']('');
        }
        if (key === 'complete') {
            for (const [name, x, y, scale] of views) {
                Object.assign(farm.player, { x, y });
                await screen.enter();
                draw(name, () => farmPhoto(screen, stage, canvas, {x, y}, scale));
            }
            board.forEach((item, i) => {
                if (!item) board[i] = { kind: 'goods', product: i % productTitles.length, level: 1 + Math.floor(i / columns) };
            });
            page('stress');
            play.game.warehouse = [{ kind: 'goods', product: 0, level: 3 }];
            play['open']('warehouse');
            page('full');
            play['open']('');
        }
        play.selectPage('factory');
        page('factory-' + key);
        if (key === 'complete') {
            for (let id=2; id<14; id++) play.game.factory.fill(id,2);
            play.tick(.5);
            page('production');
        }
        if (key === 'complete' || key === 'middle') {
            play.floor.focus(play.game, key === 'middle' ? 2 : 8, tabTop(viewport.extra));
            page('card-' + key);
            play.floor.panel = { id: 19 };
            play.tick(.5);
            page('stock-' + key);
        }
    }

    const play = session(Game.preset('complete'));
    const cells = play.game.board;
    const compact = counterPaint(paint, .68);
    for (let group = 0; group < productTitles.length / 4; group++) {
        cells.fill(null);
        for (let i = 0; i < 4 * maxGoodsLevel; i++) {
            const product = group * 4 + Math.floor(i / maxGoodsLevel);
            if (product < productTitles.length) {
                cells[columns * Math.floor(i / 6) + i % 6] = { kind: 'goods', product, level: i % maxGoodsLevel + 1 };
            }
        }
        draw('food' + group, () => play.render(paint));
        draw('menu' + group, () => play.render(compact));
    }
    play['feedback'].reveal([24, 25], -.04, 23);
    play['feedback'].reveal([37, 38], -.25);
    play['feedback'].merge(-.23, 50, cells[50]!, false, false);
    draw('feedback1', () => play.render(paint));
    play.tick(.19);
    draw('feedback2', () => play.render(paint));

    {
        const menu = session(Game.preset('complete')), g = menu.game;
        const chest = g.warehouseIndex;
        // Exercise both series and every digit at a small physical resolution.
        for (const series of [0, 1]) {
            for (let slot = 0; slot < 6; slot++) {
                const product = series * 6 + slot;
                g.board[g.sourceFor(product)] = { kind: 'source', level: 1, product };
                g.supply.state.stock[product + 2][0] = product + 1;
            }
            draw('supplies' + series, () => menu.render(compact));
        }
        g.board[9] = { kind: 'goods', level: 1, product: 0 };
        while (g.warehouse.length < g.capacity - 1) g.warehouse.push({ kind: 'goods', level: 1, product: 1 });
        menu.down(cx(9), cy(9));
        menu.move(cx(chest), cy(chest));
        draw('pantryOpen', () => menu.render(compact));
        menu.up(cx(chest), cy(chest));
        menu.tick(.9);
        draw('pantryFull', () => menu.render(compact));
        if (g.warehouse.length !== g.capacity) throw Error('Missed last warehouse slot');
    }
    for (const day of [2, 12, 24, 30]) {
        const factory = session(hall(day));
        factory.selectPage('factory');
        draw('hall' + day, () => factory.render(paint));
        if (day === 2) {
            // A pan reveals the decoration outside the entrance view.
            factory.floor.camera.pan(310, 0, tabTop(viewport.extra, viewport.menuRow));
            draw('hallWest', () => factory.render(paint));
        }
        if (day === 30) {
            factory.game.factory.state.supplies.fill(200);
            for (let id=2; id<14; id++) factory.game.factory.fill(id,8);
            factory.tick(8);
            draw('hallProduction', () => factory.render(paint));
        }
    }
    await renderFlows(textures, out, rec);
    const review = sequences(textures, out, rec);
    await farmMotion(review);
    shopMotion(review);
    factoryMotion(review);
    writeFileSync(join(out, 'drawing.json'), JSON.stringify(textures.counts, null, 2));
    const audit = await auditFiles(out, textures, rec);
    writeFileSync(join(out, 'frames.json'), JSON.stringify({ frames: textures.frames, rec, productTitles }, null, 2));
    const all = Object.keys(rec);
    const motions = all.filter(id => id.startsWith('motion-'));
    const scenes = all.filter(id => !id.includes('/') && !id.startsWith('motion-'));
    const count = all.length;
    const report = join(root, 'index.html');
    const gallery = (title: string, dir: string, files: string[]) => `
        <h2>${title} · ${files.length}</h2><section>${files.map(file =>
            `<a href="${dir}/${file}"><img loading="lazy" src="${dir}/${file}" alt="">${file}</a>`
        ).join('')}</section>`;
    const png = (name: string) => name + '.png';
    writeFileSync(report, `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1"><title>爆米花美术审查</title>
        <style>body{margin:32px auto;padding:0 24px;max-width:1320px;background:#f6f3ee;color:#31251e;font:16px/1.6 system-ui}
        section{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:20px}
        a{color:#185d63;margin-right:1em}section a{margin:0;text-decoration:none}img{width:100%;display:block;border-radius:8px}</style>
        <h1>爆米花美术审查</h1><p>共生成 ${count} 张场景截图。${audit.build}</p>
        <p>图集共 ${audit.frameCount} 帧，综合场景引用 ${audit.used} 帧，空白 ${audit.empty} 帧，低透明度 ${audit.translucent} 帧。</p>
        <p>源图 ${audit.coverage.textures} 张 · 网格索引 ${audit.coverage.sources.length} · 兼容素材 ${audit.coverage.fallback.length} · 保留帧 ${audit.coverage.reserve.length} · 待检查 ${audit.coverage.unvisited.length}</p>
        <a href="audit/coverage.json">覆盖清单</a><a href="audit/files.json">文件清单</a><a href="audit/frames.json">场景引用</a><a href="audit/metrics.json">逐帧指标</a><a href="audit/drawing.json">绘制统计</a>
        ${gallery('商品与图集', 'audit', audit.previews)}
        ${gallery('动画分帧', 'audit', motions.map(png))}
        ${gallery('综合场景', 'audit', scenes.map(png))}
        ${gallery('农庄', 'farm', shots.farm.map(png))}
        ${gallery('工厂', 'workshop', shots.workshop.map(png))}</html>`);
    console.log('Audit:', count, 'screenshots, report:', report);
    if (audit.empty) throw Error('Empty painted frames: ' + audit.empty);
}

function drawProducts(out: string, textures: Textures) {
    const size = tileSize, sheet = createCanvas(maxGoodsLevel * size, productTitles.length * size);
    const preview = decorated(createStage(sheet, textures));
    for (let row = 0; row < productTitles.length; row++) {
        for (let i = 0; i < maxGoodsLevel; i++) {
            const x = (i + .5) * size, y = (row + .5) * size;
            preview.art('tiles', (row + i) % 2, x, y, size - 1);
            goodsArt(preview, row, i + 1, x, y, boardGoodsSize(i + 1));
        }
    }
    writeFileSync(join(out, 'products.png'), sheet.toBuffer('image/png'));
}
