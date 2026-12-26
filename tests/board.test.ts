import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Play } from '../assets/scripts/Play';
import { Game } from '../assets/scripts/Game';
import { center } from '../assets/scripts/Config';
import { cx, cy } from '../assets/scripts/board/BoardMotion';
import { atlas } from '../assets/scripts/Paint';
import { H, headerY, Viewport } from '../assets/scripts/Viewport';
import { drawBoardHeader } from '../assets/scripts/ui/Navigation';
import type { Hit } from '../assets/scripts/Ui';
import { index, recorder } from './cocosDrawing';

// Except when explicitly loading a save, exercise board input after both
// free machines have been built and the first supply of butter is available.
function started() {
    const g = new Game();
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
        const pos = art.labels.get(label);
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
        const discard = labels.get('丢弃');
        ok(discard);
        const coin = art.sprites.find(s => s.sprite === 'icons0' && s.y === headerY)!;
        tap(coin.x, coin.y);
        const notice = '123,456,789 金币';
        const lower = view.extra - play.boardInset - play.dockRoom;
        const y = play.boardInset + 1182 + lower * .48;
        deepStrictEqual(labels.get(notice), [375, y]);
        ok(!labels.has('丢弃') && !labels.has('基因改造'));
        tap(390, y);
        tap(575, y);
        ok(!labels.has('改造道具  60'));
        ok(!labels.has('确认丢弃'));
        play.tick(2);
        draw();
        ok(labels.has(notice) && !labels.has('丢弃'));
        play.tick(.1);
        draw();
        ok(!labels.has(notice));
        deepStrictEqual(labels.get('丢弃'), discard);
        ok(labels.has('基因改造'));
        tap(...discard);
        ok(labels.has('确认丢弃'));
    }
});

test('the board footer shows selected goods with discard confirmation and transient notices', () => {
    const play = new Play({save() {}, music() {}, sound() {}}, started().save());
    const r = recorder();
    function draw() {
        r.clear();
        play.render(r.p);
        ok(!r.labels.has('待补') && !r.labels.has('腾格'));
        return [...r.labels].filter(([, [, y]]) => y > 1150 && y < 1211).map(([name]) => name);
    }
    function tap(name: string) {
        const point = r.labels.get(name);
        ok(point, name);
        play.down(...point);
        play.up(...point);
        draw();
    }
    deepStrictEqual(draw(), []);
    play.game.board[24] = { kind: 'goods', product: 0, level: 3 };
    play.down(375, 621);
    play.up(375, 621);
    deepStrictEqual(draw(), ['黄油  ·  3 级', '丢弃']);
    tap('丢弃');
    tap('保留');
    equal(play.game.board[24]?.level, 3);
    tap('丢弃');
    tap('确认丢弃');
    equal(play.game.board[24], null);
    deepStrictEqual(draw(), []);
    play.game.board = play.game.board.map(c => c ?? { kind: 'goods', product: 0, level: 8 });
    play.down(375, 713);
    play.up(375, 713);
    deepStrictEqual(draw(), ['棋盘已满']);
    play.tick(2.2);
    deepStrictEqual(draw(), []);
});

test('six backgrounds and the machine base address the illustrated tile sheet', () => {
    ok(!index.tile7);
    for (let i = 0; i < 7; ++i) {
        deepStrictEqual(index['tile' + i], { page: 'shopTiles', rect: [i % 4 * 184, Math.floor(i / 4) * 184, 184, 184] });
    }
});

test('goods and dispensers retain their art, locks and stock with live grade labels', () => {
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
    ok(art.sprites.some(s => s.sprite === 'icons8' && s.x === cx(15) - 27));
    ok(art.sprites.some(s => s.sprite === 'shadow' && s.width === 68 && s.x === cx(15) && s.y === cy(15) + 25));
    cells.forEach((cell, i) => {
        const sprite = 'harvest' + [0, 8, 9, 90][i];
        ok(art.sprites.some(s => s.sprite === sprite && s.x === cx(cell) && s.y === cy(cell) - 6));
    });
    play.down(cx(23), cy(23));
    play.move(cx(17), cy(17));
    draw();
    const lifted = art.sprites.filter(s => s.sprite === 'harvest90');
    equal(lifted.length, 1);
    ok(lifted[0].y < cy(17));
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
        tap('×');
        tap('工 厂');
        ok(play.workshopVisible);
        ok(!art.labels.has('棋盘仓库'));
        tap('合 成');
        ok(!art.labels.has('棋盘仓库'));
        drag(center + 1);
        ok(art.labels.has('1 / 5'));
        tap('×');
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
        next.drag(center);
        equal(old.done.length, 1);
        next.tap('领取并进入第 2 天');
        equal(old.coins, 120);
        equal(old.genes, 10);
        equal(old.day, 2);
        equal(old.blueprint, 3);
        ok(!old.confirmDay());
        equal(old.current().length, 2);
        const restored = new Game(next.saved());
        equal(restored.day, 2);
        equal(restored.genes, 10);
    }
});

test('the tiny switch only changes the outlet, and old stock still leaves first',()=>{
    for(const extra of [0,466]){
        const {play,drag,draw,saved}=board(extra,Game.preset('middle').save());
        const g=play.game;
        const x=cx(center)+29,y=(cy(center)-28+play.boardInset)*H/(H+extra);
        const stock=g.supply.totalStock;
        play.down(x,y);play.tick(.5);play.up(x,y);draw();
        equal(g.board[center]?.product,6);
        equal(g.supply.totalStock,stock);
        g.supply.state.stock[8][0]=1;
        drag(center);
        drag(center);
        const emitted = g.board.filter(item=>item?.kind==='goods'&&item.product===6);
        deepStrictEqual(emitted.map(c=>c!.level).sort(),[1,2]);
        const resume=new Game(saved());
        equal(resume.board[center]?.product,6);
        ok(!resume.loadFailed);
    }
});

test('gene upgrades leave goods in production, on belts and in stock at their actual grade',()=>{
    const g=Game.preset('middle'),s=g.supply;
    g.genes=110;
    ok(s.fill(2,3));
    s.advance(5.2);
    ok(s.state.lanes[0].length);
    ok(g.modify(0));
    equal(g.genes,10);
    equal(s.state.genes[0],3);
    equal(s.state.units[2].job?.rank,2);
    equal(s.state.lanes[0][0].rank,2);
    ok(s.fill(8,1));
    const resumed=new Game(g.save());
    ok(!resumed.loadFailed);
    resumed.supply.advance(600);
    deepStrictEqual(resumed.supply.state.stock[2],[0,34,1,0,0,0]);
    deepStrictEqual(resumed.supply.state.stock[8],[0,32,1,0,0,0]);
    ok(!resumed.modify(0));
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

test('calendar, demand and gene controls share the board transform without moving its warehouse', () => {
    for (const extra of [0, 466]) {
        const { tap, play, art } = board(extra, Game.preset('middle').save());
        const before = play.game.board.slice();
        tap('第 8 天');
        ok(art.labels.has('经营日'));
        tap('需求汇总');
        ok(art.labels.has('需求等级') && art.labels.has('牛奶米饼'));
        tap('×');
        tap('基因改造');
        ok(art.labels.has('改造道具  60'));
        tap('×');
        deepStrictEqual(play.game.board, before);
    }
});

test('an unserved order opens the factory while a settlement blocks page changes', () => {
    const { play, tap, art, draw } = board(0, new Game().save());
    const dish = art.sprites.find(s => s.sprite === 'harvest2' && s.y < 230)!;
    ok(dish);
    play.down(dish.x, dish.y);
    play.up(dish.x, dish.y);
    draw();
    ok(play.workshopVisible);
    equal(play.game.blueprint, 0);
    ok(art.labels.has('建造'));
    tap('建造');
    equal(play.game.blueprint, 2);
    tap('建造');
    equal(play.game.sourceFor(0), center);
    equal(play.game.supply.totalStock, 0);
    tap('定位发射器');
    equal(play.currentPage, 'board');
    ok(play.game.prepareTicket(play.game.current()[0]));
    draw();
    tap('交付');
    play.selectPage('factory');
    equal(play.currentPage, 'board');
    ok(play.game.settling);
});
