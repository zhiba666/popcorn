import { test } from 'node:test';
import { equal, ok, deepStrictEqual, throws } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import { Game } from '../cocos/assets/scripts/Game';
import { Play } from '../cocos/assets/scripts/Play';
import { counterPaint, texturePages, type SkinAtlas } from '../cocos/assets/scripts/Decor';
import { bundleOf, decodeMiB, grids, groupAtlas, PageArt, type ArtName, type ArtGroup } from '../cocos/assets/scripts/ArtBundles';
import { atlas, goodsFrame, goodsScale, portrait, supplyIcon, factoryGoodsArt } from '../cocos/assets/scripts/Paint';
import { defaultFarmScale, farmArt } from '../cocos/assets/scripts/farm/FarmView';
import { FarmScreen } from '../cocos/assets/scripts/farm/FarmScreen';
import { layout as farmMap } from '../cocos/assets/scripts/farm/FarmMap';
import { boardArt, bundleArt, index, recorder, workshopArt } from './cocosDrawing';
import { DockMotion, drawTabs, tabCenter, tabTop } from '../cocos/assets/scripts/ui/Navigation';
import { Viewport, W, H } from '../cocos/assets/scripts/Viewport';
import { controlsAt, FactoryCamera, screen, stations } from '../cocos/assets/scripts/workshop/FactoryMap';
import type { Point, Scenery } from '../cocos/assets/scripts/workshop/FactoryMap';
import { cx, cy } from '../cocos/assets/scripts/board/BoardMotion';
import { WorkshopMotion } from '../cocos/assets/scripts/workshop/WorkshopMotion';
import { Factory, spacing } from '../cocos/assets/scripts/workshop/Factory';
import { PackingFeedback } from '../cocos/assets/scripts/workshop/PackingFeedback';
import { beltPath, benchTurn, cargoHeight, cargoPath, depthScale, feedRamp, flavour, housingFlip, machineModel, maxLevel, stationPoint } from '../cocos/assets/scripts/workshop/WorkshopLayout';
import { center, customerCodes, maxGoodsLevel, productTitles } from '../cocos/assets/scripts/Config';
import { checkPacking } from '../tools/review/textures';

test('atlas frames may share a trim or have a parent but cannot sample a neighbouring sprite', () => {
    const art = Object.assign({}, ...Object.values(bundleArt));
    checkPacking(art);
    const valid: SkinAtlas = {
        parent: { page: 'shared', rect: [0, 0, 80, 100] },
        lip: { page: 'shared', rect: [20, 0, 40, 8] },
        next: { page: 'shared', rect: [80, 0, 40, 80] },
    };
    checkPacking({ ...valid, another: { page: 'extra', rect: [76, 0, 40, 80] } });
    throws(() => checkPacking({ ...valid, wing: { page: 'shared', rect: [79, 72, 52, 24] } }),
        /Overlapping frames on shared: wing and parent/);
});

test('day one still awards gene items without adding an upgrade shortcut to the board', () => {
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
    equal(play.game.genes, 10);
    ok(!r.labels.has('基因改造') && !r.images.includes('navigation1'));
});

test('every active customer maps to the matching cell of the 18-portrait sheet', () => {
    const layout = 'RBDFLA' + 'NHCTGE' + 'UVIQKJ';
    const file = readFileSync('cocos/assets/collection/customers.png');
    deepStrictEqual(atlas.customers, [6, 3]);
    equal(file.readUInt32BE(16) / 6, file.readUInt32BE(20) / 3);
    equal(layout, customerCodes);
    const { p, images } = recorder();
    for (let i = 0; i < customerCodes.length; i++) portrait(p, i, 0, 0, 100);
    deepStrictEqual(images, [...customerCodes].map(code => 'customers' + layout.indexOf(code)));
    ok(!Object.keys(index).some(id => /^face\d+$/.test(id)));
});

test('unfinished tickets keep the customer centered and the payout aligned with the tray on a full or empty board', () => {
    const play = new Play({save() {}, music() {}, sound() {}});
    const r = recorder();
    for (const full of [false, true]) {
        if (full) play.game.board = play.game.board.map(item => item ?? { kind: 'goods', product: 0, level: 1 });
        r.clear();
        play.render(r.p);
        ok(!r.labels.has('待补') && !r.labels.has('腾格'));
        const faces = r.sprites.filter(s => s.sprite.startsWith('customers') && s.y < 200);
        equal(faces.length, 1);
        const dish = r.sprites.find(s => s.sprite === 'harvest2' && s.y < 277);
        const coin = r.sprites.find(s => s.sprite === 'icons0' && s.y > 80);
        ok(dish && coin);
        equal(dish.x, 375);
        const tray = r.sprites.find(s => s.sprite === 'orderSlip' && s.y < 277);
        const plate = r.sprites.find(s => s.sprite === 'stockPlate0' && s.y < 277);
        ok(tray && plate);
        equal(faces[0].x, tray.x);
        equal(plate.x + plate.width / 2, tray.x + tray.width / 2);
        ok(faces[0].y < dish.y);
        ok(coin.x > faces[0].x && coin.y < dish.y);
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
    ok(!r.labels.has('交付'));
    play.game.board[24] = { kind: 'goods', product: 0, level: 3 };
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

// Decode once per page. Fingerprints cover a single cell's RGBA rows, so
// moving a grid or changing PNG compression leaves its identity intact.
async function frameReader(bundle: ArtName, page: string) {
    const { data, info } = await sharp('cocos/assets/' + bundle + '/' + page + '.png')
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    equal(info.channels, 4);
    return (label: string, [x,y,w,h] = [0,0,info.width,info.height], [cols,rows] = [1,1], slot = 0) => {
        const width = w / cols, height = h / rows;
        const left = x + slot % cols * width, top = y + Math.floor(slot / cols) * height;
        ok([left, top, width, height, slot].every(Number.isInteger) && slot >= 0 && slot < cols * rows, label);
        ok(width > 0 && height > 0, label);
        ok(left >= 0 && top >= 0 && left + width <= info.width && top + height <= info.height, label);
        const hash = createHash('sha256');
        let visible = 0;
        for (let row = top; row < top + height; row++) {
            const start = 4 * (row * info.width + left);
            const pixels = data.subarray(start, start + width * 4);
            hash.update(pixels);
            for (let i = 3; i < pixels.length; i += 4) if (pixels[i] >= 128) ++visible;
        }
        ok(visible > width * height * .1 && visible < width * height, label + ' silhouette');
        return hash.digest('hex').slice(0, 12);
    };
}

test('both product series have distinct playable frames for every grade and motor tier', async () => {
    const harvest = bundleArt.production.harvest;
    const popcorn = await frameReader('production', harvest.page);
    const rice = await frameReader('board-rice', 'riceCakes');
    const motors = {
        moving0: await frameReader('workshop', 'moving0'),
        moving1: await frameReader('workshop-extra', 'moving1'),
    };
    const [grades, flavours] = atlas.riceCakes;
    equal(grades, maxGoodsLevel);
    equal(flavours * 2, productTitles.length);
    const seen = new Set<string>();
    for (const [id, title] of productTitles.entries()) {
        const row = id % flavours;
        for (let grade = 1; grade <= grades; grade++) {
            const slot = goodsFrame(row, grade), label = title + ' grade ' + grade;
            const pixels = id < flavours ? popcorn(label, harvest.rect, atlas.harvest, slot) :
                rice(label, undefined, atlas.riceCakes, slot);
            ok(!seen.has(pixels), label);
            seen.add(pixels);
        }
        for (let tier = 1; tier <= maxLevel; tier++) {
            const key = machineModel(id + 2, (tier - 1) * 2);
            equal(key, (id < flavours ? 'machine' : 'press') + row + '-' + tier);
            const entry = workshopArt['works/' + key];
            ok(entry && (entry.page === 'moving0' || entry.page === 'moving1'), key);
            const pixels = motors[entry.page](key, entry.rect);
            ok(!seen.has(pixels), key);
            seen.add(pixels);
        }
    }
    equal(seen.size, productTitles.length * (maxGoodsLevel + maxLevel));
});

test('the compact icon grid preserves the cash sprite and updated popcorn shop landmark', async () => {
    const {page, rect} = bundleArt.resources.icons;
    const icon = await frameReader('resources', page);
    deepStrictEqual(rect.slice(2), [640, 320]);
    const expected = ['3cc7a309b712', '63da13f2a8df', '14f2014f05ee', '6e6f23fb22e2',
        '1b85467856b3', 'b155d645ac60', 'a933eb95b824', 'b45246577db9'];
    for (const [i, pixels] of expected.entries())
        equal(icon('icon ' + i, rect, atlas.icons, i), pixels, i === 1 ? 'cash' : 'icon ' + i);
    const stations = sharp('cocos/assets/farm/farm-controls.png');
    for (const id of ['farm36', 'stationActive', 'rgBasket']) {
        equal(bundleArt.farm[id].page, 'farm-controls');
        const [left, top, width, height] = bundleArt.farm[id].rect;
        ok((await stations.clone().extract({ left, top, width, height })
            .extractChannel('alpha').raw().toBuffer()).some(Boolean), id);
    }
});

// Compare at display size to allow for the independent palettes of the packed pages.
async function matchArt(a: sharp.Sharp, b: sharp.Sharp, label: string, size?: [number, number]) {
    const preview = (image: sharp.Sharp) => (size ?
        image.resize(size[0], size[1], { fit: 'fill' }) : image.resize(48, 48)).flatten({ background: '#fff3ce' }).raw().toBuffer();
    const [actual, expected] = await Promise.all([preview(a), preview(b)]);
    equal(actual.length, expected.length);
    const error = actual.reduce((sum, v, i) => sum + Math.abs(v - expected[i]), 0) / actual.length;
    ok(error < 5, label + ' mean channel error ' + error);
}

test('the shared close button keeps the illustrated cross without loading a workshop sheet', async () => {
    const { page, rect } = bundleArt.resources.uiClose;
    equal(page, 'nav0');
    ok(!('works/dismiss' in workshopArt));
    const read = await frameReader('resources', page);
    equal(read('shared close button', rect), 'fc8c5965a50d');
});

test('factory supplies use the eight farm icons in stock order and keep the farm tab separate', async () => {
    const {page,rect:[x,y,w,h]} = bundleArt.production.harvest;
    const sheet = sharp('cocos/assets/production/' + page + '.png');
    deepStrictEqual([w, h], atlas.harvest.map(n => n * 160));
    const cell = (col: number) => sheet.clone()
        .extract({ left: x + col * 160, top: y + 7 * 160, width: 160, height: 160 });
    const farmOrder = [0, 4, 1, 2, 3, 5, 6, 7]; // Corn, rice, milk, cane, berry, nut, wheat, cocoa.
    for (const [i, area] of farmOrder.entries()) {
        const { page, rect: [left, top, width, height] } = farmArt['farmCrop' + area];
        await matchArt(cell(i + 2), sharp('cocos/assets/farm/' + page + '.png')
            .extract({ left, top, width, height }), 'ingredient ' + i);
    }
    const nav = bundleArt.resources.navigation;
    const tab = await frameReader('resources', nav.page);
    equal(tab('farm tab', nav.rect, atlas.navigation, 3), 'de2b28ffd41f');
    equal(tab('factory tab', nav.rect, atlas.navigation, 0), 'c6c00a0c8b45');
    equal(tab('brass rail', bundleArt.resources.mainRail.rect), '26206a7242a9');
    ok(!('harvest79' in bundleArt.resources));
    const alpha = await sheet.extract({left:x,top:y,width:w,height:h}).extractChannel('alpha').raw().toBuffer();
    const visible = new Set<number>();
    for (let i = 0; i < alpha.length; ++i) if (alpha[i] > 128)
        visible.add(Math.floor(i / (1600 * 160)) * 10 + Math.floor(i % 1600 / 160));
    equal(visible.size, 80);
});

test('all factory rice cake grades match the same flavours and levels on the board', async () => {
    const board = sharp('cocos/assets/board-rice/riceCakes.png');
    const hud = sharp('cocos/assets/workshop/hud0.png');
    for (let row = 0; row < 6; row++) for (let level = 1; level <= 6; level++) {
        const sprite = 'works/rice' + row + '-' + level;
        const [left, top, width, height] = workshopArt[sprite].rect;
        await matchArt(hud.clone().extract({ left, top, width, height }),
            board.clone().extract({ left: (level - 1) * 160, top: row * 160, width: 160, height: 160 }), sprite);
    }
});

test('the first farm stays playable at the same scale before and after scenery loads', async () => {
    equal(defaultFarmScale, .768);
    const host = { game: new Game(), cue() {}, persist() {}, selectPage() {} };
    const screen = new FarmScreen(new Viewport(), host, async () => {});
    screen.sceneReady = false;
    await screen.enter();
    const r = recorder({ ...bundleArt.farm, ...bundleArt['farm-work'] });
    const draw = () => {
        r.clear();
        screen.render(r.stage, r.p);
        ok(screen.ready);
        ok(r.images.every(id => !(id in bundleArt['farm-scene']) && !(id in bundleArt['farm-extra'])));
        equal(r.sprites.find(s => s.sprite === 'farm16')?.width, 84 * defaultFarmScale);
    };
    draw();
    const farm = host.game.farm;
    for (const field of farm.fields) {
        Object.assign(farm.player, field.gate);
        await screen.enter();
        draw();
    }
    const mill = farm.fields[0].stations.find(s => s.action === 'mill')!;
    Object.assign(farm.player, {x:mill.x,y:mill.y});
    for (let i = 0; i < 15; ++i) screen.tick(.05);
    ok(!farm.fields[0].line.mill);
    ok(farm.cash > 20 && farm.cash < 40);
    equal(farm.price(mill), farm.cash - 20);
    for (let i = 0; i < 15; ++i) screen.tick(.05);
    ok(farm.fields[0].line.mill && !farm.fields[0].open);
    equal(farm.cash, 20);
    Object.assign(farm.player, farm.fields[0].gate);
    screen.tick(1.4);
    ok(!farm.fields[0].open);
    screen.tick(.1);
    ok(farm.fields[0].open && farm.fields[1].canBuild());
    equal(farm.cash, 20);
    // The top edge of the corn field keeps the hills in the same frame.
    const {x, y} = farm.fields[0].plants[0];
    Object.assign(farm.player, {x, y});
    await screen.enter();
    for (let i=0; i<36; ++i) screen.tick(1/30);
    ok(farm.pack > 0);
    draw();
    ok(r.images.includes('valleyHillsPreview'));
    screen.sceneReady = true;
    const full = recorder(farmArt);
    screen.render(full.stage, full.p);
    ok(full.images.includes('valleyHills') && !full.images.includes('valleyHillsPreview'));
    deepStrictEqual(full.sprites.find(s => s.sprite === 'farm16'), r.sprites.find(s => s.sprite === 'farm16'));
});

test('hall textures arrive on demand and an expansion retains just the previous floor', async t => {
    t.mock.method(console, 'warn', () => {});
    const calls: ArtGroup[] = [], released: ArtGroup[] = [];
    const loaded = new Set<ArtGroup>();
    let fail = true;
    const pages = new PageArt(async name => {
        calls.push(name);
        if (name === 'ground1' && fail) throw Error('offline');
        ok(!loaded.has(name), name);
        loaded.add(name);
    }, () => {}, name => {
        ok(loaded.delete(name));
        released.push(name);
    });
    const active = () => Array.from(loaded).sort();
    ok(pages.waitFor(true, 0));
    await Promise.resolve();
    equal(pages.waitFor(true, 0), undefined);
    deepStrictEqual(active(), ['ground0', 'production', 'workshop']);
    await pages.preload('farm-scene');
    ok(pages.sceneReady);
    pages.releaseInactive('factory');
    equal(pages.sceneReady, false);
    deepStrictEqual(released.splice(0), ['farm-scene']);
    await pages.preload('workshop-extra');
    ok(!calls.includes('ground1') && !calls.includes('ring'));
    calls.length = 0;
    ok(pages.waitFor(true, 1, 0));
    await Promise.resolve();
    const blocked = pages.waitFor(true, 1, 0);
    ok(blocked?.failed);
    fail = false;
    blocked.retry();
    await Promise.resolve();
    equal(pages.waitFor(true, 1, 0), undefined);
    deepStrictEqual(calls.splice(0), ['ground1', 'ground1']);
    deepStrictEqual(active(), ['ground0', 'ground1', 'production', 'workshop', 'workshop-extra']);
    for (let stage = 1; stage <= 3; stage++) {
        if (stage > 1) {
            ok(pages.waitFor(true, stage, stage - 1));
            await Promise.resolve();
            equal(pages.waitFor(true, stage, stage - 1), undefined);
            ok(loaded.has(stage === 2 ? 'ground1' : 'ground2'));
        }
        equal(pages.waitFor(true, stage), undefined);
        equal(loaded.has('ring'), stage === 3);
        deepStrictEqual(active().filter(k => k.startsWith('ground')), ['ground' + stage]);
    }
    deepStrictEqual(released.splice(0), ['ground0', 'ground1', 'ground2']);
    pages.releaseInactive('board');
    deepStrictEqual(active(), ['production']);
    calls.length = 0;
    ok(pages.waitFor(false, 3));
    await Promise.resolve();
    equal(pages.waitFor(false, 3), undefined);
    deepStrictEqual(calls.splice(0), ['board', 'collection']);
    ok(pages.waitFor(true, 3));
    await Promise.resolve();
    equal(pages.waitFor(true, 3), undefined);
    deepStrictEqual(calls.sort(), ['ground3', 'ring', 'workshop', 'workshop-extra']);
    equal(pages.waitFor(true, 0)?.failed, false);
    await Promise.resolve();
    pages.releaseInactive('factory');
    deepStrictEqual(active(), ['ground0', 'production', 'workshop']);
});

test('a late download is released after a memory warning unless the hall is active again', async () => {
    for (const back of [false, true]) {
        let finish!: () => void;
        const gate = new Promise<void>(resolve => { finish = resolve; });
        const released: ArtGroup[] = [];
        const pages = new PageArt(name => name === 'ring' ? gate : Promise.resolve(),
            () => {}, name => released.push(name));
        ok(pages.waitFor(true, 3));
        pages.releaseInactive('farm');
        if (back) ok(pages.waitFor(true, 3));
        finish();
        await Promise.resolve();
        if (back) {
            equal(pages.waitFor(true, 3), undefined);
            deepStrictEqual(released, []);
        } else {
            deepStrictEqual(released.sort(), ['ground3', 'ring', 'workshop', 'workshop-extra']);
        }
    }
});

test('workshop atlas groups partition textures and keep late artwork out of early halls', () => {
    const owners = new Set<string>();
    const groups = ['workshop', 'workshop-extra', 'ground0', 'ground1', 'ground2', 'ground3', 'ring'] as const;
    for (const group of groups) {
        const subset = groupAtlas(group, bundleArt[bundleOf(group)]);
        const frames = texturePages(subset);
        const expected = group === 'workshop' ? ['horizon', 'hud0', 'meadow', 'moving0']
            : group === 'workshop-extra' ? ['moving1'] : [group];
        deepStrictEqual(Array.from(frames).sort(), expected);
        for (const id in subset) {
            ok(!owners.has(id), id);
            owners.add(id);
        }
    }
    deepStrictEqual(Array.from(owners).sort(), Object.keys(workshopArt).sort());
    for(const id of ['track2','track2Right','cast-track2','cast-track2Right','powerTower','towerWheel','cast-powerTower'])
        equal(workshopArt['works/'+id].page, 'ring');
});

test('first hall supports every initial motor tier without advanced equipment or floors', () => {
    const base = bundleArt.workshop, expansion = bundleArt['workshop-extra'];
    for (const id of [0,2,3,14]) for (let speed=0; speed<=10; ++speed)
        ok(base['works/' + machineModel(id,speed)]);
    for (const id of [4,5,6,7,8,9,10,11,12,13]) for (let speed=0; speed<=10; ++speed)
        ok(expansion['works/' + machineModel(id,speed)]);
    for(const key of ['ground0','front0','track0','cast-track0','undercarriage','windowLight'])
        ok(base['works/'+key],key);
    for(const key of ['dispatch','duct'])ok(!workshopArt['works/'+key],key);
    for(const id of [0,2,3,14]) for(let speed=0;speed<=10;++speed) {
        const shadow= housingFlip(id,benchTurn(0,id)) ? 'works/reverseCast-' : 'works/cast-';
        ok(base[shadow+machineModel(id,speed)]);
    }
    for (const stage of [1,2,3]) ok(expansion['works/ground'+stage]);
});

test('each Douyin art bundle contains just the textures it loads', () => {
    for (const name of Object.keys(grids) as ArtName[]) {
        const pages = Array.from(texturePages(bundleArt[name], grids[name]));
        const files = readdirSync('cocos/assets/' + name).filter(file => /\.(png|jpg|webp)$/.test(file));
        deepStrictEqual(files.map(file => file.slice(0, file.lastIndexOf('.'))).sort(), pages.sort(), name);
    }
});

test('decode reservations cover every texture and enabled mip before the first upload', async () => {
    for (const group of Object.keys(decodeMiB) as ArtGroup[]) {
        const name = bundleOf(group), folder = 'cocos/assets/' + name + '/';
        const pages = texturePages(groupAtlas(group, bundleArt[name]), grids[name]);
        let bytes = 0;
        for (const page of pages) {
            const file = folder + readdirSync(folder).find(f => f === page + '.png' || f === page + '.jpg');
            const meta = JSON.parse(readFileSync(file + '.meta', 'utf8'));
            const mip = meta.subMetas['6c48a'].userData.mipfilter;
            let {width, height} = await sharp(file).metadata();
            for (;;) {
                bytes += width * height * 4;
                if (!mip || mip === 'none' || (width === 1 && height === 1)) break;
                width = Math.max(1, width >> 1);
                height = Math.max(1, height >> 1);
            }
        }
        equal(decodeMiB[group], Math.ceil(bytes * 10 / 1048576) / 10, group);
    }
});

test('shared grids load once, keep whole cells and leave a gutter around each grid', () => {
    const expected = { resources: ['enamel', 'nav0', 'sunrise'], production: ['harvest'],
        board: ['effects', 'finery', 'miniatures', 'shop', 'shop0', 'shopTiles'], 'board-rice': ['riceCakes'] };
    for (const name of ['resources', 'production', 'board', 'board-rice'] as const) {
        const entries = bundleArt[name];
        deepStrictEqual([...texturePages(entries, grids[name])].sort(), expected[name], name);
        for (const sheet of grids[name]) {
            const region = entries[sheet];
            if (!region) continue; // Full-page grids, including the shop background.
            const {page, rect: [x, y, w, h]} = region;
            const [cols, rows] = atlas[sheet];
            equal(w % cols, 0, sheet);
            equal(h % rows, 0, sheet);
            for (const [id, other] of Object.entries(entries)) {
                if (other.page !== page || id === sheet) continue;
                const [u, v, a, b] = other.rect;
                ok(x + w + 3 <= u || u + a + 3 <= x || y + h + 3 <= v || v + b + 3 <= y,
                    sheet + ' touches ' + id);
            }
        }
    }
});

test('miniature goods, fixtures and counters keep all 170 original slots in order', async () => {
    const read = (asset: string) => sharp('cocos/assets/' + asset + '.png').ensureAlpha().raw()
        .toBuffer({ resolveWithObject: true });
    const food = await read('production/harvest'), rice = await read('board-rice/riceCakes');
    const tiles = await read('board/shopTiles'), mini = await read('board/miniatures');
    const cut = (img: typeof food, frame: number[], i: number, grid: number[]) => {
        const [x, y, w, h] = frame, [cols, rows] = grid, width = w / cols, height = h / rows;
        return sharp(img.data, { raw: img.info }).extract({
            left: x + i % cols * width, top: y + Math.floor(i / cols) * height, width, height,
        });
    };
    const r = recorder(), menu = counterPaint(r.p, 1), dense = counterPaint(r.p, 3);
    let checked = 0;
    for (const [name, small, size] of [
        ['harvest', 'menuPopcorn', 48], ['riceCakes', 'menuRice', 48], ['dispensers', 'menuDispensers', 78],
        ['warehouse', 'menuChest', 83], ['stockDigits', 'menuDigits', 14], ['stockPlate', 'menuPlate', 78],
    ] as const) {
        const [cols, rows] = atlas[small];
        const source = name === 'riceCakes' ? rice : name === 'harvest' ? food : tiles;
        const frame = name === 'riceCakes' ? [0, 0, rice.info.width, rice.info.height] :
            name === 'harvest' ? bundleArt.production.harvest.rect : boardArt[name].rect;
        for (let i = 0; i < cols * rows; ++i) {
            const label = small + i;
            // Compare at the size actually packed. Enlarging the digits and centre
            // cropping them into squares would introduce a second resampling step.
            const rect = boardArt[small].rect;
            await matchArt(cut(source, frame, i, atlas[name]), cut(mini, rect, i, atlas[small]), label,
                [rect[2] / cols, rect[3] / rows]);
            r.clear();
            menu.art(name, i, 120, 120, size);
            dense.art(name, i, 120, 120, size);
            deepStrictEqual(r.images, [label, name + i]);
            ++checked;
        }
    }
    equal(checked, 170);
    r.clear();
    menu.art('harvest', 72, 100, 100, 37);
    menu.art('dispensers', 13, 100, 100, 37);
    menu.art('riceCakes', 20, 100, 100, 88);
    menu.clip(0, 0, 300, 300, inner => inner.art('harvest', 44, 90, 83, 48));
    deepStrictEqual(r.images, ['harvest72', 'dispensers13', 'riceCakes20', 'menuPopcorn44']);
});

test('the board atlas preserves the stock plate and all ten digits in order', async () => {
    const { stockPlate, stockDigits } = boardArt;
    equal(stockPlate.page, 'shopTiles');
    equal(stockDigits.page, stockPlate.page);
    const read = await frameReader('board', stockPlate.page);
    equal(read('stock plate', stockPlate.rect, atlas.stockPlate), '6521115b12fe');
    const digits = ['3219e3dff6ff', '78e716ba9e06', '332cabeef9f5', 'ddbe40ce253e', '42a4c23bab2d',
        '70ba0bd36b22', '76775357ad0d', '573724107d88', '833d52c14953', '94d4b18f37a4'];
    for (const [i, pixels] of digits.entries())
        equal(read('digit ' + i, stockDigits.rect, atlas.stockDigits, i), pixels, 'digit ' + i);
});

test('all bundles can share a Cocos stage without replacing frames or sampling outside their textures', async () => {
    ok(boardArt.tray && bundleArt.resources.backdrop && !('shop4' in index));
    for (const id of ['shop5', 'shop8', 'tile7', 'shade', 'sun']) ok(!(id in index), id);
    ok(!Object.keys(index).some(id => /^(fit\d+|book[012])$/.test(id)));
    for (const id of ['shop6', 'shop7', 'book3']) ok(index[id], id);
    const oldClip = await sharp('cocos/assets/production/harvest.png')
        .extract({left: 1264, top: 134, width: 204, height: 118}).extractChannel('alpha').raw().toBuffer();
    ok(!oldClip.some(Boolean));
    for (const id of ['balance', 'bar', 'build', 'pin', 'progress', 'lit', 'tile', 'rice6-1', 'grain',
        'm4', 'm7', 'maxed', 'icon10', 'icon15', 'barrier', 'boxes', 'warehouse', 'settings', 'settingsSmall'])
        ok(!('works/' + id in workshopArt), id);
    for (const id of ['wooden', 'card', 'socket', 'gold', 'green', 'console', 'load', 'return', 'invest',
        'toast', 'cubby', 'unavailable', 'selected', 'check']) ok(!('works/' + id in workshopArt), id);
    for (const id of ['vignette', 'badgeReady', 'badgeIdle', 'badgeMissing', 'badgeBlocked', 'pinSupply',
        'plainPopcorn', 'plainRice', 'speedDial', 'tapHand', 'parcelBelt'])
        equal(workshopArt['works/' + id].page, 'hud0', id);
    for (let i = 0; i < 6; i++) for (let level = 1; level <= 6; level++) {
        equal(workshopArt['works/rice' + i + '-' + level].page, 'hud0');
        ok(workshopArt['works/machine' + i + '-' + level]);
        ok(workshopArt['works/press' + i + '-' + level]);
    }
    for (const id of ['ground0', 'ground1', 'ground2', 'ground3', 'horizon', 'meadow', 'selection', 'glint',
        'granary', 'shipping', 'base0_4', 'base1_4', 'base0_-4', 'base1_-4', 'deluxe0_4',
        'bucketPack', 'ricePack', 'track0', 'track1', 'track2', 'spur'])
        ok(workshopArt['works/' + id], id);
    ok(!Object.keys(workshopArt).some(id => /^works\/(pot|site|spine|storageEarly)\d/.test(id)));
    const sizes = new Map<string, Point>();
    const frames = new Set<string>();
    for (const [name, entries] of Object.entries(bundleArt)) {
        const dir = 'cocos/assets/' + name + '/', files = readdirSync(dir);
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
    g.farm.fields[0].open = true;
    ok(g.build(0) && g.build(2));
    g.coins = 4_321;
    g.cash = 500_000;
    return g;
}

test('the native board, workshop, dialog and tabs remain live on short and tall screens', () => {
    for (const pad of [0, 289, 466]) {
        const r = recorder();
        const {p, labels, images} = r;
        const play = new Play({save() {}, music() {}, sound() {}}, unlocked().save());
        play.extraHeight = () => pad;
        function draw() {
            r.clear();
            play.tick(.15);
            play.render(p);
        }
        function tap(x: number, y: number) {
            const v = y * H / (H + pad);
            play.down(x, v); play.up(x, v); draw();
        }
        function close() {
            const button = r.sprites.find(s => s.sprite === 'uiClose');
            ok(button);
            tap(button.x, button.y);
            ok(!images.includes('uiClose'));
        }
        draw();
        ok(images.includes('tray') && images.some(k => k.startsWith('tile')));
        tap(75, 1275+pad);
        ok(play.inWorkshop);
        for (const id of ['works/horizon', 'works/meadow', 'works/ground0', 'works/machine0-1', 'works/bucketPack', 'works/granaryIso', 'works/shippingIso'])
            ok(images.includes(id), id);
        tap(686,45);
        ok(labels.has('设置') && images.includes('book3'));
        close();
        tap(678, 1275+pad);
        ok(!play.workshopVisible && images.includes('tray'));
        tap(...labels.get('今日需求')!);
        ok(labels.has('黄油爆米花') && labels.has('需求等级'));
        close();
        ok(images.includes('tray'));
        ok(!['发', '射', '器'].some(label => labels.has(label)));
        tap(724, 524 + play.boardInset);
        ok(play.headerVisible && images.includes('tray'));
    }
});

test('all three tabs share a wallet and preserve the farm location, bag and character size', async () => {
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
            const active = r.sprites.find(s => s.sprite === 'honey' && s.y > H + pad - 123);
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
        // An already open field can be harvested even if the mill is missing.
        const f = play.game.farm, corn = f.fields[0];
        ok(corn.open && !corn.line.mill);
        farm.key('w', true);
        for (let i = 0; i < 60 && f.player.y > corn.plot.y; ++i) farm.tick(.05);
        farm.key('w', false);
        ok(Math.abs(f.player.y - corn.plot.y) < 20);
        farm.key('d', true);
        for (let i = 0; i < 5; ++i) farm.tick(.05);
        farm.key('d', false);
        farm.key('a', true);
        for (let i = 0; i < 3; ++i) farm.tick(.05);
        farm.key('a', false);
        for (let i = 0; i < 30; ++i) farm.tick(.05);
        const position = { ...f.player }, bag = f.pack;
        ok(bag > 0);
        const resumed = new Game(play.game.save());
        ok(!resumed.loadFailed && !resumed.farm.fields[0].line.mill);
        equal(resumed.farm.bags[0], bag);
        // Carried produce only earns cash on delivery.
        for (const tab of ['工 厂', '合 成', '农 庄']) {
            tap(tab);
            draw();
            deepStrictEqual(r.labels.get(amount), tab === '合 成' ? boardBalance : balance);
            deepStrictEqual(r.labels.get(cash), tab === '合 成' ? undefined : cashBalance);
            deepStrictEqual(f.player, position);
            equal(f.pack, bag);
        }
        ok(r.sprites.some(s => s.sprite === 'farm20' && s.width === 84 * defaultFarmScale));
        ok(!r.labels.has('返回') && !r.images.includes('farm33'));
    }
});

test('loading and retry screens match the destination tab before its bundle is ready', () => {
    const play = new Play({ save() {}, music() {}, sound() {} });
    play.openFarm = () => {};
    const r = recorder();
    for (const [page, icon] of [['board', 'icons5'], ['factory', 'navigation0']] as const) {
        play.selectPage(page);
        for (const failed of [false, true]) {
            r.clear();
            play.render(r.p, { failed, retry() {} });
            deepStrictEqual(r.sprites.filter(s => s.width === 175).map(s => s.sprite), [icon]);
            equal(r.images.filter(id => id === icon).length, 2);
            equal(r.images.filter(id => id === 'navigation3').length, 1);
        }
    }
});

test('slow loads keep dock feedback for the first playable frame, including retries and farm entry', async () => {
    const v = new Viewport(), r = recorder(farmArt), p = new Play({ save() {}, music() {}, sound() {} }, undefined, v);
    p.openFarm = () => {};
    const bank = () => r.sprites.filter(s => s.sprite === 'popBank').map(s => s.x);
    for (const [page, icon] of [['factory', 'navigation0'], ['board', 'icons5'], ['farm', 'navigation3']] as const) {
        p.selectPage(page);
        let finish: Promise<void> | undefined;
        const farm = page === 'farm' ? new FarmScreen(v, p, async () => {}) : undefined;
        if (farm) finish = farm.enter();
        function paint(dt: number, pending?: 'wait' | 'retry') {
            r.clear();
            if (farm) {
                farm.tick(dt);
                farm.render(r.stage, r.p);
            } else {
                p.dirty = false;
                p.tick(dt, !!pending);
                ok(p.dirty);
                p.render(r.p, pending && { failed: pending === 'retry', retry() {} });
            }
            const tab = r.sprites.find(s => s.sprite === icon && s.y > 1200);
            ok(tab);
            return tab.y;
        }
        const base = paint(.75, 'wait');
        if (!farm) {
            equal(paint(.62, 'retry'), base);
            equal(paint(.55, 'wait'), base);
        }
        equal(bank().length, 2);
        await finish;
        equal(paint(.12), base);
        const [left, right] = bank();
        equal(paint(0.11) < base, true);
        ok(bank()[0] < left && bank()[1] > right);
        equal(paint(.38), base);
        deepStrictEqual(bank(), []);
    }
});

test('deliveries run between adjacent landmarks, use shared sprites and leave all tab targets fixed', () => {
    const r = recorder();
    for (const extra of [0, 466]) for (const hasFarm of [false, true]) {
        const v = new Viewport();
        v.fitDouyin(W, H + extra);
        const row = v.menuRow;
        for (const page of ['farm', 'factory'] as const) {
            if (!hasFarm && page === 'farm') continue;
            const dest = page === 'farm' ? 'factory' : 'board';
            const van = page === 'farm' ? 'farmCourier' : 'shopCourier';
            const a = tabCenter(page, hasFarm, extra, row), b = tabCenter(dest, hasFarm, extra, row);
            const lefts: number[] = [];
            let x0 = -1;
            for (let i = 0; i < 60; ++i) {
                r.clear();
                const xs: number[] = [];
                drawTabs(r.p, { page, extra, row, hasFarm, buildReady: true, delivery: i / 60 },
                    (x, y, w) => {
                        xs.push(x + w / 2);
                        equal(y, tabTop(extra, row));
                    });
                if (i === 0) lefts.push(...xs);
                deepStrictEqual(xs, lefts);
                const body = r.sprites.find(s => s.sprite === van);
                if (i / 60 >= .89) {
                    equal(body, undefined);
                    continue;
                }
                ok(body && body.x >= a.x && body.x <= b.x && body.x > x0);
                x0 = body.x;
                const wheels = r.sprites.filter(s => s.sprite === 'courierTire');
                equal(wheels.length, 2);
                ok(wheels.every(w => w.y > body.y && w.y + w.width / 2 < r.labels.get('工 厂')![1] - 17));
                ok(body.y - body.width * .33 >= tabTop(extra, row));
                for (const id of [van, 'courierTire']) equal(bundleArt.resources[id].page, 'nav0');
            }
        }
    }
});

test('a rush of parcels becomes one trip and the dock does not replay it on re-entry or retry', () => {
    const dock = new DockMotion();
    dock.enter(1);
    dock.shipped(1.05);
    equal(dock.frame(1.1, false).delivery, undefined);
    ok(dock.frame(1.6, false).delivery);
    for (let i = 0; i < 32; i++) dock.shipped(1.7 + i * .2);
    equal(dock.frame(8.15, false).delivery, undefined);
    dock.shipped(10.5);
    ok(dock.frame(10.9, false).delivery);
    dock.enter(11);
    equal(dock.frame(11.01, false).delivery, undefined);
    dock.shipped(12.5);
    dock.frame(12.6, true);
    dock.shipped(14.9);
    equal(dock.frame(15, false).delivery, undefined);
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
    ok(r.sprites.some(s => s.width === 175 && s.sprite === 'navigation3'));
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
    const bundles = ['resources', 'production', 'workshop', 'workshop-extra'] as const;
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

test('an empty dispenser stays on the board and a manual factory visit can recover from a loading error', () => {
    const play = new Play({ save() {}, music() {}, sound() {} }, unlocked().save());
    play.openFarm = () => {};
    const r = recorder();
    play.render(r.p);
    play.down(cx(center), cy(center));
    play.up(cx(center), cy(center));
    r.clear();
    play.render(r.p);
    equal(play.currentPage, 'board');
    equal(play.floor.panel, undefined);
    ok(r.labels.has('库存不足'));
    const factory = r.labels.get('工 厂')!;
    play.down(...factory);
    play.up(...factory);
    ok(play.workshopVisible);
    r.clear();
    play.render(r.p, { failed: true, retry() {} });
    ok(r.labels.has('重新加载'));
    const tab = r.labels.get('合 成')!;
    play.down(...tab);
    play.up(...tab);
    equal(play.currentPage, 'board');
    equal(play.floor.panel, undefined);
});

test('the delivery crate in the small halls stays separate from the supply panel', () => {
    equal(workshopArt['works/crate'].page, 'meadow');
    equal(workshopArt['works/grainBin'].page, 'hud0');
    equal(workshopArt['works/willow'].page, 'hud0');
    const play = new Play({ save() {}, music() {}, sound() {} }), r = recorder();
    play.selectPage('factory');
    play.render(r.p);
    ok(r.images.includes('works/crate') && !r.images.includes('works/grainBin'));
    play.floor.panel = { id: 18 };
    r.clear();
    play.render(r.p);
    ok(r.images.includes('works/crate') && r.images.includes('works/grainBin'));
});

test('factory icons preserve the two base products and the twelve board product IDs', () => {
    const r = recorder();
    for (let i = 0; i < 10; ++i) supplyIcon(r.p, i, 80, 80, 48);
    deepStrictEqual(r.images, [
        'harvest72', 'harvest73', 'harvest74', 'harvest75', 'harvest76', 'harvest77',
        'harvest78', 'harvest79', 'works/plainPopcorn', 'works/plainRice',
    ]);
    for (let i = 0; i < 6; i++) {
        r.clear();
        factoryGoodsArt(r.p, 2 + i, 6, 100, 100, 80);
        factoryGoodsArt(r.p, 8 + i, 6, 100, 100, 80);
        deepStrictEqual(r.images, ['harvest' + (12 * i + 5), 'works/rice' + i + '-6']);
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
    // Hold the mixer, then follow the missing ingredient back to the automatic popper.
    const source=stations(factory).find(st=>st.id===2)!;
    const {x,y}=controlsAt(play.floor.camera.view(1211-play.dockRoom,factory.state.stage),source);
    play.down(x, y);
    play.tick(.25);
    play.up(x, y);
    equal(play.floor.panel?.id, source.id);
    r.clear();
    play.render(r.p);
    const [mx, my] = r.labels.get('前往普通爆米花机')!;
    play.down(mx, my);
    play.up(mx, my);
    equal(play.floor.panel?.id, 0);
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
        ok(start.factory.state.units[0].job);
        equal(start.supplies[0], 1);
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
        // Carry corn to the shared dock as the two factory jobs run.
        const line = g.farm.fields[0].line;
        line.mill = true;
        line.output = 10;
        Object.assign(g.farm.player, farmMap.fields[0].pickup);
        const hold = (frames: number) => { for (let i = 0; i < frames; ++i) farm.tick(.05); };
        hold(9);
        ok(g.farm.goods[0] > 0 && g.farm.goods[0] < 10);
        equal(line.output + g.farm.goods[0], 10);
        hold(13); // Ten individual bags have landed by 1.1 s.
        equal(g.farm.goods[0], 10);
        equal(g.cash, 500000);
        Object.assign(g.farm.player, farmMap.dispatch);
        hold(9);
        ok(g.farm.waiting > 0 && g.farm.waiting < 10);
        equal(g.farm.waiting + g.farm.goods[0], 10);
        hold(13);
        equal(g.farm.goods[0], 0);
        // Loading starts when the first bag touches down at .4 s.
        equal(g.farm.waiting, 7);
        equal(g.farm.shipped[0], 3);
        equal(g.cash, 500012);
        farm.tick(30);
        draw();
        equal(g.farm.shipped[0], 10);
        equal(factory.totalStock, 2);
        equal(g.supplies[0], 0);
        equal(g.supplies[8], 10);
        equal(g.cash, 500040);
        ok(r.labels.has('+28'));
        tap('工 厂');
        draw();
        ok(!farm.active && play.inWorkshop && !play.floor.panel);
        ok(!r.labels.has('+2') && !r.labels.has('+28'));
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
    for (const field of g.farm.fields) field.open = true;
    const camera = new FactoryCamera(), r = recorder();
    const seen = new Set<number>();
    function render(pending?: number) {
        const stage = factory.state.stage;
        const view = camera.view(1211, stage);
        const scene: Scenery = { factory, view, stations: stations(factory, pending), time: .4,
            motion: new WorkshopMotion(), packing: new PackingFeedback(), beltTravel: [0, 0] };
        r.clear();
        r.p.workshop!(scene);
        const pages = new Set(['ground' + stage, 'hud0', 'moving0', 'horizon', 'meadow']);
        if (stage > 0) pages.add('moving1');
        if (stage === 3) pages.add('ring');
        for (const id of r.images) if (id.startsWith('works/'))
            ok(pages.has(workshopArt[id].page), 'unexpected texture in hall ' + stage + ': ' + id);
        deepStrictEqual(r.images.filter(k => k.startsWith('works/ground')), ['works/ground' + stage]);
        const belts = Number(factory.state.open[16]) + Number(factory.state.open[17]);
        const path = 'works/track' + Math.max(0, stage - 1);
        const tracks=r.images.filter(id=>id.startsWith('works/track'));
        equal(tracks.length,belts);
        deepStrictEqual(tracks,[path,path+'Right'].filter((_,s)=>factory.state.open[16+s]));
        for(const key of ['powerTower','towerWheel','cast-powerTower'])
            equal(r.images.includes('works/'+key),stage===3);
        const lifts=scene.stations.filter(m=>!m.pending && m.id>=2 && m.id<14 &&
            (stage===3 ? [7,10,11,12,13].includes(m.id) : [2,3].includes(flavour(m.id)))).length;
        equal(r.images.filter(id => id === 'works/lift').length,lifts);
        const slides=scene.stations.filter(m=>stage!==3 && !m.pending && (m.id===2 || m.id===3)).length;
        equal(r.images.filter(id => id === 'works/slide').length,slides);
        equal(r.images.filter(id => id === 'works/receiver').length,slides);
        equal(r.images.filter(id => id === 'works/spur').length,g.deepCount-lifts-slides);
        // Only the individual machines have ramps. Both warehouses stand free.
        ok(!r.images.includes('works/duct') && !r.images.includes('works/dispatch'));
        equal(r.images.filter(id => id === 'works/undercarriage').length,g.deepCount);
        for(const st of scene.stations) {
            if(st.pending || st.id>=18)continue;
            const model=machineModel(st.id,factory.state.units[st.id].speed);
            const flip=housingFlip(st.id,benchTurn(stage,st.id));
            const shade=r.images.indexOf((flip?'works/reverseCast-':'works/cast-')+model);
            ok(shade>=0 && shade<r.images.indexOf('works/'+model));
        }
        const rail=r.images.indexOf('works/front'+stage);
        for(const store of ['shipping','granary']) {
            const idx=r.images.indexOf('works/'+store+'Iso');
            ok(idx>=0 && rail>idx);
        }
        seen.add(stage);
    }
    for (let day = 1; day <= 30; ++day) {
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
            if (id===0) {
                // The opening blueprint is displayed in the aisle, then installed at the inlet.
                const [x,y]=stationPoint(previous,id);
                deepStrictEqual(planned,{id,x:x-130,y:y-22,pending:true});
                deepStrictEqual(installed,{id,x,y,pending:false});
            } else if (previous === factory.state.stage) deepStrictEqual(installed, { ...planned, pending: false });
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

test('a stalled parcel stays on the mouth, slides over its receiver and rejoins the real queue', () => {
    const factory=new Factory(), r=recorder(), packing=new PackingFeedback();
    const view=new FactoryCamera().view(1211,0);
    for(const id of [2,3])ok(factory.build(id));
    const scene:Scenery={factory,view,packing,stations:stations(factory),time:0,
        motion:new WorkshopMotion(),beltTravel:[0,0]};
    for(const id of [2,3]) for(const tier of [0,2,5]) {
        const key='harvest'+goodsFrame(flavour(id),1), unit=factory.state.units[id];
        unit.speed=tier*2;
        const ramp=feedRamp(0,id,unit.speed)!;
        const draw=(time:number)=>{
            scene.time=time;
            r.clear();
            r.p.workshop!(scene);
            const goods=r.sprites.filter(s=>s.sprite===key);
            equal(goods.length,1);
            const [rx,ry]=screen(view,...ramp.receiver!);
            const roller=r.sprites.findIndex(s=>s.sprite==='works/receiver' && s.x===rx && s.y===ry);
            ok(roller>=0 && r.images.indexOf(key)>roller);
            return goods[0];
        };
        unit.job={id,rank:1,progress:1};
        const [x,y]=screen(view,ramp.sx,ramp.sy-cargoHeight);
        const held=draw(0);
        equal(held.x,x);
        equal(held.y,y);
        unit.job=undefined;
        const item={id,rank:1,distance:beltPath(0,0).ports[flavour(id)]};
        factory.state.lanes[0].push(item);
        packing.events(0).release(item);
        const [bx,by]=screen(view,ramp.bx,ramp.by-cargoHeight);
        for(const time of [.052,.108,.194,.204,.31]) {
            const pos=draw(time);
            ok(Math.abs(pos.x-x+(pos.y-y)*Math.tan(ramp.angle))<.001);
            if(time<.204)ok(pos.y>y && pos.y<by);
            else ok(Math.hypot(pos.x-bx,pos.y-by)<.001);
        }
        factory.state.lanes[0].pop();
    }
});

test('at 1x, 4x and 16x a moving parcel clears the chute before turning onto the belt', () => {
    const view=new FactoryCamera().view(1211,0), r=recorder();
    for(const speed of [1,4,16]) for(const id of [2,3]) {
        const factory=new Factory(), packing=new PackingFeedback();
        ok(factory.build(id));
        const scene:Scenery={factory,view,packing,stations:stations(factory),time:0,
            motion:new WorkshopMotion(),beltTravel:[0,0]};
        factory.state.units[id].job={id,rank:1,progress:.95};
        ok(packing.boost(factory,id,0));
        const line=cargoPath(0,0,0,0), ramp=feedRamp(0,id,0,line)!;
        const [sx,sy]=screen(view,ramp.sx,ramp.sy-cargoHeight);
        const [bx,by]=screen(view,ramp.bx,ramp.by-cargoHeight);
        let last=sy, sliding=false, joined=false;
        for(let frame=1;frame<=20;frame++) {
            scene.time=frame/60;
            factory.advance(speed/60);
            const item=factory.state.lanes[0][0];
            r.clear();
            r.p.workshop!(scene);
            const pos=r.sprites.find(s=>s.sprite==='harvest'+goodsFrame(flavour(id),1))!;
            // The slide heads down-left, then the belt runs down-right.
            ok(pos.y>=last-3*view.scale-.001);
            last=pos.y;
            if(pos.y<by-.001) {
                ok(pos.x<=sx+.001 && pos.x>=bx-.001);
                ok(Math.abs(pos.x-sx+(pos.y-sy)*Math.tan(ramp.angle))<.001);
                sliding=true;
            } else {
                ok(pos.y>=by-3*view.scale-.001);
                const [x,y]=screen(view,...line.at(line.length-item.distance));
                if(Math.abs(x-pos.x)<.001 && Math.abs(y-cargoHeight*view.scale-pos.y)<=3*view.scale+.001) {
                    joined=true; break;
                }
            }
        }
        ok(sliding && joined);
    }
});

test('mixed housings keep a full queue legible while the receiver changes position', () => {
    const factory=new Factory(), motion=new WorkshopMotion(), r=recorder();
    for(const id of [2,3])ok(factory.build(id));
    const view=new FactoryCamera().view(1211,0);
    const scene:Scenery={factory,view,packing:new PackingFeedback(),stations:stations(factory),
        time:0,motion,beltTravel:[0,0]};
    const {units,lanes}=factory.state;
    units[2].speed=10;
    motion.install(2,'speed',9);
    const [a,b]=beltPath(0,0).ports;
    for(let distance=a;distance<=b;distance+=spacing)lanes[0].push({id:3,rank:1,distance});
    for(const dt of [0,.23,.3]) {
        motion.advance(factory,dt,1);
        const tier=motion.slideTier(2,10);
        if(dt===.23)ok(tier>4 && tier<5);
        else equal(tier,dt===0 ? 4 : 5);
        r.clear();
        r.p.workshop!(scene);
        const queue=r.sprites.filter(s=>s.sprite==='harvest'+goodsFrame(1,1));
        equal(queue.length,lanes[0].length);
        const [x]=screen(view,...cargoPath(0,0,tier,0).slides![0].receiver);
        ok(r.sprites.some(s=>s.sprite==='works/receiver' && Math.abs(s.x-x)<.001));
        for(let i=1;i<queue.length;i++)
            ok(queue[i-1].x-queue[i].x>(queue[i-1].width+queue[i].width)*.4);
    }
});

test('the projected clock wheel turns on a fixed axle on the left face', () => {
    const r=recorder(), factory=Game.preset('complete').factory;
    const view=new FactoryCamera().view(1211,3);
    const scene:Scenery={factory,view,packing:new PackingFeedback(),stations:stations(factory),
        time:0,motion:new WorkshopMotion(),beltTravel:[0,0]};
    const frames=new Set<number>(), image=r.stage.image;
    r.stage.image=function(...args) {
        const [key,,,,,,angle,,,crop]=args;
        if(key==='works/towerWheel'){
            equal(angle,0);
            ok(crop && crop[1]===0 && crop[2]===crop[3]);
            frames.add(crop[0]);
        }
        image.apply(this,args);
    };
    for(let i=0;i<=10;i++){
        r.clear();
        scene.time=(i+.5)/12;
        r.p.workshop!(scene);
        const tower=r.sprites.find(s=>s.sprite==='works/powerTower')!;
        const wheel=r.sprites.find(s=>s.sprite==='works/towerWheel')!;
        ok(Math.abs(wheel.x-tower.x+56*view.scale)<1e-5);
        ok(Math.abs(wheel.y-tower.y-79*view.scale)<1e-5);
        const hands = r.sprites.filter(s => s.sprite === 'works/clockHand');
        equal(hands.length, 2);
        for (const hand of hands) {
            const dx = hand.x - tower.x + 61 * view.scale;
            const dy = hand.y - tower.y + 32 * view.scale;
            ok(Math.abs(Math.hypot(dx, dy) / hand.width - (.5 - 17 / 158)) < 1e-5);
        }
    }
    equal(frames.size,10);
});

test('cargo enters the belt at its outlet and the sealed carton stays at each packer', () => {
    const factory=Game.preset('complete').factory, r=recorder();
    const view=new FactoryCamera().view(1211,3), packing=new PackingFeedback();
    const scene:Scenery={factory,view,packing,stations:stations(factory),time:0,
        motion:new WorkshopMotion(),beltTravel:[0,0]};
    const draw=(t:number)=>{
        scene.time=t;
        r.clear();
        r.p.workshop!(scene);
    };
    for(const id of [2,5,7]){
        const unit=factory.state.units[id], key='harvest'+goodsFrame(flavour(id),1);
        const housing='works/'+machineModel(id,unit.speed);
        const ramp=feedRamp(3,id,unit.speed)!;
        unit.job={id,rank:1,progress:1};
        draw(0);
        const pos=()=>r.sprites.find(s=>s.sprite===key)!;
        const [sx,sy]=screen(view,ramp.sx,ramp.sy-9);
        equal(pos().x,sx);
        equal(pos().y,sy);
        if(ramp.forward)ok(r.images.indexOf(key)>r.images.indexOf('works/spur'));
        unit.job=undefined;
        const item={id,rank:1,distance:beltPath(3,0).ports[flavour(id)]};
        factory.state.lanes[0].push(item);
        packing.events(0).release(item);
        draw(.102);
        const mx=(ramp.sx+ramp.bx)/2, my=(ramp.sy+ramp.by)/2;
        ok(Math.abs(pos().x-screen(view,mx,my)[0])<.001);
        ok(Math.abs(pos().width-51*view.scale*depthScale(my)*goodsScale(id-2,1))<.001);
        equal(r.images.indexOf(key)>r.images.indexOf(housing),ramp.forward);
        draw(.31);
        deepStrictEqual([pos().x,pos().y],screen(view,ramp.bx,ramp.by-9));
        factory.state.lanes[0].pop();
    }
    const carton=()=>r.sprites.find(s=>s.sprite==='works/bundle')!;
    for(const id of [14,15]) {
        packing.events(id).deposit(id);
        draw(id+.13);
        const start=carton(), [x,y]=screen(view,...stationPoint(3,id));
        ok(Math.abs(start.x-x)<20*view.scale && Math.abs(start.y-y)<100*view.scale);
        draw(id+.36);
        equal(carton().x,start.x);
        ok(Math.abs(carton().y-start.y)<4*view.scale);
        ok(packing.door(19,id+.36)>0);
        draw(id+.46);
        ok(!carton());
    }
});
