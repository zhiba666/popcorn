import { strictEqual as equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { center } from '../cocos/assets/scripts/Config';
import { Game } from '../cocos/assets/scripts/Game';
import { Play } from '../cocos/assets/scripts/Play';
import { Viewport } from '../cocos/assets/scripts/Viewport';
import { cx, cy } from '../cocos/assets/scripts/board/BoardMotion';
import { layout } from '../cocos/assets/scripts/farm/FarmMap';
import { FarmScreen } from '../cocos/assets/scripts/farm/FarmScreen';
import { farmArt } from '../cocos/assets/scripts/farm/FarmView';
import { recorder } from './cocosDrawing';

// Use the hit areas from the actual paintings. A misplaced control, a missing
// transfer cue or a picture from the previous page should fail the same trip.
test('a new player can follow a harvest through both couriers to the first animated receipt', async () => {
    const view = new Viewport();
    const play = new Play({ save() {}, music() {}, sound() {} }, undefined, view);
    const screen = new FarmScreen(view, play, async () => {});
    const game = play.game, farm = game.farm, factory = game.factory;
    const first = farm.fields[0], site = layout.fields[0];
    const r = recorder(farmArt), seen = new Set<string>();
    let entering: Promise<void> | undefined;
    play.openFarm = () => { entering = screen.enter(); };
    play.selectPage('farm');
    await entering;
    ok(screen.ready && screen.active);

    function draw() {
        r.clear();
        if (screen.active) screen.render(r.stage, r.p);
        else play.render(r.p);
        for (const key of r.images) seen.add(key);
        for (const [truck, page] of [['farmCourier', 'farm'], ['shopCourier', 'factory']]) {
            if (!r.images.includes(truck)) continue;
            equal(play.currentPage, page);
            equal(r.images.filter(id => id === 'courierTire').length, 2);
            ok(truck === 'farmCourier' ? farm.shipped[0] : factory.totalStock);
        }
    }
    function advance(seconds: number) {
        const steps = Math.round(seconds * 30);
        for (let i = 0; i < steps; ++i) {
            if (screen.active) screen.tick(1 / 30);
            else play.tick(1 / 30);
            if (i % 3 === 0 || i === steps - 1) draw();
        }
    }
    function walk(axis: 'x' | 'y', goal: number) {
        const dir = Math.sign(goal - farm.player[axis]);
        const key = axis === 'x' ? (dir < 0 ? 'a' : 'd') : (dir < 0 ? 'w' : 's');
        screen.key(key, true);
        for (let i = 0; i < 120 && (goal - farm.player[axis]) * dir > 5; ++i) screen.tick(1 / 30);
        screen.key(key, false);
        ok(Math.abs(farm.player[axis] - goal) < 15, 'unreachable ' + axis + ' ' + goal);
        draw();
    }
    function tap(name: string) {
        draw();
        const icon = r.sprites.find(s => s.sprite === name);
        const point = icon ? [icon.x, icon.y] : r.labels.get(name);
        ok(point, name);
        const input = screen.active ? screen : play;
        input.down(point[0], point[1]);
        advance(.13);
        input.up(point[0], point[1]);
    }
    function drag(from: number, to: number) {
        play.down(cx(from), cy(from));
        advance(.08);
        play.move(cx(to), cy(to));
        advance(.16);
        play.up(cx(to), cy(to));
        advance(.65);
    }

    equal(game.day, 1);
    equal(factory.totalStock, 0);
    advance(.7);
    walk('x', site.mill.x);
    advance(1.9);
    ok(first.line.mill);
    walk('x', layout.spawn.x);
    walk('y', site.gate.y + 45);
    walk('x', site.gate.x);
    walk('y', site.gate.y);
    advance(1.8);
    ok(first.open);
    walk('y', site.gate.y - 169);
    walk('x', site.gate.x - 106);
    advance(1.6);
    ok(farm.bags[0] > 0);
    walk('y', site.mill.y - site.mill.h / 2 - 22);
    walk('x', site.mill.x);
    advance(2.2);
    equal(farm.bags[0], 0);
    walk('x', site.shelf.x);
    walk('y', site.shelf.y - site.shelf.h / 2 - 17);
    advance(1.3);
    ok(farm.goods[0] > 0);
    walk('x', site.shelf.x + 104);
    walk('y', layout.dispatch.y - 20);
    // Bags already flying from the shelf catch up as the player leaves.
    equal(farm.cargo, undefined);
    const bags = farm.goods[0];
    walk('x', layout.dispatch.x);
    advance(2);
    equal(farm.shipped[0], bags);
    ok(seen.has('farmCourier'));
    equal(factory.state.supplies[0], bags);

    tap('工 厂');
    advance(.7);
    equal(play.currentPage, 'factory');
    for (let i = 0; i < 2; ++i) {
        tap('免费建造');
        advance(1.5);
        if (!i) {
            tap('uiClose');
            advance(1.5);
        }
    }
    tap('填料');
    advance(.9);
    ok(factory.state.units[2].job);
    tap('uiClose');
    for (let i = 0; i < 120 && !seen.has('shopCourier'); ++i) advance(.1);
    ok(seen.has('shopCourier'));
    advance(1.5);
    tap('成品库存');
    advance(.75);
    tap('定位发射器');
    advance(1.2);
    equal(play.currentPage, 'board');
    const amount = factory.totalStock;
    play.down(cx(center), cy(center));
    play.up(cx(center), cy(center));
    advance(.7);
    equal(factory.totalStock, amount - 1);
    const product = game.board.findIndex(cell => cell?.kind === 'goods');
    ok(product >= 0);
    drag(product, 15);
    drag(15, 22);
    const balance = game.coins;
    tap('交付');
    advance(2.2);
    for (const id of ['galaMail3', 'galaDog3', 'feast']) ok(seen.has(id), id);
    tap('领取并进入第 2 天');
    advance(.65);
    ok(game.coins > balance);
    const restored = new Game(game.save());
    equal(restored.loadFailed, false);
    equal(restored.day, 2);
    equal(restored.farm.shipped[0], bags);
});
