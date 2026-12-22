import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Play } from '../assets/scripts/Play';
import { customerCodes, orders } from '../assets/scripts/Config';
import { atlas, customerFrames } from '../assets/scripts/Paint';
import type { Effect, Host, Paint, Sheet } from '../assets/scripts/Paint';
import { Game } from '../assets/scripts/Game';
import { startingCoins } from '../assets/scripts/farm/FarmGrowth';
import { layout } from '../assets/scripts/farm/FarmMap';
import { atStation, stations } from '../assets/scripts/workshop/FactoryMap';
import type { Product } from '../assets/scripts/workshop/Factory';

type Point = { x: number; y: number };
type Snapshot = Pick<Game, 'board' | 'cash' | 'coins' | 'done'>;

// Use positions from the last frame, as a player would. Never call private
// handlers or inject items, currency, order progress or factory levels.
class Screen implements Host, Paint {
    play: Play;
    saved = '';
    effects: Effect[] = [];
    playing = false;
    private labels: (Point & { text: string })[] = [];
    private machines = new Map<number | 'pack', Point>();
    private tiles: Point[] = [];
    private faces: Point[] = [];
    private snacks: (Point & { index: number; w: number })[] = [];
    private digits: (Point & { index: number })[] = [];
    private outlines: Point[] = [];
    hands: Point[] = [];

    constructor(saved?: string) {
        this.saved = saved ?? '';
        this.play = new Play(this, saved);
        this.draw();
    }

    save(s: string) { this.saved = s; }
    sound(effect: Effect) { this.effects.push(effect); }
    music(enabled: boolean) { this.playing = enabled; }
    box(x: number, y: number, w: number, h: number) {
        if (w > 70 && w < 110 && h > 70 && h < 110) this.outlines.push({ x: x + w / 2, y: y + h / 2 });
    }
    text(text: string, x: number, y: number) { this.labels.push({ text, x, y }); }
    clip(x: number, y: number, w: number, h: number, draw: (p: Paint) => void) {
        const start = this.labels.length;
        draw(this);
        this.labels = this.labels.filter((a, i) => i < start || (a.x >= x && a.x < x + w && a.y >= y && a.y < y + h));
    }
    art(sheet: Sheet, index: number, x: number, y: number, w: number, h = w, opacity = 1) {
        const [cols, rows] = atlas[sheet];
        ok(index >= 0 && index < cols * rows, sheet + ' sprite ' + index);
        if (sheet === 'harvest' && index >= 73 && index <= 78) this.machines.set(index - 73, { x, y });
        // The board tab reuses the packing icon below the workshop floor.
        if (sheet === 'icons' && index === 12 && y < 1081 - this.play.dockRoom)
            this.machines.set('pack', { x, y });
        if (sheet === 'tiles') this.tiles.push({ x, y });
        if (sheet === 'stockDigits') this.digits.push({ index, x, y });
        // Only visible tickets count. The same customer can also appear on
        // the machine goal, on the board or beyond the clipped strip.
        if (sheet === 'customers' && x >= 9 && x < 741 && y > 115 && y < 280) {
            const id = customerFrames.indexOf(index);
            ok(id >= 0, 'Unexpected customer cell ' + index);
            this.faces[id] = { x, y };
        }
        if (sheet === 'icons' && index === 11) this.hands.push({ x, y });
        if (sheet === 'harvest' && index<60) this.snacks.push({ index, x, y, w });
    }

    get state(): Snapshot { return JSON.parse(this.saved); }

    draw(dt = 0) {
        if (dt) this.play.tick(dt);
        this.machines.clear();
        this.tiles = [];
        this.labels = [];
        this.faces = [];
        this.hands = [];
        this.snacks = [];
        this.digits = [];
        this.outlines = [];
        this.play.render(this);
    }

    label(text: string): Point {
        const point = this.labels.find(a => a.text === text);
        ok(point, 'Missing visible text: ' + text + ' in ' + this.labels.map(a => a.text).join(', '));
        return point;
    }

    hasLabel(text: string) {
        return this.labels.some(a => a.text === text);
    }

    countLabels(text: string) {
        return this.labels.filter(a => a.text === text).length;
    }

    get tickets() {
        return this.faces.flatMap(({ x }, index) => [{ x, code: customerCodes[index] }])
            .sort((a, b) => a.x - b.x).map(a => a.code);
    }

    tile(i: number): Point {
        equal(this.tiles.length, 63);
        ok(this.tiles[i], 'Missing tile ' + i);
        return this.tiles[i];
    }

    hasOutline(tile: Point) {
        return this.outlines.some(p => Math.hypot(p.x - tile.x, p.y - tile.y) < 2);
    }

    stockAt(i: number) {
        const { x, y } = this.tile(i);
        return this.digits.filter(d => Math.abs(d.x - x) < 46 && Math.abs(d.y - y) < 46)
            .sort((a, b) => a.x - b.x).map(d => d.index).join('');
    }

    // These opening moves stay in the middle three columns. Exclude the
    // sealed originals on the left and the order illustrations.
    pieces(level: number) {
        const left = this.tile(15).x, right = this.tile(19).x;
        const top = this.tile(0).y, bottom = this.tile(62).y;
        return this.snacks.filter(p => p.index === level - 1 &&
            p.x > left && p.x < right && p.y > top && p.y < bottom);
    }

    piece(level: number) {
        const pieces = this.pieces(level);
        equal(pieces.length, 1, 'Expected exactly one level ' + level + ' piece');
        return pieces[0];
    }

    tapMerger(product: Product) {
        const station = stations(this.play.game.factory).find(t => t.device === 'merger' && t.product === product);
        ok(station);
        const view = this.play.floor.camera.view(1081 - this.play.dockRoom);
        const [x, y] = atStation(view, station);
        this.tap({ x, y });
    }

    tapMachine(id: Product | 'pack') {
        const point = this.machines.get(id);
        ok(point, 'Missing machine ' + id);
        this.tap(point);
    }

    tap(target: Point | string) {
        const { x, y } = typeof target === 'string' ? this.label(target) : target;
        this.play.down(x, y);
        this.play.up(x, y);
        this.draw(.04);
    }

    swipe(x: number, y: number, toX: number, toY: number) {
        this.play.down(x, y);
        this.play.move(toX, toY);
        this.play.up(toX, toY);
        this.draw(.3);
    }

    drag(from: number, to: number) {
        const a = this.tile(from), b = this.tile(to);
        this.play.down(a.x, a.y);
        this.play.move(b.x, b.y);
        this.draw(.05);
        this.play.up(b.x, b.y);
        this.draw(.05);
    }

    // Buy each manual line once. Use real plants and machine contact to deliver
    // a batch without injecting any workshop supplies or farm inventory.
    gather(...areas: number[]) {
        const g = this.play.game, farm = g.farm;
        const stand = ({ x, y }: Point) => Object.assign(farm.player, { x, y });
        const hold = (seconds: number) => {
            farm.control(seconds);
            g.advanceTime(seconds, undefined, true);
        };
        for (const i of areas) {
            const field = farm.fields[i];
            for (const action of ['unlock', 'mill', 'packer'] as const) {
                if (action === 'unlock' ? field.open : field.line[action]) continue;
                const station = field.stations.find(s => s.action === action)!;
                stand(station);
                ok(farm.purchase(station), i + ' ' + action);
            }
            const before = field.line.boxes;
            const target = field.plants.length >= 100 ? 100 : 50;
            for (let visit = 0; farm.bags[i] < target; visit++) {
                ok(visit < 2 * target, 'Harvest stalled in field ' + i);
                const plant = field.plants.find(a => a.ground || a.readyAt <= farm.clock);
                if (!plant) { g.advanceTime(33); continue; }
                stand(plant);
                for (let j = 0; j < 6; j++) hold(.2);
            }
            const { intake, mill, packer } = layout.fields[i];
            stand(intake);
            hold(2);
            g.advanceTime(20);
            stand({ x: mill.x, y: mill.y + mill.h / 2 + 20 });
            hold(.2);
            stand({ x: packer.x, y: packer.y - packer.h / 2 - 20 });
            hold(1);
            g.advanceTime(8);
            ok(field.line.boxes > before);
        }
        this.play.persist();
        this.draw();
    }

    earnCash(minimum: number) {
        for (let trip = 0; trip < 1000 && this.play.game.cash < minimum; trip++) {
            this.gather(0, 1);
        }
        ok(this.state.cash >= minimum, 'Insufficient farm deliveries');
    }

    make(level: number, product = 0, rank = 1): number {
        if (level === rank) {
            const before = this.saved ? this.state.board : [];
            const source = before.length ? before.findIndex(c => c?.kind === 'source' && c.product === product) : 31;
            this.tap(this.tile(source));
            // A cold line takes longer than one steady-state pickup interval.
            if (!this.state.board.some((c, j) => c?.kind === 'goods' && !before[j])) {
                const f = this.play.game.factory;
                if (f.nextArrival(product as Product) === null) {
                    ok(f.shortage(product as Product));
                    this.draw(33);
                    this.gather(0, product+1);
                }
                ok(!this.labels.some(a => /正在补货|秒入库|秒到货|工坊缺/.test(a.text)));
                if (!f.info(product as Product).stock) {
                    const wait = f.nextArrival(product as Product);
                    ok(wait !== null);
                    this.draw(wait + .01);
                }
                this.tap(this.tile(source));
            }
            const i = this.state.board.findIndex((c, j) => c?.kind === 'goods' && !before[j]);
            ok(i >= 0, 'A new good should land on an empty tile');
            return i;
        }
        const a = this.make(level - 1, product, rank), b = this.make(level - 1, product, rank);
        this.drag(a, b);
        equal(this.state.board[b]?.level, level);
        return b;
    }

    tapTicket(face: number) {
        const target = this.faces[face];
        ok(target, 'Missing customer portrait ' + face);
        const done = this.play.game.done.slice();
        this.tap(target);
        equal(this.hasLabel('×'), false);
        deepStrictEqual(this.play.game.done, done);
    }

    tapDelivery(face: number) {
        const target = this.faces[face];
        const button = this.labels.find(l => l.text === '交付' && l.x > target.x && l.x - target.x < 120);
        ok(button, 'Missing delivery button for customer ' + face);
        this.tap(button);
    }

    deliver(face: number, title: string) {
        const before = this.state.done;
        this.tapTicket(face);
        equal(this.hasLabel(title), false);
        deepStrictEqual(this.state.done, before);
        this.tapDelivery(face);
        equal(this.state.done.at(-1)![0], customerCodes[face]);
        equal(this.state.done.length, before.length + 1);
        ok(!this.labels.some(l => /订单完成|订单送达|^继续$|^升至 |看看成果/.test(l.text)));
    }
}

test('the farm opens first and three tabs preserve the shared game but drop workshop panels', () => {
    const s = new Screen();
    const game = s.play.game;
    let entries = 0;
    s.play.startFarm(() => ++entries);
    equal(s.play.currentPage, 'farm');
    equal(entries, 1);
    s.play.selectPage('board');
    s.draw();
    ok(s.label('农 庄').x < s.label('工 坊').x && s.label('工 坊').x < s.label('合 成').x);
    s.tap(s.tile(31));
    s.tap('工 坊');
    s.label('7/64');
    s.tapMachine(0);
    s.label('黄油爆米花');
    s.tap('农 庄');
    equal(entries, 2);
    equal(s.play.currentPage, 'farm');
    equal(s.play.floor.panel, undefined);
    s.play.selectPage('factory');
    s.draw();
    equal(s.play.game, game);
    s.label('7/64');
    equal(s.play.floor.panel, undefined);
    s.tap('合 成');
    equal(s.stockAt(31), '7');
    equal(game.count(0, 1), 1);
});

test('a new shop starts with three customers and no automatic gestures', () => {
    const s = new Screen();
    deepStrictEqual(s.tickets, ['R', 'B', 'D']);
    equal(s.hasLabel('订单总览'), false);
    s.label('0 / ' + orders.length);
    equal(s.hands.length, 0);
    s.draw(9);
    equal(s.hands.length, 0);
    s.tap('合 成');
    equal(s.hasLabel('×'), false);
    equal(s.hasLabel('领取'), false);
    s.tap('工 坊');
    ok(!s.hasLabel('全景'));
    s.tapMachine(0);
    s.label('黄油爆米花');
    s.tap('合 成');
    s.drag(31, 23);
    const source = s.tile(23);
    s.tap(source);
    const item = s.state.board.findIndex(c => c?.kind === 'goods');
    s.drag(item, 15);
    equal(s.state.board[15]?.level, 2);
    s.tap(s.tile(15));
    s.tap('丢弃');
    s.tap('确认丢弃');
    equal(s.state.board[15], null);
    const resume = new Screen(s.saved);
    resume.draw(9);
    equal(resume.hands.length, 0);
    deepStrictEqual(resume.tickets, ['R', 'B', 'D']);
    equal(resume.state.board[23]?.kind, 'source');
});

test('a first hold keeps dispensing past four pickups and a stalled frame only fires once', () => {
    const s = new Screen();
    const { x, y } = s.tile(31);
    s.play.down(x, y);
    s.draw(2);
    equal(s.play.game.count(0, 1), 1);
    s.draw(.079);
    equal(s.play.game.count(0, 1), 1);
    s.draw(.001);
    for (let i = 0; i < 4; ++i) s.draw(.08);
    s.play.up(x, y);
    s.draw(.5);
    equal(s.state.coins, startingCoins);
    equal(s.state.board.filter(c => c?.kind === 'goods').length, 6);
    equal(s.hands.length, 0);
});

function useSeals(s: Screen, p: number, [a, b, c, d, e]: number[]) {
    const pair = s.make(2, p);
    s.drag(s.make(1, p), a);
    s.drag(a, b);
    s.drag(b, c);
    s.drag(s.make(2, p), pair);
    s.drag(pair, d);
    s.drag(c, d);
    s.drag(d, e);
}

test('the bear can be served first by building caramel before any delivery', () => {
    const s = new Screen();
    s.tapTicket(1);
    equal(s.hasLabel('交付'), false);
    s.earnCash(1000);
    const cash = s.state.cash;
    s.tap('工 坊');
    s.tapMachine(1);
    s.tap('修复');
    s.draw(2);
    ok(s.play.inWorkshop);
    equal(s.state.coins, 0);
    equal(s.state.cash, cash - 1000);
    s.tap('合 成');
    useSeals(s, 1, [9, 10, 3, 8, 7]);
    s.deliver(1, '散步回家');
    deepStrictEqual(s.state.done, ['B1']);
    equal(s.state.coins, 500);
    equal(s.state.board[7], null);
    equal(s.hands.length, 0);
});

test('a mid-order reload ignores the old pin and lets a merge unlock delivery', () => {
    let s = new Screen();
    useSeals(s, 0, [15, 22, 29, 36, 14]);
    s.deliver(0, '东街第一站');
    s.draw(900);
    const first = s.make(6);
    const before = JSON.stringify({ ...s.state, tracked: 'R2' });
    s = new Screen(before);
    s.tapTicket(0);
    equal(s.hasLabel('交付'), false);
    equal(s.hasLabel('升至 1 星'), false);
    equal(s.hasLabel('按此单备货'), false);
    equal(s.hasLabel('取消目标'), false);
    equal(s.hasLabel('继续备货'), false);
    equal(s.hasLabel('目标'), false);
    s.draw(300);
    const second = s.make(6);
    equal(s.hasLabel('交付'), false);
    ok(!('tracked' in s.state));
    const force = new Screen(JSON.stringify({ ...s.state, tracked: 'R2' }));
    force.drag(first, second);
    equal(force.hasLabel('这份要留给顾客吗？'), false);
    force.play.hide();
    force.play.show();
    force.draw();
    equal(force.state.board[second]?.level, 7);
    equal(force.state.coins, 500);
    force.tapTicket(0);
    force.label('交付');
    force.deliver(0, '晚班搭档');
    equal(force.state.coins, 1500);
});

function twoLines() {
    const s = new Screen();
    useSeals(s, 0, [15, 22, 29, 36, 14]);
    s.deliver(0, '东街第一站');
    s.earnCash(7000);
    s.draw(900);
    s.tap('工 坊');
    s.tapMachine(1);
    s.tap('修复');
    s.draw(2);
    s.tapMerger(0);
    s.tap('升阶');
    equal(s.play.game.factory.info(0).rank, 2);
    s.tap('合 成');
    s.gather(0,1,2);
    s.draw(900);
    useSeals(s, 1, [9, 10, 3, 8, 7]);
    s.deliver(1, '散步回家');
    s.tap('工 坊');
    s.tapMachine(0);
    s.tap('提速');
    s.tap('合 成');
    s.make(6, 0, 2);
    s.make(6, 1);
    s.deliver(3, '到了先歇脚');
    s.tap('工 坊');
    s.tapMachine(1);
    s.tap('提速');
    s.tap('合 成');
    // Restock butter so both dispensers can cover the shared order after B2.
    s.gather(1);
    s.draw(900);
    s.make(7, 1);
    s.deliver(1, '翻相册的午后');
    s.tap('工 坊');
    s.tapMachine('pack');
    s.tap('提速');
    s.draw(2);
    ok(s.play.inWorkshop);
    s.tap('合 成');
    equal(s.hasLabel('订单总览'), false);
    deepStrictEqual(s.state.done, ['R1', 'B1', 'F1', 'B2']);
    return new Screen(s.saved);
}

test('tapping a ticket does not open a page, save or select a customer', () => {
    const s = new Screen();
    s.tapTicket(2);
    equal(s.hasLabel('修车间午休'), false);
    equal(s.hasLabel('查看明细'), false);
    equal(s.hasLabel('按此单备货'), false);
    equal(s.hasLabel('交付订单'), false);
    equal(s.hasLabel('下次需要'), false);
    equal(s.saved, '');
    s.tap(settings);
    s.label('设置');
    equal(s.hasLabel('玩法说明'), false);
    s.tap('×');
    equal(s.hasLabel('目标'), false);
    s.play.hide();
    const next = new Screen(s.saved);
    ok(!('tracked' in next.state));
    equal(next.hasLabel('目标'), false);
    deepStrictEqual(next.tickets, ['R', 'B', 'D']);
    next.tapTicket(2);
    equal(next.hasLabel('修车间午休'), false);
});

test('all six tickets stay on the board and shared goods go to the chosen delivery button', () => {
    const s = twoLines();
    for (const product of [0, 1] as const) {
        const cell = s.state.board.findIndex(item => item?.kind === 'source' && item.product === product);
        equal(s.stockAt(cell), String(s.play.game.factory.info(product).stock));
    }
    deepStrictEqual(s.tickets, ['R', 'B', 'D']);
    equal(s.hasLabel('2,100'), false);
    s.tap('4 / ' + orders.length);
    ok(!s.hasLabel('街坊图鉴') && !s.hasLabel('×'));
    for (const face of [0, 1, 2, 3, 4, 5]) {
        if (face === 3) s.swipe(710, 188, 40, 188);
        s.tapTicket(face);
    }
    s.swipe(100, 188, 700, 188);
    s.tapTicket(2);
    deepStrictEqual(s.tickets, ['R', 'B', 'D']);

    s.draw(300);
    s.make(7, 0, 2);
    s.make(7, 1);
    s.draw(1);
    const before = s.state;
    equal(s.countLabels('交付'), 2);
    equal(s.hasLabel('2,100'), false);
    equal(s.hasLabel('选择交付对象  ›'), false);
    s.tapTicket(0);
    s.tapTicket(2);
    deepStrictEqual(s.tickets, ['R', 'B', 'D']);
    deepStrictEqual(s.state.done, before.done);
    s.tapDelivery(1);
    equal(s.state.coins - before.coins, 2000);
    deepStrictEqual(s.state.done, [...before.done, 'B3']);
    ok(s.play.game.current().some(o => o.id === 'B4'));
    equal(s.hasLabel('继续'), false);
    equal(s.hasLabel('选择交付对象  ›'), false);
    equal(s.hasLabel('交付'), false);
    s.tap('5 / ' + orders.length);
    ok(!s.hasLabel('街坊图鉴') && !s.hasLabel('×'));
});

test('full-price repair before the next order unlocks a third dispenser and new customers', () => {
    let s = twoLines();
    s.tap('工 坊');
    s.tapMachine(2);
    s.label('修复草莓球机');
    ok(!s.hasLabel('查看订单  ›'));
    const cost = s.play.game.quote(2, 'repair').cost;
    equal(cost, 12000);
    s.tap('合 成');
    s.earnCash(cost);
    const { cash, coins, done } = s.state;
    s.tap('工 坊');
    s.tapMachine(2);
    s.tap('修复');
    equal(s.state.cash, cash - cost);
    equal(s.state.coins, coins);
    deepStrictEqual(s.state.done, done);
    s.tap('合 成');
    deepStrictEqual(s.tickets.slice(-3), ['N', 'H', 'C']);

    s = new Screen(s.saved);
    equal(s.state.board.filter(c => c?.kind === 'source').length, 3);
    useSeals(s, 2, [19, 12, 11, 4, 13]);
    deepStrictEqual(s.tickets, ['D', 'R', 'B']);
    s.play.down(590, 206);
    s.play.move(550, 206);
    s.play.up(590, 206); // End on the original card after dragging.
    s.draw(.3);
    equal(s.hasLabel('×'), false);
    s.swipe(715, 208, 15, 208);
    s.swipe(715, 208, 15, 208);
    deepStrictEqual(s.tickets.slice(-3), ['N', 'H', 'C']);
    s.tapTicket(7);
    s.tapTicket(6);
    s.swipe(15, 208, 715, 208);
    s.swipe(15, 208, 715, 208);
    s.tapDelivery(2);
    equal(s.state.coins, coins + orders.find(o => o.id === 'D1')!.gold);
    deepStrictEqual(s.state.done, [...done, 'D1']);
    ok(s.play.game.current().some(o => o.id === 'D2'));
});

test('the board edge stays clear and the workshop still uses the moved dispenser stock', () => {
    const s = new Screen();
    s.drag(31, 16);
    s.tap(s.tile(16));
    for (const y of [450, 491, 524, 557]) {
        s.tap({ x: 724, y });
        ok(!s.hasLabel('发射器') && !s.hasLabel('×'));
        equal(s.stockAt(16), '7');
    }
    s.tap('工 坊');
    s.tapMerger(0);
    s.label('黄油合成机');
    equal(s.play.game.factory.info(0).rank, 1);
    equal(s.play.game.factory.info(0).stock, 7);
    s.tap('合 成');
    equal(s.state.board[16]?.kind, 'source');
    equal(s.state.cash, 0);
    deepStrictEqual(s.state.done, []);
});

test('the order counter is read-only and customer progress persists without customer book links or extra gold', () => {
    const s = new Screen();
    s.tap('0 / ' + orders.length);
    ok(!s.hasLabel('街坊图鉴') && !s.hasLabel('街坊订单') && !s.hasLabel('×'));
    useSeals(s, 0, [15, 22, 29, 36, 14]);
    s.deliver(0, '东街第一站');
    s.make(7);
    s.deliver(0, '晚班搭档');
    s.make(8);
    s.deliver(0, '河边慢慢吃');
    const next = new Screen(s.saved);
    next.tap('3 / ' + orders.length);
    equal(next.play.currentPage, 'board');
    ok(!next.hasLabel('街坊图鉴') && !next.hasLabel('×'));
    ok(next.play.game.current().some(o => o.id === 'R4'));
    equal(next.state.coins, 3500);
});

test('tap, hold, cancel and drag distinguish pickup from moving the machine', () => {
    const s = new Screen();
    const source = s.tile(31);
    s.tap(source);
    equal(s.play.game.count(0, 1), 1);
    s.play.down(source.x, source.y);
    s.draw(.249);
    equal(s.play.game.count(0, 1), 1);
    s.draw(.001);
    equal(s.play.game.count(0, 1), 2);
    s.draw(.079);
    equal(s.play.game.count(0, 1), 2);
    s.draw(.001);
    s.draw(.08);
    s.play.up(source.x, source.y);
    equal(s.play.game.count(0, 1), 4);
    deepStrictEqual(s.effects, ['pop', 'pop', 'pop', 'pop']);
    s.play.down(source.x, source.y);
    s.play.cancel();
    s.draw(1);
    equal(s.play.game.count(0, 1), 4);
    s.drag(31, 16);
    equal(s.state.board[16]?.kind, 'source');
    equal(s.play.game.count(0, 1), 4);
    s.tap(s.tile(16));
    equal(s.play.game.count(0, 1), 5);
    equal(s.state.coins, startingCoins);
});

test('pickup travels from the machine, lifts and settles without a movement hint', () => {
    const s = new Screen();
    const from = s.make(1), a = s.tile(from), b = s.tile(18);
    const flying = s.piece(1);
    s.draw(.35);
    const rest = s.piece(1);
    equal(rest.x, a.x);
    ok(Math.hypot(flying.x - rest.x, flying.y - rest.y) > 5);

    s.play.down(a.x, a.y);
    s.draw(.06);
    ok(s.piece(1).w < rest.w);
    const finger = b.x + 28;
    s.play.move(finger, b.y);
    s.draw(.1);
    ok(s.piece(1).w > rest.w);
    equal(s.hasOutline(b), false);
    equal(s.hasLabel('移动'), false);
    s.play.up(finger, b.y);
    s.draw(.04);
    equal(s.state.board[from], null);
    equal(s.state.board[18]?.level, 1);
    ok(s.piece(1).x > b.x && s.piece(1).x < finger);
    s.draw(.2);
    equal(s.piece(1).x, b.x);
    equal(s.hasOutline(b), false);
});

test('a drag can start in flight and the merge bounce supersedes both pickup animations', () => {
    const s = new Screen();
    const from = s.make(1), to = s.make(1);
    const a = s.tile(from), b = s.tile(to);
    s.play.down(a.x, a.y);
    s.play.move(b.x, b.y);
    s.draw(.14);
    equal(s.hasOutline(b), false);
    equal(s.hasLabel('合成'), false);
    equal(s.pieces(1).length, 2);
    s.play.up(b.x, b.y);
    s.draw(.12);
    equal(s.state.board[from], null);
    equal(s.state.board[to]?.level, 2);
    equal(s.state.coins, startingCoins);
    equal(s.pieces(1).length, 0);
    const peak = s.piece(2);
    s.draw(.35);
    ok(peak.w > s.piece(2).w);
    equal(s.piece(2).x, b.x);
    deepStrictEqual(s.effects, ['pop', 'pop', 'merge']);
});

test('swap animates the displaced piece and a mismatched lock sends the drag back', () => {
    const s = new Screen();
    const two = s.make(2), one = s.make(1);
    s.draw(.8);
    const a = s.tile(one), b = s.tile(two);
    s.drag(one, two);
    equal(s.state.board[one]?.level, 2);
    equal(s.state.board[two]?.level, 1);
    const displaced = s.piece(2);
    // The central facilities can make the first two available slots vertical.
    const dx = a.x - b.x, dy = a.y - b.y;
    const distance = (displaced.x - b.x) * dx + (displaced.y + 6 - b.y) * dy;
    ok(distance > 0 && distance < dx * dx + dy * dy);
    s.play.dirty = false;
    s.draw(.01);
    ok(s.play.dirty, 'The swap must keep repainting');
    s.draw(.25);
    const rest = s.piece(2);
    equal(rest.x, a.x);
    equal(rest.y, a.y - 6);
    equal(s.piece(1).x, b.x);
    equal(s.piece(1).y, b.y - 6);

    s.tap(a);
    s.label('丢弃');
    const before = s.saved;
    s.drag(one, 10); // The visible caramel seal cannot accept an original.
    equal(s.hasLabel('需要焦糖 2 级商品才能解封'), false);
    ok(s.piece(2).y < rest.y);
    s.draw(.25);
    deepStrictEqual(s.piece(2), rest);
    equal(s.saved, before);
});

test('long press keeps firing across frames, and cancelling a drag restores one copy', () => {
    for (const fps of [30, 60, 165]) {
        const s = new Screen();
        const source = s.tile(31);
        s.play.down(source.x, source.y);
        // Release between the fifth shot (570 ms) and the sixth (650 ms).
        for (let frame = 0; frame < Math.round(.6 * fps); frame++) s.draw(1 / fps);
        s.play.up(source.x, source.y);
        equal(s.state.coins, startingCoins);
        equal(s.effects.length, 5);
        const a = s.tile(24), b = s.tile(15);
        s.play.down(a.x, a.y);
        s.play.move(b.x, b.y);
        s.draw(.1);
        s.label('解封');
        const before = s.saved;
        s.play.cancel();
        s.draw(.3);
        equal(s.saved, before);
        equal(s.pieces(1).length, 5);
        equal(s.hasOutline(b), false);
        equal(s.effects.length, 5);
    }
});

test('empty stock requires workshop production and never replenishes for free', () => {
    const s = new Screen();
    for (let i = 0; i < 8; i++) s.tap(s.tile(31));
    equal(s.hasLabel('正在补货 · 供料中 · 下一件约 57 秒入库'), false);
    s.draw(5);
    equal(s.hasLabel('正在补货 · 加工中 · 下一件约 52 秒入库'), false);
    s.draw(52);
    s.tap(s.tile(31));
    equal(s.play.game.count(0, 1), 8);
    s.gather(0, 1);
    s.draw(57);
    s.tap(s.tile(31));
    equal(s.play.game.count(0, 1), 9);
});

test('the factory paints loose items until packing and shows the actual stock after arrival', () => {
    const s = new Screen();
    s.gather(0, 1);
    s.tap('工 坊');
    s.draw(15);
    const belt = () => s.snacks.filter(item => item.index === 0 && item.w < 42 && item.y < 1081);
    equal(belt().length, 1);
    s.label('8/64');
    s.draw(3);
    equal(belt().length, 1);
    const f = s.play['g'].factory;
    s.draw(f.nextArrival()! - .01);
    equal(f.state.packing?.rank, 1);
    s.label('8/64');
    s.draw(.02);
    s.label('9/64');
    s.label('+1');
});

test('order taps stay on the board and direct delivery credits coins without interrupting play', () => {
    const s = new Screen();
    s.tapTicket(0);
    equal(s.hasLabel('交付'), false);
    equal(s.hasLabel('目标'), false);
    const pair = s.make(2);
    s.drag(s.make(1), 15);
    s.tapTicket(0);
    equal(s.hasLabel('交付'), false);
    s.drag(15, 22);
    s.drag(22, 29);
    s.drag(s.make(2), pair);
    s.drag(pair, 36);
    s.drag(29, 36);
    s.drag(36, 14);
    s.draw(12);
    s.tapTicket(0);
    const stock = s.play.game.factory.totalStock;
    s.tapDelivery(0);
    equal(s.play.game.factory.totalStock, stock);
    equal(s.state.coins, startingCoins + 500);
    s.draw(1);
    ok(!s.hasLabel('订单完成') && !s.hasLabel('继续'));
    s.play.hide();
    s.play.show();
    s.draw();
    ok(!s.hasLabel('订单完成') && !s.hasLabel('继续'));
    deepStrictEqual(s.state.done, ['R1']);
    s.draw(450);
    s.earnCash(1000);
    s.tap('工 坊');
    s.tapMachine(1);
    s.tap('修复');
    s.tap('合 成');
    useSeals(s, 1, [9, 10, 3, 8, 7]);
    s.deliver(1, '散步回家');
    equal(s.state.coins, 1000);
    s.gather(0,1,2);
    s.draw(1500);
    s.make(7);
    s.tapTicket(0);
    equal(s.hasLabel('可先做「到了先歇脚」  ›'), false);
    s.swipe(500, 176, 290, 176);
    deepStrictEqual(s.tickets, ['B', 'D', 'F']);
    s.tapTicket(3);
    equal(s.hasLabel('先做这单'), false);
    s.swipe(220, 176, 550, 176);
    equal(s.hasLabel('目标'), false);
    s.tapTicket(0);
    deepStrictEqual(s.state.done, ['R1', 'B1']);
});

test('touch-only opening, manual deliveries, upgrades, caramel and returning from a save', () => {
    const s = new Screen();
    s.tap(s.tile(31));
    s.tap(s.tile(31));
    equal(s.play.game.count(0, 1), 2);
    const [first, second] = s.state.board.flatMap((c, i) => c?.kind === 'goods' ? [i] : []);
    s.drag(first, second);
    equal(s.state.board[second]?.level, 2);
    s.drag(s.make(1), 15);
    equal(s.state.board[15]?.kind, 'goods');
    s.drag(15, 22);
    s.drag(22, 29);
    s.drag(s.make(2), second);
    s.drag(second, 36);
    s.drag(29, 36);
    s.drag(36, 14);
    equal(s.state.coins, startingCoins);
    equal(s.effects.filter(e => e === 'unlock').length, 5);
    deepStrictEqual(s.state.done, []);
    s.deliver(0, '东街第一站');
    equal(s.state.coins, startingCoins + 500);
    s.tap('工 坊');
    s.tapMachine('pack');
    s.tap('提速');
    s.label('还差 3,000 钞票');
    equal(s.state.coins, startingCoins + 500);
    s.tap('×');
    s.tap('合 成');
    s.draw(300);
    s.make(7);
    s.deliver(0, '晚班搭档');
    equal(s.state.coins, 1500);
    s.earnCash(3000);
    s.tap('工 坊');
    s.tapMachine(0);
    s.tap('提速');
    equal(s.state.coins, 1500);
    s.tapMachine(0);
    s.label('10 → 15 件/分');
    s.tap('合 成');

    s.draw(300);
    s.make(8);
    s.deliver(0, '河边慢慢吃');
    s.tap('工 坊');
    s.tapMerger(0);
    s.tap('升阶');
    equal(s.state.board.find(c=>c?.kind==='source')?.level,2);
    s.tapMachine(1);
    s.tap('修复');
    s.tap('合 成');
    ok(s.state.board.some(c => c?.kind === 'source' && c.product === 1));
    useSeals(s, 1, [9, 10, 3, 8, 7]);
    s.deliver(1, '散步回家');
    equal(s.state.coins, 4000);
    const cash = s.state.cash;
    ok(cash >= 0);
    equal(s.effects.filter(e => e === 'buy').length, 3);

    const restored = new Screen(s.saved);
    restored.label('4 / ' + orders.length);
    restored.tap('工 坊');
    ok(!restored.hasLabel('2级'));
    restored.tapMerger(0);
    restored.label('2 → 3 级');
    restored.tap('×');
    restored.tapMachine(0);
    restored.label('10 → 15 件/分');
    restored.tap('合 成');
    restored.draw(60);
    restored.tap(restored.tile(31));
    equal(restored.state.coins, 4000);
    equal(restored.state.cash, cash);
    deepStrictEqual(restored.state.done, ['R1', 'R2', 'R3', 'B1']);
});

test('backgrounding cancels pending input, resumes audio and restores elapsed production once', t => {
    let now = Date.now();
    t.mock.method(Date, 'now', () => now);
    const s = new Screen();
    s.gather(0, 1);
    const { x, y } = s.tile(31);
    s.play.down(x, y);
    s.play.hide();
    equal(s.playing, false);
    const save = s.saved;
    now += 117_000;
    s.draw(1000);
    equal(s.saved, save);
    s.play.show();
    s.play.show();
    s.play.up(x, y);
    s.draw();
    equal(s.playing, true);
    equal(s.hasLabel('欢迎回来，工坊已补货 6 件'), false);
    equal(s.effects.length, 0);
    s.tap('工 坊');
    s.label('14/64');
});

const settings = { x: 681, y: 48 };

test('restart requires a separate confirmation; close and cancel preserve the current game', () => {
    const s = new Screen();
    s.make(2);
    const before = s.saved;
    s.tap(settings);
    for (const dismiss of ['取消', '×']) {
        const entry = s.label('删档重开');
        s.tap(entry);
        // Even a double tap on the right side of the entry must not confirm.
        s.tap({ x: s.label('确认重开').x, y: entry.y });
        s.label('确认删档重开？');
        equal(s.saved, before);
        s.tap(dismiss);
        s.label('设置');
        equal(s.saved, before);
    }
    s.tap('×');
    s.tap(s.tile(31));
    equal(s.play.game.count(0, 1), 1);
    equal(s.play.game.count(0, 2), 1);
    equal(s.state.coins, startingCoins);
});

test('confirmed restart replaces progress, keeps audio choices and survives resume and reload', t => {
    t.mock.method(Date, 'now', () => 1_800_000_000_000);
    const fresh = new Screen();
    fresh.play.hide();
    const s = new Screen();
    s.earnCash(1000);
    s.draw(900);
    s.make(6);
    s.deliver(0, '东街第一站');
    equal(s.state.coins, 500);
    s.tap('工 坊');
    s.tapMachine(1);
    s.tap('修复');
    s.tap('合 成');
    ok(s.state.board.some(c => c?.kind === 'source' && c.product === 1));
    s.tap('工 坊');
    s.tap(settings);
    s.tap('开启');
    s.tap('开启');
    s.tap('删档重开');
    s.tap('确认重开');
    deepStrictEqual(s.state, { ...fresh.state, music: false, sound: false });
    equal(s.playing, false);
    s.label('0 / ' + orders.length);
    s.tile(31);
    s.play.hide();
    s.play.show();
    s.draw();
    const restored = new Screen(s.saved);
    equal(restored.playing, false);
    deepStrictEqual(restored.tickets, ['R', 'B', 'D']);
    restored.tapTicket(0);
    restored.tap(restored.tile(31));
    equal(restored.play.game.count(0, 1), 1);
    equal(restored.state.coins, startingCoins);
    deepStrictEqual(restored.state.done, []);
    deepStrictEqual(restored.effects, []);
});

test('a failed restart write keeps the original progress in storage and memory', t => {
    const s = new Screen();
    s.make(2);
    const before = s.saved;
    s.tap(settings);
    s.tap('删档重开');
    const write = t.mock.method(s, 'save', () => { throw new Error('storage full'); });
    s.tap('确认重开');
    s.label('无法保存新进度，原进度已保留');
    equal(s.saved, before);
    write.mock.restore();
    s.play.hide();
    equal(s.state.coins, startingCoins);
    deepStrictEqual(s.state.board, JSON.parse(before).board);
    s.play.show();
    s.draw();
    s.tap('确认重开');
    equal(s.state.coins, startingCoins);
    equal(s.hasLabel('已重新开局'), false);
});
