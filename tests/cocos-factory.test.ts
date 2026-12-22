import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../assets/scripts/Game';
import type { Product } from '../assets/scripts/workshop/Factory';
import { cx, cy } from '../assets/scripts/board/BoardMotion';
import { Play } from '../assets/scripts/Play';
import { cardPosition } from '../assets/scripts/workshop/FactoryPanel';
import { recorder } from './cocosDrawing';
import { atStation, cargo, FactoryCamera, forUpgrade, screen as project,
    stations, workshopLayout } from '../assets/scripts/workshop/FactoryMap';
import { project as projected, unproject } from '../assets/scripts/workshop/WorkshopLayout';
import type { Point, Target } from '../assets/scripts/workshop/FactoryMap';
import { maxRank, PRODUCTS } from '../assets/scripts/workshop/Factory';
import { orders, productNames } from '../assets/scripts/Config';

function freeGame() {
    const g = new Game();
    g.done = ['R1'];
    return g;
}

function screen(game = freeGame(), pad = 0) {
    let saved = game.save();
    const play = new Play(
        {
            save(s) {
                saved = s;
            },
            sound() {},
            music() {},
        },
        saved,
    );
    equal(play['g'].loadFailed, false);
    // Tap the coordinates produced by the Cocos painter.
    const drawing = recorder();
    const {p, labels, sprites} = drawing;
    play.extraHeight = () => pad;
    function draw(seconds = 0) {
        if (seconds) play.tick(seconds);
        drawing.clear();
        play.render(p);
        equal(drawing.offset, 0);
    }
    function label(text: string) {
        const point = labels.get(text);
        ok(point, 'Missing label ' + text + ' in ' + [...labels.keys()].join(', '));
        return point;
    }
    function tap(target: string | Point, seconds = 0.6) {
        const [x, y] = typeof target === 'string' ? label(target) : target;
        const normalized = y * 1334 / (1334 + pad);
        play.down(x, normalized);
        play.up(x, normalized);
        draw(seconds);
    }
    function swipe(x: number, y: number, dx: number, dy: number) {
        play.down(x, y);
        play.move(x + dx, y + dy);
        draw(0.1);
        play.up(x + dx, y + dy);
        draw(0.6);
    }
    const view = () => play.floor.camera.view(1081 + pad - play.dockRoom);
    function pinch(factor: number) {
        const { top, bottom } = view();
        play.pinch(375, (top + bottom) / 2 * 1334 / (1334 + pad), factor);
        draw();
    }
    const socket = (device: Target['device'], product: Product = 0) => {
        const st = stations(play['g'].factory).find(s => s.device === device && s.product === product);
        ok(st, device + '/' + product);
        return atStation(view(), st);
    };
    draw();
    tap('工 坊');
    return {
        view, socket, pinch,
        play,
        sprites,
        tickets: () => sprites.filter(s => s.sprite === 'shop7'),
        draw,
        label,
        labels,
        tap,
        swipe,
        get saved() {
            const restored = new Game(saved);
            ok(!restored.loadFailed);
            return restored;
        },
    };
}

function rankReady() {
    const g = freeGame();
    equal(g.drag(g.fire(31), 15), 'unseal');
    g.done.push('R2', 'R3');
    g.cash = 8000;
    return g;
}

test('tapping the rightmost ticket leaves the board open at every portrait height', () => {
    for (const pad of [0, 101, 288, 466]) {
        const g = freeGame();
        // Keep the old badge numeral distinct from the level labels on locked cells.
        g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
        g.board[16] = { kind: 'goods', product: 0, level: 6 };
        const s = screen(g, pad);
        s.tap('合 成');
        equal(s.labels.has('订单总览'), false);
        equal(s.labels.has(String(g.current().length)), false);
        const tickets = s.tickets();
        equal(tickets.length, 3);
        const [left, middle, right] = tickets;
        equal(middle.x, 375);
        equal(left.x + right.x, 750);
        const edge = right.x + right.width * .4;
        ok(edge > 630);
        for (const y of [right.y - 60, right.y + 16]) {
            s.tap([edge, y]);
            equal(s.labels.has('修车间午休'), false);
            equal(s.labels.has('×'), false);
            equal(s.tickets().length, 3);
            equal(s.labels.has('目标'), false);
            equal(s.saved.count(0, 6), 1);
            equal(s.saved.coins, g.coins);
            deepStrictEqual(s.saved.done, g.done);
        }
    }
});

test('relocating and tapping a dispenser follows the painted cells at every portrait height', () => {
    for (const pad of [0, 101, 288, 466]) {
        const s = screen(freeGame(), pad);
        s.tap('合 成');
        const y = (cell: number) => cy(cell) + s.play.boardInset;
        const inputY = (cell: number) => y(cell) * 1334 / (1334 + pad);
        s.play.down(cx(31), inputY(31));
        s.play.move(cx(16), inputY(16));
        s.draw(.1);
        s.play.up(cx(16), inputY(16));
        s.draw(.5);
        equal(s.saved.board[31], null);
        equal(s.saved.board[16]?.kind, 'source');
        s.tap([cx(31), y(31)]);
        equal(s.saved.count(0, 1), 0);
        s.tap([cx(16), y(16)]);
        equal(s.saved.count(0, 1), 1);
        // The extra space above the old tab boundary also belongs to the dock.
        const top = 1211 + pad - s.play.dockRoom;
        s.tap([675, top + 4]);
        equal(s.play['page'], 'factory');
        s.tap([71, top + 4]);
        equal(s.play['page'], 'board');
    }
});

test('switching tabs never adds a second payout to an eighth delivery on short or tall screens', () => {
    for (const pad of [0, 466]) {
        const g = freeGame();
        g.cash = 1000;
        ok(g.buy(1, 'repair'));
        g.done.push('B1', 'R2', 'F1', 'B2', 'R3', 'F2');
        g.board[16] = { kind: 'goods', product: 0, level: 7 };
        const s = screen(g, pad);
        equal(s.labels.has('领取'), false);
        s.tap([592, 1270 + pad]);
        equal(s.play['page'], 'factory');
        equal(s.saved.coins, g.coins);

        s.tap('合 成');
        s.tap('交付');
        equal(s.saved.stars('D'), 1);
        equal(s.labels.has('继续'), false);
        const delivered = s.saved;
        deepStrictEqual(delivered.done, [...g.done, 'D1']);
        equal(delivered.coins, g.coins + 1800);
        s.tap('工 坊');
        equal(s.labels.has('领取'), false);
        equal(s.play['page'], 'factory');
        equal(s.saved.coins, delivered.coins);
        deepStrictEqual(s.saved.done, delivered.done);
        s.tap('合 成');
        equal(s.labels.has('订单总览'), false);
        equal(s.tickets().length, 3);
        equal(s.labels.has('领取'), false);
        equal(s.saved.coins, delivered.coins);
    }
});

test('a depleted caramel source resumes normal pickups when stock arrives', () => {
    const g = freeGame();
    g.cash = 1000;
    ok(g.buy(1, 'repair'));
    for (let i = 0; i < 8; i++) ok(g.factory.take(1));
    g.factory.deliverSupplies([8,0,8,0,0,0,0]);
    const s = screen(g);
    s.tap('合 成');
    const source = g.board.findIndex((c) => c?.kind === 'source' && c.product === 1);
    ok(source >= 0);
    const tile: Point = [99 + source % 7 * 92, 345 + Math.floor(source / 7) * 92];
    for (let i = 0; i < 3; i++) s.tap(tile);
    equal(s.saved.count(1, 1), 0);
    s.draw(s.play['g'].factory.nextArrival(1)! + .01);
    s.draw(9);
    s.tap(tile);
    s.draw(0.3);
    equal(s.saved.count(1, 1), 1);
});

test('the full-width strip reaches new arrivals and keeps old orders available after a second wave', () => {
    const g = freeGame();
    g.cash = 13000;
    ok(g.buy(1, 'repair'));
    g.done.push('R2', 'R3', 'R4', 'F1', 'F2', 'F3');
    const repair = screen(g, 466);
    repair.tap(repair.socket('repair', 2));
    repair.tap('修复');
    repair.tap('合 成');
    repair.draw(2);
    const newcomer = repair.tickets()[2];
    repair.tap([newcomer.x, newcomer.y]);
    equal(repair.labels.has('×'), false);
    const shop = repair.saved;
    ok(shop.current().some(o => o.id === 'D1'));
    shop.done.push('N1');
    const n2 = shop.current().find(o => o.id === 'N2')!;
    for (const n of n2.needs) for (let i = 0; i < n.count; ++i)
        shop.board[shop.board.indexOf(null)] = { kind: 'goods', product: n.product, level: n.level };
    const s = screen(shop);
    s.tap('合 成');
    const scrollToEnd = () => {
        for (let i = 0; i < 2; i++) {
            const [left, , right] = s.tickets();
            const x = right.x + right.width / 3;
            ok(x > 630);
            s.swipe(x, right.y, left.x - x, 0);
            equal(s.labels.has('×'), false);
        }
        return s.tickets();
    };
    equal(s.play.game.current().length, 6);
    const teacher = scrollToEnd()[1];
    s.tap([teacher.x, teacher.y]);
    equal(s.labels.has('×'), false);
    s.tap('交付');
    equal(s.labels.has('订单完成'), false);
    equal(s.labels.has('继续'), false);
    ok(![...s.labels.keys()].some(t => t.includes('批订单已到')));
    ok(s.saved.current().some(o => o.id === 'N3'));
    ok(s.saved.current().some(o => o.id === 'D1'));
    equal(s.labels.has('目标'), false);
    equal(s.play.game.current().length, 7);
    const florist = scrollToEnd()[2];
    s.tap([florist.x, florist.y]);
    equal(s.labels.has('×'), false);
    ok(s.saved.current().some(o => o.title === '窗边试一口'));
});

function active(count: number) {
    const g = freeGame();
    g.cash = 1_200_000;
    g.factory.deliverSupplies(Array(7).fill(4096));
    for (const id of PRODUCTS.slice(1, count)) {
        if (id > 1) g.done = orders.filter(o => o.stage < id).map(o => o.id);
        ok(g.buy(id, 'repair'));
    }
    return g;
}

test('each repair opens the next construction site and fits all developed rows in view', () => {
    for (const pad of [0, 173, 466]) {
        const s = screen(active(1), pad), game = s.play.game;
        for (const id of PRODUCTS.slice(1)) {
            if (id > 1) game.done = orders.filter(o => o.stage < id).map(o => o.id);
            s.draw();
            s.tap(s.socket('repair', id));
            s.tap('修复');
            equal(s.saved.factory.info(id).stock, 8);
            s.draw(2);
            equal(workshopLayout(game.factory).count, id + 1);
            const view = s.view();
            for (const st of stations(game.factory)) {
                const [x, y] = atStation(view, st);
                ok(x > 22 && x < 728 && y > view.top && y < view.bottom);
            }
            equal(s.play['page'], 'factory');
        }
    }
});

test('all six machine shells per flavour align their active chutes to the belts independently of rank', () => {
    const s = screen(active(6)), f = s.play.game.factory;
    for (let speed = 0; speed < 12; speed++) {
        const level = 1 + Math.floor(speed / 2);
        if (speed) for (const id of PRODUCTS) ok(f.apply(id, 'speed'));
        s.draw();
        for (const line of workshopLayout(f).lines) {
            ok('path' in line);
            const [left, , sw, , port] = line.spec.frames[level - 1];
            const start = line.path.at(0);
            ok(Math.abs(start[0] * line.s - line.s * line.center - line.w * ((port - left) / sw - .5)) < 1e-6);
            deepStrictEqual(line.path.at(line.path.length), [0, 0]);
            const [u, v] = unproject(...projected(line.s * start[0], start[1] + line.y));
            ok(Math.abs(u - line.s * start[0]) < 1e-6 && Math.abs(v - line.y - start[1]) < 1e-6);
            for (const part of ['machine', 'track'])
                ok(s.sprites.some(a => a.sprite === 'works/' + part + line.id + '-' + level));
            equal(f.state.products[line.id].rank, 1);
        }
    }
});

test('a bin can locate its machine and merger without paying or starting an upgrade', () => {
    const s = screen(active(6)), before = s.saved.cash;
    for (const id of PRODUCTS) {
        s.tap([75 + id * 120, s.view().bottom + 51]);
        s.tap('定位产线  ›');
        deepStrictEqual(s.play.floor.panel, { product: id, device: 'machine' });
        s.tap('出厂 1 级  ›');
        deepStrictEqual(s.play.floor.panel, { product: id, device: 'merger' });
        s.tap('×');
        equal(s.saved.cash, before);
        equal(s.saved.factory.info(id).rank, 1);
    }
});

test('packing and individual warehouse upgrades reach all six appearances and survive saving', () => {
    const g = active(6), f = g.factory;
    const packing = new Set<number>(), warehouses = new Set<number>();
    for (let i = 0; i <= 24; i++) {
        const { pack, store } = workshopLayout(f);
        packing.add(pack); warehouses.add(store);
        const s = screen(g);
        ok(s.sprites.some(it => it.sprite === 'works/packer' + pack));
        ok(s.sprites.some(it => it.sprite === 'works/store' + store));
        if (i < 13) ok(f.apply(0, 'pack'));
        if (i < 24) ok(f.apply(PRODUCTS[i % PRODUCTS.length], 'capacity'));
    }
    deepStrictEqual([...packing], [1,2,3,4,5,6]);
    deepStrictEqual([...warehouses], [1,2,3,4,5,6]);
});

test('pan from a machine cancels selection and preserves the entire view on tab return', () => {
    for (const pad of [0, 466]) {
        const s = screen(active(6), pad), before = s.view();
        const [x, y] = s.socket('machine', 2);
        const py = y * 1334 / (1334 + pad);
        s.play.down(x, py);
        s.play.move(x + 78, py + 50);
        s.play.up(x + 78, py + 50);
        s.draw();
        equal(s.play.floor.panel, undefined);
        equal(s.saved.cash, 820000);
        const moved = s.view();
        ok(Math.abs(moved.dx - before.dx - 78) < .001);
        ok(Math.abs(moved.dy - before.dy - 50 * (1334 + pad) / 1334) < .001);
        s.tap('合 成');
        s.tap('工 坊');
        deepStrictEqual(s.view(), moved);
        s.swipe(x + 78, py + 50, -78, -50);
        ok(Math.abs(s.view().dx - before.dx) < .001 && Math.abs(s.view().dy - before.dy) < .001);
    }
});

test('pinching preserves the touched world location, follows the midpoint and clamps to usable bounds', () => {
    for (const pad of [0, 466]) {
        const s = screen(active(6), pad), start = s.view(), point = s.socket('merger', 3);
        const normalized = point[1] * 1334 / (1334 + pad);
        s.play.pinch(point[0], normalized, 1.55);
        ok(s.view().scale > start.scale);
        let now = s.socket('merger', 3);
        ok(Math.hypot(now[0] - point[0], now[1] - point[1]) < .001);
        s.play.down(point[0], normalized);
        s.play.pinch(point[0], normalized, 1.2, point[0] + 21, normalized - 12);
        s.play.up(point[0], normalized);
        s.draw();
        now = s.socket('merger', 3);
        ok(Math.abs(now[0] - point[0] - 21) < .001);
        ok(Math.abs(now[1] - point[1] + 12 * (1334 + pad) / 1334) < .001);
        equal(s.play.floor.panel, undefined);
        s.tap(now);
        s.label('坚果棒合成机');
        const snapshot = s.view();
        s.tap('提速');
        deepStrictEqual(s.view(), snapshot);
        equal(s.saved.factory.info(3).mergeSpeed, 1);
        s.play.pinch(375, 600, 1000);
        equal(s.view().scale, 1.75);
        s.play.pinch(375, 600, .0001);
        ok(s.view().scale >= start.scale * .91);
        ok(s.view().scale < start.scale);
        s.pinch(start.scale / s.view().scale);
        ok(Math.abs(s.view().scale - start.scale) < .001);
    }
});

test('no scroll input behind a modal, and a confirmed restart resets a zoomed factory and pending gesture', () => {
    const s = screen(active(2));
    const original = screen(active(1)).view();
    s.pinch(1.25);
    s.tap(s.socket('machine'));
    s.tap([682, 48]);
    const before = s.view();
    s.swipe(330, 730, 0, 150);
    s.play.pinch(330, 730, 2);
    deepStrictEqual(s.view(), before);
    s.tap('删档重开');
    s.tap('确认重开');
    equal(s.play.floor.panel, undefined);
    deepStrictEqual(s.saved.done, []);
    s.tap('工 坊');
    ok(s.play.inWorkshop);
    deepStrictEqual(s.view(), original);
});

test('every shared or local device can be selected in the overview on short and tall phones', () => {
    for (const pad of [0, 94, 288, 466]) {
        const s = screen(active(6), pad);
        const before = s.view();
        for (const st of stations(s.play['g'].factory)) {
            const pt = s.socket(st.device, st.product);
            ok(pt[0] >= 40 && pt[0] <= 710 && pt[1] >= before.top && pt[1] <= before.bottom);
            s.tap(pt);
            deepStrictEqual(s.play.floor.panel, { device: st.device, product: st.product });
            const close = s.label('×');
            ok(close[1] > before.top && close[1] < before.bottom);
            deepStrictEqual(s.view(), before);
            s.tap('×');
            equal(s.play.floor.panel, undefined);
        }
    }
});

test('one tap promotes immediately and a double tap cannot buy a second grade', () => {
    for (const pad of [0, 466]) {
        const g = rankReady();
        g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
        const s = screen(g, pad);
        s.tap(s.socket('machine'));
        s.label('黄油爆米花');
        s.tap('×');
        s.tap(s.socket('merger'));
        s.label('黄油合成机');
        s.label('提速');
        s.label('1,000');
        s.label('1 → 2 级');
        const button = s.label('升阶');
        s.tap(button, .01);
        equal(s.saved.factory.info(0).rank, 2);
        equal(s.play.floor.panel, undefined);
        equal(s.play.game.upgradeBlock(0, 'rank'), undefined);
        ok(![...s.labels.keys()].some(text => text.includes('确认升阶')));
        s.tap(button, .04);
        equal(s.saved.cash, g.cash-1000);
        equal(s.saved.factory.info(0).rank, 2);
        equal(s.saved.board[31]?.level, 2);
        s.draw(2);
        ok(s.play.inWorkshop);
    }
});

test('a repeated dispenser shortcut tap cannot pay for the overlapping workshop button', () => {
    for (const wait of [false, true]) {
        const g = rankReady(), s = screen(g);
        s.tap('合 成');
        s.tap('射');
        const shortcut = s.label('工坊升阶');
        s.tap(shortcut, .04);
        s.tap(shortcut, .04);
        equal(s.play.game.factory.info(0).rank, 1);
        equal(s.play.game.cash, g.cash);
        if (wait) s.draw(.3);
        // The same spot is live after a pause. A distinct point is live immediately.
        s.tap(wait ? shortcut : '升阶');
        equal(s.saved.factory.info(0).rank, 2);
        equal(s.saved.cash, g.cash - 1000);
    }
});

test('moving off the rank button or losing the required cash before release cancels the purchase', () => {
    const s = screen(rankReady());
    s.tap(s.socket('merger'));
    const [x, y] = s.label('升阶');
    s.swipe(x, y, 0, 35);
    equal(s.play.game.factory.info(0).rank, 1);
    s.tap(s.socket('merger'));
    const button = s.label('升阶');
    s.play.down(...button);
    s.play.game.cash = 950;
    s.play.up(...button);
    s.draw();
    s.label('还差 50 钞票');
    equal(s.play.game.factory.info(0).rank, 1);
    equal(s.play.game.cash, 950);
});

test('grade can be paid with exact cash and keeps existing board pieces', () => {
    const g = rankReady();
    const old = g.fire(31);
    g.cash = 1000;
    const s = screen(g);
    s.tap(s.socket('merger'));
    s.tap('升阶');
    equal(s.saved.cash, 0);
    ok(!('parts' in JSON.parse(s.saved.save())));
    equal(s.saved.factory.info(0).rank, 2);
    equal(s.saved.board[old]?.level, 1);
    equal(s.play['page'], 'factory');
});

test('seal and cash shortages keep the player in the workshop without charging', () => {
    const g = freeGame();
    const s = screen(g);
    s.tap(s.socket('merger'));
    ok(!s.labels.has('去解封  ›'));
    s.tap(g.upgradeBlock(0, 'rank')!.message);
    equal(s.play['page'], 'factory');
    equal(s.saved.cash,g.cash);
    const ready = rankReady();
    ready.cash=735;
    const shortage = screen(ready);
    shortage.tap(shortage.socket('merger'));
    shortage.tap('还差 265 钞票');
    equal(shortage.saved.factory.info(0).rank,1);
    equal(shortage.saved.cash, ready.cash);
});

test('a repair before the first delivery needs neither a rank upgrade nor an automatic page change', () => {
    const g = new Game();
    g.cash = 2000;
    const s = screen(g, 466);
    s.tap(s.socket('repair', 1));
    s.tap('修复');
    s.draw(2);
    ok(s.play.inWorkshop);
    equal(s.saved.factory.info(0).rank, 1);
    ok(s.saved.factory.info(1).open);
    s.tap(s.socket('machine', 1));
    s.tap('提速');
    equal(s.saved.factory.info(1).speed, 1);
    ok(![...s.labels.keys()].some(text => text.startsWith('加工提速')));
    equal(s.saved.factory.info(0).speed, 0);
    equal(s.saved.cash, 0);
});

test('all six warehouse buttons expand only their own storage and keep the dock tappable after a zoom', () => {
    for (const pad of [0, 466]) {
        const g = active(6), s = screen(g, pad);
        s.pinch(1.25);
        const before = s.view();
        for (const p of PRODUCTS) {
            s.tap([75 + p * 120, before.bottom + 51]);
            s.label('64 → 128 件');
            const pt = s.label('扩容');
            s.tap(pt, .025);
            s.tap(pt, .01);
            equal(s.saved.factory.info(p).capacity, 128);
            equal(s.saved.cash, g.cash - (p + 1) * 3500);
            deepStrictEqual(s.view(), before);
        }
        s.tap('合 成');
        equal(s.play['page'], 'board');
    }
});

test('stock and raw storage have no cross-module links or automatic pickup', () => {
    const g = active(3);
    ok(g.drag(31, g.board.findIndex(i => !i)));
    const s = screen(g, 466);
    const before = s.saved;
    s.tap([75, s.view().bottom + 72]);
    ok(!s.labels.has('去棋盘取货  ›'));
    s.tap('×');
    s.tap(s.socket('feed'));
    ok(!s.labels.has('农庄  ›'));
    equal(s.play['page'], 'factory');
    equal(s.saved.factory.info(0).stock, before.factory.info(0).stock);
    deepStrictEqual(s.saved.board, before.board);
    ok(![...s.labels.keys()].some(t => t.includes('高亮的黄油发射器')));
});

test('repair requires cash and board space even when a button was already painted', () => {
    const g = new Game();
    g.cash = 1000;
    const early = screen(g);
    early.tap(early.socket('repair', 1));
    early.tap('修复');
    equal(early.saved.factory.info(1).open, true);
    equal(early.saved.cash, 0);
    deepStrictEqual(early.saved.done, []);
    g.cash = 999;
    const short = screen(g);
    short.tap(short.socket('repair', 1));
    short.label('还差 1 钞票');
    short.tap('修复');
    short.label('还差 1 钞票');
    equal(short.saved.cash, 999);
    g.cash = 1000;
    const s = screen(g);
    s.tap(s.socket('repair', 1));
    s.play['g'].board = s.play['g'].board.map(item => item ?? { kind: 'goods', product: 0, level: 1 });
    s.tap('修复');
    s.label(s.play.game.upgradeBlock(1, 'repair')!.message);
    ok(!s.labels.has('去腾一格  ›'));
    equal(s.play['g'].cash, 1000);
    equal(s.play['g'].factory.info(1).open, false);
});

test('finishing older orders does not discount a new line or remove its eight goods', () => {
    const g = active(2);
    g.done = orders.filter(o => o.stage < 2).map(o => o.id);
    g.cash = 12000;
    const s = screen(g);
    s.tap(s.socket('repair', 2));
    s.tap('修复');
    equal(s.saved.factory.info(2).stock, 8);
    equal(s.saved.cash, 0);
    ok(s.saved.current().some(o => o.id === 'N1'));
});

test('workshop requests open the actual station without spending or changing orders', () => {
    for (const kind of ['rank', 'merge', 'speed', 'pack', 'feed'] as const) {
        const g = rankReady();
        const s = screen(g);
        s.play.floor.request(s.play.game, 0, kind);
        s.draw();
        deepStrictEqual(s.play.floor.panel, forUpgrade(0, kind));
        equal(s.saved.cash, g.cash);
        deepStrictEqual(s.saved.current(), g.current());
        s.tap('×');
        s.tap('合 成');
        const first = s.tickets()[0];
        s.tap([first.x, first.y]);
        equal(s.labels.has('×'), false);
        ok(s.saved.current().some(o => o.title === '周末替班包'));
    }
});

test('the board has no factory cue and the ordinary tab keeps its view', () => {
    for (const pad of [0, 466]) {
        const g = active(2);
        ok(g.buy(0, 'speed') && g.buy(1, 'speed'));
        g.advance(250);
        const s = screen(g, pad);
        s.pinch(1.25);
        const overview = s.view();
        s.tap('合 成');
        ok(!s.labels.has('包装积压'));
        s.tap('工 坊');
        deepStrictEqual(s.view(), overview);
        equal(s.play.floor.panel, undefined);
    }
});

test('an affordable promotion is available on the merger without rank or upgrade labels', () => {
    const ready = rankReady();
    ready.cash = 1000;
    ready.board = ready.board.map(c => c ?? { kind:'goods', product:0, level:1 }); // No free cell for a competing repair.
    const s = screen(ready);
    equal(s.play.game.upgradeBlock(0, 'rank'), undefined);
    ok(!s.labels.has('1级') && !s.labels.has('↑') && !s.labels.has('黄油合成机可升阶'));
    s.tap('合 成');
    ok(!s.labels.has('黄油可升阶'));
    s.tap('工 坊');
    s.tap(s.socket('merger'));
    s.label('升阶');
    s.label('黄油合成机');
    equal(s.saved.factory.info(0).rank, 1);
});

test('a real packer jam can be located, sped up and watched without a modal or a jump in the camera', () => {
    const g = active(2);
    g.factory.apply(0, 'rank');
    g.board[31]!.level = 2;
    ok(g.buy(0, 'speed') && g.buy(1, 'speed'));
    g.advance(250);
    const s = screen(g, 466);
    const f = s.play['g'].factory, camera = s.view();
    ok(f.sharedStatus('pack').waiting >= 2);
    ok(![...s.labels.keys()].some(t => t.startsWith('包装积压')));
    s.tap([88, 135]);
    equal(s.play.floor.panel, undefined);
    deepStrictEqual(s.view(), camera);
    s.tap(s.socket('pack'));
    s.label('公共包装机');
    deepStrictEqual(s.view(), camera);
    s.tap('提速', .01);
    equal(s.play.floor.panel, undefined);
    deepStrictEqual(s.view(), camera);
    ok(s.play.packing.progress!.total > 6);
    const stopped = s.play.packing.progress!.total;
    ok(cargo(f, s.play.packing).some(item => item.lit));
    s.draw(20);
    const progress = s.play.packing.progress!;
    ok(progress.done > 0 && progress.done < stopped);
    s.draw(180);
    ok(!s.play.packing.progress);
    ok(!cargo(f, s.play.packing).some(item => item.lit));
    ok(f.sharedStatus('pack').waiting < 2);
    deepStrictEqual(s.view(), camera);
});

test('a large upstream queue is a merger bottleneck and the visible goods agree with the ledger', () => {
    const g = active(1);
    ok(g.buy(0, 'speed') && g.buy(0, 'pack') && g.buy(0, 'capacity'));
    g.advance(250);
    const s = screen(g), f = s.play['g'].factory;
    const items = () => cargo(f, s.play.packing);
    const ledger = () => f.state.products[0].raw.length + f.state.products[0].output.length +
        f.state.spine.flat().length + Number(f.state.products[0].merging?.left === 0);
    equal(items().length, ledger());
    equal(new Set(items().map(j => [j.x, j.y].join(','))).size, ledger());
    ok(f.info(0).mergeJam);
    ok(!s.labels.has('›'));
    s.tap(s.socket('merger'));
    s.label('黄油合成机');
    const view = s.view();
    const waiting = f.info(0).rawWaiting;
    s.tap('提速');
    equal(s.saved.factory.info(0).mergeSpeed, 1);
    deepStrictEqual(s.view(), view);
    s.draw(18);
    const { done, total } = s.play.packing.progress!;
    ok(done > 0 && done < total);
    equal(total, waiting);
    equal(items().filter(c => c.lit).length, total - done);
    equal(items().length, ledger());
    ok(![...s.labels.keys()].some(t => t.includes('已进料')));
    s.draw(180);
    s.draw(2);
    equal(s.play.packing.progress, undefined);
    ok(!items().some(c => c.lit));
    equal(f.info(0).rawWaiting, 0);
    equal(items().length, ledger());
    ok(!f.info(0).full);
});

test('a full warehouse can be expanded from its stock slot without a banner', () => {
    const g = active(6);
    g.advance(86400);
    const s = screen(g);
    ok(!s.labels.has('黄油满仓 · 取货或扩容'));
    s.label('满');
    s.tap([75, s.view().bottom + 55]);
    s.label('黄油仓库');
    s.tap('扩容');
    equal(s.saved.factory.info(0).capacity, 128);
    equal(s.saved.factory.info(1).capacity, 64);
});

test('backgrounding cancels a held purchase and keeps the exact map view without replaying effects', () => {
    const g = rankReady(), s = screen(g);
    s.pinch(1.25);
    s.tap(s.socket('merger'));
    const camera = s.view(), xy = s.label('升阶');
    s.play.down(...xy);
    s.play.hide();
    s.play.show();
    s.play.up(...xy);
    s.draw();
    deepStrictEqual(s.view(), camera);
    equal(s.saved.factory.info(0).rank, 1);
    equal(s.saved.cash, g.cash);
    ok(!s.play.packing.progress);
});

test('panorama frames the active rows and panning stays on the landscape', () => {
    for (const pad of [0, 466]) {
        const s = screen(active(2), pad);
        const early = s.view();
        for (const line of workshopLayout(s.play.game.factory).lines) {
            if (!('path' in line)) continue;
            for (const { x: u, y: v } of line.path.points) {
                const [x, y] = project(early, ...projected(line.s * u, line.y + v));
                ok(x > 23 && x < 727 && y > early.top && y < early.bottom - 23);
            }
        }
        const cam = s.play.floor.camera;
        cam.zoomAt(early.bottom, .01, [375, 600]);
        for (const delta of [-1e5, 1e5]) {
            cam.pan(delta, delta, early.bottom);
            const { scale, dx, dy, bottom } = s.view();
            ok(dy - 4100 * scale <= 94 && dy + 2500 * scale >= bottom);
            ok(dx - 5500 * scale <= 0 && dx + 5500 * scale >= 750);
        }
        cam.reset();
        deepStrictEqual(s.view(), early);
        ok(screen(active(6), pad).view().scale < early.scale);
    }
});

test('repairing a row keeps the manual view until a fresh session fits the new row', () => {
    const s = screen(active(2));
    s.play.game.done = orders.filter(o => o.stage < 2).map(o => o.id);
    s.draw();
    s.pinch(1.25);
    const before = s.view();
    s.tap(s.socket('repair', 2));
    s.tap('修复', .3);
    equal(s.saved.factory.info(2).stock, 8);
    ok(!s.labels.has('草莓球开工 · 现货 +8'));
    deepStrictEqual(s.view(), before);
    s.tap('合 成');
    s.tap('工 坊');
    deepStrictEqual(s.view(), before);
    deepStrictEqual(screen(s.saved).view(), screen(active(3)).view());
});

test('the new chamber becomes tappable only after installation and stays free of grade labels', () => {
    const g = rankReady();
    ok(g.buy(0, 'rank'));
    const s = screen(g);
    ok(![...s.labels.keys()].some(t => t.startsWith('修复焦糖机 ·')));
    s.tap(s.socket('repair', 1));
    s.tap('修复', .36);
    // The product is centered in its stock slot before the new chamber is installed.
    ok(!s.labels.has('焦糖'));
    ok(s.sprites.some(it => it.sprite === 'harvest10' && it.x === 195 && it.y > s.view().bottom));
    ok(!s.sprites.some(it => it.sprite.startsWith('badges')));
    ok(!s.labels.has('1级'));
    s.tap(s.socket('merger', 1), .65);
    ok(!s.labels.has('1级') && !s.labels.has('2级'));
    equal(s.play.floor.panel, undefined);
    equal(s.saved.factory.info(1).stock, 8);
    s.tap(s.socket('merger', 1));
    s.label('焦糖合成机');
});

test('the upgrade only flies converted goods to storage when there was stock to convert', () => {
    for (const empty of [true, false]) {
        const g = rankReady();
        if (empty) while (g.factory.take(0)) {}
        const s = screen(g);
        s.tap(s.socket('merger'));
        s.tap('升阶', .9);
        const goods = s.sprites.filter(item => item.sprite === 'harvest1');
        equal(goods.some(item => item.width > 75 && item.y < s.view().bottom), !empty);
        equal(s.saved.factory.info(0).rank, 2);
    }
});

test('each locked bin redirects to the next construction site without charging', () => {
    for (const id of PRODUCTS.slice(2)) {
        const s = screen(active(1)), before = s.view(), balance = s.saved.cash;
        s.tap([75 + id * 120, before.bottom + 54]);
        s.label('需先修复焦糖机');
        equal(s.labels.has('修复'), false);
        deepStrictEqual(s.view(), before);
        s.tap('前往焦糖机  ›');
        s.label('修复焦糖机');
        ok(s.view().scale > before.scale);
        equal(s.saved.cash, balance);
        equal(s.saved.nextProduct, 1);
    }
});

test('a single building site replaces the fields in order and all devices draw from the same factory', () => {
    for (const count of [1, 2, 3, 4, 5, 6]) {
        const s = screen(active(count));
        const tally = (name: string) => s.sprites.filter(item => item.sprite === 'works/' + name).length;
        equal(tally('pot1'), count);
        equal(tally('spine' + count), 1);
        for (const id of PRODUCTS) {
            equal(tally('track' + id + '-1'), Number(id < count));
            equal(tally('site' + id), Number(id === count));
        }
        equal(tally('barrier'), Number(count < 6));
        equal(tally('plan'), Number(count < 6));
        equal(tally('meadow'), 1);
        equal(tally('horizon'), 1);
        for (const name of [...productNames, '农庄原料仓', '公共包装', '成品仓']) {
            ok(!s.labels.has(name), name);
        }
        s.tap(s.socket('feed'));
        equal(s.play.floor.panel?.device, 'feed');
    }
});

test('the factory has gesture controls without hide, overview or zoom buttons', () => {
    const s = screen(active(3));
    s.pinch(1.25);
    const view = s.view();
    for (const text of ['全景', '+', '−']) ok(!s.labels.has(text));
    for (const name of ['round', 'hide', 'show']) ok(!s.sprites.some(it => it.sprite === 'works/' + name));
    s.tap([678, 135]);
    s.tap([565, 135]);
    deepStrictEqual(s.view(), view);
    s.swipe(678, 135, -60, 32);
    ok(Math.abs(s.view().dx - view.dx + 60) < .001);
    s.tap(s.socket('merger'));
    s.label('黄油合成机');
    s.draw(120);
    ok(s.play.game.factory.totalStock > 24);
});

test('the repair site opens directly without a floating label on both screen sizes', () => {
    for (const pad of [0, 466]) {
        const s = screen(active(2), pad);
        ok(!s.labels.has('草莓球待修复'));
        s.tap(s.socket('repair', 2));
        s.label('修复草莓球机');
        equal(s.saved.nextProduct, 2);
    }
});

test('the requested offer stays first through live changes and one tap converts existing stock', () => {
    const s = screen(rankReady());
    s.play.floor.request(s.play.game, 0, 'merge');
    s.draw();
    ok(s.label('合成速度')[1] < s.label('出厂等级')[1]);
    const button = s.label('提速');
    s.draw(10);
    deepStrictEqual(s.label('提速'), button);
    s.play.floor.request(s.play.game, 0, 'rank');
    s.draw();
    ok(s.label('出厂等级')[1] < s.label('合成速度')[1]);
    equal(s.saved.factory.info(0).stock, 7);
    s.tap('升阶', .7);
    equal(s.saved.factory.info(0).stock, 4);
    equal(s.saved.factory.info(0).required, 2);
    equal(s.saved.factory.info(0).rank, 2);
    ok(!s.labels.has('黄油现在出货 2 级'));
    ok(!s.sprites.some(it => it.sprite === 'fit6'));
    ok(!('parts' in JSON.parse(s.saved.save())));
});

test('empty bins forecast actual arrival once and show the item without an order star', () => {
    const g = freeGame();
    g.factory.deliverSupplies([2, 2, 0, 0, 0, 0, 0]);
    while (g.factory.take(0)) {}
    const s = screen(g);
    const f = s.play['g'].factory;
    const wait = f.nextArrival(0)!;
    s.label('约' + Math.ceil(wait) + '秒');
    ok(!s.sprites.some(it => it.sprite === 'icons10' && it.x < 75 && it.y > s.view().bottom));
    let calls = 0;
    const predict = f.nextArrival.bind(f);
    f.nextArrival = id => { calls++; return predict(id); };
    for (let i = 0; i < 10; ++i) s.draw(.1);
    equal(calls, 0);
    s.label('约' + Math.ceil(wait - 1) + '秒');
    s.draw(wait - .98);
    s.label('1/64');
    s.label('+1');
    equal(s.labels.has('拖动浏览 · 双指缩放'), false);
});

test('focused cards leave the machine visible and the packaging card clears the incoming belts', () => {
    for (const pad of [0, 215, 466]) {
        const g = active(6);
        const slots = stations(g.factory);
        for (const station of slots) {
            const cam = new FactoryCamera();
            const bottom = 1081 + pad - Math.round(pad * .12);
            cam.enter(g.factory);
            cam.focus(station, bottom);
            const view = cam.view(bottom);
            const [, cy] = atStation(view, station);
            const h = station.device === 'merger' ? 314 : 218;
            const card = cardPosition(view, slots, station, h);
            ok(card.y > view.top && card.y + h < bottom);
            ok(Math.max(cy - card.y - h, card.y - cy) >= station.size * view.scale / 2);
            if (station.device === 'pack') ok(card.y > cy);
        }
    }
});

test('each upgrade fits the actual product into a distinct chamber, including the feast rank', () => {
    const s = screen(active(1)), game = s.play['g'];
    game.done = orders.filter(o => o.stage < PRODUCTS.length).map(o => o.id);
    for (let level = 1; level <= maxRank; level++) {
        if (level > 1) {
            ok(game.factory.apply(0, 'rank'));
            game.board[31]!.level = level;
        }
        s.draw();
        const i = s.sprites.findIndex(it => it.sprite === 'works/pot' + level);
        ok(i >= 0);
        const window = s.sprites[i + 1];
        equal(window.sprite, 'harvest' + (level - 1));
        ok(Math.abs(window.x - s.sprites[i].x) < 4);
        ok(window.width < s.sprites[i].width / 2);
        equal(s.sprites.filter(it => /^works\/pot\d+$/.test(it.sprite)).length, 1);
    }
});

test('the upgraded shell shows the original grade until a running batch finishes', () => {
    const s = screen(active(1)), game = s.play['g'];
    const line = game.factory.state.products[0];
    for (let i = 0; i < 80 && !line.merging; i++) game.factory.advance(.5);
    ok(line.merging);
    ok(game.factory.apply(0, 'rank'));
    game.board[31]!.level = 2;
    function contents() {
        s.draw();
        const i = s.sprites.findIndex(it => it.sprite === 'works/pot2');
        ok(i >= 0);
        return s.sprites[i + 1].sprite;
    }
    equal(contents(), 'harvest0');
    game.factory.advance(line.merging.left + .1);
    equal(contents(), 'harvest1');
});

test('factory bins, card and actions use the fitted artwork only while visiting the workshop', () => {
    const s = screen(rankReady());
    const used = (i: number) => s.sprites.some(it => it.sprite === 'fit' + i);
    for (const i of [0, 1, 7, 8]) ok(used(i));
    ok(!s.sprites.some(it => it.sprite === 'fit7' && it.y > 94 && it.y < 175));
    ok(!used(6), 'The merger must not leave an empty rank plate');
    s.tap(s.socket('merger'));
    for (const i of [2, 3, 4, 5]) ok(used(i));
    ok(s.sprites.some(it => it.sprite === 'works/pot1'));
    s.tap('升阶');
    ok(s.sprites.some(it => it.sprite === 'works/pot2'));
    equal(s.saved.factory.info(0).rank, 2);
    equal(s.play.floor.panel, undefined);
    s.tap('合 成');
    equal(s.sprites.some(it => /^fit\d+$/.test(it.sprite)), false);
});

test('high grade chambers use glass windows and a full warehouse shows gold before animating its new capacity', () => {
    const g = active(6);
    for (let n = 2; n <= 5; n++) ok(g.factory.apply(0, 'rank'));
    g.board[31]!.level = 5;
    g.advance(86400);
    const s = screen(g);
    ok(s.sprites.some(it => it.sprite === 'works/pot5'));
    s.label('满');
    s.tap([75, s.view().bottom + 55]);
    s.tap('扩容', .12);
    ok(!s.labels.has('仓库扩容  64 → 128 件'));
    equal(s.saved.factory.info(0).capacity, 128);
    s.draw(1.8);
    s.label('64/128');
});
