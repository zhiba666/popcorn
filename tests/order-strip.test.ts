import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game, orders } from '../assets/scripts/Game';
import { Play } from '../assets/scripts/Play';
import { goodsArt, numberText, type Paint, type Sheet } from '../assets/scripts/Paint';
import { BoardFeedback } from '../assets/scripts/board/BoardFeedback';
import { OrderStrip } from '../assets/scripts/orders/OrderStrip';
import { planOrder } from '../assets/scripts/orders/OrderPlan';

class Scene implements Paint {
    images: { sheet: Sheet; frame: number; x: number; y: number; w: number }[] = [];
    labels: { text: string; x: number; y: number }[] = [];
    box() {}
    text(text: string, x: number, y: number) { this.labels.push({ text, x, y }); }
    art(sheet: Sheet, frame: number, x: number, y: number, w: number) {
        this.images.push({ sheet, frame, x, y, w });
    }
    clip(_x: number, _y: number, _w: number, _h: number, draw: (p: Paint) => void) { draw(this); }
    get faces() { return this.images.filter(a => a.sheet === 'customers' && a.y < 270); }
    get deliveries() { return this.labels.filter(l => l.text === '交付'); }
}

function board(game: Game) {
    const play = new Play({ save() {}, sound() {}, music() {} }, game.save());
    const render = () => {
        const scene = new Scene();
        play.render(scene);
        return scene;
    };
    return { play, game: play.game, render };
}

test('three initial customers are centred with rewards, including the two future flavours', () => {
    const { render } = board(new Game()), scene = render();
    deepStrictEqual(scene.faces.map(f => f.frame), [0, 1, 2]);
    equal(scene.faces[1].x, 375);
    equal(scene.labels.filter(l => l.text === '500').length, 3);
    equal(scene.images.filter(a => a.sheet === 'icons' && a.frame === 0 && a.y > 86 && a.y < 270).length, 3);
    deepStrictEqual(scene.images.filter(a => a.sheet === 'harvest' && a.y > 86 && a.y < 270)
        .map(a => a.frame), [5, 15, 25]);
    equal(scene.deliveries.length, 0);
});

test('all fixed recipes display every grade and gold value, wrapping even the largest order', () => {
    const game = Game.preset('late'), strip = new OrderStrip(), feedback = new BoardFeedback();
    for (const order of orders) {
        const plan = planOrder(game, order);
        for (const room of [0, 138]) {
            const p = new Scene();
            strip.draw(p, [plan], 0, feedback, (product, grade, x, y, size, alpha, paint) =>
                goodsArt(paint, product, grade, x, y, size, alpha), room);
            deepStrictEqual(p.labels.map(l => l.text), [...order.needs.map(n => String(n.level)), numberText(order.gold)]);
            const goods = p.images.filter(a => a.sheet === 'harvest');
            equal(goods.length, order.needs.length);
            if (goods.length > 3) ok(new Set(goods.map(g => g.y)).size > 1);
            for (const [i, a] of goods.entries()) {
                ok(Math.abs(a.x - 375) + a.w / 2 < 95 && a.y + a.w / 2 < 231);
                for (const b of goods.slice(0, i))
                    ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= a.w - .01);
            }
        }
    }
});

test('half-visible edge, swiping across a button, held order, and ready-first delivery', () => {
    const fixture = Game.preset('late');
    fixture.done = [];
    const { play, game, render } = board(fixture);
    const start = render().faces;
    deepStrictEqual(start.map(f => f.frame), [0, 1, 2, 3]);
    equal(Math.round(start[3].x), 741);
    const first = game.current()[1];
    ok(game.prepareTicket(first));
    const ready = render();
    equal(ready.faces[0].frame, 1);
    const { x, y } = ready.deliveries[0];
    play.down(x, y);
    play.move(x + 80, y);
    play.up(x, y);
    equal(game.done.length, 0);
    play.down(690, 161);
    play.up(-3000, 161);
    play.tick(.2);
    equal(render().faces.at(-1)?.frame, 17);
    play.down(340, 155);
    ok(game.prepareTicket(game.current()[0]));
    equal(render().faces.at(-1)?.frame, 17);
    play.cancel();
    const updated = render();
    deepStrictEqual(updated.faces.slice(0, 2).map(f => f.frame), [0, 1]);
    const btn = updated.deliveries[0], before = game.coins;
    play.down(btn.x, btn.y);
    play.up(btn.x, btn.y);
    deepStrictEqual(game.done, ['R1']);
    equal(game.coins, before + 500);
    equal(render().faces[0].frame, 1);
});

test('all ten deliveries remove the final customer without a new dialog', () => {
    const fixture = Game.preset('complete');
    fixture.done.pop();
    const { play, game, render } = board(fixture);
    ok(game.prepareTicket(game.current()[0]));
    const scene = render();
    deepStrictEqual(scene.faces.map(f => f.frame), [17]);
    const btn = scene.deliveries[0];
    play.down(btn.x, btn.y);
    play.up(btn.x, btn.y);
    equal(game.done.length, 180);
    const completed = render();
    equal(completed.faces.length, 0);
    equal(completed.deliveries.length, 0);
    ok(completed.labels.some(l => l.text === '订单全部送达'));
});

test('only fully visible tickets offer delivery on either end of a four-customer strip', () => {
    const game = Game.preset('late');
    game.done = [];
    const active = game.current().slice(0, 4);
    for (const order of active) ok(game.prepareTicket(order));
    const strip = new OrderStrip(), plans = active.map(order => planOrder(game, order));
    const visibleButtons = () => strip.draw(new Scene(), plans, 0, new BoardFeedback(), () => {}, 0)
        .map(hit => hit.order.id);
    deepStrictEqual(visibleButtons(), ['R1', 'B1', 'D1']);
    strip.reveal(3, plans.length);
    strip.tick(.2);
    deepStrictEqual(visibleButtons(), ['B1', 'D1', 'F1']);
});
