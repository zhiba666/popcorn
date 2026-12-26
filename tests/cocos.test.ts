import { test } from 'node:test';
import { equal, ok, deepStrictEqual } from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import { Game } from '../assets/scripts/Game';
import { Play } from '../assets/scripts/Play';
import { texturePages } from '../assets/scripts/Decor';
import { grids, type ArtName } from '../assets/scripts/ArtBundles';
import { atlas, portrait, supplyIcon, factoryGoodsArt } from '../assets/scripts/Paint';
import { farmArt, overviewScale } from '../assets/scripts/farm/FarmView';
import { FarmScreen } from '../assets/scripts/farm/FarmScreen';
import { boardArt, bundleArt, index, recorder, workshopArt } from './cocosDrawing';
import { Viewport, W, H } from '../assets/scripts/Viewport';
import { FactoryCamera, stations } from '../assets/scripts/workshop/FactoryMap';
import type { Point, Scenery } from '../assets/scripts/workshop/FactoryMap';
import { cx, cy } from '../assets/scripts/board/BoardMotion';
import { WorkshopMotion } from '../assets/scripts/workshop/WorkshopMotion';
import { PackingFeedback } from '../assets/scripts/workshop/PackingFeedback';
import { machineModel, recipes } from '../assets/scripts/workshop/WorkshopLayout';
import { center, customerCodes, productTitles } from '../assets/scripts/Config';

test('the bottom controls show the gene action only after confirming day one', () => {
    const g = unlocked();
    const play = new Play({save() {}, music() {}, sound() {}}, g.save());
    const r = recorder();
    const draw = () => { r.clear(); play.render(r.p); };
    const tap = (name: string) => {
        const point = r.labels.get(name);
        ok(point, name);
        play.down(...point);
        play.up(...point);
        draw();
    };
    ok(play.game.prepareTicket(play.game.current()[0]));
    draw();
    ok(!r.labels.has('基因改造'));
    tap('交付');
    ok(!r.labels.has('基因改造') && r.labels.has('第 1 天结算'));
    play.tick(.6);
    draw();
    const confirm = r.labels.get('领取并进入第 2 天');
    ok(confirm && confirm[1] < H);
    tap('领取并进入第 2 天');
    ok(r.labels.has('第 2 天') && r.labels.has('今日需求'));
    const [x, y] = r.labels.get('基因改造')!;
    ok(x > 500 && y > 1150 && y < 1211);
    tap('基因改造');
    ok(r.labels.has('改造道具  10') && r.labels.has('农庄未开放'));
});

test('every active customer maps to the matching cell of the 18-portrait sheet', () => {
    const layout = 'RBDFLA' + 'NHCTGE' + 'UVIQKJ';
    const file = readFileSync('assets/collection/customers.png');
    deepStrictEqual(atlas.customers, [6, 3]);
    equal(file.readUInt32BE(16) / 6, file.readUInt32BE(20) / 3);
    equal(layout, customerCodes);
    const { p, images } = recorder();
    for (let i = 0; i < customerCodes.length; i++) portrait(p, i, 0, 0, 100);
    deepStrictEqual(images, [...customerCodes].map(code => 'customers' + layout.indexOf(code)));
    ok(!Object.keys(index).some(id => /^face\d+$/.test(id)));
});

test('unfinished tickets keep centered portraits with low stock or a full board', () => {
    const play = new Play({save() {}, music() {}, sound() {}});
    const r = recorder();
    for (const full of [false, true]) {
        if (full) play.game.board = play.game.board.map(item => item ?? { kind: 'goods', product: 0, level: 1 });
        r.clear();
        play.render(r.p);
        ok(!r.labels.has('待补') && !r.labels.has('腾格'));
        const faces = r.sprites.filter(s => s.sprite.startsWith('customers') && s.y < 200);
        deepStrictEqual(faces.map(s => Math.round(s.x)), [375]);
    }
});

test('tapping a ready order portrait leaves the ticket and delivery button visible', () => {
    const play = new Play({save() {}, music() {}, sound() {}}, unlocked().save());
    const r = recorder();
    play.render(r.p);
    ok(r.images.includes('customers0'));
    play.game.board[24] = { kind: 'goods', product: 0, level: 6 };
    r.clear();
    play.render(r.p);
    ok(r.labels.has('交付'));
    const ticket = r.sprites.find(s => s.sprite === 'customers0' && s.y < 200);
    ok(ticket);
    play.down(ticket.x, ticket.y);
    play.up(ticket.x, ticket.y);
    r.clear();
    play.render(r.p);
    ok(!r.labels.has('东街第一站') && !r.labels.has('×'));
    ok(r.labels.has('交付'));
    equal(play.game.done.length, 0);
});

test('each popcorn flavour and machine has a matching master sheet for the two series', () => {
    const keys = recipes.map(recipe => recipe.key);
    equal(new Set(keys).size * 2, productTitles.length);
    const sheets = (dir: string) => readdirSync(dir).filter(file => file.endsWith('.png')).sort();
    deepStrictEqual(sheets('art/board/products'),
        [...keys.map(key => key + '.png'), ...['milk', 'caramel', 'strawberry', 'nut', 'wheat', 'chocolate']
            .map(name => name + '-rice-cakes.png'), 'rice-cake-towers.png', 'rice-cake-specials.png',
            'rice-cake-boat-and-teapot.png'].sort());
    deepStrictEqual(sheets('art/workshop/machines'), [...keys.map(key => key + '-machine.png'),
        'rice-presses.png', 'rice-presses-berry-nut.png', 'rice-presses-wheat-cocoa.png'].sort());
});

test('the shared wallet uses the new cash sprite while the original icon grid stays aligned', async () => {
    const cash = await sharp('art/farm/ui/farm-controls.webp')
        .extract({left: 204, top: 204, width: 192, height: 192}).resize(160, 160).ensureAlpha().raw().toBuffer();
    ok(cash.some(Boolean));
    const icons = sharp('assets/resources/icons.png');
    const meta = await icons.metadata();
    deepStrictEqual([meta.width, meta.height], [640, 640]);
    const original = sharp('art/shared/icons.png');
    for (let i = 0; i < 16; ++i) {
        const cell = { left: i % 4 * 160, top: Math.floor(i / 4) * 160, width: 160, height: 160 };
        const png = icons.clone().extract(cell);
        if (i === 1) ok((await png.ensureAlpha().raw().toBuffer()).equals(cash));
        else if (i === 9) ok(!(await png.extractChannel('alpha').raw().toBuffer()).some(Boolean));
        else ok((await png.ensureAlpha().raw().toBuffer()).equals(
            await original.clone().extract(cell).ensureAlpha().raw().toBuffer()), 'icon ' + i);
    }
    const stations = sharp('assets/farm/farm-controls.png');
    for (const id of ['farm36', 'stationActive', 'rgBasket']) {
        equal(bundleArt.farm[id].page, 'farm-controls');
        const [left, top, width, height] = bundleArt.farm[id].rect;
        ok((await stations.clone().extract({ left, top, width, height })
            .extractChannel('alpha').raw().toBuffer()).some(Boolean), id);
    }
});

test('harvest frames 72–79 preserve seven factory crops and the navigation basket', async () => {
    const items = await sharp('art/board/items/harvest-items.png')
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const width = 8 * 160, height = 160;
    deepStrictEqual([items.info.width, items.info.height], [width, height]);
    const sheet = await sharp('assets/production/harvest.png').metadata();
    deepStrictEqual([sheet.width, sheet.height], atlas.harvest.map(n => n * 160));
    const rows = await sharp('assets/production/harvest.png')
        .extract({ left: 2 * 160, top: 7 * 160, width, height }).ensureAlpha().raw().toBuffer();
    ok(rows.equals(items.data));
    const gap = await sharp('assets/production/harvest.png')
        .extract({ left: 0, top: 6 * 160, width: 10 * 160, height: 2 * 160 }).extractChannel('alpha').raw().toBuffer();
    for (let y = 0; y < 320; y++) {
        const start = y * 1600;
        ok(!gap.subarray(start, start + (y < 160 ? 1600 : 320)).some(Boolean));
    }
});

test('each Douyin art bundle contains just the textures it loads', () => {
    for (const name of Object.keys(grids) as ArtName[]) {
        const pages = [...grids[name], ...texturePages(bundleArt[name])];
        const files = readdirSync('assets/' + name).filter(file => /\.(png|jpg|webp)$/.test(file));
        deepStrictEqual(files.map(file => file.slice(0, file.lastIndexOf('.'))).sort(), pages.sort(), name);
    }
});

test('all bundles can share a Cocos stage without replacing frames or sampling outside their textures', async () => {
    ok(boardArt.tray && bundleArt.resources.backdrop && !('shop4' in index));
    for (const id of ['shop5', 'tile7', 'shade', 'sun']) ok(!(id in index), id);
    ok(!Object.keys(index).some(id => /^(fit\d+|book[012])$/.test(id)));
    for (const id of ['shop6', 'shop7', 'shop8', 'book3']) ok(index[id], id);
    for (const id of ['balance', 'bar', 'build', 'pin', 'progress', 'lit', 'tile', 'rice6-1',
        'm4', 'm7', 'icon10', 'icon15', 'barrier', 'boxes', 'warehouse'])
        ok(!('works/' + id in workshopArt), id);
    for (const id of ['vignette', 'wooden', 'card', 'socket', 'gold', 'green', 'maxed',
        'settings', 'settingsSmall', 'dismiss', 'plainPopcorn', 'plainRice', 'console'])
        equal(workshopArt['works/' + id].page, 'hud0', id);
    for (let i = 0; i < 6; i++) for (let level = 1; level <= 6; level++) {
        equal(workshopArt['works/rice' + i + '-' + level].page, 'hud0');
        ok(workshopArt['works/machine' + i + '-' + level]);
        ok(workshopArt['works/press' + i + '-' + level]);
    }
    for (const id of ['ground0', 'ground1', 'ground2', 'ground3', 'horizon', 'meadow', 'selection', 'glint',
        'granary', 'shipping', 'base0', 'base1', 'bucketPack', 'ricePack', 'grain', 'track0', 'track1', 'track2', 'spur'])
        ok(workshopArt['works/' + id], id);
    ok(!Object.keys(workshopArt).some(id => /^works\/(pot|site|spine|storageEarly)\d/.test(id)));
    const sizes = new Map<string, Point>();
    const frames = new Set<string>();
    for (const [name, entries] of Object.entries(bundleArt)) {
        const dir = 'assets/' + name + '/', files = readdirSync(dir);
        for (const page of texturePages(entries)) {
            ok(!sizes.has(page), 'duplicate texture page ' + page);
            const file = files.find(file => file.startsWith(page + '.') && /\.(png|jpg|webp)$/.test(file));
            ok(file, page);
            const { width, height } = await sharp(dir + file).metadata();
            ok(width <= 2048 && height <= 2048, page);
            sizes.set(page, [width, height]);
        }
        for (const [id, {page, rect: [x,y,w,h]}] of Object.entries(entries)) {
            ok(!frames.has(id), 'duplicate frame ' + id);
            frames.add(id);
            const [width, height] = sizes.get(page)!;
            ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x+w <= width && y+h <= height, id);
        }
    }
});

test('the safe area, menu and long-screen extensions have the same inverse touch transform', () => {
    const v = new Viewport();
    v.fit(1920, 1080);
    deepStrictEqual([v.extra,v.scale,v.dx,v.dy], [0,1,0,0]);
    v.fit(375, 1024);
    equal(v.extra, 466);
    v.fit(390, 844, {left:4, right:386, top:47, bottom:810}, 86);
    const base = 390/W;
    const top = v.point({x: W/2 + (4-195)/base, y: H/2 + (422-86)/base});
    ok(Math.abs(top.x) < .25 && Math.abs(top.y-H) < .25);
    const button = v.point({
        x: W/2 + v.dx + (670 - W/2)*v.scale,
        y: H/2 + v.dy - (H/2+v.extra/2 - 59)*v.scale,
    });
    ok(Math.abs(button.x-670) < 1e-6 && Math.abs(button.y*(H+v.extra)/H - 59) < 1e-6);
    v.fit(375, 667, {left:0,right:0,top:80,bottom:10});
    equal(v.scale,1);
});

function unlocked() {
    const g = new Game();
    ok(g.build(0) && g.build(2));
    g.coins = 4_321;
    g.cash = 500_000;
    return g;
}

test('the native board, workshop, dialog and tabs remain live on short and tall screens', () => {
    for (const pad of [0, 289, 466]) {
        const {p, labels, images} = recorder();
        const play = new Play({save() {}, music() {}, sound() {}}, unlocked().save());
        play.extraHeight = () => pad;
        function draw() {
            labels.clear(); images.length = 0;
            play.tick(.15);
            play.render(p);
        }
        function tap(x: number, y: number) {
            const v = y * H / (H + pad);
            play.down(x, v); play.up(x, v); draw();
        }
        draw();
        ok(images.includes('tray') && images.some(k => k.startsWith('tile')));
        tap(75, 1275+pad);
        ok(play.inWorkshop);
        for (const id of ['works/horizon', 'works/meadow', 'works/ground0', 'works/machine0-1', 'works/bucketPack', 'works/granary', 'works/shipping'])
            ok(images.includes(id), id);
        tap(686,45);
        ok(labels.has('设置') && images.includes('book3'));
        tap(...labels.get('×')!);
        tap(678, 1275+pad);
        ok(!play.workshopVisible && images.includes('tray'));
        tap(...labels.get('今日需求')!);
        ok(labels.has('黄油爆米花') && labels.has('需求等级'));
        tap(...labels.get('×')!);
        ok(images.includes('tray'));
        ok(!['发', '射', '器'].some(label => labels.has(label)));
        tap(724, 524 + play.boardInset);
        ok(play.headerVisible && images.includes('tray'));
    }
});

test('all three tabs share a wallet and preserve the farm location, bag and zoom', async () => {
    for (const pad of [0, 466]) {
        const v = new Viewport();
        if (pad) v.fitDouyin(W, H + pad);
        const play = new Play({ save() {}, music() {}, sound() {} }, unlocked().save(), v);
        const farm = new FarmScreen(v, play, async () => {});
        play.openFarm = () => { void farm.enter(); };
        const r = recorder(farmArt);
        function draw() {
            r.clear();
            if (farm.active) farm.render(r.stage, r.p);
            else play.render(r.p);
        }
        function tap(label: string) {
            draw();
            const point = r.labels.get(label);
            ok(point, label);
            const [x, y] = point, input = farm.active ? farm : play;
            const top = y * H / (H + pad);
            input.down(x, top);
            input.up(x, top);
        }
        const amount = '4,321', cash = '500,000';
        draw();
        const coin = r.sprites.find(s => s.sprite === 'icons0' && s.y < 90);
        const boardBalance = r.labels.get(amount);
        ok(boardBalance && !r.labels.has(cash));
        ok(r.labels.has('第 1 天') || r.labels.has('第1天 0/' + play.game.orderList.length));
        const tabs = ['农 庄', '工 厂', '合 成'];
        const centers = tabs.map(s => r.labels.get(s));
        ok(coin && centers.every(Boolean));
        tap('工 厂');
        draw();
        const sharedCoin = r.sprites.find(s => s.sprite === 'icons0' && s.y < 90);
        const balance = r.labels.get(amount), cashBalance = r.labels.get(cash);
        ok(sharedCoin && balance && cashBalance);
        ok(centers[0]![0] < centers[1]![0] && centers[1]![0] < centers[2]![0]);
        for (const id of [0, 2, 1, 2, 0, 1]) {
            tap(tabs[id]);
            await Promise.resolve();
            draw();
            equal(farm.active, id === 0);
            equal(play.inWorkshop, id === 1);
            deepStrictEqual(r.sprites.find(s => s.sprite === 'icons0' && s.y < 90), id === 2 ? coin : sharedCoin);
            deepStrictEqual(r.labels.get(amount), id === 2 ? boardBalance : balance);
            deepStrictEqual(r.labels.get(cash), id === 2 ? undefined : cashBalance);
            deepStrictEqual(tabs.map(s => r.labels.get(s)), centers);
            const active = r.sprites.find(s => s.sprite === 'wood1' && s.y > H + pad - 123);
            ok(active && Math.abs(active.x - centers[id]![0]) < 1);
            tap(amount);
            draw();
            equal(r.labels.has(amount + ' 金币'), !farm.active);
            if (id !== 2) {
                tap(cash);
                draw();
                equal(r.labels.has(cash + ' 钞票'), !farm.active);
            }
            equal(play.game.cash, 500000);
            equal(play.game.coins, 4321);
        }
        tap('农 庄');
        farm.magnify(1.25 / overviewScale);
        // The corn intake must exist before raw crops can enter the bag.
        play.game.farm.fields[0].line.mill = true;
        farm.key('a', true);
        for (let i = 0; i < 40; ++i) farm.tick(.05);
        farm.key('a', false);
        for (let i = 0; i < 28; ++i) farm.tick(.05);
        const f = play.game.farm, position = { ...f.player }, bag = f.pack;
        ok(bag > 0);
        // Carried produce only earns cash on delivery.
        for (const tab of ['工 厂', '合 成', '农 庄']) {
            tap(tab);
            draw();
            deepStrictEqual(r.labels.get(amount), tab === '合 成' ? boardBalance : balance);
            deepStrictEqual(r.labels.get(cash), tab === '合 成' ? undefined : cashBalance);
            deepStrictEqual(f.player, position);
            equal(f.pack, bag);
        }
        ok(r.sprites.some(s => s.sprite === 'farm20' && s.width === 84 * 1.25));
        ok(!r.labels.has('返回') && !r.images.includes('farm33'));
    }
});

test('tabs work before the farm finishes loading and during workshop retries', async () => {
    const v = new Viewport(), r = recorder(farmArt);
    const play = new Play({ save() {}, music() {}, sound() {} }, undefined, v);
    let ready!: () => void, loads = 0, retries = 0;
    const farm = new FarmScreen(v, play, () => new Promise<void>(resolve => { ++loads; ready = resolve; }));
    play.openFarm = () => { void farm.enter(); };
    function draw() {
        r.clear();
        if (farm.active) farm.render(r.stage, r.p);
        else play.render(r.p, play.workshopVisible ? { failed: !retries, retry: () => { ++retries; } } : undefined);
    }
    function tap(label: string) {
        const point = r.labels.get(label);
        ok(point, label);
        const screen = farm.active ? farm : play;
        screen.down(...point);
        screen.up(...point);
        draw();
    }
    draw();
    tap('农 庄');
    ok(r.labels.has('正在打开农庄…'));
    tap('工 厂');
    ok(r.labels.has('工厂画面加载失败'));
    tap('重新加载');
    equal(retries, 1);
    ok(r.labels.has('正在准备工厂…'));
    tap('合 成');
    ready();
    await Promise.resolve();
    draw();
    ok(!farm.active && r.images.includes('tray'));
    tap('农 庄');
    ok(r.images.includes('farm34'));
    equal(loads, 1);
});

test('the factory and its stock panels can render before the board and customers download', () => {
    const play = new Play({ save() {}, music() {}, sound() {} }, Game.preset('complete').save());
    play.openFarm = () => {};
    const r = recorder();
    const bundles = ['resources', 'production', 'workshop'] as const;
    const sheets = new Set<string>(bundles.flatMap(name => [...grids[name]]));
    const frames = new Set(bundles.flatMap(name => Object.keys(bundleArt[name])));
    function draw() {
        r.clear();
        play.render(r.p);
        for (const id of r.images)
            ok(frames.has(id) || sheets.has(id.replace(/\d+$/, '')), 'missing on first visit: ' + id);
    }
    play.selectPage('factory');
    draw();
    for (const id of [0, 1, 2, 8, 14, 16, 18, 19]) {
        play.floor.panel = { id, product: 13 };
        draw();
    }
});

test('an empty dispenser can return to the board if the focused factory fails to load', () => {
    const play = new Play({ save() {}, music() {}, sound() {} }, unlocked().save());
    play.openFarm = () => {};
    const r = recorder();
    play.render(r.p);
    play.down(cx(center), cy(center));
    play.up(cx(center), cy(center));
    ok(play.workshopVisible && play.floor.panel?.id === 2);
    r.clear();
    play.render(r.p, { failed: true, retry() {} });
    ok(r.labels.has('重新加载'));
    const tab = r.labels.get('合 成')!;
    play.down(...tab);
    play.up(...tab);
    equal(play.currentPage, 'board');
    equal(play.floor.panel, undefined);
});

test('factory icons preserve the two base products and the twelve board product IDs', () => {
    const r = recorder();
    for (let i = 0; i < 10; ++i) supplyIcon(r.p, i, 80, 80, 48);
    deepStrictEqual(r.images, [
        'harvest72', 'works/grain', 'harvest73', 'harvest74', 'harvest75', 'harvest76',
        'harvest77', 'harvest78', 'works/plainPopcorn', 'works/plainRice',
    ]);
    for (let i = 0; i < 6; i++) {
        r.clear();
        factoryGoodsArt(r.p, 2 + i, 6, 100, 100, 80);
        factoryGoodsArt(r.p, 8 + i, 6, 100, 100, 80);
        deepStrictEqual(r.images, ['harvest' + (10 * i + 5), 'works/rice' + i + '-6']);
    }
});

test('missing ingredients appear on the machine and its recipe panel without starting production', () => {
    const play = new Play({ save() {}, music() {}, sound() {} }, unlocked().save(), new Viewport());
    play.openFarm = () => {};
    const factory = play.game.factory, r = recorder();
    factory.state.supplies.fill(0);
    play.tick(120);
    play.render(r.p);
    ok(r.labels.has('农 庄') && !r.labels.has('缺玉米'));
    play.selectPage('factory');
    r.clear();
    play.render(r.p);
    equal(factory.maxFill(0), 0);
    equal(factory.totalStock, 0);
    ok(r.labels.has('缺料') && !r.labels.has('前往农庄'));
    const gear = r.sprites.find(s => s.sprite === 'works/settings' || s.sprite === 'works/settingsSmall');
    ok(gear);
    play.down(gear.x, gear.y);
    play.up(gear.x, gear.y);
    r.clear();
    play.render(r.p);
    ok(r.labels.has('前往农庄'));
    ok([...r.labels.keys()].some(label => label.startsWith('缺') && /玉米|牛奶/.test(label)));
    equal(factory.totalStock, 0);
});

test('the farm and factory keep producing across tabs without replaying warehouse popups', async t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const pad of [0, 466]) {
        const viewport = new Viewport();
        viewport.fitDouyin(W, H + pad);
        const start = unlocked();
        start.factory.deliverSupplies([2, 0, 0, 0, 0, 0, 0, 0]);
        ok(start.factory.fill(0, 2));
        let saved = start.save(), loads = 0;
        const play = new Play({ save(s) { saved = s; }, music() {}, sound() {} }, saved, viewport);
        const farm = new FarmScreen(viewport, play, async () => { ++loads; });
        play.openFarm = () => { void farm.enter(); };
        const r = recorder(farmArt);
        function draw() {
            r.clear();
            if (farm.active) farm.render(r.stage, r.p);
            else play.render(r.p);
        }
        function tap(label: string | Point) {
            draw();
            const screen = farm.active ? farm : play;
            const point = typeof label === 'string' ? r.labels.get(label) : label;
            ok(point, String(label));
            const [x,y] = point, v = y * H / (H + pad);
            screen.down(x, v);
            screen.up(x, v);
        }
        tap('工 厂');
        play.tick(3.1);
        draw();
        ok(r.labels.has('+2'));
        const g = play.game, factory = g.factory;
        equal(g.supplies[8], 2);
        ok(factory.fill(2, 2));
        tap('公共库存');
        draw();
        equal(play.floor.panel?.id, 18);
        ok(r.labels.has('前往农庄'));
        tap('前往农庄');
        await Promise.resolve();
        ok(farm.active);
        equal(factory.totalStock, 0);
        // One farm box completes while the two factory jobs are in progress.
        const line = g.farm.fields[0].line;
        line.mill = line.packer = true;
        line.packing = 10;
        farm.tick(30);
        draw();
        equal(factory.totalStock, 2);
        equal(g.supplies[0], 10);
        equal(g.cash, 500020);
        ok(r.labels.has('+20'));
        tap('工 厂');
        draw();
        ok(!farm.active && play.inWorkshop && !play.floor.panel);
        ok(!r.labels.has('+2') && !r.labels.has('+20'));
        const restored = new Game(saved);
        ok(!restored.loadFailed);
        equal(restored.factory.totalStock, 2);
        equal(restored.cash, g.cash);
        deepStrictEqual(restored.board, g.board);
        tap('合 成');
        draw();
        const stock = r.sprites.find(s => s.sprite === 'stockDigits2' && s.x === cx(center));
        ok(stock && Math.abs(stock.y - cy(center) - play.boardInset - 29) < 1);
        tap([cx(center), cy(center) + play.boardInset]);
        equal(factory.totalStock, 1);
        const placed = g.board.find(c => c?.kind === 'goods');
        deepStrictEqual(placed, { kind: 'goods', product: 0, level: 1 });
        tap('农 庄');
        tap('合 成');
        draw();
        ok(!farm.active && !play.workshopVisible);
        equal(loads, 1);
        deepStrictEqual(new Game(saved).board, g.board);
        ok(r.images.includes('tray') && !r.images.some(id => id.startsWith('works/')));
    }
});

test('construction replaces the plan with the right machine and selects the current hall and belts', () => {
    const g = new Game(), factory = g.supply;
    const camera = new FactoryCamera(), r = recorder();
    const seen = new Set<number>();
    function render(pending?: number) {
        const stage = factory.state.stage;
        const view = camera.view(1211, stage);
        const scene: Scenery = { factory, view, stations: stations(factory, pending), time: .4,
            motion: new WorkshopMotion(), packing: new PackingFeedback(), beltTravel: [0, 0] };
        r.clear();
        r.p.workshop!(scene);
        deepStrictEqual(r.images.filter(k => k.startsWith('works/ground')), ['works/ground' + stage]);
        const belts = Number(factory.state.open[16]) + Number(factory.state.open[17]);
        const path = 'works/track' + Math.max(0, stage - 1);
        equal(r.images.filter(id => id === path).length, belts);
        equal(r.images.filter(id => id === 'works/spur').length, g.deepCount);
        seen.add(stage);
    }
    for (let day = 1; day <= 68; ++day) {
        while (g.blueprint !== undefined) {
            const id = g.blueprint;
            const previous = factory.state.stage;
            const planned = stations(factory, id).find(s => s.id === id);
            // The sixth popcorn line has no slot until construction expands the hall.
            if (id === 7 && previous === 2) equal(planned, undefined);
            else ok(planned?.pending);
            render(id);
            equal(r.images.includes('works/plan'), !!planned);
            ok(g.build(id));
            render();
            ok(!r.images.includes('works/plan'));
            const installed = stations(factory).find(s => s.id === id)!;
            ok(!installed.pending);
            if (previous === factory.state.stage) deepStrictEqual(installed, { ...planned, pending: false });
            const sprite = machineModel(id, 0);
            ok(r.images.includes('works/' + sprite), sprite);
        }
        for (const order of g.current()) {
            if (!g.ready(order)) ok(g.prepareTicket(order));
            ok(g.deliver(order));
        }
        ok(g.confirmDay());
    }
    deepStrictEqual([...seen], [0, 1, 2, 3]);
    equal(g.deepCount, 12);
});
