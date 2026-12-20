import { test } from 'node:test';
import { equal, ok, deepStrictEqual } from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { basename } from 'node:path';
import sharp from 'sharp';
import { sources } from '../tools/generators/static-art.cjs';
import { Game } from '../assets/scripts/Game';
import { Play } from '../assets/scripts/Play';
import { texturePages } from '../assets/scripts/Decor';
import { grids, type ArtName } from '../assets/scripts/ArtBundles';
import { atlas, portrait } from '../assets/scripts/Paint';
import { farmArt } from '../assets/scripts/farm/FarmView';
import { FarmScreen } from '../assets/scripts/farm/FarmScreen';
import { boardArt, bundleArt, index, recorder, workshopArt } from './cocosDrawing';
import { Viewport, W, H } from '../assets/scripts/Viewport';
import { FactoryCamera, stations } from '../assets/scripts/workshop/FactoryMap';
import type { Point, Scenery } from '../assets/scripts/workshop/FactoryMap';
import { PRODUCTS, maxRank } from '../assets/scripts/workshop/Factory';
import { recipes } from '../assets/scripts/workshop/WorkshopLayout';
import { customerCodes, orders } from '../assets/scripts/Config';

test('every active customer maps to the matching cell of the 18-portrait sheet', () => {
    const layout = 'RBDFL-' + 'NH-TG-' + 'UV-Q-J';
    const file = readFileSync('assets/collection/customers.png');
    deepStrictEqual(atlas.customers, [6, 3]);
    equal(file.readUInt32BE(16) / 6, file.readUInt32BE(20) / 3);
    equal(layout.replace(/-/g, ''), customerCodes);
    const { p, images } = recorder();
    for (let i = 0; i < customerCodes.length; i++) portrait(p, i, 0, 0, 100);
    deepStrictEqual(images, [...customerCodes].map(code => 'customers' + layout.indexOf(code)));
    ok(!Object.keys(index).some(id => /^face\d+$/.test(id)));
});

test('a ready order keeps the same customer portrait on the ticket and in the receipt', () => {
    const play = new Play({save() {}, music() {}, sound() {}});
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
    ok(r.labels.has('东街第一站'));
    ok(r.sprites.some(s => s.sprite === 'customers0' && s.y > 200));
});

test('each product and machine has one matching master sheet under a stable name', () => {
    const keys = recipes.map(recipe => recipe.key);
    equal(new Set(keys).size, PRODUCTS.length);
    const sheets = (dir: string) => readdirSync(dir).filter(file => file.endsWith('.png')).sort();
    deepStrictEqual(sheets('art/board/products').filter(file => file !== 'product-level-badges.png'),
        keys.map(key => key + '.png').sort());
    deepStrictEqual(sheets('art/workshop/machines'), keys.map(key => key + '-machine.png').sort());
});

test('directly exported textures match their editable sources', () => {
    for (const bundle of Object.keys(sources)) {
        for (const file of sources[bundle]) {
            const original = readFileSync('art/' + file);
            const output = readFileSync('assets/' + bundle + '/' + basename(file));
            ok(original.equals(output), file + ' differs from its export. Run npm run art:all');
        }
    }
});

test('harvest rows 7–10 preserve all pixels of the standalone item sheet', async () => {
    const items = await sharp('art/board/items/harvest-items.png')
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const width = atlas.harvest[0] * 160, height = 4 * 160;
    deepStrictEqual([items.info.width, items.info.height], [width, height]);
    const rows = await sharp('assets/production/harvest.png')
        .extract({ left: 0, top: 6 * 160, width, height }).ensureAlpha().raw().toBuffer();
    ok(rows.equals(items.data));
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
    for (const id of ['spine1', 'track0-1', 'horizon', 'meadow', 'site5', 'pot1']) ok(workshopArt['works/' + id], id);
    const sizes = new Map<string, Point>();
    const frames = new Set<string>();
    for (const [name, entries] of Object.entries(bundleArt)) {
        const dir = 'assets/' + name + '/', files = readdirSync(dir);
        for (const page of texturePages(entries)) {
            ok(!sizes.has(page), 'duplicate texture page ' + page);
            const file = files.find(file => file.startsWith(page + '.') && /\.(png|jpg|webp)$/.test(file));
            ok(file, page);
            const { width, height } = await sharp(dir + file).metadata();
            const max = page === 'ring-land' ? 4096 : 2048;
            ok(width <= max && height <= max, page);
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
    g.done = ['R1'];
    g.coins = 1_200_000;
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
        tap(678, 1275+pad);
        ok(play.inWorkshop);
        for (const id of ['works/horizon','works/meadow','works/spine1','works/pot1','works/machine0-1','works/track0-1','works/site1','works/plan'])
            ok(images.includes(id), id);
        tap(686,45);
        ok(labels.has('设置') && images.includes('book3'));
        tap(...labels.get('×')!);
        tap(75,1275+pad);
        ok(!play.workshopVisible && images.includes('tray'));
        tap(520,45);
        ok(labels.has('街坊图鉴') && images.includes('book0'));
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
        const amount = '1,200,000';
        draw();
        const coin = r.sprites.find(s => s.sprite === 'icons0' && s.y < 90);
        const balance = r.labels.get(amount);
        const tabs = ['合 成', '工 厂', '农 庄'];
        const centers = tabs.map(s => r.labels.get(s));
        ok(coin && balance && centers.every(Boolean));
        for (const id of [2, 1, 0, 1, 2, 0]) {
            tap(tabs[id]);
            await Promise.resolve();
            draw();
            equal(farm.active, id === 2);
            equal(play.inWorkshop, id === 1);
            deepStrictEqual(r.sprites.find(s => s.sprite === 'icons0' && s.y < 90), coin);
            deepStrictEqual(r.labels.get(amount), balance);
            deepStrictEqual(tabs.map(s => r.labels.get(s)), centers);
            const active = r.sprites.find(s => s.sprite === 'wood1' && s.y > H + pad - 123);
            ok(active && Math.abs(active.x + 37 - centers[id]![0]) < 1);
            tap(amount);
            draw();
            equal(r.labels.has('取货、合成和交付都能赚金币'), id !== 2);
        }
        tap('农 庄');
        farm.magnify(1.25);
        farm.key('s', true);
        for (let i = 0; i < 45; ++i) farm.tick(.05);
        farm.key('s', false);
        const f = play.game.farm, position = { ...f.player }, bag = f.pack;
        ok(bag > 0);
        const label = (1_200_000 + bag).toLocaleString('en-US');
        for (const tab of ['工 厂', '合 成', '农 庄']) {
            tap(tab);
            draw();
            ok(r.labels.has(label));
            deepStrictEqual(f.player, position);
            equal(f.pack, bag);
        }
        equal(r.sprites.find(s => s.sprite === 'farm16')?.width, 71 * 1.25);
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

test('missing ingredients leave the farm tab unmarked and the workshop shows the shortage', () => {
    const play = new Play({ save() {}, music() {}, sound() {} }, undefined, new Viewport());
    play.openFarm = () => {};
    const factory = play.game.factory, r = recorder();
    factory.state.supplies.fill(0);
    play.tick(120);
    play.render(r.p);
    play.tick(30);
    r.clear();
    play.render(r.p);
    const flow = factory.flow()!;
    equal(flow.device, 'feed');
    equal(flow.title, '缺玉米、鲜奶');
    ok(r.labels.has('农 庄') && !r.labels.has(flow.title));
    play.selectPage('factory');
    r.clear();
    play.render(r.p);
    ok(r.labels.has(flow.title + ' · ' + flow.detail));
    ok(![...r.labels.keys()].some(s => s.includes('去农庄')));
});

test('visiting the farm from the workshop preserves live stock and returns to the workshop without stale feedback', async t => {
    t.mock.method(Date, 'now', () => 100000);
    for (const pad of [0, 466]) {
        const viewport = new Viewport();
        viewport.fitDouyin(W, H + pad);
        const start = unlocked();
        start.factory.deliverSupplies(Array(7).fill(250));
        ok(start.buy(1, 'repair') && start.buy(0, 'speed') && start.buy(1, 'speed'));
        start.advance(250);
        let saved = start.save(), loads = 0;
        const play = new Play({ save(s) { saved = s; }, music() {}, sound() {} }, saved, viewport);
        const farm = new FarmScreen(viewport, play, async () => { ++loads; });
        play.openFarm = () => { void farm.enter(); };
        const r = recorder(farmArt);
        function tap(label: string) {
            r.clear();
            const screen = farm.active ? farm : play;
            if (farm.active) farm.render(r.stage, r.p);
            else play.render(r.p);
            const point = r.labels.get(label);
            ok(point, label);
            const [x,y] = point, v = y * H / (H + pad);
            screen.down(x, v);
            screen.up(x, v);
        }
        tap('工 厂');
        const factory = play.game.factory;
        ok(factory.queuedForPack().length);
        play.packing.begin(factory);
        ok(play.packing.progress);
        tap('农庄原料仓');
        tap('农庄  ›');
        await Promise.resolve();
        ok(farm.active);
        equal(play.packing.progress, undefined);
        const before = factory.totalStock;
        farm.tick(30);
        ok(factory.totalStock > before);
        tap('工 厂');
        ok(!farm.active && play.inWorkshop && !play.floor.panel);
        const restored = new Game(saved);
        ok(!restored.loadFailed);
        equal(restored.factory.totalStock, factory.totalStock);
        deepStrictEqual(restored.board, play.game.board);
        tap('合 成');
        tap('农 庄');
        tap('合 成');
        ok(!farm.active && !play.workshopVisible);
        equal(loads, 1);
    }
});

test('each repair animates only its conveyor and subsequent frames keep all opened lines', () => {
    const g = unlocked(), factory = g.factory;
    for (const id of PRODUCTS.slice(1)) {
        if (id > 1) g.done = orders.filter(o => o.stage < id).map(o => o.id);
        ok(g.buy(id, 'repair'));
        const camera = new FactoryCamera();
        camera.enter(factory);
        const state: Scenery = {factory, stations: stations(factory), view: camera.view(1081),
            cargo: [{product:id, level:1, x:0, y:0, size:48, lit:true}], time:.34, next:g.nextProduct, repairable:false,
            changed:{product:id, device:'repair', upgrade:'repair', start:0, stock:8, detail:''}};
        const r = recorder();
        r.p.workshop!(state);
        equal(r.masks, id % 2 ? 2 : 3);
        ok(r.images.includes('works/track' + id + '-1') && r.images.includes('works/machine' + id + '-1'));
        r.clear();
        state.time = 2;
        r.p.workshop!(state);
        equal(r.masks, 0);
        equal(r.images.filter(k => k.startsWith('works/track')).length, id+1);
        equal(r.images.filter(k => k === 'works/plan').length, Number(id < 5));
        equal(r.images.filter(k => k === 'works/pot1').length, id+1);
    }
});

test('each product and grade has a chamber illustration and a live product sample', () => {
    const {p,images} = recorder();
    for (const id of PRODUCTS) for (let rank=1; rank<=maxRank; ++rank) {
        images.length = 0;
        p.mergerPreview!(id,rank,100,250,82);
        ok(images.includes('works/pot'+rank) && images.some(k => /^harvest\d+$/.test(k)));
    }
});
