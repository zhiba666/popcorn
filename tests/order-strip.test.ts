import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { center, customerCodes } from '../cocos/assets/scripts/Config';
import { Game, type Order } from '../cocos/assets/scripts/Game';
import { boardGoodsSize, fx, goodsArt, goodsScale, numberText, type OrderFood, type Paint, type Sheet, type ShopPart, type Surface } from '../cocos/assets/scripts/Paint';
import { BoardFeedback } from '../cocos/assets/scripts/board/BoardFeedback';
import { cx, cy } from '../cocos/assets/scripts/board/BoardMotion';
import { headerY } from '../cocos/assets/scripts/Viewport';
import { OrderStrip, paperY, stripBottom } from '../cocos/assets/scripts/orders/OrderStrip';
import { dayOrders } from '../cocos/assets/scripts/orders/OrderProgress';
import { planOrder, type OrderPlan } from '../cocos/assets/scripts/orders/OrderPlan';
import { drawOrderTickets, orderRailY, ticketPlans } from '../cocos/assets/scripts/orders/OrderTickets';

class Scene implements Paint {
    images: { sheet: Sheet; frame: number; x: number; y: number; w: number; h: number }[] = [];
    dishes: { product: number; level: number; x: number; y: number; w: number }[] = [];
    labels: { text: string; x: number; y: number }[] = [];
    box: Paint['box'] = () => {};
    text(text: string, x: number, y: number) { this.labels.push({ text, x, y }); }
    art(sheet: Sheet, frame: number, x: number, y: number, w: number, h = w) {
        this.images.push({ sheet, frame, x, y, w, h });
    }
    clip(_x: number, _y: number, _w: number, _h: number, draw: (p: Paint) => void) { draw(this); }
    // Both product sheets pass through this callback.
    food: OrderFood = (product, level, x, y, w, opacity, paint) => {
        this.dishes.push({ product, level, x, y, w });
        goodsArt(paint, product, level, x, y, w, opacity);
    };
    get faces() { return this.images.filter(a => a.sheet === 'customers' && a.y < 270); }
    get deliveries() { return this.labels.filter(l => l.text === '交付'); }
    get checks() { return this.labels.filter(l => l.text === '✓'); }
}

function draw(plans: OrderPlan[], strip = new OrderStrip(), room = 0, inset = 0) {
    const scene = new Scene();
    const hits = strip.draw(scene, plans, 0, new BoardFeedback(), scene.food, room, inset);
    return { scene, hits };
}

function controls(game: Game, plans = ticketPlans(game)) {
    const scene = new Scene(), opened: number[] = [];
    const taps: (() => void)[] = [];
    drawOrderTickets(scene, (_x, _y, _w, _h, run) => taps.push(run), {
        plans, strip: new OrderStrip(), feedback: new BoardFeedback(), food: scene.food,
        time: 0, boardInset: 0, menuRow: false,
        details: product => opened.push(product),
        deliver: order => { game.deliver(order); },
    });
    return { scene, opened, taps };
}

test('the first order keeps its centred product link alongside delivery after merging', () => {
    const game = new Game(), first = controls(game);
    deepStrictEqual(first.scene.faces.map(f => f.frame), [0]);
    equal(first.scene.faces[0].x, 375);
    deepStrictEqual(first.scene.labels.map(l => l.text), ['100']);
    deepStrictEqual(first.scene.dishes.map(d => [d.product, d.level, d.x]), [[0, 3, 375]]);
    equal(first.scene.images.filter(a => a.sheet === 'icons' && a.frame === 0).length, 1);
    equal(first.taps.length, 1);
    first.taps[0]();
    deepStrictEqual(first.opened, [0]);
    equal(game.coins, 0);
    game.farm.fields[0].open = true;
    ok(game.build(0) && game.build(2));
    game.supply.deliverSupplies([4, 0, 0, 0, 0, 0, 0, 0]);
    equal(game.supply.state.units[0].job?.progress, 0);
    game.advanceTime(30);
    equal(game.supplies[8], 4);
    ok(game.supply.fill(2, 4));
    game.advanceTime(60);
    const [a, b, c, d] = Array.from({length: 4}, () => game.fire(center));
    equal(game.drag(a, b), 'merge');
    equal(game.drag(c, d), 'merge');
    equal(game.drag(b, d), 'merge');
    const ready = controls(game);
    equal(ready.taps.length, 2);
    equal(ready.scene.deliveries.length, 1);
    ready.taps[1]();
    deepStrictEqual(ready.opened, [0]);
    equal(game.coins, 0);
    ready.taps[0]();
    ready.taps[0]();
    deepStrictEqual(game.done, ['R1']);
    equal(game.coins, 100);
    ok(game.settling);
    equal(controls(game).taps.length, 0);
    const resumed = new Game(game.save());
    ok(!resumed.loadFailed && resumed.settling && resumed.confirmDay());
    ok(!resumed.confirmDay());
    equal(resumed.day, 2);
    equal(resumed.coins, 120);
    equal(controls(resumed).scene.faces.length, 3);
});

test('generated cards show the requested artwork and payout without numeric level badges', () => {
    const game = Game.preset('late'), shown = new Set<number>();
    for (let day = 1; day <= 90; ++day) for (const order of dayOrders(day)) {
        const plan = planOrder(game, order);
        for (const room of [0, 99]) {
            const { scene, hits } = draw([plan], undefined, room);
            equal(scene.faces[0].frame, customerCodes.indexOf(order.id[0]));
            deepStrictEqual(scene.labels.map(l => l.text), [numberText(order.gold)]);
            deepStrictEqual(scene.dishes.map(d => [d.product, d.level]), order.needs.map(n => [n.product, n.level]));
            deepStrictEqual(hits.map(h => h.product), order.needs.map(n => n.product));
            for (const [i, a] of scene.dishes.entries()) {
                shown.add(a.product);
                ok(Math.abs(a.x - 375) + a.w / 2 < 98 && a.y + a.w / 2 < paperY(room) + 69);
                const hit = hits[i];
                ok(hit.x <= a.x && hit.x + hit.w >= a.x && hit.y <= a.y && hit.y + hit.h >= a.y);
                for (const b of scene.dishes.slice(0, i))
                    ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - .01);
            }
        }
    }
    equal(shown.size, 12);
});

test('one, two and three dishes share a wide tray and equal square sizes with centred artwork', () => {
    const game = new Game();
    for (const room of [0, 32, 99]) {
        const widths = new Set<number>();
        const trays = new Set<string>();
        for (const count of [1, 2, 3]) {
            const needs = Array.from({ length: count }, (_, product) => ({product, level: 1, count: 1}));
            const plan = planOrder(game, { id: 'R1', stage: 1, gold: 44160, needs });
            const scene = new Scene();
            scene.box = (x, y, w, h, _, color) => {
                if (color !== '#fff8df') return;
                trays.add(JSON.stringify([x, y, w, h]));
                equal(x + w / 2, 375);
                equal(y, paperY(room));
                deepStrictEqual([w, h], [196, 69]);
            };
            new OrderStrip().draw(scene, [plan], 0, new BoardFeedback(), scene.food, room);
            for (const { w } of scene.dishes) widths.add(w);
            equal((scene.dishes[0].x + scene.dishes.at(-1)!.x) / 2, 375);
            const face = scene.faces[0], payout = scene.images.find(a => a.sheet === 'stockPlate')!;
            equal(face.x, 375);
            ok(face.y < paperY(room));
            equal(payout.x + payout.w / 2, 375 + 98);
            equal(payout.y + payout.h / 2, paperY(room));
            const coin = scene.images.find(a => a.sheet === 'icons' && a.frame === 0)!;
            ok(coin.x - coin.w / 2 > face.x && coin.x < payout.x);
            equal(coin.y + coin.h / 2, paperY(room));
        }
        equal(trays.size, 1);
        deepStrictEqual([...widths], [56]);
    }
});

test('three dishes keep separate touch columns, check marks and delivery targets on short and tall screens', () => {
    const order: Order = { id: 'R1', stage: 1, gold: 500,
        needs: [6, 1, 11].map((product, i) => ({ product, level: 10 + i, count: 1 })) };
    const stride = 62;
    for (const room of [0, 32, 99]) {
        const plan = planOrder(new Game(), order), strip = new OrderStrip();
        const { hits, scene: empty } = draw([plan], strip, room);
        equal(hits.length, 3);
        const hitTop = paperY(room);
        for (const [i, hit] of hits.entries()) {
            equal(hit.product, order.needs[i].product);
            ok(Math.abs(hit.x - (375 + (i - 1.5) * stride)) < .01);
            deepStrictEqual([hit.y, hit.w, hit.h], [hitTop, stride, 69]);
        }

        plan.state = '已齐货';
        plan.rows.forEach(r => { r.have = 1; });
        const scene = new Scene(), feedback = new BoardFeedback();
        feedback.react = () => 1; // Check marks and food have their largest footprint.
        const boxes: { x: number; y: number; w: number; h: number }[] = [];
        scene.box = (x, y, w, h, _, color) => {
            ok(color !== '#ffe6ad');
            if (color === '#fffced') boxes.push({ x, y, w, h });
        };
        const ready = strip.draw(scene, [plan], 0, feedback, scene.food, room);
        equal(ready.length, 4);
        equal(ready[0].product, undefined);
        ok(ready[0].y + ready[0].h < hitTop);
        ok(ready[0].w >= 90 && ready[0].h >= 50 && ready[0].y >= 86 - room);
        deepStrictEqual(ready.slice(1), hits);
        const payout = scene.images.find(a => a.sheet === 'stockPlate')!;
        const face = scene.faces[0];
        equal(face.x, 375);
        ok(ready[0].x + ready[0].w < face.x);
        ok(payout.x - payout.w / 2 > face.x);
        equal(payout.x + payout.w / 2, 375 + 98);
        equal(payout.y + payout.h / 2, hitTop);
        deepStrictEqual(payout, empty.images.find(a => a.sheet === 'stockPlate'));
        equal(boxes.length, 3);
        for (const [i, dish] of scene.dishes.entries()) {
            const check = boxes[i];
            deepStrictEqual([dish.x, dish.y], [empty.dishes[i].x, empty.dishes[i].y]);
            ok(dish.y - dish.w / 2 >= paperY(room) + 4);
            ok(check.x >= hits[i].x && check.x + check.w < dish.x);
            ok(check.y + check.h <= hitTop + 69 && check.y >= dish.y + 10);
        }
        strip.delivered(order, order.needs.map(({level}, i) => [{ cell: i, level }]));
        strip.tick(.42);
        const effects = overlay(strip);
        for (const dish of scene.dishes) ok(effects.some(a =>
            a.sheet === 'effects' && a.frame === fx.glow && a.x === dish.x && a.y === dish.y));
    }
});

test('a mixed order links both collected and missing products without paying for a product tap', () => {
    const game = Game.preset('complete');
    const order = game.current().find(o => o.needs.some(n => n.product >= 6) && o.needs.some(n => n.product < 6))!;
    ok(order);
    const present = order.needs.find(n => n.product < 6)!;
    game.board[game.board.indexOf(null)] = { kind: 'goods', product: present.product, level: present.level };
    const partial = controls(game, [planOrder(game, order)]);
    equal(partial.scene.deliveries.length, 0);
    equal(partial.scene.checks.length, 1);
    const dish = partial.scene.dishes.find(d => d.product === present.product)!;
    const check = partial.scene.checks[0];
    ok(check.x < dish.x && check.x > dish.x - dish.w / 2 && check.y < dish.y + dish.w / 2);
    for (const tap of partial.taps) tap();
    deepStrictEqual(partial.opened, order.needs.map(n => n.product));
    equal(game.done.length, 0);
    ok(game.prepareTicket(order));
    const ready = controls(game, [planOrder(game, order)]);
    equal(ready.taps.length, 1 + order.needs.length);
    equal(ready.scene.checks.length, order.needs.length);
    const before = game.coins;
    for (const tap of ready.taps.slice(1)) tap();
    deepStrictEqual(ready.opened, order.needs.map(n => n.product));
    equal(game.coins, before);
    ready.taps[0]();
    equal(game.coins, before + order.gold);
    deepStrictEqual(game.done, [order.id]);
});

test('a check means the individual need is satisfied, without enabling an unavailable delivery', () => {
    const [plan] = ticketPlans(new Game());
    const row = plan.rows[0];
    row.count = 2;
    row.have = 1;
    equal(draw([plan]).scene.checks.length, 0);
    row.have = 2;
    const { scene, hits } = draw([plan]);
    equal(scene.checks.length, 1);
    equal(scene.deliveries.length, 0);
    deepStrictEqual(hits.map(h => h.product), [row.product]);
});

test('portraits stay clear of the header and the receipt and rail share an edge at every height', () => {
    class ShopScene extends Scene {
        rail = 0;
        paper = 0;
        surface(kind: Surface, _x: number, y: number) { if (kind === 'rail') this.rail = y; }
        shop(kind: ShopPart, _x: number, y: number) { if (kind === 'ticket') this.paper = y; }
    }
    const game = new Game(), plans = ticketPlans(game);
    for (const boardInset of [0, 82, 250, 368]) for (const menuRow of [false, true]) {
        const scene = new ShopScene();
        drawOrderTickets(scene, () => {}, {
            plans, strip: new OrderStrip(), feedback: new BoardFeedback(), food: scene.food,
            time: 0, boardInset, menuRow, details() {}, deliver() {},
        });
        const face = scene.faces[0], ears = face.y - face.w / 2;
        ok(face.w >= 72 && ears + boardInset >= 78);
        ok(scene.paper - ears >= face.w * .7 && scene.paper < ears + face.w);
        equal(scene.rail, orderRailY(boardInset, menuRow));
        equal(scene.rail, scene.paper + 5);
    }
});

test('dragging clips partial cards and only fully visible products are tappable at either end', () => {
    const game = Game.preset('late'), plans = ticketPlans(game), strip = new OrderStrip();
    equal(plans.length, 8);
    const start = draw(plans, strip);
    equal(start.scene.faces.length, 4);
    const pitch = 732 / 3.5;
    start.scene.faces.forEach((f, i) => ok(Math.abs(f.x - 9 - (i + .5) * pitch) < .01));
    const links = (scene: Scene) => scene.dishes
        .filter(d => d.x - d.w / 2 >= 9 && d.x + d.w / 2 <= 741)
        .map(d => d.product);
    deepStrictEqual(start.hits.map(h => h.product), links(start.scene));
    equal(strip.start(85), undefined);
    equal(stripBottom(0), 219);
    equal(strip.start(219), undefined);
    equal(strip.start(161), 0);
    strip.drag(3000);
    strip.snap();
    strip.tick(.2);
    const end = draw(plans, strip);
    deepStrictEqual(end.hits.map(h => h.product), links(end.scene));
    equal(end.scene.faces.length, 4);
    end.scene.faces.forEach((f, i) => ok(Math.abs(f.x - 9 - i * pitch) < .01));
    for (const { order } of plans.slice(-3)) ok(end.hits.some(h => h.order === order));
    equal(end.scene.faces.at(-1)?.frame, customerCodes.indexOf(plans.at(-1)!.order.id[0]));
    strip.reveal(0, plans.length);
    strip.tick(.2);
    deepStrictEqual(draw(plans, strip).hits, start.hits);
});

test('morning greetings stagger the art without shifting order targets, including after an immediate drag', () => {
    const g = Game.preset('complete');
    for (const order of g.current()) if (!g.ready(order)) ok(g.prepareTicket(order));
    const plans = ticketPlans(g);
    for (const room of [0, 57, 99]) {
        const strip = new OrderStrip();
        const rest = draw(plans, strip, room);
        strip.welcome();
        const first = draw(plans, strip, room);
        deepStrictEqual(first.hits, rest.hits);
        ok(first.scene.faces[0].y > rest.scene.faces[0].y);
        ok(first.scene.dishes[0].w < rest.scene.dishes[0].w);
        ok(strip.tick(.11));
        const moving = draw(plans, strip, room);
        deepStrictEqual(moving.hits, rest.hits);
        ok(moving.scene.dishes[0].y < rest.scene.dishes[0].y);
        equal(moving.scene.faces[2].y, first.scene.faces[2].y);
        strip.drag(46);
        const partial = draw(plans, strip, room);
        ok(!partial.hits.some(h => h.product === undefined && h.order === plans[0].order));
        strip.tick(.6);
        const settled = draw(plans, strip, room);
        deepStrictEqual(settled.hits, partial.hits);
        equal(settled.scene.dishes[0].w, rest.scene.dishes[0].w);
        equal(strip.tick(.1), false);
    }
});

test('ready tickets come first and delivery buttons on clipped cards stay inactive', () => {
    const game = Game.preset('late'), strip = new OrderStrip();
    const active = game.current().slice(0, 4);
    ok(game.prepareTicket(active[1]));
    equal(ticketPlans(game)[0].order.id, active[1].id);
    for (const order of active) if (!game.ready(order)) ok(game.prepareTicket(order));
    const plans = active.map(order => planOrder(game, order));
    const visibleButtons = () => draw(plans, strip).hits.filter(h => h.product === undefined).map(h => h.order.id);
    const ids = active.map(o => o.id);
    deepStrictEqual(visibleButtons(), ids.slice(0, 3));
    strip.drag(50);
    deepStrictEqual(visibleButtons(), ids.slice(1, 3));
    strip.reveal(3, plans.length);
    strip.tick(.2);
    deepStrictEqual(visibleButtons(), ids.slice(1));
});

test('short rows stay centred and the half-card stop exposes every last order and product', () => {
    const game = Game.preset('complete'), pitch = 732 / 3.5;
    for (const count of [1, 2, 3]) {
        const needs = Array.from({ length: count }, (_, product) => ({ product, level: 1, count: 1 }));
        const plans = game.current().map(order => planOrder(game, { ...order, needs }));
        for (const plan of plans) plan.state = '已齐货';
        for (let n = 1; n <= plans.length; ++n) {
            const row = plans.slice(0, n), strip = new OrderStrip();
            const first = draw(row, strip);
            if (n <= 3) {
                const faces = first.scene.faces;
                ok(Math.abs(faces[0].x + faces[n - 1].x - 750) < .01);
                equal(first.hits.length, n * (count + 1));
                continue;
            }
            // With a half ticket exposed, only a complete outer dish may respond.
            const partial = first.hits.filter(h => h.order === row[3].order);
            deepStrictEqual(partial.map(h => h.product), count === 1 ? [] : [0]);
            const max = (n - 3.5) * pitch;
            strip.drag(max - pitch * .2);
            strip.snap();
            strip.tick(.2);
            ok(Math.abs(strip.start(171)! - max) < .01);
            const last = draw(row, strip);
            deepStrictEqual(last.hits.filter(h => h.order === row[n - 4].order).map(h => h.product),
                count === 1 ? [] : [count - 1]);
            for (let i = 0; i < n; i++) {
                strip.reveal(i, n);
                strip.tick(.2);
                const visible = draw(row, strip).hits.filter(h => h.order === row[i].order);
                deepStrictEqual(visible.map(h => h.product), [undefined, ...needs.map(d => d.product)]);
                ok(visible.every(h => h.x >= 9 - .01 && h.x + h.w <= 741 + .01));
            }
        }
    }
});

function firstDay() {
    const g = new Game();
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    return g;
}

function pay(game: Game, strip: OrderStrip, order: Order) {
    const goods = game.allocations(order.needs).map(row => row.map(cell => ({ cell, level: game.board[cell]!.level })));
    ok(game.deliver(order));
    strip.delivered(order, goods);
}

function overlay(strip: OrderStrip, inset = 0, balanceX?: number) {
    const scene = new Scene();
    strip.drawDelivery(scene, inset, balanceX);
    return scene.images;
}

// A flying coin can pass behind the live portraits before surfacing at the balance.
function flightCoins(strip: OrderStrip, scene: Scene, inset = 0) {
    const flying = (images: Scene['images']) => images.filter(a => a.sheet === 'icons' && a.frame === 0 &&
        images.some(b => b.sheet === 'effects' && b.frame === fx.glow && b.x === a.x && b.y === a.y));
    return [...flying(scene.images).map(a => ({...a, y: a.y + inset})), ...flying(overlay(strip, inset))]
        .sort((a, b) => a.x - b.x);
}

test('last sale flies only the exact grade from its cell, salutes the guest and lands at the unshifted balance', () => {
    for (const inset of [0, 368]) {
        const game = firstDay(), strip = new OrderStrip(), [first] = game.current();
        ok(game.prepareTicket(first) && game.deliver(first) && game.confirmDay());
        game.farm.fields[1].open = true;
        game.genes = 11110;
        for (let i = 0; i < 4; i++) ok(game.modify(0));
        for (const ticket of game.current()) if (ticket.id !== 'N2')
            ok(game.prepareTicket(ticket) && game.deliver(ticket));
        const [order] = game.current(), balance = game.coins;
        const room = inset ? 99 : 0, cell = 45;
        game.board[37] = { kind: 'goods', product: 0, level: 7 };
        const missing = controls(game);
        equal(missing.scene.checks.length, 0);
        equal(missing.scene.deliveries.length, 0);
        missing.taps[0]();
        deepStrictEqual(missing.opened, [0]);
        game.board[cell] = { kind: 'goods', product: 0, level: 4 };
        const ticket = draw(ticketPlans(game), strip, room).scene;
        equal(ticket.deliveries.length, 1);
        pay(game, strip, order);
        ok(game.settling && !game.board[cell]);
        equal(game.board[37]?.level, 7);
        equal(game.coins, balance + order.gold);
        function snack() {
            const { scene, hits } = draw([], strip, room);
            equal(hits.length, 0);
            ok(!scene.images.some(a => a.sheet === 'harvest'));
            return overlay(strip, inset).find(a => a.sheet === 'harvest')!;
        }
        const from = snack();
        deepStrictEqual([from.frame, from.x, from.y, from.w], [3, cx(cell), inset + cy(cell), boardGoodsSize(4) * goodsScale(0, 4)]);
        ok(strip.tick(.31));
        const near = overlay(strip, inset).find(a => a.sheet === 'harvest')!;
        ok(near.w < from.w && Math.abs(near.x - ticket.dishes[0].x) < 10);
        ok(Math.abs(near.y - inset - ticket.dishes[0].y) < 10);
        strip.tick(.08);
        equal(snack(), undefined);
        const burst = overlay(strip, inset), guest = burst.find(a => a.sheet === 'customers')!;
        equal(guest.frame, ticket.faces[0].frame);
        equal(guest.x, ticket.faces[0].x);
        ok(guest.y >= inset + ticket.faces[0].y - 15 && guest.y <= inset + ticket.faces[0].y + 5);
        ok(burst.some(a => a.sheet === 'effects' && a.frame === fx.star));
        ok(burst.some(a => a.sheet === 'icons' && a.frame === 0 && a.y > headerY));
        strip.tick(.46);
        const arriving = overlay(strip, inset);
        ok(arriving.some(a => a.sheet === 'icons' && a.frame === 0 && a.x < 52 && Math.abs(a.y - headerY) < 4));
        ok(arriving.some(a => a.sheet === 'effects' && a.frame === fx.glow && a.y === headerY));
        ok(strip.tick(1));
        equal(strip.tick(.01), false);
        deepStrictEqual(overlay(strip, inset), []);
        equal(game.coins, balance + order.gold);
    }
});

test('a resize during settlement reanchors the guest, flying goods and arrival flash to the new receipt', () => {
    for (const inset of [0, 368]) {
        const game = firstDay(), strip = new OrderStrip(), [order] = game.current();
        ok(game.prepareTicket(order));
        const plans = ticketPlans(game), room = inset ? 99 : 0;
        const target = draw(plans, new OrderStrip(), room).scene;
        draw(plans, strip, 99 - room);
        pay(game, strip, order);
        strip.tick(.2);
        draw([], strip, room);
        const guest = overlay(strip, inset).find(a => a.sheet === 'customers')!;
        const face = target.faces[0], dish = target.dishes[0];
        deepStrictEqual([guest.x, guest.y, guest.w], [face.x, face.y + inset, face.w]);
        strip.tick(.11);
        const snack = overlay(strip, inset).find(a => a.sheet === 'harvest')!;
        ok(Math.abs(snack.y - inset - dish.y) < 10);
        strip.tick(.09);
        ok(overlay(strip, inset).some(a =>
            a.sheet === 'effects' && a.frame === fx.glow && a.x === dish.x && a.y === dish.y + inset));
    }
});

function secondDay() {
    const g = firstDay(), [first] = g.current();
    ok(g.prepareTicket(first) && g.deliver(first) && g.confirmDay());
    // Leave the last two tickets ready for consecutive payments.
    const extra = g.current()[2];
    ok(g.prepareTicket(extra) && g.deliver(extra));
    for (const order of g.current()) ok(g.prepareTicket(order));
    return g;
}

test('opening settlement keeps airborne coins on their original path and retires the previous guest', () => {
    for (const inset of [0, 368]) {
        const game = secondDay(), strip = new OrderStrip(), [first, last] = game.current();
        const room = inset ? 99 : 0;
        draw(ticketPlans(game), strip, room);
        pay(game, strip, first);
        draw(ticketPlans(game), strip, room);
        strip.tick(.42);
        const airborne = flightCoins(strip, draw(ticketPlans(game), strip, room, inset).scene, inset);
        equal(airborne.length, 2);
        pay(game, strip, last);
        deepStrictEqual(flightCoins(strip, draw([], strip, room, inset).scene, inset), airborne);
        const guests = overlay(strip, inset).filter(a => a.sheet === 'customers');
        deepStrictEqual(guests.map(a => a.frame), [customerCodes.indexOf(last.id[0])]);
    }
});

test('coins behind the tickets and the foreground flash both follow the HUD coin centre', () => {
    const game = secondDay(), strip = new OrderStrip();
    draw(ticketPlans(game), strip);
    pay(game, strip, game.current()[0]);
    strip.tick(.58);
    const behind = (balanceX: number) => {
        const scene = new Scene();
        drawOrderTickets(scene, () => {}, {
            plans: ticketPlans(game), strip, feedback: new BoardFeedback(), food: scene.food,
            time: .58, boardInset: 0, menuRow: false, details() {}, deliver() {}, balanceX,
        });
        return scene.images.find(a => a.sheet === 'icons' && a.frame === 0 && a.y < 200)!;
    };
    ok(behind(62).x > behind(38).x + 10);
    strip.tick(.27);
    const landing = overlay(strip, 0, 62);
    ok(landing.some(a => a.sheet === 'icons' && a.frame === 0 && Math.abs(a.x - 62) < 2));
    ok(landing.some(a => a.sheet === 'effects' && a.frame === fx.glow && a.x === 62 && a.y === headerY));
});

test('departing guests stay clear of the payout row, dishes and status bar while scrolling', () => {
    for (const offset of [0, 42, 3000]) {
        const game = Game.preset('complete'), strip = new OrderStrip();
        for (const order of game.current()) {
            order.gold = 11520;
            if (!game.ready(order)) ok(game.prepareTicket(order));
        }
        const plans = ticketPlans(game);
        draw(plans, strip);
        strip.drag(offset);
        const { order } = draw(plans, strip).hits.find(h => h.product === undefined)!;
        pay(game, strip, order);
        const { scene } = draw(ticketPlans(game), strip);
        strip.tick(.5);
        const face = overlay(strip).find(a => a.sheet === 'customers')!;
        ok(face.x - face.w / 2 > 0 && face.x + face.w / 2 < 750);
        const plates = scene.images.filter(a => a.sheet === 'stockPlate');
        ok(plates.length > 1 && plates.every(a => a.y + 20 < face.y - face.w / 2));
        ok(scene.dishes.every(a => Math.abs(a.x - face.x) > (a.w + face.w) / 2));
        ok(face.y + face.w / 2 < stripBottom(0));
    }
});

test('a second sale can close the first gap without interrupting the payment', () => {
    const game = firstDay(), strip = new OrderStrip();
    const three = ['R1', 'B2', 'U2'].map((id, i) => {
        game.board[16 + i] = { kind: 'goods', product: 0, level: i + 1 };
        return planOrder(game, { id, stage: 1, gold: 500, needs: [{ product: 0, level: i + 1, count: 1 }] });
    });
    draw(three, strip);
    strip.delivered(three[1].order, [[{ cell: 17, level: 2 }]]);
    draw([three[0], three[2]], strip);
    strip.tick(.5);
    const before = overlay(strip);
    const face = before.find(a => a.sheet === 'customers')!;
    const coins = flightCoins(strip, draw([three[0], three[2]], strip).scene);
    ok(face && coins.length);
    strip.delivered(three[2].order, [[{ cell: 18, level: 3 }]]);
    const { scene } = draw([three[0]], strip);
    const dish = scene.dishes[0];
    ok(Math.abs(dish.x - face.x) < (face.w + dish.w) / 2);
    const after = overlay(strip);
    ok(!after.some(a => a.sheet === 'customers'));
    deepStrictEqual(flightCoins(strip, scene), coins);
});

test('a paid multi-item ticket retains its own slot positions through a scroll and a second sale', () => {
    const g = Game.preset('complete'), strip = new OrderStrip();
    for (const o of g.current()) if (!g.ready(o)) ok(g.prepareTicket(o));
    const plans = ticketPlans(g), order = plans.at(-1)!.order;
    equal(order.needs.length, 3);
    strip.reveal(plans.length - 1, plans.length);
    const shown = draw(plans, strip);
    const slots = shown.scene.dishes.slice(-3);
    ok(shown.hits.some(h => h.order === order));
    pay(g, strip, order);
    strip.reveal(0, plans.length - 1);
    strip.tick(.09);
    const live = draw(ticketPlans(g), strip);
    const second = live.hits.find(h => h.product === undefined)!;
    ok(second && second.order !== order);
    pay(g, strip, second.order);
    strip.tick(.34);
    const next = ticketPlans(g);
    const current = draw(next, strip);
    deepStrictEqual(current.hits, draw(next).hits);
    const effects = overlay(strip);
    for (const slot of slots) ok(effects.some(a =>
        a.sheet === 'effects' && a.frame === fx.glow && a.x === slot.x && a.y === slot.y));
    const faces = effects.filter(a => a.sheet === 'customers');
    deepStrictEqual(faces.map(a => a.frame), [order, second.order].map(o => customerCodes.indexOf(o.id[0])));
    ok(faces.every(a => a.y - a.w / 2 > paperY(0) + 40));
    strip.clearDelivery();
    deepStrictEqual(overlay(strip), []);
    deepStrictEqual(draw(next, strip).scene.images, draw(next).scene.images);
});
