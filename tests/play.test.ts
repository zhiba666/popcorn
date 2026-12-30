import { test } from 'node:test';
import { equal, ok, deepStrictEqual } from 'node:assert/strict';
import { Game } from '../cocos/assets/scripts/Game';
import { Play } from '../cocos/assets/scripts/Play';
import { center } from '../cocos/assets/scripts/Config';
import { cx, cy } from '../cocos/assets/scripts/board/BoardMotion';
import { FarmScreen } from '../cocos/assets/scripts/farm/FarmScreen';
import { Viewport } from '../cocos/assets/scripts/Viewport';
import { recorder } from './cocosDrawing';

function screen(raw?: string) {
    const r = recorder(), writes: string[] = [], music: boolean[] = [];
    const host = {
        save(data: string) { writes.push(data); },
        sound() {},
        music(enabled: boolean) { music.push(enabled); },
    };
    const play = new Play(host, raw);
    const draw = () => { r.clear(); play.render(r.p); };
    const tap = (x: number, y: number) => { play.down(x, y); play.up(x, y); draw(); };
    const label = (s: string) => {
        const point = r.labels.get(s);
        ok(point, s + ' missing from ' + [...r.labels.keys()].join(','));
        tap(...point);
    };
    draw();
    return { play, host, draw, tap, label, writes, music, r };
}

test('new main sessions enter the farm, except when a paid day still requires confirmation', () => {
    const {play, draw, label} = screen();
    let visits = 0;
    play.startFarm(() => ++visits);
    equal(play.currentPage, 'farm');
    const g = play.game;
    play.selectPage('board');
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    ok(g.prepareTicket(g.current()[0]));
    draw();
    label('交付');
    equal(g.coins, 100);
    const next = screen(g.save());
    next.play.startFarm(() => ++visits);
    equal(visits, 1);
    equal(next.play.currentPage, 'board');
    next.draw();
    next.tap(88, 1270);
    equal(visits, 1);
    next.label('领取并进入第 2 天');
    equal(next.play.game.coins, 120);
    next.label('农 庄');
    equal(visits, 2);
    equal(next.play.game.day, 2);
    equal(next.play.game.blueprint, undefined);
    equal(next.play.game.reward().blueprint, 1);
});

test('a failed farm exit save is reported on the destination, even after a slow board load', t => {
    for (const page of ['board', 'factory'] as const) {
        const { play, host, r, draw } = screen();
        const farm = new FarmScreen(new Viewport(), play, async () => {});
        play.startFarm(() => { void farm.enter(); });
        const write = t.mock.method(host, 'save', () => { throw Error('storage full'); });
        play.selectPage(page);
        equal(write.mock.callCount(), 1);
        if (page === 'board') {
            play.render(r.p, { failed: false, retry() {} });
            play.tick(3);
        }
        draw();
        ok(r.labels.has('存档未成功，请检查本地储存空间'));
        play.tick(2.2);
        draw();
        ok(!r.labels.has('存档未成功，请检查本地储存空间'));
    }
});

test('opening settlement preserves the final delivery save warning and allows a successful retry', t => {
    const { play, host, draw, label, r, writes } = screen();
    const g = play.game;
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2) && g.prepareTicket(g.current()[0]));
    draw();
    const write = t.mock.method(host, 'save', () => { throw Error('storage full'); });
    label('交付');
    ok(g.settling && r.labels.has('存档未成功，请检查本地储存空间'));
    equal(write.mock.callCount(), 1);
    write.mock.restore();
    play.tick(1.5);
    draw();
    label('领取并进入第 2 天');
    equal(writes.length, 1);
    const saved = new Game(writes[0]);
    equal(saved.day, 2);
    equal(saved.coins, 120);
    ok(!r.labels.has('存档未成功，请检查本地储存空间'));
});

test('background cancels held shots, preserves audio preferences and settles pending production once', t => {
    let now = 100000;
    t.mock.method(Date, 'now', () => now);
    const g = new Game();
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    g.supplies[8] = 10;
    ok(g.supply.fill(2, 10));
    g.advance(15);
    const {play, writes, music} = screen(g.save());
    play.down(cx(center), cy(center));
    play.tick(.1);
    play.hide();
    play.hide();
    play.tick(600);
    equal(writes.length, 1);
    now += 600000;
    play.show();
    play.show();
    play.tick(.4);
    equal(play.game.supply.totalStock, 10);
    ok(!play.game.board.some(c => c?.kind === 'goods'));
    deepStrictEqual(music, [true, false, true]);
    play.persist();
    const restored = new Game(writes[1]);
    equal(restored.offline, 0);
    equal(restored.coins, 0);
    equal(restored.supply.totalStock, 10);
});

test('dragging in flight, swapping, and cancelling never duplicate stock or sell a piece', () => {
    const {play, tap} = screen();
    const g = play.game;
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    g.supply.seed(5);
    tap(cx(center), cy(center));
    const a = g.board.findIndex(c => c?.kind === 'goods');
    ok(a >= 0);
    play.down(cx(a), cy(a));
    play.move(cx(30), cy(30));
    play.tick(.04);
    play.cancel();
    play.up(cx(30), cy(30));
    equal(g.board[a]?.kind, 'goods');
    play.down(cx(a), cy(a));
    play.up(cx(center), cy(center));
    equal(g.board[center]?.kind, 'goods');
    equal(g.sourceFor(0), a);
    play.tick(.3);
    equal(g.supply.totalStock, 4);
    equal(g.board.filter(c => c?.kind === 'goods').length, 1);
    equal(g.coins, 0);
});

test('restart cancellation and failed writes leave the current day and inventory intact', t => {
    const {play, host, label, tap, writes, r} = screen(Game.preset('middle').save());
    const g = play.game;
    const before = g.factory.totalStock;
    tap(687, 45);
    for (const dismiss of ['取消', 'uiClose']) {
        label('删档重开');
        if (dismiss === 'uiClose') {
            const close = r.sprites.find(s => s.sprite === dismiss)!;
            tap(close.x, close.y);
        } else label(dismiss);
        ok(r.labels.has('设置'));
    }
    const write = t.mock.method(host, 'save', () => { throw Error('storage full'); });
    label('删档重开');
    label('确认重开');
    ok(r.labels.has('无法保存新进度，原进度已保留'));
    equal(play.game, g);
    equal(g.factory.totalStock, before);
    equal(g.day, 8);
    equal(writes.length, 0);
    write.mock.restore();
    label('确认重开');
    equal(writes.length, 1);
    const next = new Game(writes[0]);
    equal(next.day, 1);
    equal(next.factory.totalStock, 0);
    equal(next.cash, 40);
    ok(next.farm.fields.every(field => !field.open && !field.line.mill));
    equal(next.blueprint, 0);
});

test('confirmed restart from the factory resets the entire world and retains audio choices', t => {
    t.mock.method(Date, 'now', () => 100000);
    const {play, draw, label, tap, writes, music} = screen(Game.preset('late').save());
    let visits = 0;
    play.openFarm = () => ++visits;
    play.selectPage('factory');
    draw();
    tap(686, 45);
    label('开启');
    label('开启');
    label('删档重开');
    label('确认重开');
    equal(visits, 1);
    equal(play.currentPage, 'farm');
    equal(music[music.length - 1], false);
    const fresh = JSON.parse(new Game().save());
    deepStrictEqual(JSON.parse(writes[writes.length - 1]), { ...fresh, music: false, sound: false });
    play.hide();
    play.show();
    equal(play.game.coins, 0);
    equal(play.game.supply.totalStock, 0);
    ok(!play.game.music && !play.game.sound && !play.game.loadFailed);
});

test('invalid saved data cannot be replaced by auto-save, navigation or backgrounding', () => {
    const {play, writes} = screen('{broken');
    play.startFarm(() => {});
    play.selectPage('factory');
    play.tick(20);
    play.persist();
    play.hide();
    play.show();
    ok(play.game.loadFailed);
    equal(writes.length, 0);
});
