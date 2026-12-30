import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import sharp from 'sharp';
import { center, maxGoodsLevel, productTitles } from '../cocos/assets/scripts/Config';
import { counterPaint, decorated } from '../cocos/assets/scripts/Decor';
import { Viewport, headerY } from '../cocos/assets/scripts/Viewport';
import { drawSky, headerLayout, tabCenter } from '../cocos/assets/scripts/ui/Navigation';
import { Game } from '../cocos/assets/scripts/Game';
import { atlas, baseMachineArt, boardGoodsSize, machineIcon, factoryGoodsArt, fx, goodsArt, goodsScale, type Paint } from '../cocos/assets/scripts/Paint';
import { Play } from '../cocos/assets/scripts/Play';
import { BoardFeedback } from '../cocos/assets/scripts/board/BoardFeedback';
import { cx, cy, held, pose, tileSize } from '../cocos/assets/scripts/board/BoardMotion';
import { village } from '../cocos/assets/scripts/board/BoardView';
import { drawBadge, drawPiece } from '../cocos/assets/scripts/board/BoardPiece';
import { drawProductChain } from '../cocos/assets/scripts/ui/BoardDialogs';
import { drawWarehouse } from '../cocos/assets/scripts/ui/WarehouseDialog';
import { bundleArt, recorder } from './cocosDrawing';

function started() {
    const play = new Play({ save() {}, sound() {}, music() {} });
    const game = play.game;
    game.farm.fields[0].open = true;
    ok(game.build(0) && game.build(2));
    game.supply.seed(8);
    return play;
}

test('tickets preserve aspect and opacity and use the same product scale as the factory', () => {
    const art = recorder(), factory = recorder(), draws: Parameters<Paint['art']>[] = [];
    art.p.art = (...args) => draws.push(args);
    for (let id = 0; id < 12; id++) for (let level = 1; level <= 12; level++) {
        draws.length = 0;
        goodsArt(art.p, id, level, 100, 60, 44, .5, 36);
        equal(art.labels.size, 0);
        const frame = (id % 6) * 12 + level - 1;
        const scale = goodsScale(id, level);
        deepStrictEqual(draws, [[id < 6 ? 'harvest' : 'riceCakes', frame, 100, 60, 44 * scale, 36 * scale, .5]]);
        if (level <= 6) {
            factory.clear();
            factoryGoodsArt(factory.p, id + 2, level, 100, 60, 44);
            equal(factory.sprites[0].width, 44 * scale);
        }
    }
});

test('the catalog keeps four fixed slots per row and only reveals discovered product art', () => {
    const all = Array.from({ length: maxGoodsLevel }, (_, i) => i + 1);
    for (const product of [0, 11]) {
        const game = Game.preset('complete');
        const cells = game.board.flatMap((item, i) => item ? [] : [i]);
        for (const known of [[], [3, 5, 12], all]) {
            known.forEach((level, i) => game.board[cells[i]] = { kind: 'goods', product, level });
            const { p, labels, sprites } = recorder();
            drawProductChain({ p, hit() {}, close() {} }, game, product);
            const marks = sprites.filter(s => s.sprite === 'uiUnknown');
            equal(sprites.filter(s => s.sprite === 'uiNext').length, 9);
            const forms = sprites.filter(s => /^(harvest|riceCakes)/.test(s.sprite));
            equal(marks.length, maxGoodsLevel - known.length);
            equal(forms.length, known.length);
            equal(sprites.filter(s => s.sprite === 'caseOak').length, maxGoodsLevel - known.length);
            equal(sprites.filter(s => s.sprite === 'caseRuby').length, Number(known.includes(maxGoodsLevel)));
            equal(sprites.filter(s => s.sprite === (product < 6 ? 'caseJade' : 'caseSky')).length,
                known.filter(level => level < maxGoodsLevel).length);
            const slots = all.map(level => labels.get(level + ' 级')!);
            equal(new Set(slots.map(([x]) => x)).size, 4);
            equal(new Set(slots.map(([, y]) => y)).size, 3);
            all.forEach((level, i) => {
                const [x, y] = slots[i];
                if (i % 4) ok(x > slots[i - 1][0] && y === slots[i - 1][1]);
                if (i >= 4) ok(x === slots[i - 4][0] && y > slots[i - 4][1]);
                const inSlot = (a: { x: number; y: number }) => a.x === x && a.y < y && a.y > y - 126;
                if (!known.includes(level)) return ok(marks.some(inSlot));
                const sheet = product < 6 ? 'harvest' : 'riceCakes';
                equal(forms.find(inSlot)?.sprite, sheet + ((product % 6) * maxGoodsLevel + i));
            });
            ok(labels.has(productTitles[product] + '发射器') && labels.has('获取途径'));
            ok(sprites.some(s => s.sprite === 'dispensers' + product));
        }
    }
});

test('every rice cake, dispenser, control and effect has visible art and a transparent gutter', async () => {
    deepStrictEqual(atlas.riceCakes, [12, 6]);
    deepStrictEqual(atlas.dispensers, [7, 2]);
    deepStrictEqual(atlas.navigation, [3, 2]);
    deepStrictEqual(atlas.effects, [4, 2]);
    for (const sheet of ['riceCakes', 'dispensers', 'navigation', 'effects'] as const) {
        const [cols, rows] = atlas[sheet];
        const bundle = sheet === 'navigation' ? 'resources' : sheet === 'riceCakes' ? 'board-rice' : 'board';
        const region = bundleArt[bundle][sheet];
        const source = sharp(`cocos/assets/${bundle}/${region?.page ?? sheet}.png`);
        if (region) {
            const [left, top, width, height] = region.rect;
            source.extract({left, top, width, height});
        }
        const { data, info } = await source.extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
        const w = info.width / cols, h = info.height / rows;
        ok(Number.isInteger(w) && Number.isInteger(h), sheet);
        for (let frame = 0; frame < cols * rows; frame++) {
            const start = Math.floor(frame / cols) * h * info.width + frame % cols * w;
            let visible = false;
            for (let y = 0; y < h; y++) {
                const offset = start + y * info.width, line = data.subarray(offset, offset + w);
                const edge = y === 0 || y === h - 1 ? line.some(Boolean) : line[0] || line[w - 1];
                ok(!edge, `${sheet} frame ${frame} touches the edge at row ${y}`);
                visible ||= line.some(alpha => alpha >= 128);
            }
            ok(visible, `${sheet} frame ${frame} is empty`);
        }
    }
});

test('each rice cake grows from a single cracker through the tiered display', async () => {
    const [cols, rows] = atlas.riceCakes;
    const { data, info } = await sharp('cocos/assets/board-rice/riceCakes.png').extractChannel('alpha')
        .raw().toBuffer({ resolveWithObject: true });
    const side = info.width / cols;
    equal(info.height, side * rows);
    for (let row = 0; row < rows; row++) {
        let previous = 0;
        for (let col = 0; col < cols; col++) {
            let area = 0, left = side, right = 0, top = side, bottom = 0;
            for (let y = 0; y < side; y++) {
                const start = (row * side + y) * info.width + col * side;
                for (let x = 0; x < side; x++) {
                    const alpha = data[start + x];
                    area += alpha;
                    if (alpha < 128) continue;
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y);
                }
            }
            const label = `flavour ${row}, grade ${col + 1}`;
            if (col < 10) ok(area > previous, label);
            // The sail, balloon and gramophone have open silhouettes.
            else ok(Math.max(right - left, bottom - top) >= side * .82, label);
            previous = area;
        }
    }
});

test('both plain factory machines use distinct unflavoured sprites even when locked', () => {
    const art = recorder(), draws: Parameters<Paint['art']>[] = [];
    art.p.art = (...args) => draws.push(args);
    for (const id of [0, 1]) baseMachineArt(art.p, id, 60, 60, 68, .45);
    deepStrictEqual(draws, [['dispensers', 12, 60, 60, 68, 68, .45], ['dispensers', 13, 60, 60, 68, 68, .45]]);
});

test('the factory keeps plain outputs and machines separate from milk rice', () => {
    const { p } = recorder(), keys: string[] = [];
    p.workshopArt = key => { keys.push(key); };
    for (const id of [0, 1, 8]) {
        machineIcon(p, id, 60, 60, 68);
        factoryGoodsArt(p, id, 1, 60, 60, 68);
    }
    deepStrictEqual(keys, ['popper', 'plainPopcorn', 'steamer', 'plainRice', 'press0-1', 'rice0-1']);
});

function pieceView(p: Paint) {
    return { p, time: 0, warehouseCount: 8, warehouseCapacity: 10, feedback: new BoardFeedback(),
        products: Array.from({ length: 12 }, (_, i) => ({ stock: i + 2, open: false })) };
}

test('same-grade products match in visual size and grow with and without a customer pin', async () => {
    const art = recorder();
    for (const sheet of ['harvest', 'riceCakes', 'menuPopcorn', 'menuRice'] as const) {
        const small = sheet === 'menuPopcorn' || sheet === 'menuRice';
        const view = pieceView(counterPaint(art.p, small ? .5 : 2));
        const bundle = small ? 'board' : sheet === 'harvest' ? 'production' : 'board-rice';
        const region = bundleArt[bundle][sheet];
        const source = sharp(`cocos/assets/${bundle}/${region?.page ?? sheet}.png`);
        if (region) {
            const [left, top, width, height] = region.rect;
            source.extract({ left, top, width, height });
        }
        const [cols, rows] = atlas[sheet];
        const { data: alpha, info } = await source.extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
        const side = info.width / cols;
        equal(side * rows, info.height);
        for (let row = 0; row < 6; row++) {
            const product = row + (sheet === 'harvest' || sheet === 'menuPopcorn' ? 0 : 6);
            let previous = 0, previousMarked = 0, previousFixed = 0;
            for (let level = 1; level <= maxGoodsLevel; level++) {
                art.clear();
                const item = { kind: 'goods' as const, product, level };
                drawPiece(view, item, pose(100, 100));
                drawBadge(view, item, 100, 100, 'R1');
                const frame = row * maxGoodsLevel + level - 1;
                const piece = art.sprites.find(s => s.sprite === sheet + frame);
                ok(piece && piece.width > 0 && piece.width < tileSize);
                equal(piece.x, 100);
                equal(piece.y, 100);
                equal(art.labels.size, 0);
                const pin = art.sprites.find(s => s.sprite === 'uiPearl');
                ok(pin);
                const w = pin.width, h = w, radius = w / 2, x = pin.x - radius, y = pin.y - radius;
                const u = frame % cols * side, v = Math.floor(frame / cols) * side;
                // Project the alpha of each source texel at the size actually drawn.
                const scale = piece.width / side;
                let visible = 0, marked = 0, left = side, right = 0, top = side, bottom = 0;
                for (let j = 0; j < side; ++j) for (let i = 0; i < side; ++i) {
                    const a = alpha[(v + j) * info.width + u + i];
                    if (a >= 128) {
                        left = Math.min(left, i);
                        right = Math.max(right, i);
                        top = Math.min(top, j);
                        bottom = Math.max(bottom, j);
                    }
                    const coverage = a / 255 * scale * scale;
                    visible += coverage;
                    const px = piece.x + (i + .5 - side / 2) * scale, py = piece.y + (j + .5 - side / 2) * scale;
                    const dx = Math.max(x + radius - px, px - x - w + radius, 0);
                    const dy = Math.max(y + radius - py, py - y - h + radius, 0);
                    if (dx * dx + dy * dy > radius * radius) marked += coverage;
                }
                // Weight the alpha-equivalent side at 80% and the mean extent at
                // 20%. Limit the long edge of slender forms such as the nut bar.
                const width = (right - left + 1) * scale, height = (bottom - top + 1) * scale;
                const span = Math.max(.8 * Math.sqrt(visible) + .1 * (width + height), .72 * Math.max(width, height));
                const expected = (78 + 4 * (level - 1)) * boardGoodsSize(level) / 160;
                const label = sheet + ' flavour ' + row + ', grade ' + level;
                ok(Math.abs(span - expected) < (small ? .5 : .04),
                    label + ' measured source span ' + (span / scale).toFixed(1));
                // Catalog and ticket slots stay fixed while board slots grow.
                const fixed = visible / boardGoodsSize(level) ** 2;
                ok(visible > previous && marked > previousMarked && fixed > previousFixed, label);
                previous = visible;
                previousMarked = marked;
                previousFixed = fixed;
            }
        }
    }
});

test('all twelve levers pivot within their tile and leave no stencil at rest', () => {
    const art = recorder(), view = pieceView(art.p);
    for (let product = 0; product < 12; ++product) {
        const item = { kind: 'source' as const, product, level: 1 };
        const positions = [0, .2, .6, 1, 0].map(lever => {
            art.clear();
            drawPiece(view, item, { ...pose(100, 100), lever });
            equal(art.masks, lever ? 1 : 0);
            ok(art.images.includes('dispensers' + product));
            const knob = art.sprites.find(s => s.sprite === 'effects' + fx.knob);
            if (!lever) return equal(knob, undefined);
            ok(knob && knob.x > 100 && knob.x + knob.width / 2 < 146);
            return knob.y;
        });
        ok(positions[1]! < positions[2]! && positions[2]! < positions[3]!);
    }
});

test('a high-level merge glows, but the next touch never drags the old pieces or the light', () => {
    const art = recorder(), play = started();
    const g = play.game;
    for (const cell of [17, 24]) g.board[cell] = { kind: 'goods', product: 8, level: 11 };
    const draw = (dt: number) => { art.clear(); play.tick(dt); play.render(art.p); };
    play.down(cx(17), cy(17));
    play.up(cx(24), cy(24));
    equal(g.board[24]?.level, 12);
    draw(.04);
    equal(art.images.filter(id => id === 'riceCakes34').length, 2);
    draw(.12);
    ok(art.images.includes('riceCakes35') && art.images.includes('effects' + fx.rays));
    play.down(cx(24), cy(24));
    play.move(cx(16), cy(16));
    draw(.02);
    equal(art.images.filter(id => id === 'riceCakes35').length, 1);
    ok(!art.images.some(id => id.startsWith('effects') || id === 'riceCakes34'));
    play.cancel();
});

test('breaking a lock scatters frost once and the effect is gone after a long frame', () => {
    const art = recorder(), play = started();
    const cell = play.game.fire(center);
    play.down(cx(cell), cy(cell));
    play.up(cx(15), cy(15));
    play.tick(.1);
    // The next shot can start while the first lock is still in the air.
    play.down(cx(center), cy(center));
    play.up(cx(center), cy(center));
    play.render(art.p);
    ok(art.images.includes('effects' + fx.cracks) && art.images.includes('effects' + fx.ice));
    art.clear();
    play.tick(1);
    play.render(art.p);
    ok(!art.images.some(id => id.startsWith('effects')));
    equal(play.game.board[15]?.level, 2);
});

test('two fast unlocks keep separate locks and reaching for one result only stops that one', () => {
    const art = recorder(), play = started();
    for (const [from, to, level] of [[16, 15, 1], [23, 22, 2]]) {
        play.game.board[from] = { kind: 'goods', product: 0, level };
        play.down(cx(from), cy(from));
        play.up(cx(to), cy(to));
        play.tick(.05);
    }
    const cracks = () => {
        art.clear();
        play.render(art.p);
        return art.sprites.filter(s => s.sprite === 'effects' + fx.cracks).map(s => s.y);
    };
    deepStrictEqual(cracks(), [cy(15), cy(22)]);
    play.down(cx(15), cy(15));
    deepStrictEqual(cracks(), [cy(22)]);
    play.cancel();
    play.tick(.8);
    deepStrictEqual(cracks(), []);
});

test('the caramel region stays locked on day two and lights only remaining seals on day three', () => {
    const art = recorder(), play = started();
    const g = play.game;
    g.board[9] = { kind: 'goods', product: 0, level: 1 };
    ok(g.prepareTicket(g.current()[0]));
    const render = () => { art.clear(); play.render(art.p); };
    const tap = (name: string) => {
        const xy = art.labels.get(name)!;
        play.down(...xy);
        play.up(...xy);
    };
    render();
    tap('交付');
    play.tick(1.2);
    render();
    ok(!art.labels.has('焦糖爆米花机蓝图') && !art.labels.has('棋盘新区'));
    tap('领取并进入第 2 天');
    play.tick(.28);
    render();
    equal(g.day, 2);
    ok(!g.visible(2) && art.labels.has('第3天'));
    ok(!art.images.includes('effects' + fx.mint));
    const tray = () => art.sprites.filter(s => s.sprite.startsWith('harvest') && s.y === 171);
    const meals = tray();
    deepStrictEqual(meals.map(s => s.sprite), ['harvest2', 'harvest3', 'harvest4']);
    ok(meals.every((s, i) => s.width === 56 * goodsScale(0, i + 3)));
    equal(meals[1].x, 375);
    ok(Math.abs(meals[0].x + meals[2].x - 750) < 1e-6);
    for (const order of g.current()) {
        ok(g.prepareTicket(order));
        render();
        tap('交付');
        play.tick(1.2);
    }
    render();
    ok(art.labels.has('焦糖爆米花机蓝图') && art.labels.has('棋盘新区'));
    tap('领取并进入第 3 天');
    play.tick(.28);
    render();
    equal(g.day, 3);
    equal(g.blueprint, 3);
    deepStrictEqual(tray().map(s => s.sprite), ['harvest15', 'harvest4', 'harvest3']);
    const glints = art.sprites.filter(s => s.sprite === 'effects' + fx.mint);
    deepStrictEqual(glints.map(s => [s.x, s.y]), [2, 3, 10].map(i => [cx(i), cy(i)]));
    ok(g.visible(2) && !g.visible(3));
    ok(!art.sprites.some(s => s.sprite.startsWith('harvest') && s.x === cx(3) && s.y === cy(3)));
    play.tick(.6);
    render();
    ok(!art.images.includes('effects' + fx.mint) && !art.labels.has('第3天'));
});

test('leaving during the last sale restores a settled day without replaying the guest or payment', () => {
    for (const extra of [0, 466]) {
        const art = recorder(), play = started();
        play.extraHeight = () => extra;
        const render = () => { art.clear(); play.render(art.p); };
        const tap = (text: string) => {
            const [x, y] = art.labels.get(text)!;
            play.down(x, y * 1334 / (1334 + extra));
            play.up(x, y * 1334 / (1334 + extra));
        };
        const order = play.game.current()[0];
        ok(play.game.prepareTicket(order));
        render();
        tap('交付');
        equal(play.game.coins, order.gold);
        ok(play.game.settling);
        play.tick(.12);
        render();
        const title = '第 1 天结算', entering = art.labels.get(title)![1];
        ok(art.images.includes('customers0'));
        play.hide();
        play.show();
        render();
        ok(art.labels.get(title)![1] < entering);
        ok(!art.images.includes('customers0') && !art.images.some(id => id.startsWith('effects')));
        equal(play.game.coins, order.gold);
        tap('领取并进入第 2 天');
        equal(play.game.day, 2);
        equal(play.game.coins, order.gold + 20);
    }
});

test('claiming a recovered day pays once and sends only the bonus rows to their live destinations', () => {
    const game = new Game();
    for (const field of game.farm.fields) field.open = true;
    while (game.day <= 9) {
        while (game.blueprint !== undefined) ok(game.build(game.blueprint));
        for (const order of game.current()) ok(game.prepareTicket(order) && game.deliver(order));
        if (game.day === 9) break;
        ok(game.confirmDay());
    }
    const snapshot = game.save(), { gold, genes, storage } = game.reward();
    ok(game.settling && gold > 0 && genes > 0 && storage && game.reward().blueprint !== null);
    for (const extra of [0, 475]) for (const exit of ['rest', 'hide', 'switch']) {
        const play = new Play({ save() {}, sound() {}, music() {} }, snapshot);
        play.openFarm = () => {};
        play.extraHeight = () => extra;
        const art = recorder();
        const draw = () => { art.clear(); play.render(art.p); };
        const sprites = (id: string) => art.sprites.filter(s => s.sprite === id);
        draw();
        const [x, row] = art.labels.get('领取并进入第 10 天')!, y = row * 1334 / (1334 + extra);
        const start = sprites('uiCoins')[0];
        for (let n = 0; n < 2; ++n) { play.down(x, y); play.up(x, y); }
        draw();
        ok(sprites('icons0').some(s => s.x === start.x && s.y === start.y));
        play.tick(.29);
        draw();
        equal(sprites('uiCoins').length, 0);
        equal(sprites('uiChest').length, 1);
        equal(sprites('uiBlueprint').length, 1);
        equal(sprites('navigation1').length, 1);
        const cell = play.game.warehouseIndex;
        if (exit === 'hide') { play.hide(); play.show(); }
        if (exit === 'switch') { play.selectPage('factory'); play.selectPage('board'); }
        draw();
        if (exit === 'rest') {
            play.tick(.36);
            draw();
            const glows = sprites('effects' + fx.glow);
            const at = (x: number, y: number) => glows.some(sprite => sprite.x === x && sprite.y === y);
            ok(at(headerLayout(undefined).coinX, headerY));
            ok(at(cx(cell), cy(cell) + play.boardInset));
            for (const page of ['farm', 'factory'] as const) {
                const hit = tabCenter(page, true, extra);
                ok(at(hit.x, hit.y));
            }
            play.tick(.2);
            draw();
        }
        equal(sprites('uiChest').length + sprites('uiBlueprint').length + sprites('navigation1').length, 0);
        equal(play.game.day, 10);
        equal(play.game.coins, game.coins + gold);
        equal(play.game.genes, game.genes + genes);
        equal(play.game.capacity, game.capacity + storage);
        ok(!play.game.confirmDay());
    }
});

test('sealed, flying and lifted pieces keep their level-specific size without corner grades', () => {
    const art = recorder(), view = pieceView(art.p);
    for (const product of [0, 11]) for (const level of [1, 9, 10, 12]) {
        for (const at of [pose(375, 650), pose(355, 580, .58, .58, 24), held(410, 510, .15)]) {
            art.clear();
            const item = { product, level, kind: at.lift ? 'goods' as const : 'seal' as const };
            drawPiece(view, item, at);
            const food = art.sprites.find(s => s.sprite.startsWith(product === 0 ? 'harvest' : 'riceCakes'));
            equal(food?.width, boardGoodsSize(level) * at.sx * goodsScale(product, level));
            equal(food?.y, at.y);
            if (!at.lift) {
                drawBadge(view, item, at.x, at.y);
                ok(art.images.includes('lockGold'));
            }
            equal(art.labels.size, 0);
        }
    }
});

test('paired flavours retain distinct art without level plates on the board or in storage', () => {
    const art = recorder(), view = pieceView(art.p);
    for (const level of [1, 12]) {
        art.clear();
        const pair = [2, 8].map(product => ({ kind: 'goods' as const, product, level }));
        for (const item of pair) drawPiece(view, item, pose(60, 60));
        drawWarehouse({ p: art.p, hit() {}, close() {} }, pair, true, () => {});
        for (const sheet of ['harvest', 'riceCakes']) {
            const frame = 2 * maxGoodsLevel + level - 1;
            equal(art.images.filter(id => id === sheet + frame).length, 2);
        }
        ok(!art.labels.has(String(level)));
    }
});

test('switch appears only for a paired product and stock follows the selected output', () => {
    for (let id = 0; id < 12; id++) {
        const art = recorder(), view = pieceView(art.p);
        const item = { kind: 'source' as const, product: id, level: 1 };
        view.products[id].open = true;
        view.products[(id + 5) % 12].open = true;
        drawPiece(view, item, pose(100, 100));
        ok(!art.images.includes('uiSwap'));
        art.clear();
        view.products[(id + 6) % 12].open = true;
        drawPiece(view, item, pose(100, 100));
        const button = art.sprites.find(s => s.sprite === 'uiSwap');
        ok(button && button.x === 129 && button.y === 72 && button.width >= 34);
        deepStrictEqual(art.images.filter(a => a.startsWith('dispensers')), ['dispensers' + id]);
        deepStrictEqual(art.images.filter(a => a.startsWith('stockDigits')),
            [...String(view.products[id].stock)].map(d => 'stockDigits' + d));
    }
});

test('tapping the switch changes the machine and its actual output together on short and tall boards', () => {
    for (const extra of [0, 292]) {
        const art = recorder();
        const play = new Play({ save() {}, music() {}, sound() {} }, Game.preset('late').save());
        play.extraHeight = () => extra;
        const source = play.game.sourceFor(0), x = cx(source), y = cy(source);
        const tap = (x: number, y: number) => {
            const point = (y + play.boardInset) * 1334 / (1334 + extra);
            play.down(x, point);
            play.up(x, point);
            play.tick(.5);
            art.clear();
            play.render(art.p);
        };
        play.render(art.p);
        ok(art.images.includes('dispensers0'));
        tap(x + 29, y - 28);
        ok(art.images.includes('dispensers6') && !art.images.includes('dispensers0'));
        tap(x, y);
        ok(play.game.board.some(item => item?.kind === 'goods' && item.product === 6));
        tap(x + 29, y - 28);
        ok(art.images.includes('dispensers0') && !art.images.includes('dispensers6'));
    }
});

test('the switch can be cancelled, and a quick shot interrupts the turn without showing stale stock', () => {
    const art = recorder(), play = new Play({ save() {}, music() {}, sound() {} }, Game.preset('late').save());
    const g = play.game, i = g.sourceFor(0), x = cx(i), y = cy(i);
    const stock = g.supply.totalStock;
    const render = () => { art.clear(); play.render(art.p); };
    play.down(x + 29, y - 28);
    play.up(x, y);
    equal(g.board[i]?.product, 0);
    play.down(x + 29, y - 28);
    play.up(x + 29, y - 28);
    play.tick(.09);
    render();
    equal(g.supply.totalStock, stock);
    ok(art.images.includes('effects' + fx.mint) && art.images.includes('dispensers6'));
    ok(!art.images.includes('dispensers0'));
    play.down(x, y);
    play.up(x, y);
    render();
    ok(!art.images.includes('effects' + fx.mint));
    equal(g.supply.totalStock, stock - 1);
    ok(g.board.some(item => item?.kind === 'goods' && item.product === 6));
});

test('a stopped hold clears its meter and the empty dispenser settles while the finger stays down', () => {
    const art = recorder(), play = started();
    play.game.supply.state.stock[2][0] = 1;
    const x = cx(center), y = cy(center);
    const meter = () => art.sprites.find(s => s.sprite === 'cocoa' && s.x === x && s.y === y - 40);
    const draw = (dt: number) => {
        art.clear();
        play.tick(dt);
        play.render(art.p);
        return art.sprites.find(s => s.sprite === 'dispensers0')!;
    };
    play.down(x, y);
    draw(.25);
    ok(meter());
    ok(art.sprites.some(s => s.sprite === 'uiKernel' && s.y === y - 40));
    draw(.08);
    ok(!meter() && art.labels.has('库存不足'));
    ok(draw(.035).x !== x);
    equal(draw(.25).x, x);
    ok(!meter());
    play.up(x, y);
    equal(play.game.supply.totalStock, 0);
});

test('the shop skyline keeps both landmarks, a fixed axle and rising steam with top bleed', () => {
    for (const [horizon, bleed] of [[151, 0], [305, 29], [504, 68]]) {
        const { p } = recorder();
        const details: Parameters<NonNullable<Paint['image']>>[] = [];
        p.image = (...args) => details.push(args);
        const capture = (second: number) => {
            details.length = 0;
            village(p, horizon, bleed, second);
            const sails = details.find(a => a[0] === 'millSails')!;
            const steam = details.filter(a => a[0] === 'villageSteam');
            equal(steam.length, 3);
            // The rotor clears the first customer on short and tall phones,
            // even while its square is turned through 45 degrees.
            ok(sails[1] > sails[3] / Math.SQRT2);
            ok(sails[1] + sails[3] / Math.SQRT2 < (horizon <= 151 ? 79 : 72));
            for (const [, x, y, w, h, opacity] of [sails, ...steam]) {
                ok(x > w / 2 && x < 750 - w / 2 && y + h / 2 < horizon);
                ok(opacity! >= 0 && opacity! <= 1);
            }
            const sky = details.find(a => a[0] === 'skyBand');
            if (horizon + bleed > 280) ok(sky && sky[2] - sky[4] / 2 <= -bleed);
            return { sails, steam };
        };
        const first = capture(0), later = capture(.31);
        deepStrictEqual(first.sails.slice(1, 5), later.sails.slice(1, 5));
        ok(first.sails[6]! < later.sails[6]!);
        ok(first.steam[0][2] > later.steam[0][2]);
    }
});

test('the walnut counter stops behind the receipt rail and the inlay fits below the tray', () => {
    for (const height of [667, 736, 800, 900, 982]) for (const capsule of [false, true]) {
        const v = new Viewport();
        if (capsule) v.fitDouyin(375, height, {left:0, right:375, top:24, bottom:height-12},
            {left:275, right:367, top:30, bottom:56});
        else v.fit(375, height);
        const art = recorder(), play = new Play({save() {}, music() {}, sound() {}}, undefined, v);
        const edges = new Map<string, {top: number; bottom: number}>();
        const original = art.stage.image.bind(art.stage);
        art.stage.image = (...args) => {
            const [key, , y, , h] = args;
            edges.set(key, {top: y + art.offset - h/2, bottom: y + art.offset + h/2});
            original(...args);
        };
        play.render(decorated(art.stage));
        const counter = edges.get('counter')!, tray = edges.get('tray')!;
        const rail = edges.get('wood4')!, dock = edges.get('mainRail')!;
        ok(rail.top <= counter.top && counter.top < rail.bottom);
        ok(counter.bottom >= dock.top && edges.get('millSails')!.bottom < rail.top);
        const gold = edges.get('marquetry');
        if (gold) ok(gold.top > tray.bottom && gold.bottom < dock.top);
        else ok(dock.top - tray.bottom <= 25);
    }
});

test('swallows bank around the mail balloon inside the clear sky on both screens', () => {
    const { p } = recorder();
    const stack: Parameters<NonNullable<Paint['image']>>[] = [];
    p.image = (...args) => stack.push(args);
    for (const loading of [false, true]) for (const room of [44, 62, 93, 173, 273, 446]) {
        let crossed = false;
        for (let i = 0; i <= 480; ++i) {
            stack.length = 0;
            drawSky(p, 94 + room, i / 24, loading);
            const birds = stack.filter(([id]) => id.startsWith('swallow'));
            const post = stack.find(([id]) => id === 'skyPost');
            equal(birds.length, room < 45 ? 0 : 2);
            equal(!!post, room > 92);
            for (const bird of birds) {
                const [, x, y, w, h] = bird;
                ok(y - h/2 > 94 && y + h/2 < 94 + room);
                if (!post) continue;
                ok(stack.indexOf(bird) < stack.indexOf(post));
                if (Math.abs(x - post[1]) > (w + post[3]) / 2) continue;
                crossed = true;
                if (room > 250) ok(Math.abs(y - post[2]) > (h + post[4]) / 2);
            }
        }
        equal(crossed, room > 92);
    }
});

test('warehouse plate reflects an expanded capacity', () => {
    const art = recorder();
    drawPiece(pieceView(art.p), { kind: 'warehouse', level: 1, product: 0 }, pose(400, 710));
    ok(art.images.includes('stockSlash'));
    deepStrictEqual(art.images.filter(a => a.startsWith('stockDigits')), ['stockDigits8', 'stockDigits1', 'stockDigits0']);
});

test('warehouse opens only for a valid drop and stays full when refusing another item', () => {
    const art = recorder(), play = started();
    const g = play.game, x = cx(g.warehouseIndex), y = cy(g.warehouseIndex);
    function expectChest(frame: number) {
        art.clear();
        play.render(art.p);
        deepStrictEqual(art.images.filter(id => id.startsWith('warehouse')), ['warehouse' + frame]);
    }
    function hover(from: number) {
        play.down(cx(from), cy(from));
        play.move(x, y);
    }
    const cell = g.fire(center), goods = g.board[cell];
    ok(goods?.kind === 'goods');
    for (let i = 1; i < g.capacity; i++) g.warehouse.push({ ...goods });
    expectChest(0);
    hover(center); // Swapping the dispenser does not put it into storage.
    expectChest(0);
    play.cancel();
    hover(cell);
    expectChest(1);
    play.cancel();
    expectChest(0);
    equal(g.warehouse.length, g.capacity - 1);
    equal(g.board[cell], goods);

    hover(cell);
    play.tick(.12);
    expectChest(1);
    const above = art.sprites.find(s => s.sprite === 'harvest0' && s.x === x);
    ok(above && above.y < y - 40 && above.width < 70);
    play.up(x, y);
    play.tick(.08);
    expectChest(1);
    const entering = art.sprites.find(s => s.sprite === 'harvest0' && s.x === x);
    ok(entering && entering.width < above.width && entering.y > above.y);
    play.tick(1);
    expectChest(2);
    equal(g.warehouse[g.capacity - 1], goods);
    equal(g.board[cell], null);
    const next = g.fire(center), refused = g.board[next];
    ok(refused?.kind === 'goods');
    hover(next);
    expectChest(2);
    play.up(x, y);
    play.tick(1);
    expectChest(2);
    equal(g.warehouse.length, g.capacity);
    equal(g.board[next], refused);
});
