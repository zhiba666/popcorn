import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../assets/scripts/Game';
import type { Product } from '../assets/scripts/Factory';
import { cx, cy } from '../assets/scripts/BoardMotion';
import { Play } from '../assets/scripts/Play';
import { FactoryRoom } from '../assets/scripts/FactoryRoom';
import { cardPosition } from '../assets/scripts/FactoryPanel';
import { recorder } from './cocosDrawing';
import { atStation, cargo, FactoryCamera, forUpgrade, lane, lanes, projected, screen as project,
    stations, surveyLayout, surveySpot } from '../assets/scripts/FactoryMap';
import type { Point, Target } from '../assets/scripts/FactoryMap';
import { maxRank, PRODUCTS } from '../assets/scripts/Factory';
import { orders } from '../assets/scripts/Config';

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
    function swipe(x: number, y: number, dy: number) {
        play.down(x, y);
        play.move(x, y + dy);
        draw(0.1);
        play.up(x, y + dy);
        draw(0.6);
    }
    const view = () => play.floor.camera.view(1081 + pad - play.dockRoom);
    const socket = (device: Target['device'], product: Product = 0) => {
        const st = stations(play['g'].factory).find(s => s.device === device && s.product === product);
        ok(st, device + '/' + product);
        return atStation(view(), st);
    };
    draw();
    tap('工 厂');
    return {
        view, socket,
        play,
        sprites,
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
    g.coins = 8000;
    return g;
}

test('both the order count and its label open the same overview at every portrait height', () => {
    for (const pad of [0, 101, 288, 466]) {
        const g = freeGame();
        g.tracked = 'R2';
        // Keep the badge numeral distinct from the level labels on locked cells.
        g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
        g.board[16] = { kind: 'goods', product: 0, level: 6 };
        const s = screen(g, pad);
        s.tap('合 成');
        const label = s.label('订单总览');
        const badge = s.label(String(g.current().length));
        ok(badge[0] > 630 && badge[1] < label[1]);
        for (const point of [badge, label]) {
            s.tap(point);
            s.label('3 单');
            s.label('兔快递员');
            s.tap('×');
            equal(s.saved.tracked, 'R2');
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
        g.coins = 1000;
        ok(g.buy(1, 'repair'));
        g.done.push('B1', 'R2', 'F1', 'B2', 'R3', 'F2');
        g.board[16] = { kind: 'goods', product: 0, level: 7 };
        const s = screen(g, pad);
        equal(s.labels.has('领取'), false);
        s.tap([375, 1270 + pad]);
        equal(s.play['page'], 'factory');
        equal(s.saved.coins, g.coins);

        s.tap('合 成');
        s.tap('交付');
        s.label('升至 1 星');
        equal(s.labels.has('继续'), false);
        const delivered = s.saved;
        deepStrictEqual(delivered.done, [...g.done, 'D1']);
        equal(delivered.coins, g.coins + 1950);
        s.tap('工 厂');
        equal(s.labels.has('领取'), false);
        equal(s.play['page'], 'factory');
        equal(s.saved.coins, delivered.coins);
        deepStrictEqual(s.saved.done, delivered.done);
        s.tap('合 成');
        s.label('订单总览');
        equal(s.labels.has('领取'), false);
        equal(s.saved.coins, delivered.coins);
    }
});

test('a depleted caramel source resumes normal pickups when stock arrives', () => {
    const g = freeGame();
    g.coins = 1000;
    ok(g.buy(1, 'repair'));
    for (let i = 0; i < 8; i++) ok(g.factory.take(1));
    g.factory.deliverSupplies([0,0,8,0,0,0,0]);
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

test('a new flavour and its second wave keep the existing pin in view and the overview scrollable', () => {
    const g = freeGame();
    g.coins = 4000;
    ok(g.buy(1, 'repair'));
    g.done.push('R2', 'R3', 'R4', 'F1', 'F2', 'F3');
    g.tracked = 'D1';
    const repair = screen(g, 466);
    repair.tap('修复草莓球');
    repair.tap('修复');
    repair.tap('合 成');
    repair.draw(2);
    repair.label('目标');
    const shop = repair.saved;
    equal(shop.tracked, 'D1');
    shop.done.push('N1');
    const n2 = shop.current().find(o => o.id === 'N2')!;
    for (const n of n2.needs) for (let i = 0; i < n.count; ++i)
        shop.board[shop.board.indexOf(null)] = { kind: 'goods', product: n.product, level: n.level };
    const s = screen(shop);
    s.tap('合 成');
    s.tap('订单总览');
    s.label('6 单');
    s.label('下批到店  ·  完成猫老师第2单或刺猬第2单');
    s.tap('猫老师');
    s.tap('交付订单');
    s.label('草莓球第 2 批订单已到，旧订单仍可交付');
    s.tap('继续');
    equal(s.saved.tracked, 'D1');
    s.label('目标');
    s.tap('订单总览');
    s.label('7 单');
    s.label('兔快递员');
    equal(s.labels.has('刺猬花店主'), false);
    s.swipe(375, 900, -290);
    s.tap('刺猬花店主');
    s.label('窗边试一口');
    s.tap('×');
    s.label('刺猬花店主');
});

function active(count: number) {
    const g = freeGame();
    g.coins = 1_200_000;
    g.factory.deliverSupplies(Array(7).fill(4096));
    for (const id of PRODUCTS.slice(1, count)) {
        if (id > 1) g.done = orders.filter(o => o.stage < id).map(o => o.id);
        ok(g.buy(id, 'repair'));
    }
    return g;
}

test('the six bays and the camera stay put through every repair including the third and fifth products', () => {
    for (const pad of [0, 173, 466]) {
        const g = active(1);
        const s = screen(g, pad);
        const initial = s.view();
        const left = s.socket('machine'), merger = s.socket('merger');
        const a = s.socket('feed'), b = s.socket('pack');
        for (const id of PRODUCTS.slice(1)) {
            const game = s.play['g'];
            if (id > 1) game.done = orders.filter(o => o.stage < id).map(o => o.id);
            s.draw();
            const before = s.socket('repair', id);
            s.tap(before);
            s.tap(id === 1 ? '修复' : '免费修复');
            equal(s.saved.factory.info(id).stock, 8);
            deepStrictEqual(s.socket('machine', id), before);
            deepStrictEqual(s.view(), initial);
            deepStrictEqual(s.socket('machine'), left);
            deepStrictEqual(s.socket('merger'), merger);
            deepStrictEqual(s.socket('feed'), a);
            deepStrictEqual(s.socket('pack'), b);
            equal(s.play['page'], 'factory');
        }
    }
});

test('wider outer bends leave every cooker, merger and shared connector fixed', () => {
    for (const base of lanes) {
        const wide = lane(base.product, 660);
        deepStrictEqual(base.at(0), wide.at(0));
        for (const d of [0, 247, 316]) {
            const a = base.at(base.length - d), b = wide.at(wide.length - d);
            ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < .0001);
        }
        ok(wide.length > base.length);
    }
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
        equal(s.saved.coins, 1199000);
        const moved = s.view();
        ok(Math.abs(moved.dx - before.dx - 78) < .001);
        ok(Math.abs(moved.dy - before.dy - 50 * (1334 + pad) / 1334) < .001);
        s.tap('合 成');
        s.tap('工 厂');
        deepStrictEqual(s.view(), moved);
        s.tap('全景');
        deepStrictEqual(s.view(), before);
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
        ok(s.play.floor.camera.zoom < 4);
        s.play.pinch(375, 600, .0001);
        ok(s.play.floor.camera.zoom >= .7);
        s.tap('全景');
        deepStrictEqual(s.view(), start);
    }
});

test('no scroll input behind a modal, and a confirmed restart resets a zoomed factory and pending gesture', () => {
    const s = screen(active(2));
    const original = s.view();
    s.tap('+');
    s.tap(s.socket('machine'));
    s.tap([682, 48]);
    const before = s.view();
    s.swipe(330, 730, 150);
    s.play.pinch(330, 730, 2);
    deepStrictEqual(s.view(), before);
    s.tap('删档重开');
    s.tap('确认重开');
    deepStrictEqual(s.view(), original);
    equal(s.play.floor.panel, undefined);
    deepStrictEqual(s.saved.done, []);
    s.tap('工 厂');
    ok(s.play.inWorkshop);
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

test('rank confirmation rejects a double tap and leaves the chosen view open', () => {
    for (const pad of [0, 466]) {
        const g = rankReady(), s = screen(g, pad);
        s.tap(s.socket('machine'));
        s.label('黄油爆米花');
        s.tap('×');
        s.tap(s.socket('merger'));
        s.label('黄油合成机');
        s.label('提速');
        s.tap('升阶', .01);
        const confirm = '1,000  确认升阶';
        s.tap(confirm, .04);
        equal(s.saved.factory.info(0).rank,1);
        s.tap('返回');
        s.tap('升阶');
        s.tap(confirm);
        equal(s.saved.coins, g.coins-1000);
        equal(s.saved.factory.info(0).rank, 2);
        equal(s.saved.board[31]?.level, 2);
        s.draw(2);
        ok(s.play.inWorkshop);
    }
});

test('grade can be paid with exact gold and keeps existing board pieces', () => {
    const g = rankReady();
    const old = g.fire(31);
    g.coins = 1000;
    const s = screen(g);
    s.tap(s.socket('merger'));
    s.tap('升阶');
    s.label('每件用料 1 → 2 份');
    equal(s.saved.factory.info(0).rank, 1);
    s.tap('1,000  确认升阶');
    equal(s.saved.coins, 0);
    ok(!('parts' in JSON.parse(s.saved.save())));
    equal(s.saved.factory.info(0).rank, 2);
    equal(s.saved.board[old]?.level, 1);
    equal(s.play['page'], 'factory');
});

test('seal and gold shortages point to real board controls with no accidental charge', () => {
    const g = freeGame();
    const s = screen(g);
    s.tap(s.socket('merger'));
    s.tap('去解封  ›');
    equal(s.play['page'], 'board');
    equal(s.saved.coins,g.coins);
    const ready = rankReady();
    ready.coins=735;
    const shortage = screen(ready);
    shortage.tap(shortage.socket('merger'));
    shortage.tap('还差 265 金币');
    equal(shortage.saved.factory.info(0).rank,1);
    equal(shortage.saved.coins, ready.coins);
});

test('the first delivery permits a repair without a rank upgrade or an automatic page change', () => {
    const g = freeGame();
    g.coins = 2000;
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
    equal(s.saved.factory.info(0).speed, 0);
    equal(s.saved.coins, 0);
});

test('all six warehouse buttons expand only their own storage and keep the dock tappable after a zoom', () => {
    for (const pad of [0, 466]) {
        const g = active(6), s = screen(g, pad);
        s.tap('+');
        const before = s.view();
        for (const p of PRODUCTS) {
            s.tap([75 + p * 120, before.bottom + 51]);
            s.label('64 → 128 件');
            const pt = s.label('扩容');
            s.tap(pt, .025);
            s.tap(pt, .01);
            equal(s.saved.factory.info(p).capacity, 128);
            equal(s.saved.coins, g.coins - (p + 1) * 3500);
            deepStrictEqual(s.view(), before);
        }
        s.tap('合 成');
        equal(s.play['page'], 'board');
    }
});

test('stock navigation highlights a relocated dispenser and never automatically fires it', () => {
    const g = active(3);
    ok(g.drag(31, g.board.findIndex(i => !i)));
    const s = screen(g, 466);
    const before = s.saved;
    s.tap([75, s.view().bottom + 72]);
    s.tap('去棋盘取货  ›');
    equal(s.play['page'], 'board');
    equal(s.saved.factory.info(0).stock, before.factory.info(0).stock);
    deepStrictEqual(s.saved.board, before.board);
    ok([...s.labels.keys()].some(t => t.includes('高亮的黄油发射器')));
});

test('repair rechecks order gates, available money and board space immediately before buying', () => {
    const g = new Game();
    g.coins = 1000;
    const early = screen(g);
    early.tap(early.socket('repair', 1));
    early.label('先完成一张订单  ›');
    g.done = ['R1'];
    g.coins = 999;
    const short = screen(g);
    short.tap(short.socket('repair', 1));
    short.label('还差 1 金币');
    short.tap('修复');
    short.label('还差 1 金币');
    equal(short.saved.coins, 999);
    g.coins = 1000;
    const s = screen(g);
    s.tap(s.socket('repair', 1));
    s.play['g'].board = s.play['g'].board.map(item => item ?? { kind: 'goods', product: 0, level: 1 });
    s.tap('修复');
    s.label('去腾一格  ›');
    equal(s.play['g'].coins, 1000);
    equal(s.play['g'].factory.info(1).open, false);
});

test('new flavour gates do not replace an existing tracked customer on a free repair', () => {
    const g = active(2);
    g.done = orders.filter(o => o.stage < 2).map(o => o.id);
    g.coins = 0;
    const s = screen(g);
    s.tap(s.socket('repair', 2));
    s.tap('免费修复');
    equal(s.saved.factory.info(2).stock, 8);
    equal(s.saved.coins, 0);
    ok(s.saved.current().some(o => o.id === 'N1'));
});

test('stockout shortcuts open the actual station without spending or losing the order pin', () => {
    for (const kind of ['rank', 'merge', 'speed', 'pack', 'feed'] as const) {
        const g = rankReady();
        g.tracked = 'R4';
        const s = screen(g);
        s.tap('合 成');
        s.play.reviewRestock(0, kind);
        s.draw();
        deepStrictEqual(s.play.floor.panel, forUpgrade(0, kind));
        equal(s.saved.coins, g.coins);
        equal(s.saved.tracked, 'R4');
        s.tap('×');
        s.tap('合 成');
        s.label('目标');
    }
});

test('the board cue locates the advertised station while the ordinary tab keeps its view', () => {
    for (const pad of [0, 466]) {
        const g = active(2);
        ok(g.buy(0, 'speed') && g.buy(1, 'speed'));
        g.advance(250);
        const s = screen(g, pad);
        s.tap('+');
        const overview = s.view();
        s.tap('合 成');
        s.tap('包装积压');
        s.label('公共包装机');
        deepStrictEqual(s.play.floor.panel, { product: 0, device: 'pack' });
        equal(s.saved.coins, g.coins);
        const focused = s.view();
        ok(focused.scale > overview.scale);
        s.tap('合 成');
        s.tap('工 厂');
        deepStrictEqual(s.view(), focused);
        equal(s.play.floor.panel, undefined);
    }
    const ready = rankReady();
    ready.coins = 1000;
    ready.board = ready.board.map(c => c ?? { kind:'goods', product:0, level:1 }); // No free cell for a competing repair.
    const s = screen(ready);
    s.tap('合 成');
    s.tap('黄油可升阶');
    s.label('黄油合成机');
    equal(s.saved.factory.info(0).rank, 1);
});

test('short handoffs do not replace a navigation cue while a sustained packaging queue does', () => {
    for (const congested of [false, true]) {
        const g = active(congested ? 2 : 3);
        const room = new FactoryRoom();
        for (const p of PRODUCTS.slice(0, congested ? 2 : 3)) ok(g.buy(p, 'speed'));
        if (!congested) ok(g.buy(0, 'pack') && g.buy(0, 'pack'));
        let observed = false, displayed = false;
        for (let i = 0; i < 4000; i++) {
            g.advance(.025);
            if (g.factory.flow()?.device === 'pack') observed = true;
            if (room.notice(g.factory, i * .025)?.device === 'pack') displayed = true;
        }
        ok(observed);
        equal(displayed, congested);
    }
});

test('a real packer jam can be located, sped up and watched without a modal or a jump in the camera', () => {
    const g = active(2);
    g.factory.apply(0, 'rank');
    g.board[31]!.level = 2;
    ok(g.buy(0, 'speed') && g.buy(1, 'speed'));
    g.advance(250);
    const s = screen(g, 466);
    const f = s.play['g'].factory, camera = s.view();
    ok([...s.labels.keys()].some(t => t.startsWith('包装积压')));
    s.tap('›');
    s.label('公共包装机');
    const focused = s.view();
    ok(focused.scale > camera.scale);
    s.tap('提速', .01);
    equal(s.play.floor.panel, undefined);
    deepStrictEqual(s.view(), focused);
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
    s.tap('全景');
    // First visit fits the two working bays. Panorama fits the entire floor.
    deepStrictEqual(s.view(), new FactoryCamera().view(camera.bottom));
    ok(s.view().scale < camera.scale);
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
    equal(f.flow()?.device, 'merger');
    s.tap('›');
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
    s.label('黄油已进料 ' + done + ' / ' + total + ' 件');
    s.draw(180);
    s.draw(2);
    equal(s.play.packing.progress, undefined);
    ok(!items().some(c => c.lit));
    equal(f.info(0).rawWaiting, 0);
    equal(items().length, ledger());
    ok(!f.info(0).full);
});

test('a full warehouse points at pickup or capacity and never at a faster packer', () => {
    const g = active(6);
    g.advance(86400);
    const s = screen(g);
    s.label('黄油满仓 · 取货或扩容');
    s.tap('›');
    s.label('黄油仓库');
    s.tap('扩容');
    equal(s.saved.factory.info(0).capacity, 128);
    equal(s.saved.factory.info(1).capacity, 64);
});

test('backgrounding cancels a held purchase and keeps the exact map view without replaying effects', () => {
    const g = rankReady(), s = screen(g);
    s.tap('+');
    s.tap(s.socket('merger'));
    s.tap('升阶');
    const camera = s.view(), xy = s.label('1,000  确认升阶');
    s.play.down(...xy);
    s.play.hide();
    s.play.show();
    s.play.up(...xy);
    s.draw();
    deepStrictEqual(s.view(), camera);
    equal(s.saved.factory.info(0).rank, 1);
    equal(s.saved.factory.info(0).rank,1);
    ok(!s.play.packing.progress);
});

test('entry frames active rows while panorama, bounds and a manually chosen view remain independent', () => {
    for (const pad of [0, 466]) {
        const s = screen(active(2), pad);
        const early = s.view();
        equal(s.play.floor.camera.zoom, 1.25);
        for (const l of lanes.slice(0, 2)) {
            for (let d = 0; d < l.length; d += 5) {
                const [x, y] = project(early, ...projected(...l.at(d)));
                ok(x > 23 && x < 727 && y > early.top && y < early.bottom - 23);
                const plus = s.label('+'), minus = s.label('−');
                if (x > plus[0] - 56) ok(y < plus[1] - 50 || y > minus[1] + 50);
            }
        }
        const mid = screen(active(4), pad);
        ok(mid.view().scale < early.scale);
        s.tap('全景');
        ok(mid.view().scale > s.view().scale);
        deepStrictEqual(s.view(), screen(active(6), pad).view());
        s.play.floor.camera.pan(-10000, -10000, s.view().bottom);
        const clamped = s.view();
        ok(Math.abs(clamped.dx - 375) < 100);
        ok(Math.abs(clamped.dy - (clamped.top + clamped.bottom) / 2) < 100);
        s.play.floor.camera.enter(4);
        deepStrictEqual(s.view(), clamped);
    }
});

test('camera updates on a new row only when re-entering an automatically framed factory', () => {
    const s = screen(active(2));
    const before = s.view();
    s.play['g'].done = orders.filter(o => o.stage < 2).map(o => o.id);
    s.draw();
    s.tap(s.socket('repair', 2));
    s.tap('免费修复', .3);
    s.label('草莓球开工 · 现货 +8');
    deepStrictEqual(s.view(), before);
    s.draw(.6);
    ok(s.play['g'].factory.info(2).open);
    s.tap('合 成');
    s.tap('工 厂');
    deepStrictEqual(s.view(), screen(active(3)).view());
});

test('the new chamber gets its grade plate and touch region only as it is installed', () => {
    const g = rankReady();
    ok(g.buy(0, 'rank'));
    const s = screen(g);
    s.tap(s.socket('repair', 1));
    s.tap('修复', .25);
    // First the warehouse alone shows the new grade. The cooker is already in place.
    s.label('焦糖');
    ok(s.sprites.some(it => it.sprite === 'badges12' && it.y > s.view().bottom));
    ok(!s.labels.has('1级'));
    s.tap(s.socket('merger', 1), .36);
    ok(s.label('1级')[1] < s.view().bottom);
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
        s.tap('升阶');
        s.tap('1,000  确认升阶', .9);
        const goods = s.sprites.filter(item => item.sprite === 'harvest1');
        equal(goods.some(item => item.width > 75 && item.y < s.view().bottom), !empty);
        equal(s.saved.factory.info(0).rank, 2);
    }
});

test('an out-of-sequence repair explains the prerequisite before navigating from either location', () => {
    for (const fromStock of [true, false]) {
        const s = screen(active(2));
        const before = s.view(), balance = s.saved.coins;
        s.tap(fromStock ? [675, before.bottom + 54] : s.socket('repair', 5));
        s.label('巧克力方产线未开放');
        s.label('需先修复草莓球机');
        equal(s.labels.has('修复'), false);
        deepStrictEqual(s.view(), before);
        s.tap('前往草莓球机  ›');
        s.label('修复草莓球机');
        ok(s.view().scale > before.scale);
        equal(s.saved.coins, balance);
        equal(s.saved.nextProduct, 2);
    }
});

test('all four sheets fit in the initial framing before a player pans or zooms', () => {
    const view = screen(active(1)).view();
    for (const id of PRODUCTS.slice(2)) {
        const { u, v, width, angle } = surveyLayout(id);
        const cos = Math.cos(angle), sin = Math.sin(angle);
        for (const a of [-.5, .5]) for (const b of [-.33, .33]) {
            const [x, y] = project(view, ...projected(u + width * (a * cos - b * sin),
                v + width * (a * sin + b * cos)));
            ok(x >= 0 && x <= 750 && y >= view.top && y <= view.bottom);
        }
    }
});

test('the blueprint, construction props and sample crate all lead to the same prerequisite', () => {
    for (const pad of [0, 466]) {
        const s = screen(active(1), pad);
        s.tap('全景');
        const before = s.view();
        for (const id of PRODUCTS.slice(2)) {
            const [x, y] = project(before, ...projected(...surveySpot(id)));
            const { u, v } = surveyLayout(id);
            const plan = project(before, ...projected(u, v));
            for (const pos of [plan, [x, y - 65 * before.scale] as Point, s.socket('repair', id)]) {
                s.tap(pos);
                equal(s.play.floor.panel?.product, id);
                s.label('需先修复焦糖机');
                s.tap('×');
            }
        }
        deepStrictEqual(s.view(), before);
        equal(s.saved.nextProduct, 1);
        equal(s.saved.coins, 1_200_000);
    }
});

test('the yard keeps one real boiler per open line, a single barrier and only the remaining plans', () => {
    for (const count of [1, 2, 4, 6]) {
        const s = screen(active(count));
        s.tap('全景');
        const tally = (sprite: string) => s.sprites.filter(item => item.sprite === sprite).length;
        equal(tally('rank0'), count);
        equal(tally('spine'), 1);
        for (const side of [0, 1]) {
            const opened = PRODUCTS.filter(id => id < count && id % 2 === side).length;
            const next = Number(count < 6 && count % 2 === side);
            equal(tally('belt' + side), opened);
            equal(tally('base' + side), opened);
            equal(tally('route' + side), next);
            equal(tally('pad' + side), next);
        }
        for (let i = 2; i < 6; i++) equal(tally('plan' + i), Number(i > count));
        equal(tally('barrier'), Number(count < 6));
        equal(tally('fixture1'), Number(count < 6));
        equal(tally('north'), 1);
        equal(tally('south'), 1);
        const waiting = s.play['g'].factory.sharedStatus('feed').waiting;
        s.tap(s.labels.has('农庄原料仓') ? '农庄原料仓' : waiting + '台待料');
        s.label('农庄原料仓');
    }
});

test('a long repair plaque clears the feed pipes and its outside edge is still tappable', () => {
    for (const pad of [0, 466]) {
        const s = screen(active(2), pad);
        s.tap('全景');
        const view = s.view(), title = '草莓球待修复';
        const [x, y] = s.label(title);
        const radius = (28 + title.length * 20) / 2;
        const pipe = project(view, ...projected(-56, (y - view.dy) / view.scale / .955));
        ok(x + radius < pipe[0]);
        s.tap([x - radius + 14, y]);
        s.label('修复草莓球机');
        equal(s.saved.nextProduct, 2);
    }
});

test('the requested offer stays first through live changes and confirmation uses the actual rank benefit', () => {
    const s = screen(rankReady());
    s.play.reviewRestock(0, 'merge');
    s.draw();
    ok(s.label('合成速度')[1] < s.label('出厂等级')[1]);
    const button = s.label('提速');
    s.draw(10);
    deepStrictEqual(s.label('提速'), button);
    s.play.reviewRestock(0, 'rank');
    s.draw();
    ok(s.label('出厂等级')[1] < s.label('合成速度')[1]);
    s.tap('升阶');
    s.label('从零做 1 份 6 级，合成 31 → 15 次');
    s.label('每件用料 1 → 2 份');
    s.tap('1,000  确认升阶', .7);
    s.label('黄油现在出货 2 级');
    ok(!('parts' in JSON.parse(s.saved.save())));
});

test('empty tracked bins forecast actual arrival once, then show the item and hide idle help', () => {
    const g = freeGame();
    g.tracked = 'R2';
    while (g.factory.take(0)) {}
    const s = screen(g);
    const f = s.play['g'].factory;
    const wait = f.nextArrival(0)!;
    s.label('约' + Math.ceil(wait) + '秒');
    ok(s.sprites.some(it => it.sprite === 'icons10' && it.x < 75 && it.y > s.view().bottom));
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
        const i = s.sprites.findIndex(it => it.sprite === 'rank' + (level - 1));
        ok(i >= 0);
        const window = s.sprites[i + 1];
        equal(window.sprite, 'harvest' + (level - 1));
        ok(Math.abs(window.x - s.sprites[i].x) < 4);
        ok(window.width < s.sprites[i].width / 2);
        equal(s.sprites.filter(it => /^rank\d+$/.test(it.sprite) && Number(it.sprite.slice(4)) < maxRank).length, 1);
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
        const i = s.sprites.findIndex(it => it.sprite === 'rank1');
        ok(i >= 0);
        return s.sprites[i + 1].sprite;
    }
    equal(contents(), 'harvest0');
    game.factory.advance(line.merging.left + .1);
    equal(contents(), 'harvest1');
});

test('factory bins, plates, card and actions use the fitted artwork only while visiting the workshop', () => {
    const s = screen(rankReady());
    const used = (i: number) => s.sprites.some(it => it.sprite === 'fit' + i);
    for (const i of [0, 1, 6, 7, 8]) ok(used(i));
    s.tap(s.socket('merger'));
    for (const i of [2, 3, 4, 5]) ok(used(i));
    s.tap('升阶');
    ok(s.sprites.some(it => it.sprite === 'rank1' && it.width === 82));
    ok(s.sprites.some(it => it.sprite === 'rank0'));
    equal(s.saved.factory.info(0).rank, 1);
    s.tap('×');
    s.tap('合 成');
    equal(s.sprites.some(it => /^fit\d+$/.test(it.sprite)), false);
});

test('high grade chambers use glass windows and a full warehouse shows gold before animating its new capacity', () => {
    const g = active(6);
    for (let n = 2; n <= 5; n++) ok(g.factory.apply(0, 'rank'));
    g.board[31]!.level = 5;
    g.advance(86400);
    const s = screen(g);
    ok(s.sprites.some(it => it.sprite === 'rank4'));
    s.label('满');
    s.tap([75, s.view().bottom + 55]);
    s.tap('扩容', .12);
    s.label('仓库扩容  64 → 128 件');
    equal(s.saved.factory.info(0).capacity, 128);
    s.draw(1.8);
    s.label('64/128');
});
