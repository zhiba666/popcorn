import { test } from 'node:test';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Game } from '../cocos/assets/scripts/Game';
import { FarmScreen } from '../cocos/assets/scripts/farm/FarmScreen';
import { farmToSupply, researchStation, unloadSeconds } from '../cocos/assets/scripts/farm/Farm';
import { loadingValues, researchCost } from '../cocos/assets/scripts/farm/FarmGrowth';
import { layout } from '../cocos/assets/scripts/farm/FarmMap';
import { farmArt } from '../cocos/assets/scripts/farm/FarmView';
import { ArtTask } from '../cocos/assets/scripts/ArtBundles';
import { H, W, Viewport } from '../cocos/assets/scripts/Viewport';
import { tabTop } from '../cocos/assets/scripts/ui/Navigation';
import { recorder } from './cocosDrawing';

function fields(count: number, coins = 1000) {
    const g = new Game();
    g.coins = coins;
    for (const f of g.farm.fields.slice(0, count)) f.line.mill = f.open = true;
    return g;
}

test('a single independent 1,000 coin purchase per plot survives each restart', () => {
    equal(researchCost, 1000);
    let g = fields(8, 8000);
    const prices = g.farm.fields.map(f => f.line.unitPrice);
    const cash = g.cash;
    const done = new Set<number>();
    for (const i of [4, 7, 0, 5, 1, 6, 3, 2]) {
        ok(g.researchPrice(i));
        done.add(i);
        ok(!g.researchPrice(i));
        g = new Game(g.save());
        ok(!g.loadFailed && !g.researchPrice(i));
        equal(g.coins, 8000 - 1000 * done.size);
        equal(g.cash, cash);
        g.farm.fields.forEach(({line}, j) => {
            equal(line.researched, done.has(j));
            equal(line.unitPrice, prices[j] * (done.has(j) ? 2 : 1));
            equal(line.priceLevel, 0);
        });
    }
});

test('insufficient coins, a closed plot, invalid input and settlement all leave research untouched', () => {
    const g = fields(1);
    g.farm.fields[1].line.mill = true;
    for (const n of [-1, 0, .5, 999, 1000.5, Infinity, NaN]) {
        g.coins = n;
        ok(!g.researchPrice(0));
        equal(g.coins, n);
    }
    g.coins = 1000;
    for (const area of [-1, 1, 2, 8, .5, Infinity, NaN]) ok(!g.researchPrice(area));
    ok(g.build(0) && g.build(2));
    const order = g.current()[0];
    ok(g.prepareTicket(order) && g.deliver(order));
    ok(g.settling && !g.researchPrice(0));
    equal(g.coins, 1000 + order.gold);
    ok(g.farm.fields.every(f => !f.line.researched));
});

test('research doubles actual prices and the cash upgrade preview, including all five milestones', () => {
    const g = fields(1), baseline = fields(1);
    g.cash = baseline.cash = 1_000_000;
    for (const game of [g, baseline]) Object.assign(game.farm.player, layout.fields[0].stations[0]);
    for (let level = 0; level <= 50; ++level) {
        if (level === 9) ok(g.researchPrice(0));
        const multiplier = level >= 9 ? 2 : 1;
        const first = g.farm.fields[0].line, normal = baseline.farm.fields[0].line;
        const a = first.option('priceLevel'), b = normal.option('priceLevel');
        equal(first.unitPrice, normal.unitPrice * multiplier);
        equal(a.current, first.unitPrice + '钞票');
        equal(a.next, parseInt(b.next, 10) * multiplier + '钞票');
        equal(a.cost, b.cost);
        equal(g.cash, baseline.cash);
        equal(first.raw, normal.raw);
        equal(first.millSeconds, normal.millSeconds);
        if (level < 50) for (const game of [g, baseline]) {
            const s = game.farm.fields[0].stations.find(s => s.action === 'mill')!;
            ok(game.farm.upgrade(s, 'priceLevel'));
        }
    }
});

test('only future dock receipts change, for manual loading, staff, and offline deliveries', t => {
    let now = 1_000_000;
    t.mock.method(Date, 'now', () => now);
    for (const mode of ['manual', 'staff', 'offline']) {
        let g = fields(8);
        const f = g.farm, before = g.supplies.slice(), cash = g.cash;
        const prices = f.fields.map(field => field.line.unitPrice);
        f.fields.forEach((_, i) => { f.goods[i] = 2; });
        Object.assign(f.player, layout.dispatch);
        f.control(unloadSeconds(f.pack));
        equal(f.waiting, 16);
        g.advanceTime(loadingValues[0], true);
        equal(f.shipped[0], 1);
        equal(g.cash, cash + prices[0]);
        ok(g.researchPrice(0));
        equal(g.cash, cash + prices[0]);
        f.loader = mode !== 'manual';
        if (f.loader) Object.assign(f.player, layout.spawn);
        if (mode === 'offline') {
            const save = g.save();
            now += 5000;
            g = new Game(save);
        } else g.advanceTime(5, true);
        const restored = new Game(g.save());
        for (const game of [g, restored]) {
            ok(!game.loadFailed);
            equal(game.farm.waiting, 0);
            equal(game.cash, cash + 2*prices.reduce((sum, price) => sum + price, 0) + prices[0]);
            equal(game.coins, 0);
            farmToSupply.forEach((id, area) => {
                equal(game.farm.shipped[area], 2);
                equal(game.supplies[id], before[id] + 2);
                equal(game.farm.fields[area].line.researched, area === 0);
            });
        }
    }
});

test('old saves move out of the institute footprint and malformed research cannot grant a multiplier', () => {
    const g = fields(1);
    const data = JSON.parse(g.save());
    const line = data.farm.fields[0].line;
    ok(!('researched' in line));
    const { x, y } = layout.instituteBuilding;
    data.farm.player = {x, y};
    const legacy = new Game(JSON.stringify(data));
    ok(!legacy.loadFailed && !legacy.farm.fields[0].line.researched);
    deepStrictEqual(legacy.farm.player, layout.institute);
    equal(legacy.coins, 1000);
    ok(!legacy.farm.canWalk(x,y) && legacy.farm.canWalk(layout.institute.x,layout.institute.y));
    for (const value of [1, 0, 'true', null, {}]) {
        line.researched = value;
        ok(new Game(JSON.stringify(data)).loadFailed);
    }
    line.researched = true;
    data.farm.fields[0].open = false;
    ok(new Game(JSON.stringify(data)).loadFailed);
    data.farm.fields[0].open = true;
    line.mill = false;
    ok(new Game(JSON.stringify(data)).loadFailed);
});

test('research uses the office dwell, drawer and camera, never a map or wallet tap', async () => {
    for (const extra of [0, 289, 466]) {
        const game = fields(5, 1500), f = game.farm;
        let saved = '', saves = 0, pulses = 0;
        const sounds: string[] = [];
        const v = new Viewport();
        v.fitDouyin(W, H + extra);
        const screen = new FarmScreen(v, {
            game, persist() { saved = game.save(); ++saves; },
            cue(s) { sounds.push(s); }, selectPage() {},
        }, async () => {}, () => { ++pulses; });
        const r = recorder(farmArt);
        const draw = () => { r.clear(); screen.render(r.stage, r.p); };
        const normalized = (y: number) => y * H / (H + v.extra);
        const tap = (x: number, y: number) => {
            screen.down(x, normalized(y));
            screen.up(x, normalized(y));
            draw();
        };
        const tapLabel = (name: string) => {
            const pos = r.labels.get(name);
            ok(pos, name);
            tap(...pos);
        };
        Object.assign(f.player, layout.spawn);
        await screen.enter();
        draw();
        const building = r.sprites.find(s => s.sprite === 'researchInstitute')!;
        ok(building);
        tap(building.x, building.y);
        tap(100, 45);
        ok(!screen.upgradeOpen);
        Object.assign(f.player, {x: researchStation.x + 64, y: researchStation.y});
        equal(f.station, researchStation);
        screen.down(375, 250);
        screen.tick(1.49);
        ok(!screen.upgradeOpen);
        screen.tick(.01);
        ok(screen.upgradeOpen);
        screen.tick(.13);
        draw();
        ok(r.masks && r.images.includes('upgradePanel'));
        const halfway = r.sprites.find(s => s.sprite === 'upgradeTitle')!.y;
        screen.tick(.13);
        screen.up(375, 250);
        draw();
        const title = r.sprites.find(s => s.sprite === 'upgradeTitle')!;
        const lab = r.sprites.find(s => s.sprite === 'researchInstitute' && s.width > 200)!;
        ok(halfway > title.y && title.y > (H+extra) * .4);
        ok(lab.x - lab.width / 2 > 0 && lab.y - lab.width / 2 > 153);
        ok(lab.y + lab.width / 2 < title.y - 48);
        ok(r.labels.has('研究院') && r.labels.has('产品售价 ×2') && r.labels.has('1,000'));
        ok(!r.labels.has('雇佣') && !r.labels.has('升级'));
        for (const field of f.fields) ok(r.labels.has(field.plot.name));
        const [bx, by] = r.labels.get('研发')!;
        ok(by < tabTop(v.extra, v.menuRow) - 45);
        screen.down(bx, normalized(by));
        screen.move(bx - 80, normalized(by));
        screen.up(bx, normalized(by));
        screen.down(bx, normalized(by));
        screen.cancel();
        screen.up(bx, normalized(by));
        equal(game.coins, 1500);
        equal(saves, 0);
        tapLabel(f.fields[7].plot.name);
        equal(sounds.at(-1), 'denied');
        tapLabel(f.fields[4].plot.name);
        const price = f.fields[4].line.unitPrice;
        const from = r.labels.get(String(price)), to = r.labels.get(String(price * 2));
        ok(from && to && to[0] > from[0]);
        tapLabel('研发');
        deepStrictEqual(r.labels.get(String(price)), from);
        deepStrictEqual(r.labels.get(String(price * 2)), to);
        equal(f.fields[4].line.unitPrice, price * 2);
        equal(game.coins, 500);
        equal(pulses, 1);
        equal(saves, 1);
        equal(sounds.at(-1), 'research');
        ok(r.labels.has('已研发') && r.labels.has('已研发 1/8'));
        ok(f.fields[4].line.researched && !f.fields[0].line.researched);
        const restored = new Game(saved);
        ok(!restored.loadFailed && restored.farm.fields[4].line.researched);
        equal(restored.coins, 500);
        tap(bx, by);
        tapLabel(f.fields[0].plot.name);
        tapLabel('金币不足');
        equal(sounds.at(-1), 'denied');
        equal(game.coins, 500);
        equal(saves, 1);
        const close = r.sprites.find(s => s.sprite === 'uiClose')!;
        tap(close.x, close.y);
        screen.tick(.25);
        screen.tick(2);
        ok(!screen.upgradeOpen);
        Object.assign(f.player, layout.spawn);
        screen.tick(.01);
        Object.assign(f.player, layout.institute);
        screen.tick(1.5);
        screen.tick(.3);
        ok(screen.upgradeOpen);
        tap(250, 255);
        ok(!screen.upgradeOpen);
    }
});

test('a new player can inspect locked research while only base farm and work art are installed', async () => {
    const game = fields(0), work = new ArtTask(async () => {});
    let saved = 0;
    const screen = new FarmScreen(new Viewport(), {game, persist() {++saved;}, selectPage() {}},
        async () => {}, undefined, {work, canWarm: () => false});
    Object.assign(game.farm.player, layout.institute);
    await screen.enter();
    await work.load();
    ok(screen.ready);
    screen.tick(1.5);
    screen.tick(.27);
    ok(screen.upgradeOpen);
    const r = recorder(farmArt);
    screen.render(r.stage, r.p);
    ok(r.labels.has('未开放') && r.labels.has('已研发 0/8') && !r.labels.has('研发'));
    const [x, y] = r.labels.get('未开放')!;
    screen.down(x, y);
    screen.up(x, y);
    equal(saved, 0);
    equal(game.coins, 1000);
    screen.down(375, H - 60);
    screen.up(375, H - 60);
    ok(!screen.active && !screen.upgradeOpen);
    equal(game.coins, 1000);
});
