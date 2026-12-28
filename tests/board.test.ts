import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Play } from '../cocos/assets/scripts/Play';
import { Game } from '../cocos/assets/scripts/Game';
import { center, productTitles } from '../cocos/assets/scripts/Config';
import { boardHeight, boardWidth, cellAt, cx, cy, tileLeft, tileSize, tileTop } from '../cocos/assets/scripts/board/BoardMotion';
import { dayOrders } from '../cocos/assets/scripts/orders/OrderProgress';
import { demand } from '../cocos/assets/scripts/orders/OrderHints';
import { drawDemand } from '../cocos/assets/scripts/ui/BoardDialogs';
import { orderBottom } from '../cocos/assets/scripts/orders/OrderTickets';
import { atlas, boardGoodsSize } from '../cocos/assets/scripts/Paint';
import { H, headerY, Viewport } from '../cocos/assets/scripts/Viewport';
import { drawBoardHeader } from '../cocos/assets/scripts/ui/Navigation';
import type { Hit } from '../cocos/assets/scripts/Ui';
import { index, recorder } from './cocosDrawing';

// Except when explicitly loading a save, exercise board input after both
// free machines have been built and the first supply of butter is available.
function started() {
    const g = new Game();
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    g.supply.seed(8);
    return g;
}

function board(extra = 0, saved?: string) {
    const art = recorder();
    let pulses = 0;
    const play = new Play({ save(data) { saved = data; }, sound() {}, music() {}, vibrate() { pulses++; } },
        saved ?? started().save());
    play.extraHeight = () => extra;
    let farms = 0;
    play.openFarm = () => { ++farms; };
    const y = (v: number) => v * H / (H + extra);
    function draw() {
        art.clear();
        play.tick(.2);
        play.render(art.p);
    }
    function tap(label: string) {
        const sprite = art.sprites.find(s => s.sprite === label);
        const pos = sprite ? [sprite.x, sprite.y] : art.labels.get(label);
        ok(pos, label);
        play.down(pos[0], y(pos[1]));
        play.up(pos[0], y(pos[1]));
        draw();
    }
    function drag(from: number, to = from) {
        play.down(cx(from), y(cy(from) + play.boardInset));
        play.up(cx(to), y(cy(to) + play.boardInset));
        draw();
    }
    draw();
    return { play, art, draw, tap, drag, saved: () => saved, farms: () => farms, pulses: () => pulses };
}

test('header targets fit beside the host capsule and the balance still reports every coin', () => {
    const game = Game.preset('complete');
    game.coins = 123456789;
    for (const capsule of [0, 278, 243, 165]) {
        const viewport = new Viewport();
        if (capsule) viewport.fitDouyin(375, 812, { left: 0, top: 24, right: 375, bottom: 796 },
            { left: capsule, top: 24, right: 370, bottom: 48 });
        const row = viewport.menuRow, scene = recorder(), calls: string[] = [];
        const targets: { x: number; y: number; w: number; h: number; run(): void }[] = [];
        const hit: Hit = (x, y, w, h, run) => targets.push({ x, y, w, h, run });
        const tap = (x: number, y: number) => {
            const hits = targets.filter(t => t.x <= x && t.x + t.w >= x && t.y <= y && t.y + t.h >= y);
            equal(hits.length, 1);
            hits[0].run();
        };
        drawBoardHeader(scene.p, game, row, hit, {
            settings: () => calls.push('settings'), demand: () => calls.push('demand'),
            calendar: () => calls.push('calendar'), notify: message => calls.push(message),
        });
        for (const [i, t] of targets.entries()) {
            ok(t.y >= (row?.hitTop ?? 0) && t.y + t.h <= 86);
            ok(t.x + t.w <= (capsule ? capsule * 2 : 750));
            if (i > 0) ok(t.x > targets[i - 1].x + targets[i - 1].w);
        }
        const coin = scene.sprites.find(s => s.sprite === 'icons0')!;
        tap(coin.x, coin.y);
        const date = [...scene.labels].find(([text]) => text.startsWith('第'))!;
        tap(...date[1]);
        ok([...scene.labels.keys()].some(label => label.includes('0/' + game.orderList.length)));
        const book = scene.sprites.find(s => s.sprite === 'navigation4');
        equal(!!book, capsule !== 165);
        equal(scene.labels.has('今日需求'), !capsule || capsule === 278);
        if (book) tap(book.x, book.y);
        const gear = scene.sprites.find(s => s.sprite === 'navigation5')!;
        tap(gear.x, gear.y);
        deepStrictEqual(calls, ['123,456,789 金币', 'calendar', ...(book ? ['demand'] : []), 'settings']);
    }
});

test('the enlarged board is anchored at the bottom and all 63 tiles share their rendered and tappable edges', () => {
    equal(tileSize, 96);
    equal(tileTop, 319);
    equal(tileTop + boardHeight, 1183);
    equal(boardWidth, 7 * tileSize);
    equal(boardHeight, 9 * tileSize);
    const edge = tileSize / 2 - .1;
    for (let i = 0; i < 63; i++) {
        for (const dx of [-edge, edge]) for (const dy of [-edge, edge])
            equal(cellAt(cx(i) + dx, cy(i) + dy), i);
    }
    equal(cellAt(tileLeft - .1, cy(0)), -1);
    equal(cellAt(tileLeft + boardWidth, cy(0)), -1);
    equal(cellAt(cx(0), tileTop - .1), -1);
    equal(cellAt(cx(0), tileTop + boardHeight), -1);

    for (const extra of [0, 288, 466]) {
        const { play, draw, art } = board(extra, Game.preset('complete').save());
        const corners = [0, 6, 56, 62];
        for (const [j, cell] of corners.entries())
            play.game.board[cell] = { kind: 'goods', product: 0, level: j + 1 };
        draw();
        for (const [j, cell] of corners.entries()) {
            const x = cx(cell), y = cy(cell) + play.boardInset;
            ok(art.sprites.some(sprite => sprite.sprite.startsWith('tile') && sprite.x === x && sprite.y === y));
            const px = x + (j % 2 ? edge : -edge), py = (y + (j < 2 ? -edge : edge)) * H / (H + extra);
            play.down(px, py);
            play.up(px, py);
            draw();
            ok(art.labels.has((j + 1) + ' 级'));
        }
    }
});

test('the balance notice covers the selection row without discarding or deselecting the bottom item', () => {
    const short = new Viewport(), tall = new Viewport(), douyin = new Viewport();
    short.fit(375, 667);
    tall.fit(390, 844);
    douyin.fitDouyin(375, 812, { left: 0, top: 24, right: 375, bottom: 796 },
        { left: 276, top: 28, right: 368, bottom: 54 });
    for (const view of [short, tall, douyin]) {
        const play = new Play({ save() {}, sound() {}, music() {} }, Game.preset('middle').save(), view);
        const art = recorder(), { labels } = art;
        play.game.coins = 123456789;
        play.game.board[59] = { kind: 'goods', product: 0, level: 3 };
        function draw() {
            art.clear();
            play.render(art.p);
        }
        function tap(x: number, y: number) {
            const inputY = y * H / (H + view.extra);
            play.down(x, inputY);
            play.up(x, inputY);
            draw();
        }
        draw();
        tap(cx(59), cy(59) + play.boardInset);
        const discard = labels.get('丢弃'), details = art.sprites.find(s => s.sprite === 'uiInfo');
        ok(discard && details);
        const coin = art.sprites.find(s => s.sprite === 'icons0' && s.y === headerY)!;
        tap(coin.x, coin.y);
        const notice = '123,456,789 金币';
        const y = details.y;
        ok(y - 23 >= play.boardInset + orderBottom(play.boardInset, !!view.menuRow));
        ok(y + 26 < tileTop + play.boardInset);
        deepStrictEqual(labels.get(notice), [375, y]);
        ok(!labels.has('丢弃') && !labels.has('基因改造'));
        tap(details.x, details.y);
        tap(...discard);
        ok(!labels.has('产品链图鉴'));
        ok(!labels.has('确认丢弃'));
        play.tick(2);
        draw();
        ok(labels.has(notice) && !labels.has('丢弃'));
        play.tick(.1);
        draw();
        ok(!labels.has(notice));
        deepStrictEqual(labels.get('丢弃'), discard);
        ok(!labels.has('基因改造'));
        tap(...discard);
        ok(play.headerVisible && !labels.has('确认丢弃'));
        equal(play.game.board[59], null);
        deepStrictEqual(labels.get('撤回'), discard);
        tap(...discard);
        deepStrictEqual(play.game.board[59], { kind: 'goods', product: 0, level: 3 });
        deepStrictEqual(labels.get('丢弃'), discard);
    }
});

test('the status bar between orders and tiles shows the selected product, actions and temporary notices', () => {
    const play = new Play({save() {}, music() {}, sound() {}}, started().save());
    const r = recorder();
    function draw() {
        r.clear();
        play.render(r.p);
        const info = r.sprites.find(s => s.sprite === 'uiInfo');
        ok(!r.labels.has('待补') && !r.labels.has('腾格'));
        return [...(info ? ['uiInfo'] : []), ...[...r.labels].filter(([, [, y]]) => y > orderBottom(0, false) && y < tileTop)
            .map(([name]) => name)];
    }
    function tap(name: string) {
        const image = r.sprites.find(s => s.sprite === name);
        const point = image ? [image.x, image.y] as const : r.labels.get(name);
        ok(point, name);
        play.down(...point);
        play.up(...point);
        draw();
    }
    const idle = ['uiInfo', '未选择产品', '丢弃'];
    deepStrictEqual(draw(), idle);
    tap('uiInfo');
    tap('丢弃');
    ok(play.headerVisible);
    play.game.board[24] = { kind: 'goods', product: 0, level: 3 };
    play.down(cx(24), cy(24));
    play.up(cx(24), cy(24));
    deepStrictEqual(draw(), ['uiInfo', '黄油爆米花', '3 级', '丢弃']);
    const xs = draw().map(name => r.sprites.find(s => s.sprite === name)?.x ?? r.labels.get(name)![0]);
    deepStrictEqual(xs, xs.slice().sort((a, b) => a - b));
    ok(!r.sprites.some(s => s.sprite.startsWith('harvest') && s.y > orderBottom(0, false) && s.y < tileTop));
    play.down(439, 1182);
    play.up(439, 1182);
    draw();
    ok(!r.labels.has('撤回') && play.game.board[24]);
    play.down(cx(24), cy(24));
    play.up(cx(24), cy(24));
    draw();
    tap('丢弃');
    equal(play.game.board[24], null);
    deepStrictEqual(draw(), ['uiInfo', '黄油爆米花', '3 级', '撤回']);
    tap('撤回');
    equal(play.game.board[24]?.level, 3);
    play.down(cx(24), cy(24));
    play.up(cx(24), cy(24));
    deepStrictEqual(draw(), idle);
    play.game.board = play.game.board.map(c => c ?? { kind: 'goods', product: 0, level: 8 });
    play.down(cx(center), cy(center));
    play.up(cx(center), cy(center));
    deepStrictEqual(draw(), ['棋盘已满']);
    play.tick(2.2);
    deepStrictEqual(draw(), idle);
});

test('discard and undo save immediately, and checking the catalog does not end undo', () => {
    const { play, tap, art, drag, saved, draw } = board();
    const g = play.game, order = g.current()[0];
    ok(g.prepareTicket(order));
    const at = g.allocations(order.needs)[0][0], item = g.board[at];
    const coins = g.coins, stock = g.supply.totalStock;
    drag(at);
    ok(art.labels.has('交付'));
    tap('丢弃');
    equal(g.board[at], null);
    ok(!art.labels.has('交付') && !art.labels.has('丢弃商品'));
    const deleted = new Game(saved());
    ok(!deleted.loadFailed && !deleted.ready(order));
    equal(deleted.board[at], null);
    equal(deleted.undoDiscard(), -1);
    tap('uiInfo');
    ok(art.labels.has('产品链图鉴') && art.labels.has('黄油爆米花发射器'));
    tap('uiClose');
    play.tick(15);
    draw();
    tap('撤回');
    equal(g.board[at], item);
    ok(art.labels.has('交付') && !art.labels.has('撤回'));
    equal(g.undoDiscard(), -1);
    const restored = new Game(saved());
    ok(!restored.loadFailed && restored.ready(order));
    deepStrictEqual(restored.board[at], item);
    equal(restored.coins, coins);
    equal(restored.supply.totalStock, stock);
});

test('selecting another piece ends undo, including an identical product and taps before the next frame', () => {
    const { play, tap, drag, draw, art } = board();
    const g = play.game;
    for (const cell of [16, 17]) g.board[cell] = { kind: 'goods', product: 0, level: 2 };
    drag(16);
    tap('丢弃');
    const oldUndo = art.labels.get('撤回')!;
    play.down(cx(17), cy(17));
    play.cancel();
    draw();
    ok(art.labels.has('撤回'));
    play.down(cx(17), cy(17));
    play.up(cx(17), cy(17));
    play.down(...oldUndo);
    play.up(...oldUndo);
    draw();
    equal(g.board[16], null);
    equal(g.board[17]?.level, 2);
    ok(!art.labels.has('撤回') && art.labels.has('丢弃'));
    equal(g.undoDiscard(), -1);
    tap('丢弃');
    tap('撤回');
    equal(g.board[16], null);
    equal(g.board[17]?.level, 2);
    tap('丢弃');
    drag(center);
    ok(!art.labels.has('撤回'));
    equal(g.undoDiscard(), -1);
});

test('a phone interruption preserves undo, but a new game or a changed board cannot reuse it', () => {
    const { play, tap, art, drag, draw } = board();
    const item = { kind: 'goods' as const, product: 0, level: 4 };
    play.game.board[24] = item;
    drag(24);
    tap('丢弃');
    play.hide();
    play.show();
    draw();
    tap('撤回');
    deepStrictEqual(play.game.board[24], item);
    tap('丢弃');
    const replacement = play.game.fire(center);
    equal(replacement, 24);
    equal(play.game.undoDiscard(), -1);
    equal(play.game.board[24]?.level, 1);
    drag(24);
    tap('丢弃');
    play.restart();
    draw();
    ok(!art.labels.has('撤回'));
    equal(play.game.undoDiscard(), -1);
});

test('the status info button opens the selected chain and preserves selection on return', () => {
    for (const extra of [0, 288, 466]) {
        const { play, art, drag, tap, draw } = board(extra, Game.preset('complete').save());
        const g = play.game;
        g.board[0] = { kind: 'goods', product: 11, level: 4 };
        g.board[62] = { kind: 'goods', product: 11, level: 12 };
        g.board[1] = { kind: 'goods', product: 5, level: 2 };
        drag(0);
        ok(art.labels.has('4 级'));
        drag(62);
        ok(art.labels.has('12 级') && art.labels.has(productTitles[11]));
        const before = g.board.slice(), source = g.sourceFor(11);
        tap('uiInfo');
        ok(art.labels.has('产品链图鉴') && art.labels.has('获取途径'));
        ok(art.labels.has(productTitles[11] + '发射器') && art.labels.has('待切换'));
        ok(art.images.includes('dispensers11'));
        const forms = art.sprites.filter(s => s.sprite.startsWith('riceCakes') && s.width > 100);
        deepStrictEqual(forms.map(s => s.sprite), ['riceCakes63', 'riceCakes71']);
        ok(art.labels.has('4 级') && art.labels.has('2 级') && art.images.includes('uiUnknown'));
        drag(source);
        tap('uiClose');
        ok(play.headerVisible && art.labels.has('12 级'));
        ok(!art.labels.has('产品链图鉴'));
        deepStrictEqual(g.board, before);
        tap('丢弃');
        ok(art.labels.has('撤回') && !art.labels.has('确认丢弃'));
        equal(g.board[62], null);
        deepStrictEqual(g.discoveredLevels(11), [4, 12]);
    }
});

test('all three product targets open the matching chain while swiping a product only scrolls the strip', () => {
    for (const extra of [0, 288, 466]) {
        const { play, tap, art, draw } = board(extra, Game.preset('complete').save());
        const g = play.game, order = g.current().at(-1)!;
        equal(order.needs.length, 3);
        ok(g.prepareTicket(order));
        deepStrictEqual(g.current().filter(o => g.ready(o)), [order]);
        draw();
        const coins = g.coins, bottom = play.boardInset + orderBottom(play.boardInset, false);
        const dishes = art.sprites.filter(s => /^(harvest|riceCakes)/.test(s.sprite) && s.y < bottom).slice(0, 3);
        equal(dishes.length, 3);
        for (const [i, dish] of dishes.entries()) {
            const y = dish.y * H / (H + extra);
            play.down(dish.x, y);
            play.up(dish.x, y);
            draw();
            equal(play.currentPage, 'board');
            ok(art.labels.has('产品链图鉴'));
            ok(art.labels.has(productTitles[order.needs[i].product] + '发射器'));
            ok(art.labels.has(order.needs[i].level + ' 级'));
            tap('uiClose');
        }
        const { x, y } = dishes[2], v = y * H / (H + extra);
        play.down(x, v);
        play.move(15, v);
        play.up(15, v);
        draw();
        ok(play.headerVisible && !art.labels.has('产品链图鉴'));
        ok(!art.labels.has('交付'));
        equal(g.coins, coins);
        equal(g.done.length, 0);
        ok(g.ready(order));
    }
});

test('six backgrounds and the machine base address the illustrated tile sheet', () => {
    ok(!index.tile7);
    for (let i = 0; i < 7; ++i) {
        deepStrictEqual(index['tile' + i], { page: 'shopTiles', rect: [i % 4 * 184, Math.floor(i / 4) * 184, 184, 184] });
    }
});

test('goods grow with grade and retain locks and stock counters without numeric corner labels', () => {
    const { play, art, draw } = board();
    const cells = [16, 17, 18, 23];
    const levels = [1, 9, 10, 12];
    cells.forEach((cell, i) => {
        play.game.board[cell] = { kind: 'goods', product: 0, level: levels[i] };
    });
    draw();
    ok(!('badges' in atlas));
    ok(!art.images.some(name => name.startsWith('badges')));
    ok(art.images.includes('dispensers0') && art.images.includes('stockPlate0'));
    ok(art.images.some(name => name.startsWith('stockDigits')));
    ok(art.sprites.some(s => s.sprite === 'lockGold' && s.x === cx(15) - 33));
    ok(art.sprites.some(s => s.sprite === 'shadow' && s.width === 68 && s.x === cx(15) && s.y === cy(15) + 25));
    cells.forEach((cell, i) => {
        const sprite = 'harvest' + [0, 8, 9, 11][i];
        const frame = art.sprites.find(s => s.sprite === sprite && s.x === cx(cell) && s.y === cy(cell));
        ok(frame);
        equal(frame.width, boardGoodsSize(levels[i]));
        ok(frame.width > 78 && frame.width <= tileSize);
        if (i) ok(frame.width > boardGoodsSize(levels[i - 1]));
        ok(!art.labels.has(String(levels[i])));
    });
    play.down(cx(23), cy(23));
    play.move(cx(17), cy(17));
    draw();
    const lifted = art.sprites.filter(s => s.sprite === 'harvest11');
    equal(lifted.length, 1);
    ok(lifted[0].y < cy(17));
    ok(!art.labels.has('12'));
    ok(!art.images.some(name => name.startsWith('badges')));
});

test('ordinary drag targets have no labels and grade six has no first-merge notice', () => {
    const { play, art, draw } = board();
    const g = play.game;
    for (const cell of [16, 17]) g.board[cell] = { kind: 'goods', product: 0, level: 5 };
    const frames: string[] = [];
    const box = art.p.box;
    art.p.box = (...args) => { frames.push(args[5]); box(...args); };
    play.down(cx(16), cy(16));
    for (const cell of [18, center, 17]) {
        play.move(cx(cell), cy(cell));
        draw();
        ok(![...art.labels.keys()].some(s => /^(交换|移动|合成)$/.test(s)));
        ok(!frames.some(c => ['#10764b', '#218442', '#16867d', '#3873be'].includes(c)));
    }
    ok(frames.length > 0);
    play.up(cx(17), cy(17));
    draw();
    equal(g.board[17]?.level, 6);
    ok(![...art.labels.keys()].some(s => s.includes('首次合成')));
    ok(!('discoveries' in JSON.parse(g.save())));
});

test('the board uses real factory stock and carries merged goods across pages and reloads', t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const extra of [0, 466]) {
        const { play, tap, drag, saved, art, farms } = board(extra);
        const stock = play.game.factory.info(0).stock;
        ok(!art.labels.has('补 货') && !art.labels.has('重 开'));
        equal(art.images.filter(name => name.startsWith('tile')).length, 63);
        drag(center);
        drag(center);
        drag(center - 7, center - 1);
        deepStrictEqual(play.game.board[center - 1], { kind: 'goods', product: 0, level: 2 });
        equal(play.game.factory.info(0).stock, stock - 2);
        equal(play.game.factory.info(1).stock, 0);
        tap('工 厂');
        ok(play.workshopVisible);
        tap('合 成');
        ok(art.images.includes('tray'));
        tap('农 庄');
        equal(farms(), 1);
        const restored = new Game(saved());
        ok(!restored.loadFailed);
        deepStrictEqual(restored.board, play.game.board);
        equal(restored.factory.info(0).stock, stock - 2);
    }
});

test('the warehouse tile stores drags and ejects to a free tile after moving and reloading', () => {
    for (const extra of [0, 466]) {
        const { play, drag, saved } = board(extra);
        const stock = play.game.factory.info(0).stock;
        drag(center);
        const item = play.game.board[center - 7];
        drag(center - 7, center + 1);
        equal(play.game.warehouse[0], item);
        drag(center + 1, 17);
        const next = board(extra, saved());
        next.drag(17);
        ok(next.art.labels.has('棋盘仓库') && next.art.labels.has('1 / 5'));
        ok(!next.art.labels.has('1'));
        next.tap('取出');
        ok(!next.art.labels.has('棋盘仓库'));
        const restored = new Game(next.saved());
        ok(!restored.loadFailed);
        equal(restored.warehouseIndex, 17);
        equal(restored.warehouse.length, 0);
        deepStrictEqual(restored.board[16], item);
        equal(restored.factory.info(0).stock, stock - 1);
    }
});

test('a full board disables warehouse retrieval without consuming or exchanging anything', () => {
    const { play, drag, tap, art } = board();
    drag(center);
    drag(center - 7, center + 1);
    const g = play.game;
    g.board.forEach((item, i) => {
        if (!item) g.board[i] = { kind: 'goods', product: 0, level: 1 };
    });
    const before = g.board.slice();
    drag(center + 1);
    tap('取出');
    ok(art.labels.has('棋盘仓库'));
    equal(g.warehouse.length, 1);
    deepStrictEqual(g.board, before);
});

test('closing the warehouse and switching pages preserves stored goods on return', () => {
    for (const extra of [0, 466]) {
        const { play, art, tap, drag } = board(extra);
        drag(center);
        drag(center - 7, center + 1);
        drag(center + 1);
        ok(art.labels.has('棋盘仓库'));
        tap('uiClose');
        tap('工 厂');
        ok(play.workshopVisible);
        ok(!art.labels.has('棋盘仓库'));
        tap('合 成');
        ok(!art.labels.has('棋盘仓库'));
        drag(center + 1);
        ok(art.labels.has('1 / 5'));
        tap('uiClose');
        tap('农 庄');
        equal(play.currentPage, 'farm');
        equal(play.game.warehouse.length, 1);
    }
});

test('holding fires and pulses at 250 ms and every 80 ms until release', () => {
    const { play, pulses } = board();
    const supply = play.game.supply;

    const stock = supply.totalStock;
    const balance = play.game.coins;
    play.down(cx(center), cy(center));
    play.tick(.249);
    equal(pulses(), 0);
    equal(supply.totalStock, stock);
    play.tick(.001);
    equal(supply.totalStock, stock - 1);
    play.tick(.079);
    equal(pulses(), 1);
    equal(supply.totalStock, stock - 1);
    play.tick(.001);
    equal(supply.totalStock, stock - 2);
    play.up(cx(center), cy(center));
    play.tick(.5);
    equal(supply.totalStock, stock - 2);
    equal(pulses(), 2);
    equal(play.game.coins, balance);
});

test('holding keeps its cadence across frame rates and skips missed shots after a stall', () => {
    for (const fps of [30, 60, 120]) {
        const { play, pulses } = board();
        const supply = play.game.supply;

        supply.state.stock[2][0] = 16;
        play.down(cx(center), cy(center));
        for (let i = 0; i < fps; ++i) play.tick(1 / fps);
        equal(supply.totalStock, 6, String(fps));
        equal(pulses(), 10);
        play.tick(.5);
        equal(supply.totalStock, 5);
        play.tick(.04);
        equal(supply.totalStock, 5);
        play.tick(.04);
        equal(supply.totalStock, 4);
        equal(pulses(), 12);
        supply.state.stock[2][0] = 0;
        play.tick(.08);
        equal(pulses(), 12);
    }
});

test('dragging before the hold threshold moves the dispenser without firing', () => {
    const { play } = board();
    const supply = play.game.supply;
    const stock = supply.totalStock;
    play.down(cx(center), cy(center));
    play.tick(.23);
    play.move(cx(center - 1), cy(center));
    play.tick(.15);
    play.up(cx(center - 1), cy(center));
    equal(play.game.board[center - 1]?.kind, 'source');
    equal(supply.totalStock, stock);
});

test('invalid drops return silently while matching seals keep the unlock label', () => {
    const { play, art, draw, drag } = board();
    const g = play.game;
    const source = g.board[center];
    equal(g.previewDrag(center, 15), '');
    play.down(cx(center), cy(center));
    play.move(cx(15), cy(15));
    draw();
    ok(!art.labels.has('退回'));
    play.up(cx(15), cy(15));
    draw();
    equal(g.board[center], source);
    equal(g.board[15]?.kind, 'seal');
    drag(center);
    const from = center - 7;
    equal(g.previewDrag(from, 15), 'unseal');
    play.down(cx(from), cy(from));
    play.move(cx(15), cy(15));
    draw();
    ok(art.labels.has('解封'));
    play.up(cx(15), cy(15));
    equal(g.board[15]?.kind, 'goods');
});

test('first ticket: manual drag, no double tap, live settlement gate and a single payout', () => {
    for (const extra of [0, 266, 466]) {
        const { play, tap, drag, saved, art } = board(extra);
        const g = play.game;
        equal(g.current().length, 1);
        drag(center);
        drag(24);
        drag(24);
        equal(g.board[24]?.level, 1);
        drag(24,15);
        drag(15,22);
        ok(art.labels.has('交付'));
        tap('交付');
        equal(g.coins, 100);
        equal(g.day, 1);
        ok(g.settling);
        const checkpoint = saved();
        const next = board(extra, checkpoint);
        ok(next.art.labels.has('第 1 天结算'));
        const old = next.play.game;
        equal(old.fire(center), -1);
        // The smaller day-one settlement places its button over the bottom of the dispenser on tall phones.
        next.tap('dispensers0');
        equal(old.done.length, 1);
        next.tap('领取并进入第 2 天');
        equal(old.coins, 120);
        equal(old.genes, 10);
        equal(old.day, 2);
        equal(old.blueprint, undefined);
        ok(!old.confirmDay());
        deepStrictEqual(old.current().map(t => t.needs), [3, 4, 5].map(level => [{ product: 0, level, count: 1 }]));
        const restored = new Game(next.saved());
        equal(restored.day, 2);
        equal(restored.genes, 10);
    }
});

test('the tiny switch spends no stock and rolls the shared odds only when firing',t=>{
    let rolls = 0;
    t.mock.method(Math,'random',()=>rolls++ % 2 ? .95 : .15);
    for(const extra of [0,466]){
        const {play,drag,draw,saved}=board(extra,Game.preset('middle').save());
        const g=play.game;
        const x=cx(center)+29,y=(cy(center)-28+play.boardInset)*H/(H+extra);
        const stock=g.supply.totalStock, before=rolls;
        play.down(x,y);play.tick(.5);play.up(x,y);draw();
        equal(g.board[center]?.product,6);
        equal(g.supply.totalStock,stock);
        equal(rolls,before);
        drag(center);
        drag(center);
        const emitted = g.board.filter(item=>item?.kind==='goods'&&item.product===6);
        deepStrictEqual(emitted.map(c=>c!.level).sort(),[1,2]);
        equal(rolls,before+2);
        equal(g.supply.totalStock,stock-2);
        const resume=new Game(saved());
        equal(resume.board[center]?.product,6);
        ok(!resume.loadFailed);
    }
});

test('production and transport no longer lock a grade, including in a legacy save',t=>{
    const g=Game.preset('middle'),s=g.supply;
    g.genes=110;
    ok(s.fill(2,3));
    s.advance(5.2);
    ok(s.state.lanes[0].length);
    ok(g.modify(0));
    equal(g.genes,10);
    equal(s.state.genes[0],3);
    equal(s.state.units[2].job?.rank,1);
    equal(s.state.lanes[0][0].rank,1);
    ok(s.fill(8,1));
    const legacy=JSON.parse(g.save());
    legacy.factory.units[2].job.rank=2;
    legacy.factory.lanes[0][0].rank=2;
    legacy.factory.stock[2]=[2,30,0,0,0,0];
    legacy.factory.stock[8]=[0,28,4,0,0,0];
    const resumed=new Game(JSON.stringify(legacy));
    ok(!resumed.loadFailed);
    equal(resumed.supply.state.units[2].job?.rank,1);
    equal(resumed.supply.state.lanes[0][0].rank,1);
    resumed.supply.advance(600);
    deepStrictEqual(resumed.supply.state.stock[2],[35,0,0,0,0,0]);
    deepStrictEqual(resumed.supply.state.stock[8],[33,0,0,0,0,0]);
    ok(!resumed.modify(0));
    t.mock.method(Math,'random',()=>.8);
    equal(resumed.supply.take(0),2);
    equal(resumed.supply.take(6),2);
    const reloaded=new Game(resumed.save());
    equal(reloaded.supply.info(0).stock,34);
    equal(reloaded.supply.info(6).stock,32);
});

test('a settlement locks input but not queued production, then pays only once on resume',()=>{
    const {play,drag,draw,tap,saved}=board();
    const g=play.game;
    g.supplies[8] = 2;
    ok(g.supply.fill(2,2));
    ok(g.prepareTicket(g.current()[0]));
    draw();tap('交付');
    const stock=g.supply.totalStock;
    equal(g.settling,true);
    drag(center);
    play.tick(90);
    equal(g.supply.totalStock,stock+2);
    equal(g.day,1);
    equal(g.coins,100);
    const next=board(0,saved());
    next.tap('领取并进入第 2 天');
    equal(next.play.game.coins,120);
    equal(next.play.game.supply.totalStock,stock+2);
    ok(!next.play.game.confirmDay());
});

test('a held calendar button follows the sheet offset and releases without changing the underlying order', () => {
    for (const extra of [0, 466]) {
        const { art, draw, play, tap } = board(extra, Game.preset('middle').save());
        const norm = (y: number) => y * H / (H + extra);
        tap('第 8 天');
        draw();
        const [x, y] = art.labels.get('需求汇总')!;
        const count = play.game.current().length;
        play.down(x, norm(y));
        draw();
        const pressed = art.labels.get('需求汇总')!;
        ok(pressed[1] > y && pressed[1] < y + 6);
        play.move(x, norm(y + 82));
        draw();
        deepStrictEqual(art.labels.get('需求汇总'), [x, y]);
        play.move(x, norm(y));
        draw();
        deepStrictEqual(art.labels.get('需求汇总'), pressed);
        play.cancel();
        draw();
        deepStrictEqual(art.labels.get('需求汇总'), [x, y]);
        equal(play.game.current().length, count);
        tap('需求汇总');
        ok(art.labels.has('需求等级'));
    }
});

test('calendar leaves distinguish today and settle without shifting the tap target', () => {
    const { play, tap, art, draw } = board(0, Game.preset('middle').save());
    tap('第 8 天');
    // Wait for the whole sheet before comparing movement within the page.
    art.clear();
    play.tick(.052);
    play.render(art.p);
    const leaves = () => art.sprites.filter(s => s.sprite === 'todayLeaf' || s.sprite === 'futureLeaf');
    const start = leaves(), button = art.labels.get('需求汇总')!;
    equal(start.length, 6);
    ok(start.every((s, i) => s.sprite === (i === 0 ? 'todayLeaf' : 'futureLeaf')));
    draw();
    draw();
    const end = leaves();
    ok(start.at(-1)!.y < end.at(-1)!.y);
    deepStrictEqual(button, art.labels.get('需求汇总'));
    draw();
    deepStrictEqual(leaves(), end);
    tap('需求汇总');
    equal(art.sprites.filter(a => a.sprite === 'servicePlate').length, demand(play.game).length);
    equal(leaves().length, 0);
});

test('demand counts repeated grades separately and keeps each grade inside its own row', () => {
    const g = Game.preset('complete'), art = recorder();
    let secondLine = false;
    for (const day of [1, 2, 6, 8, 9, 13, 26, 43, 85, 100]) {
        g.orderList.splice(0, g.orderList.length, ...dayOrders(day));
        const list = demand(g);
        for (const age of [0, .13, .27, .51]) {
            art.clear();
            const fields: number[][] = [];
            drawDemand({ p: art.p, hit(x, y, w, h) { fields.push([x, y, w, h]); }, close() {} }, g, () => {}, age);
            const chips = art.sprites.filter(a => a.sprite === 'levelChip');
            equal(chips.length, g.current().flatMap(o => o.needs).length);
            const rows = fields.filter(([, , w]) => w === 578);
            equal(rows.length, list.length);
            for (const [i, [, y]] of rows.entries()) {
                const group = chips.filter(c => c.y - c.width / 2 > y && c.y + c.width / 2 < y + 96);
                equal(group.length, list[i].levels.length);
                if (group.length > 4) secondLine = true;
                for (const [j, c] of group.entries()) {
                    ok(c.x - c.width / 2 > 330 && c.x + c.width / 2 < 546);
                    for (const other of group.slice(j + 1)) {
                        ok(Math.hypot(c.x - other.x, c.y - other.y) > (c.width + other.width) / 2);
                    }
                }
            }
        }
    }
    ok(secondLine);
});

test('the board keeps its calendar and demand controls but no gene icon or hidden footer targets', () => {
    for (const extra of [0, 466]) {
        const { tap, play, art, draw } = board(extra, Game.preset('middle').save());
        const before = play.game.board.slice();
        tap('第 8 天');
        ok(art.labels.has('经营日'));
        ok([...art.labels.keys()].some(label => label.startsWith('基因道具 +')));
        tap('需求汇总');
        ok(art.labels.has('需求等级') && art.labels.has('牛奶米饼'));
        tap('uiClose');
        play.game.genes = 100;
        draw();
        ok(!art.labels.has('基因改造') && !art.images.includes('navigation1'));
        const y = (play.boardInset + 1182 + (extra - play.boardInset - play.dockRoom) * .48) * H / (H + extra);
        for (const x of [547, 626]) {
            play.down(x, y);
            play.up(x, y);
            draw();
            ok(play.headerVisible);
        }
        equal(play.game.genes, 100);
        deepStrictEqual(play.game.board, before);
    }
});

test('order products open their chain in place before construction and when ready, and only delivery settles', () => {
    const { play, tap, art, draw } = board(0, new Game().save());
    const dish = art.sprites.find(s => s.sprite === 'harvest2' && s.y < 230)!;
    ok(dish);
    ok(!art.labels.has('3'));
    play.down(dish.x, dish.y);
    play.up(dish.x, dish.y);
    draw();
    equal(play.currentPage, 'board');
    ok(art.labels.has('产品链图鉴') && art.images.includes('uiUnknown'));
    ok(art.labels.has('黄油爆米花发射器') && art.labels.has('未建造'));
    ok(art.labels.has('1 级') && art.labels.has('12 级'));
    ok(!art.sprites.some(s => s.sprite.startsWith('harvest') && s.width > 100));
    tap('uiClose');
    play.game.farm.fields[0].open = true;
    tap('工 厂');
    equal(play.game.blueprint, 0);
    ok(art.labels.has('免费建造'));
    tap('免费建造');
    equal(play.game.blueprint, 2);
    tap('uiClose');
    tap('免费建造');
    equal(play.game.sourceFor(0), center);
    equal(play.game.supply.totalStock, 0);
    ok(!art.labels.has('定位发射器'));
    play.tick(.75);
    draw();
    tap('定位发射器');
    equal(play.currentPage, 'board');
    ok(play.game.prepareTicket(play.game.current()[0]));
    draw();
    play.down(dish.x, dish.y);
    play.up(dish.x, dish.y);
    draw();
    ok(art.labels.has('产品链图鉴') && art.labels.has('3 级'));
    deepStrictEqual(art.sprites.filter(s => s.sprite.startsWith('harvest') && s.width > 100)
        .map(s => s.sprite), ['harvest2']);
    equal(play.game.done.length, 0);
    tap('uiClose');
    tap('交付');
    play.selectPage('factory');
    equal(play.currentPage, 'board');
    ok(play.game.settling);
});
