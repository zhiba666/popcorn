import { test } from 'node:test';
import { equal, ok, deepStrictEqual } from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Game } from '../assets/scripts/Game';
import { Play } from '../assets/scripts/Play';
import { texturePages } from '../assets/scripts/Decor';
import { atlas, portrait } from '../assets/scripts/Paint';
import { farmArt } from '../assets/scripts/FarmView';
import { index, recorder } from './cocosDrawing';
import { Viewport, W, H } from '../assets/scripts/Viewport';
import { FactoryCamera, stations } from '../assets/scripts/FactoryMap';
import type { Point, Scenery } from '../assets/scripts/FactoryMap';
import { PRODUCTS, maxRank } from '../assets/scripts/Factory';
import { customerCodes, orders } from '../assets/scripts/Config';

test('every active customer maps to the matching cell of the 18-portrait sheet', () => {
    const layout = 'RBDFL-' + 'NH-TG-' + 'UV-Q-J';
    const file = readFileSync('assets/board/customers.png');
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

test('each Douyin art bundle contains just the textures it loads', () => {
    const sheets = Object.keys(atlas).filter(name => name !== 'tiles');
    const bundles = {
        board: [...sheets, ...texturePages(index, 'board')],
        workshop: [...texturePages(index, 'workshop')],
        farm: [...new Set(Object.values(farmArt).map(entry => entry.page))],
    };
    for (const [name, pages] of Object.entries(bundles)) {
        const files = readdirSync('assets/' + name).filter(file => /\.(png|jpg)$/.test(file));
        deepStrictEqual(files.map(file => file.slice(0, -4)).sort(), pages.sort(), name);
    }
});

test('the board and workshop use bounded rectangles on local Cocos textures', () => {
    const first = texturePages(index, 'board'), workshop = texturePages(index, 'workshop');
    ok(first.has(index.tray.page) && first.has(index.backdrop.page));
    ok(!('shop4' in index));
    for (const id of ['spine', 'belt0', 'north', 'south', 'plan5', 'rank0']) ok(workshop.has(index[id].page));
    const sizes = new Map<string, Point>();
    for (const page of [...first, ...workshop]) {
        const folder = first.has(page) ? 'assets/board/' : 'assets/workshop/';
        ok(!sizes.has(page), 'duplicate texture page ' + page);
        const yard = page === 'north' || page === 'south';
        const file = readFileSync(folder + page + (yard ? '.jpg' : '.png'));
        if (yard) equal(file.readUInt16BE(0), 0xffd8);
        const w = yard ? 1840 : file.readUInt32BE(16), h = yard ? 1652 : file.readUInt32BE(20);
        ok(w <= 2048 && h <= 2048);
        sizes.set(page, [w,h]);
    }
    for (const [id, {page, rect: [x,y,w,h]}] of Object.entries(index)) {
        const [width,height] = sizes.get(page)!;
        ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x+w <= width && y+h <= height, id);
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
        for (const id of ['north', 'south', 'spine', 'rank0', 'fixture1', 'belt0', 'route1', 'plan2'])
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

test('each repair animates only its conveyor and subsequent frames keep all opened lines', () => {
    const g = unlocked(), factory = g.factory;
    for (const id of PRODUCTS.slice(1)) {
        if (id > 1) g.done = orders.filter(o => o.stage < id).map(o => o.id);
        ok(g.buy(id, 'repair'));
        const state: Scenery = {factory, stations: stations(factory), view: new FactoryCamera().view(1081),
            cargo: [{product:id, level:1, x:0, y:0, size:48, lit:true}], time:.23, next:g.nextProduct, repairable:false,
            changed:{product:id, device:'repair', upgrade:'repair', start:0, stock:8, detail:''}};
        const r = recorder();
        r.p.workshop!(state);
        equal(r.masks,1);
        ok(r.images.includes('route'+id%2) && r.images.includes('belt'+id%2));
        r.images.length = 0;
        state.time = 2;
        r.p.workshop!(state);
        equal(r.masks,1);
        equal(r.images.filter(k => k.startsWith('belt')).length, id+1);
        equal(r.images.filter(k => k.startsWith('plan')).length, Math.max(0, 4-id));
        equal(r.images.filter(k => k === 'rank0').length, id+1);
    }
});

test('each product and grade has a chamber illustration and a live product sample', () => {
    const {p,images} = recorder();
    for (const id of PRODUCTS) for (let rank=1; rank<=maxRank; ++rank) {
        images.length = 0;
        p.mergerPreview!(id,rank,100,250,82);
        ok(images.includes('rank'+(rank-1)) && images.some(k => /^harvest\d+$/.test(k)));
    }
});
