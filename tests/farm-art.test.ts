import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { fields, layout, plantPosition } from '../assets/scripts/farm/FarmMap';
import { construction, startingCash } from '../assets/scripts/farm/FarmGrowth';
import { Farm, harvestKinds, playerCapacity, plots } from '../assets/scripts/farm/Farm';
import type { FarmStation } from '../assets/scripts/farm/Farm';
import { cropSizes, farmArt, pivots, terrain } from '../assets/scripts/farm/FarmData';
import { crops, drawTool, harvestEffects } from '../assets/scripts/farm/FarmHarvest';
import { fallow } from '../assets/scripts/farm/FarmFallow';
import { pond } from '../assets/scripts/farm/FarmPond';
import { plotGround } from '../assets/scripts/farm/FarmValley';
import { machines, machineIcon } from '../assets/scripts/farm/FarmMachines';
import { FarmMotion } from '../assets/scripts/farm/FarmMotion';
import { drawTransfers } from '../assets/scripts/farm/FarmDispatch';
import { drawWorker } from '../assets/scripts/farm/FarmCrew';
import { frameHeight } from '../assets/scripts/farm/FarmSprites';
import type { Brush } from '../assets/scripts/farm/FarmSprites';
import { farmBrush, fieldArt, fieldFrame, stripId } from '../assets/scripts/farm/FarmFieldArt';
import { FarmScreen } from '../assets/scripts/farm/FarmScreen';
import { farmArt as atlas, overviewScale } from '../assets/scripts/farm/FarmView';
import type { Drawing } from '../assets/scripts/Decor';
import { Game } from '../assets/scripts/Game';
import { goldRight, tabTop } from '../assets/scripts/ui/Navigation';
import { W, H, Viewport, type SafeBounds } from '../assets/scripts/Viewport';

test('crop geometry and pivots need no old texture frames', () => {
  for (const id of [...Object.keys(cropSizes), 'rgBrush', 'rgSoil', 'rgTurf']) ok(!(id in farmArt), id);
  equal(Object.keys(cropSizes).filter(k => k.startsWith('row')).length, 8);
  deepEqual(terrain.fields, JSON.parse(readFileSync('art/farm/map/ring-map.json', 'utf8')).fields);
  for (const { crop } of terrain.fields) {
    for (const id of [crop.ripe, crop.cut]) {
      const [w, h] = cropSizes[id];
      ok(w > 0 && h > 0 && pivots[id], id);
    }
  }
});

test('the farm atlas keeps one copy of each station, tool and effect', async () => {
  for (const id of ['farm33', 'farm36', 'farm38', 'farm48', 'farm50', 'farm55', 'rgSign'])
    ok(!(id in farmArt), id);
  for (const id of ['farm36', 'stationActive', 'rgBasket', 'farm34', 'farm35', 'upgradeArrow'])
    equal(atlas[id].page, 'farm-controls');
  const sheet = await sharp('assets/farm/farm-controls.png').metadata();
  deepEqual([sheet.width, sheet.height], [600, 900]);
  for (let i = 0; i < 12; i++) equal(atlas['farmWorker' + i].page, 'bear-crew');
  for (const start of [16, 20, 24, 58, 62]) for (let i = start; i < start + 4; ++i) {
    equal(atlas['farm' + i].page, 'raccoon');
    ok(!('farm' + i in farmArt));
  }
  for (const id of ['farm48', 'farm50', 'farm55']) equal(atlas[id].page, 'ingredients');
  deepEqual(Object.keys(atlas).filter(id => atlas[id].page === 'farm-hud').sort(),
    ['farmToast', 'farmVignette', 'farmWood']);
});

test('every garden sprite preserves its source pixels after repacking', async () => {
  const original = JSON.parse(readFileSync('art/farm/map/ring-atlas.json', 'utf8'));
  const master = sharp('art/farm/map/ring-garden.png');
  const packed = sharp('assets/farm/ring-garden.png');
  const { width, height } = await packed.metadata();
  deepEqual([width, height], [736, 244]);
  const ids = Object.keys(atlas).filter(id => atlas[id].page === 'ring-garden').sort();
  deepEqual(ids, ['rgBush', 'rgFlowers', 'rgRail', 'rgStone', 'rgTree', 'rgWhiteRail']);
  for (const id of ids) {
    const [left, top, w, h] = atlas[id].rect;
    const [x, y, sw, sh] = original[id].rect;
    deepEqual([w, h], [sw, sh], id);
    const actual = await packed.clone().extract({left, top, width:w, height:h}).ensureAlpha().raw().toBuffer();
    const expected = await master.clone().extract({left:x, top:y, width:w, height:h}).ensureAlpha().raw().toBuffer();
    ok(actual.equals(expected), id);
  }
});

test('the compact map packs only the four required building and fence frames', () => {
  const frames = (page: string) => Object.keys(atlas).filter(id => atlas[id].page === page);
  deepEqual(frames('ring-houses').sort(), ['rgBarn','rgBrokenRail','rgRotor','rgWindmill']);
  deepEqual(frames('ring-land'), ['rgLand']);
  deepEqual(frames('ring-ground'), ['rgApron']);
  deepEqual(atlas.rgLand.rect, [0, 0, 530, 530]);
  deepEqual(atlas.rgApron.rect, [0, 0, 671, 419]);
  for (const id of ['farm28', 'farm29', 'rgDirt', 'rgRailFront'])
    ok(!(id in atlas), id);
});

async function start(height = H, menu?: SafeBounds | null, overview = false) {
  const host = { game: new Game(), sound() {}, persist() {}, selectPage() {} };
  const v = new Viewport();
  if (menu === null) v.fit(W, height);
  else v.fitDouyin(W, height,undefined,menu);
  const screen = new FarmScreen(v, host, async () => {});
  await screen.enter();
  if (!overview) screen.magnify(1 / overviewScale);
  const stand = (action: FarmStation['action']) => {
    const { x, y } = host.game.farm.fields[0].stations.find(t => t.action === action)!;
    Object.assign(host.game.farm.player, { x, y });
  };
  const tap = (x: number, y: number) => {
    screen.down(x, y * H / height);
    screen.up(x, y * H / height);
  };
  const draw = () => {
    const images = new Map<string, { x: number; y: number; w: number; h: number; angle: number }>();
    const hud = new Set<string>();
    const labels: string[] = [];
    let progressRing = false;
    const colors = new Map<string,string>();
    const p: Brush = {
      text(label,x,y,size,color) { labels.push(label); colors.set(label,color); },
      box() {},
      path(_points, color) { if (color === '#144737') progressRing = true; },
      art(sheet, i) {
        ok(sheet === 'icons' && [0, 1, 12, 13].includes(i) || sheet === 'harvest' && i === 79 || sheet === 'navigation',
          'Missing farm art ' + sheet + i);
      },
      image(id, x, y, w, h, alpha, angle, flip, slice, crop) {
        ok(atlas[id], id);
        ok(Number.isFinite(x + y + w + h) && w > 0 && h > 0, id);
        const [, , a, b] = atlas[id].rect;
        if (slice) ok(slice[0] * 2 <= a && slice[1] * 2 <= b && slice[2] > 0, id);
        if (crop) ok(crop[0] + crop[2] <= a && crop[1] + crop[3] <= b, id);
        if (images.has('farmVignette')) hud.add(id);
        images.set(id, { x, y, w, h, angle: angle ?? 0 });
      },
    };
    screen.render(p as Drawing);
    return { images, hud, labels, colors, progressRing };
  };
  return { host, screen, draw, stand, tap, row: v.menuRow };
}

test('cargo stacks track the current capacity, with processed sacks distinct from raw produce', async () => {
  const {host, screen} = await start();
  const farm = host.game.farm;
  const render = () => {
    const counts = new Map<string, number>();
    let world = true;
    const p: Brush = {
      text() {}, box() {}, art() {},
      image(id) {
        if (id === 'farmVignette') world = false;
        if (world) counts.set(id, (counts.get(id) ?? 0) + 1);
      },
    };
    screen.render(p as Drawing);
    return (id: string) => counts.get(id) ?? 0;
  };
  for (const level of [0, 10]) {
    farm.skills.bag = level;
    const empty = render();
    for (const [n, layers] of [[1,1], [farm.capacity / 2,3], [farm.capacity,6]]) {
      farm.bags[0] = n;
      const raw = render();
      equal(raw('farmCrop0') - empty('farmCrop0'), layers);
      equal(raw('linenBag'), empty('linenBag'));
      farm.bags[0] = 0;
      farm.goods[0] = n;
      farm.packProcessed = true;
      const goods = render();
      equal(goods('linenBag') - empty('linenBag'), layers);
      equal(goods('carton'), empty('carton'));
      farm.goods[0] = 0;
      farm.packProcessed = false;
    }
  }
});

test('worker poses follow picking, carrying, handoff and distant view without changing inventory', () => {
  const w = { x: 0, y: 0, bag: 0, cursor: 0, right: true, returning: false, actionTime: 0 };
  const frames: string[] = [];
  const p: Brush = {
    text() {}, box() {}, art(sheet, i) { frames.push(sheet + i); },
    image(id) { frames.push(id); },
  };
  function pose(step: number, map = false) {
    frames.length = 0;
    const before = { ...w };
    drawWorker(p, w, 0, 0, 0, 0, map, step, true, 32);
    deepEqual(w, before);
    return frames.find(id => id.startsWith('farmWorker'));
  }
  equal(pose(0), 'farmWorker1');
  ok(!frames.includes('rgBasket'));
  w.actionTime = .14;
  equal(pose(0), 'farmWorker5');
  w.actionTime = 0;
  w.bag = 32;
  w.returning = true;
  equal(pose(34), 'farmWorker10');
  ok(frames.indexOf('rgBasket') >= 0 && frames.indexOf('rgBasket') < frames.indexOf('farmWorker10'));
  equal(frames.filter(id => id === 'harvest72').length, 3);
  w.actionTime = .12;
  equal(pose(34), 'farmWorker7');
  equal(frames.filter(id => id === 'harvest72').length, 4);
  equal(pose(34, true), 'farmWorker8Map');
  equal(frames.length, 1);
});

test('corn and rice keep their roots in place when switching to the overview atlas', () => {
  const farm = new Game().farm;
  for (const area of [0, 4]) for (const time of [0, 16]) {
    const field = farm.fields[area];
    const prefix = area === 0 ? (time ? 'row0cut' : 'row0ripe') : (time ? 'riceCut' : 'riceRipe');
    for (const plant of field.plants) plant.readyAt = time;
    const render = (scale: number) => {
      const strips: [string, number, number][] = [];
      const p = farmBrush({
        text() {}, box() {}, art() {},
        image(id, x, y, _w, h) {
          ok(id.startsWith(prefix), id);
          equal(atlas[id].page, area === 0 ? 'corn-stalks' : 'rice-stalks');
          equal(id.endsWith('Map'), scale < .3);
          // Row centres can land on half units. Compare before rounding to a whole pixel.
          strips.push([id.replace(/Map$/, ''), Math.round(2 * x / scale), Math.round((2 * y + h) / scale)]);
        },
      }, scale);
      crops(p, farm, field, area, 0, 0, 0, layout.height, layout.width, true);
      equal(strips.length * 4, field.plants.length);
      return strips;
    };
    deepEqual(render(overviewScale), render(.35));
  }
});

test('equipment, ingredients and moving parts reflect construction, inventory and mirrored belt travel', () => {
  for (const i of [0, 4]) {
    const f = new Game().farm.fields[i], {line} = f;
    const {mill, packer} = layout.fields[i];
    const images = new Map<string, {x: number, y: number, alpha: number}[]>();
    const labels: string[] = [];
    const p = farmBrush({
      box() {}, path() {}, text(label) { labels.push(label); },
      art() { throw Error('unmapped ingredient'); },
      image(id, x, y, _w, _h, alpha = 1) {
        ok(atlas[id], id);
        if (!images.has(id)) images.set(id, []);
        images.get(id)!.push({x, y, alpha});
      },
    });
    const draw = (overview = false) => {
      images.clear();
      labels.length = 0;
      const before = line.snapshot();
      machines(p, f, i, 0, 0, 1, overview);
      deepEqual(line.snapshot(), before);
    };
    draw();
    ok(images.get('cropMill')![0].alpha < 1 && images.get('boxPress')![0].alpha < 1);
    ok(labels.includes('装箱机 · 锁定') && !images.has('conveyor'));
    line.mill = true;
    line.input = 10;
    line.output = 20;
    draw();
    ok(labels.includes('出料已满') && images.has('hopperRim') && images.has('linenBag'));
    ok(!labels.includes('装箱机 · 锁定'));
    line.packer = line.belt = true;
    line.packing = 10;
    const beltPosition = () => images.get('linenBag')!.find(({x}) =>
      Math.abs(x - mill.x) > mill.w / 2 && Math.abs(x - packer.x) > packer.w / 2)!.x;
    line.advance(1.1);
    draw();
    ok(images.has('conveyor') && images.has('pressJaw') && !images.has('carton'));
    const start = beltPosition(), jaw = images.get('pressJaw')![0].y;
    line.advance(.6);
    draw();
    ok((beltPosition() - start) * (packer.x - mill.x) > 0);
    ok(images.get('pressJaw')![0].y > jaw);
    line.advance(.5);
    draw();
    ok(images.has('carton') && images.has('farmCrop' + i));
    draw(true);
    ok(images.has('cropMill') && images.has('boxPress') && images.has('conveyor'));
    ok(!images.has('pressJaw') && !images.has('farmToast'));
    images.clear();
    for (const kind of ['mill', 'belt', 'packer'] as const) machineIcon(p, i, kind, 50, 50, 100);
    for (const id of ['cropMill', 'boxPress', 'conveyor', 'carton', 'linenBag']) ok(images.has(id));
    images.clear();
    drawTransfers(p, 0, 0, .2, [{area:i, at:0}], false);
    ok(images.has('carton') && images.has('farmCrop' + i));
  }
});

test('player upgrade art follows the real budget, pressed row, max level and close target', async () => {
  for (const height of [H, H + 466]) {
    const { host, screen, draw, tap } = await start(height);
    const game = host.game, farm = game.farm;
    Object.assign(farm.player, layout.playerStation);
    await screen.enter();
    screen.tick(1.6);
    ok(screen.upgradeOpen);
    const first = draw().images;
    for (const id of ['upgradePanel', 'upgradeTitle', 'upgradeWallet', 'upgradeClose',
      'skillSpeed', 'skillBag', 'skillSwing', 'skillReach', 'upgradeDisabled']) {
      ok(first.has(id), id);
      equal(atlas[id].page, 'upgrade-panel');
    }
    ok(!first.has('upgradeAction'));
    game.cash = 1000;
    const enabled = draw().images;
    const x = enabled.get('upgradeAction')!.x, y = enabled.get('skillSpeed')!.y;
    screen.down(x, y * H / height);
    ok(draw().images.has('upgradePressed'));
    screen.up(x, y * H / height);
    equal(farm.skills.speed, 1);
    equal(game.cash, 960);
    farm.skills.speed = 5;
    ok(draw().images.has('upgradeComplete'));
    const close = enabled.get('upgradeClose')!;
    tap(close.x, close.y);
    ok(!screen.upgradeOpen);
  }
});

test('nearby workers stay behind the player and a full basket clears the active price sign', async () => {
  const { host, screen, stand } = await start();
  const { game } = host;
  game.farm.applyPreset(3);
  const farm = game.farm;
  stand('worker');
  farm.player.y -= 39;
  farm.bags[0] = farm.capacity;
  Object.assign(farm.fields[0].workers[0], { x: farm.player.x, y: farm.player.y + 8 });
  await screen.enter();
  const frames: string[] = [];
  let labelBottom = 0, stackTop = Infinity;
  const p: Brush = {
    text() {}, box() {}, art() {},
    image(id, x, y, _w, h) {
      if (frames.includes('farmVignette')) return;
      frames.push(id);
      if (id === 'signTeal' && Math.abs(x - W / 2) < 1) labelBottom = y + h / 2;
      if (id === 'farmCrop0' && Math.abs(x - W / 2) < 55) stackTop = Math.min(stackTop, y - h / 2);
    },
  };
  screen.render(p as Drawing);
  ok(frames.includes('stationActive'));
  ok(frames.includes('farmWorker0') && frames.lastIndexOf('farmWorker0') < frames.indexOf('farm16'));
  ok(labelBottom > 0 && stackTop < Infinity && labelBottom <= stackTop);
});

test('the backpack shows its fill, all carried crops and a distinct full state', async () => {
  for (const menu of [null, undefined, { left: 340, right: 730, top: 20, bottom: 70 }]) {
    const { host, draw, row } = await start(H, menu);
    const farm = host.game.farm;
    const empty = draw();
    ok(empty.labels.includes('0/' + playerCapacity));
    farm.bags.fill(1);
    farm.bags[0] += playerCapacity - farm.pack;
    const full = draw(), label = playerCapacity + '/' + playerCapacity;
    ok(full.labels.includes(label));
    ok(full.colors.get(label) !== empty.colors.get('0/' + playerCapacity));
    const hud = full.images.get('packLeather')!, tray = full.images.get('farmToast')!;
    ok(tray.y - tray.h / 2 >= hud.y + hud.h / 2 - 2);
    ok(tray.x - tray.w / 2 > 0 && tray.x + tray.w / 2 < W);
    ok(tray.y - tray.h / 2 > 119 || tray.x - tray.w / 2 > goldRight(host.game,row) - 8);
    for (const area of farm.bags.keys()) {
      const icon = full.images.get('farmCrop' + area)!;
      ok(Math.abs(icon.x - tray.x) + icon.w / 2 <= tray.w / 2);
      ok(Math.abs(icon.y - tray.y) + icon.h / 2 <= tray.h / 2);
    }
    farm.bags[1] = 0;
    const after = draw();
    ok(!after.images.has('farmCrop1'));
    ok(after.labels.includes((playerCapacity - 1) + '/' + playerCapacity));
  }
});

test('the balance only flashes after packing an entire box', async () => {
  const { host, screen, draw } = await start();
  const game = host.game;
  game.cash = 1234567;
  const line = game.farm.fields[0].line;
  line.mill = line.packer = true;
  line.packing = 10;
  screen.tick(3.95);
  ok(!draw().labels.includes('+20'));
  screen.tick(.05);
  const { labels } = draw();
  ok(labels.includes('1,234,587') && labels.includes('+20'));
  equal(game.cash, 1234587);
  screen.tick(1.3);
  ok(!draw().labels.includes('+20'));
});

test('buying machines opens the next construction ring without adding cargo pads', async () => {
  const { host, screen, draw, stand } = await start();
  const farm = host.game.farm;
  stand('mill');
  await screen.enter();
  const first = draw();
  ok(first.labels.includes('加工机') && first.labels.includes(String(construction.mill)));
  ok(!first.labels.includes('卸原料'));
  for (const action of ['mill','packer'] as const) {
    stand(action);
    await screen.enter();
    ok(draw().images.has('stationActive'));
    ok(farm.purchase(farm.station!));
    stand('belt');
    await screen.enter();
    const next = draw();
    ok(!next.images.has('stationBasket'));
    ok(!next.labels.includes('卸原料'));
    equal(next.labels.includes('传送带'), action === 'packer');
  }
  for (const field of farm.fields) {
    deepEqual(field.stations.map(s => s.action).sort(), ['belt', 'mill', 'packer', 'unlock', 'worker']);
  }
});

test('machine transfers have no active or progress rings at normal or maximum altitude', async () => {
  for (const scale of [1, overviewScale]) {
    const { host, screen, draw } = await start();
    const farm = host.game.farm, line = farm.fields[0].line;
    const { mill, packer, intake } = layout.fields[0];
    line.mill = line.packer = true;
    farm.bags[0] = 4;
    screen.magnify(scale);
    const contact = async (point: { x: number; y: number }) => {
      Object.assign(farm.player, point);
      await screen.enter();
      screen.tick(.2);
      const { images, progressRing } = draw();
      equal(images.get('farm16')!.w, 84 * scale);
      equal(farm.station, undefined);
      ok(!images.has('stationActive') && !images.has('stationBasket'));
      ok(!progressRing);
      screen.tick(1);
      ok(!screen.upgradeOpen);
    };
    await contact(intake);
    equal(line.input, 4);
    equal(farm.pack, 0);
    line.output = 4;
    if (scale === 1) ok(draw().labels.includes('4/20'));
    await contact({ x: mill.x, y: mill.y + mill.h / 2 + 20 });
    equal(farm.goods[0], 4);
    equal(line.output, 0);
    ok(!draw().labels.includes('4/20'));
    await contact({ x: packer.x - packer.w / 2 - 20, y: packer.y });
    equal(line.packing, 4);
    equal(farm.pack, 0);
  }
});

test('all eight fields expose their complete planting grid and machine stations at unlock', async () => {
  const { host, screen, draw } = await start();
  equal(host.game.farm.fields.length, 8);
  for(const [i,f] of host.game.farm.fields.entries()){
    f.open=true;
    const {rows,cols} = fields[i].plot;
    equal(f.plants.length, rows*cols);
    const {x, y} = f.stations.find(s => s.action === 'mill')!;
    Object.assign(host.game.farm.player, {x, y});
    await screen.enter();
    const {images, labels} = draw();
    ok(labels.includes('加工机'));
    ok(images.has('stationActive'));
  }
});

test('every ingredient shares its icon with the matching field pickups', () => {
  deepEqual(harvestKinds, ['corn', 'milk', 'cane', 'berry', 'rice', 'nut', 'wheat', 'cocoa']);
  const icons = new Set<string>();
  for (const [i, kind] of harvestKinds.entries()) {
    const icon = fieldArt['farmCrop' + i];
    equal(icon.page, 'ingredients');
    icons.add(JSON.stringify(icon));
  }
  equal(icons.size, harvestKinds.length);
  deepEqual(fieldArt.farmCrop5.rect, [576, 0, 192, 192]);
  deepEqual(fieldArt.farmCrop6.rect, [0, 192, 192, 192]);
  deepEqual(fieldArt.farmCrop7.rect, [192, 192, 192, 192]);
  for (const id of ['farm48', 'farm50', 'farm55', 'caneChip']) equal(fieldArt[id].page, 'ingredients');
  equal(fieldFrame('rgCane', 50, 2500, 9, 24, .2, false, [66, 101, 16, 43])?.id, 'caneChip');
});

test('overview strips do not consume plants from the next row or across a path', () => {
  const farm = new Game().farm;
  for (const area of [0, 2, 3, 6]) {
    const f = farm.fields[area], {plot} = f;
    const counts = new Map<number, number>();
    const p: Brush = {
      art() {}, text() {}, box() {},
      image(id, x, y, w, h) {
        const strip = id.startsWith('row');
        const key = Math.round(y + h * (strip ? .5 : pivots[id][1] - .5));
        counts.set(key, (counts.get(key) ?? 0) + (strip ? 4 : 1));
      },
    };
    f.plants[plot.cols - 1].readyAt = plot.grow;
    crops(p, farm, f, area, 0, 0, 0, layout.height, layout.width, true);
    equal(counts.size, plot.rows);
    for (let row = 0; row < plot.rows; row++) {
      equal(counts.get(Math.round(plantPosition(area, row * plot.cols).y)), plot.cols);
    }
  }
});

test('the paddy keeps a full-width crossing and animates water only in close view', async () => {
  const { host, screen, draw } = await start();
  const farm = host.game.farm, field = farm.fields[4];
  const { x, y, width, gap } = field.plot;
  Object.assign(farm.player, { x, y });
  await screen.enter();
  const before = draw().images;
  ok(before.has('fallowMarsh') && !before.has('riceBoardwalk'));
  for (const area of farm.fields) area.open = true;
  await screen.enter();
  const after = draw().images, planks = after.get('riceBoardwalk')!;
  ok(!after.has('fallowMarsh') && after.has('riceBed'));
  ok(planks.w >= width && planks.h >= gap);
  equal(planks.x, after.get('farm16')!.x);
  equal(planks.y, after.get('farm16')!.y + 38.5);
  screen.tick(.4);
  const current = draw().images;
  deepEqual(current.get('riceBoardwalk'), planks);
  ok(current.get('riceRipples')!.h !== after.get('riceRipples')!.h);
  screen.magnify(.01);
  const far = draw().images;
  ok(far.has('riceBoardwalk') && !far.has('riceRipples'));
});

test('rice sprouts, ripens and is reaped into its own basket icon', () => {
  const farm = new Game().farm, rice = farm.fields[4], root = rice.plants[0];
  rice.open = rice.line.mill = true;
  const sprites = new Set<string>();
  const p = farmBrush({
    art() { throw Error('unmapped rice icon'); }, text() {},
    image(id) { ok(atlas[id], id); sprites.add(id); },
    box() {}, path(points) { ok(points.flat().every(Number.isFinite)); },
  });
  const ox = 80 - root.x, oy = 112 - root.y;
  for (const [left, phase] of [[20, 'riceCut'], [4, 'riceSprout'], [0, 'riceRipe']] as const) {
    for (const a of rice.plants) a.readyAt = left;
    sprites.clear();
    crops(p, farm, rice, 4, ox, oy, 0, 180, 180);
    ok([...sprites].some(id => id.startsWith(phase)), phase);
    ok(![...sprites].some(id => /^rice(Cut|Sprout|Ripe)/.test(id) && !id.startsWith(phase)));
  }
  Object.assign(farm.player, {x: root.x, y: root.y});
  for (let i = 0; i < 10; i++) {
    farm.elapse(.1);
    if (farm.control(.1).harvested) break;
  }
  equal(farm.toolKind, 'rice');
  ok(farm.bags[4] > 0);
  drawTool(p, farm, 80, 112);
  harvestEffects(p, farm, ox, oy, {x: 170, y: 60}, 180, 180);
  for (const id of ['farm48', 'farm49', 'farm50', 'farmCrop4']) ok(sprites.has(id), id);
  ok(!sprites.has('farmCrop6'));
});

test('all crop strips, individual plants and cut stems match across the entire field', () => {
  for (const { area, plot, crop } of fields) {
    if (harvestKinds[area] === 'rice') continue;
    if (plot.dx > 100) { equal(fieldArt.rgTurf.page, 'district-land'); continue; }
    const kind = harvestKinds[area];
    ok(kind === 'corn' ? atlas.cornBed : fieldArt[kind + 'Soil']);
    for (const ripe of [true, false]) {
      const strip = stripId(area, ripe);
      const [w, h] = cropSizes[strip];
      const plant = ripe ? crop.ripe : crop.cut, size = ripe ? crop.width : crop.cutWidth;
      for (let row = 0; row < plot.rows; row++) for (let col = 0; col < plot.cols; col++) {
        const { x, y } = plantPosition(area, row * plot.cols + col), slot = col % 4;
        const batch = fieldFrame(strip, x + (1.5 - slot) * plot.dx, y - h / 2, w, h, 0, false)!;
        const [u, v, width, height] = fieldArt[batch.id].rect;
        for (const angle of ripe ? [0, .14, -1.56] : [0]) {
          const ph = frameHeight(plant, size), arm = (pivots[plant][1] - .5) * ph;
          const single = fieldFrame(plant, x + arm * Math.sin(angle), y - arm * Math.cos(angle), size, ph, angle, false)!;
          equal(fieldArt[single.id].page, kind === 'corn' ? 'corn-stalks' : 'field-harvest');
          deepEqual(fieldArt[single.id].rect, [u + slot * width / 4, v, width / 4, height]);
          equal(single.w * 4, batch.w);
        }
      }
    }
  }
});

test('secondary crops recover on their original roots before becoming harvestable', () => {
  const farm = new Game().farm;
  for (const [area, recovering, ripe] of [
    [2, 'caneSprout', 'row2ripe'], [3, 'berrySprout', 'row3ripe'],
    [5, 'hazelCluster', 'rgHazel0'], [6, 'wheatSprout', 'row5ripe'], [7, 'cacaoPod', 'rgCocoa0'],
  ] as const) {
    const field = farm.fields[area], root = field.plants[0];
    Object.assign(farm.player, { x: root.x, y: root.y });
    const render = (left: number) => {
      const seen = new Set<string>();
      const p = farmBrush({
        art() {}, box() {}, text() {},
        image(id, x, y, w, h, alpha = 1) {
          ok(atlas[id] && w > 0 && h > 0 && alpha >= 0 && alpha <= 1, id);
          if (id.includes('Sprout')) ok(field.plants.some(a => a.x === x && Math.abs(a.y - y - h / 2) < .001));
          seen.add(id);
        },
      });
      for (const a of field.plants) a.readyAt = left;
      crops(p, farm, field, area, 0, 0, 0, layout.height, layout.width);
      return (key: string) => [...seen].some(id => id.startsWith(key));
    };
    const bare = render(field.plot.grow - 1);
    ok(!bare(recovering) && !bare(ripe));
    const growing = render(field.plot.grow / 5);
    ok(growing(recovering) && !growing(ripe), recovering);
    const ready = render(0);
    ok(!ready(recovering) && ready(ripe), ripe);
  }
});

test('milking draws two whole frames with the head pinned to the neck in either direction', () => {
  const farm = new Game().farm, area = harvestKinds.indexOf('milk'), field = farm.fields[area];
  for (const plant of field.plants) plant.readyAt = plant.cycle;
  for (const age of [0, .125, .375]) {
    farm.clock = age;
    const directions = new Set<boolean>();
    let body: { x: number; y: number; scale: number; flip: boolean } | undefined, heads = 0;
    const brush: Brush = {
      art() {}, text() {}, box() {},
      image(id, x, y, w, h, alpha, angle = 0, flip = false, slice, crop) {
        if (id === 'farm32' || id === 'farm37') return;
        equal(crop, undefined);
        if (id === 'cowBody') {
          equal(body, undefined);
          body = {x, y, scale: w / 160, flip};
          return;
        }
        equal(id, 'cowHead');
        ok(body);
        equal(flip, body.flip);
        directions.add(flip);
        const side = flip ? -1 : 1, c = Math.cos(angle), s = Math.sin(angle);
        const dx = (x - body.x) / body.scale - 23 * side;
        const dy = (y - body.y) / body.scale + 4.5;
        ok(Math.abs(dx * c + dy * s - side * 9) < 1e-8);
        ok(Math.abs(dy * c - dx * s + 14) < 1e-8);
        equal(angle !== 0, age !== 0);
        heads++;
        body = undefined;
      },
    };
    crops(farmBrush(brush), farm, field, area, 0, 0, 0, layout.height, layout.width);
    equal(heads, field.plants.length);
    equal(directions.size, 2);
  }
});

test('orchard crowns use the same trees after harvest', () => {
  for (const kind of ['nut', 'cocoa'] as const) {
    const { area, plot, crop } = fields[harvestKinds.indexOf(kind)];
    for (let row = 0; row < plot.rows; row++) for (let col = 0; col < plot.cols; col++) {
      const { x, y } = plantPosition(area, row * plot.cols + col);
      const h = frameHeight(crop.ripe, crop.width);
      const ripe = fieldFrame(crop.ripe, x, y - h / 2, crop.width, h, 0, false)!;
      const bareH = frameHeight(crop.cut, crop.cutWidth);
      const bare = fieldFrame(crop.cut, x, y - bareH / 2, crop.cutWidth, bareH, 0, false)!;
      equal(fieldArt[ripe.id].page, 'grove-dairy');
      equal(fieldArt[bare.id].rect[0] - fieldArt[ripe.id].rect[0], 168);
    }
  }
});

test('ground stock lands once per plant, remains above regrowth and flies from the ground on pickup', () => {
  const farm = new Game().farm;
  for (const [area, field] of farm.fields.entries()) {
    const plant = field.plants[0], ox = 60 - plant.x, oy = 180 - plant.y;
    const points: number[][] = [];
    let sprites = 0;
    const brush: Brush = {
      text() {}, box() {}, image() { sprites++; },
      art(sheet, index, x, y, w) {
        if (index === 72 + area) points.push([x, y, w, sprites]);
      },
    };
    const at = (seconds: number) => {
      farm.clock = seconds;
      // Neighbouring cows also use bottle icons. Isolate this pile while counting.
      if (area === 1) for (const other of field.plants) if (other !== plant) other.readyAt = seconds + 12;
      points.length = sprites = 0;
      crops(brush, farm, field, area, ox, oy, 0, 250, 200);
      equal(points.length, 1);
      equal(points[0][3], sprites);
      return points[0];
    };
    plant.readyAt = field.plot.grow;
    plant.ground = 1;
    const falling = at(.1), landed = at(.5);
    ok(falling[1] < landed[1]);
    deepEqual(at(field.plot.grow).slice(0, 3), landed.slice(0, 3));
    plant.ground = 1000;
    ok(at(field.plot.grow)[2] > landed[2]);
    const pickup = { x: plant.x, y: plant.y, age: 0, area, angle: 0, pickupOnly: true };
    farm.rewards.splice(0, farm.rewards.length, pickup);
    points.length = sprites = 0;
    harvestEffects(brush, farm, ox, oy, { x: 120, y: 80 }, 250);
    equal(sprites, 0);
    equal(points.length, 1);
    deepEqual(points[0].slice(0, 3), landed.slice(0, 3));
    pickup.age = .2;
    harvestEffects(brush, farm, ox, oy, { x: 120, y: 80 }, 250);
    ok(points[1][0] > landed[0] && points[1][1] < landed[1]);
  }
});

test('milk starts at the bottle beside the cow and joins the basket arc', async () => {
  const { host } = await start(), farm = host.game.farm;
  const area = harvestKinds.indexOf('milk'), field = farm.fields[area];
  const { x, y } = field.plants[0], ox = 200 - x, oy = 240 - y;
  const reward = { x, y, area, age: 0, angle: 0 };
  farm.rewards.push(reward);
  const points: number[][] = [];
  const brush: Brush = {
    text() {}, box() {}, image() {}, path() {},
    art(sheet, i, px, py) { if (sheet === 'harvest' && i === 72 + area) points.push([px, py]); },
  };
  crops(brush, farm, field, area, ox, oy, 0, 500);
  const first = points.find(([x,y])=>x===261 && y===212)!;
  deepEqual(first, [261, 212]);
  const at = (age: number) => {
    points.length = 0;
    reward.age = age;
    harvestEffects(brush, farm, ox, oy, { x: 300, y: 300 }, 500);
    return points[0];
  };
  deepEqual(at(0), first);
  deepEqual(at(.18), [214, 95]);
});


test('the former field bar accepts movement without showing routes or changing the bag', async () => {
  for (const h of [H, H + 466]) {
    const { host, screen, draw, tap, row } = await start(h);
    const f = host.game.farm, startAt = { ...f.player }, y = tabTop(h - H, row) - 60;
    const check = () => {
      const { hud, labels } = draw();
      for (const id of ['farmSlot', 'farmLit', 'farm38', 'farmToast']) ok(!hud.has(id), id);
      ok(!labels.some(s => /指路|向下走|拖动摇杆|光圈|跟随箭头/.test(s)));
    };
    check();
    for (let i = 0; i < f.fields.length; ++i) {
      const x = W / 2 + (i - 3) * 98;
      tap(x, y);
      check();
    }
    ok(f.fields.slice(1).every(field => !field.open));
    f.fields[0].line.mill = true;
    f.bags[0] = 7;
    screen.down(375, y * H / h);
    equal(Math.round(draw().images.get('farm34')!.y), y);
    screen.up(375, y * H / h);
    check();
    deepEqual(f.player, startAt);
    equal(f.pack, 7);
    Object.assign(f.player,layout.fields[0].intake);
    f.control(.1);
    for (let i = 0; i < 60 && !f.fields[0].line.input; i++) screen.tick(1 / 60);
    ok(f.fields[0].line.input > 0);
    equal(f.station, undefined);
    check();
    screen.tick(1);
    equal(f.pack, 0);
  }
});

test('the bag HUD counts raw and processed goods, but feeding a mill never credits supplies', async () => {
  const { host, screen, draw } = await start();
  const f = host.game.farm;
  f.fields[0].line.mill = f.fields[0].line.packer = true;
  f.bags[0] = 7;
  f.goods[0] = 3;
  Object.assign(f.player, layout.fields[0].intake);
  await screen.enter();
  ok(draw().labels.includes('10/128'));
  screen.tick(1);
  equal(f.pack, 3);
  ok(draw().labels.includes('3/128'));
  equal(host.game.supplies[0], 0);
  equal(host.game.cash, startingCash);
  equal(f.fields[0].line.input + f.fields[0].line.output * 5, 7);
});

test('working landmarks and planting surfaces replace only their own fallow plots', async () => {
  const {host, screen, draw} = await start(H, undefined, true);
  const props = ['cornRack', 'dairyTrough', 'caneSpout', 'berryStand', 'riceRack', 'nutBasket', 'wheatCart', 'cocoaTable'];
  const surfaces = ['cornBed', 'rgTurf', 'caneSoil', 'berrySoil', 'riceBed', 'nutTurf', 'wheatSoil', 'cocoaTurf'];
  for (let i = 0; i < props.length; i++) {
    host.game.farm.fields[i].open = true;
    await screen.enter();
    const {images} = draw();
    for (let j = 0; j < props.length; j++) {
      equal(images.has(props[j] + 'Map'), j <= i, props[j]);
      equal(images.has(surfaces[j]), j <= i, surfaces[j]);
    }
    ok(images.has('duckPond') && !images.has('pondRipple'));
  }
});

test('south hiring signs fit between the front fence posts, including a three-digit price', () => {
  const game = new Game();
  for (const field of game.farm.fields) field.open = true;
  for (const area of [3, 5]) {
    const field = game.farm.fields[area];
    const worker = field.stations.find(s => s.action === 'worker')!;
    let rails = 0;
    const p: Brush = {art() {}, image() {}, text() {}, box() {}};
    plotGround(p, field, area, 0, 0, (id, x, y, width) => {
      if (id !== 'rgRail' || y <= field.plot.y) return;
      rails++;
      ok(Math.abs(x - worker.x) - width / 2 >= 121, field.plot.name);
    }, false, 0);
    ok(rails > 0);
  }
});

test('ducks stay in the pond and the overview omits the small water effects', () => {
  for (const flip of [false, true]) for (const overview of [false, true]) {
    const poses = new Set<string>();
    for (const t of [0, 1, 2, 4, 6, 10, 20]) {
      const seen: string[] = [];
      const p: Brush = {
        art() {}, text() {}, box() {},
        image(id, x, y, w, h, alpha = 1) {
          ok(atlas[id] && alpha >= 0 && alpha <= 1);
          if (id.startsWith('duckling')) {
            ok((x / 372) ** 2 + ((y + h * .42) / 245) ** 2 < 1);
            poses.add(id);
          }
          seen.push(id);
        },
      };
      pond(p, 0, 0, t, overview, flip);
      equal(seen.filter(id => id.startsWith('duckling')).length, 3);
      equal(seen.includes('pondGlint'), !overview);
      equal(seen.includes('pondRipple'), !overview);
    }
    equal(poses.size, 3);
  }
});

test('locked plots have individual landmarks, a single active gate and a clear rice crossing', () => {
  const farm = new Game().farm;
  const types = ['Trough', 'Flume', 'Basket', 'Pond', 'Stump', 'Rake', 'Crate'];
  for (const overview of [true, false]) {
    const suffix = overview ? 'Map' : '';
    for (const [i, type] of types.entries()) {
      const field = farm.fields[i + 1], seen: string[] = [];
      const p: Brush = {
        art() {}, text() {}, box() {},
        image(id, _x, y, _w, h) {
          ok(atlas[id], id);
          seen.push(id);
          const {gap, y: middle} = field.plot;
          if (gap) ok(Math.abs(y - middle) >= (gap + h) / 2, id);
        },
      };
      fallow(p, field, 0, 0, overview);
      ok(seen.includes('fallow' + type + suffix));
      equal(seen.filter(id => id === 'fallowLock' + suffix).length, 1);
      equal(seen.includes('farm37'), i === 0);
    }
  }
});

test('reclamation fades after purchase and does not replay on load', async () => {
  const {host, screen, draw} = await start(H, undefined, true);
  const f = host.game.farm, field = f.fields[1];
  const point = field.stations.find(s => s.action === 'unlock')!;
  Object.assign(f.player, field.gate);
  host.game.cash += construction.unlock[1];
  ok(f.purchase(point));
  screen.tick(.05);
  screen.tick(.12);
  const during = draw().images;
  ok(during.has('fallowTroughMap') && during.has('rgCowMap') && during.has('farm44'));
  const saved = host.game.save();
  screen.tick(1);
  ok(!draw().images.has('fallowTroughMap'));
  host.game = new Game(saved);
  ok(!host.game.loadFailed);
  await screen.enter();
  screen.tick(.12);
  const loaded = draw().images;
  ok(loaded.has('rgCowMap') && !loaded.has('fallowTroughMap') && !loaded.has('farm44'));
});

test('the next field shows its price and reveals crops only after purchase', async () => {
  const { host, screen, draw } = await start();
  const f = host.game.farm, field=f.fields[1];
  const point = field.stations.find(s=>s.action==='unlock')!;
  Object.assign(f.player,{x:point.x,y:point.y});
  await screen.enter();
  const locked = draw();
  ok(!locked.labels.includes(field.plot.name));
  ok(locked.labels.includes('开放') && locked.labels.includes(String(f.price(point))));
  ok(!locked.images.has('rgCow'));
  ok(!f.purchase(point));
  host.game.cash += construction.unlock[1];
  ok(f.purchase(point));
  const opened = draw();
  ok(opened.images.has('rgCow'));
  ok(opened.labels.includes('加工机'));
});

test('upgrade and hiring rings still activate and show progress without legacy controls', async () => {
  const { host, screen, draw, stand } = await start(H + 466);
  host.game.farm.applyPreset(3);
  for (const action of ['mill','packer','belt','worker'] as const) {
    stand(action);
    await screen.enter();
    screen.tick(.2);
    const { images, labels, progressRing } = draw();
    ok(images.has('stationActive') && progressRing);
    ok(!labels.some(s => /农舍|扩建|收割工|搬运工/.test(s)));
  }
});

test('old zoom button positions accept drags while gesture zoom and movement still work', async () => {
  for (const h of [H, H + 466]) {
    const { host, screen, draw, stand } = await start(h);
    const f = host.game.farm, controls = draw().images;
    const x = W - 57, middle = h * .42;
    for (const id of ['farmPlus', 'farmFit', 'farmMinus', 'farmRound']) ok(!controls.has(id), id);
    for (const offset of [-91, 0, 91]) {
      const y = (middle + offset) * H / h;
      screen.down(x, y);
      screen.move(x - 100, y);
      equal(draw().images.get('farm34')!.x, x);
      equal(draw().images.get('farm35')!.x, x - 62);
      screen.up(x - 100, y);
      equal(draw().images.get('farm16')!.w, 84);
    }
    for (const field of f.fields) {
      field.open = true;
      Object.assign(f.player, field.gate);
      await screen.enter();
      for (const [factor, scale] of [[.01, overviewScale], [20, 1.9]]) {
        screen.magnify(factor);
        const { images } = draw();
        equal(images.get('farm16')!.w, 84 * scale);
        ok(images.has('rgLand'));
        deepEqual(images.get('farm34'), controls.get('farm34'));
        equal(draw().labels.includes(field.plot.name),scale === overviewScale);
      }
    }
    host.game.cash += construction.worker[0];
    f.fields[0].line.mill=true;
    stand('worker');
    ok(f.purchase(f.station!));
    Object.assign(f.player,layout.playerStation);
    await screen.enter();
    screen.tick(1.6);
    const { images, labels } = draw();
    ok(!images.has('stationTeam'));
    ok(!labels.some(s => /岗位状态|岗位 \d|在岗|休息|召回/.test(s)));
    ok(screen.upgradeOpen);
    screen.down(375,30);screen.up(375,30);ok(!screen.upgradeOpen);
    screen.magnify(.01);
    equal(draw().images.get('farm16')!.w, 84 * overviewScale);
    screen.key('d', true);
    screen.tick(.1);
    screen.key('d', false);
    ok(f.player.x > layout.playerStation.x);
    equal(f.fields[0].workers.length, 1);
    equal(f.fields[0].workers[0].bag, 0);
  }
});

test('the initial overview follows the first movement unless the player has manually zoomed', async () => {
  for (const manual of [true, false]) {
    const { screen, draw } = await start(H, undefined, true);
    const initial = draw();
    equal(initial.images.get('farm16')!.w, 84 * overviewScale);
    for (const plot of plots) {
      ok(initial.labels.includes(plot.name));
      ok(initial.labels.includes(String(plot.area + 1)));
    }
    if (manual) screen.magnify(2);
    screen.key('d', true);
    screen.tick(.15);
    screen.key('d', false);
    screen.tick(.01);
    const near = draw();
    const w = near.images.get('farm20')!.w;
    if (manual) equal(w, 84 * overviewScale * 2);
    else ok(w > 84 * overviewScale * 2);
    for (const plot of plots) ok(!near.labels.includes(plot.name));
  }
});

test('highest view fits the entire playable map above the joystick, independent of player position', async () => {
  for (const height of [H,H+466]) {
    const {host,screen,draw}=await start(height);
    const f=host.game.farm;
    const normal=draw().images;
    screen.magnify(.001);
    const first=draw();
    const marker=first.images.get('farm16')!;
    const scale=marker.w/84;
    const left=marker.x-f.player.x*scale;
    const top=marker.y-(f.player.y-38.5)*scale;
    ok(left>0 && left+layout.width*scale<W);
    ok(Math.abs(left+layout.width*scale/2-W/2)<.001);
    const stick=first.images.get('farm34')!;
    ok(top>150 && top+layout.height*scale<stick.y-stick.h/2);
    for(const name of ['farm34','packLeather']) deepEqual(first.images.get(name),normal.get(name));
    for(const field of f.fields) ok(first.labels.includes(field.plot.name));
    const apron=first.images.get('rgApron')!;
    ok(apron && first.images.has('rgWindmill') && first.images.has('rgBarn'));
    host.game.farm.applyPreset(3);
    for(const field of f.fields) {
      Object.assign(f.player,field.gate);
      screen.view.relocate(f);
      screen.magnify(.1);
      const {images,labels}=draw();
      deepEqual(images.get('rgApron'),apron);
      ok(images.has('riceBoardwalk') && images.has('riceBed'));
      const player=images.get('farm16')!;
      ok(Math.abs(player.x-left-f.player.x*scale)<.001);
      ok(Math.abs(player.y-top-(f.player.y-38.5)*scale)<.001);
      for (const a of f.fields) ok(labels.includes(a.plot.name));
    }
    screen.magnify(1/scale);
    const close=draw().images.get('farm16')!;
    ok(Math.abs(close.w-84)<.001 && Math.abs(close.x-W/2)<.001);
  }
});

test('overview skips per-item drawing without changing the underlying inventory', async () => {
  const {host,screen}=await start();
  host.game.farm.applyPreset(3);
  screen.magnify(.001);
  let images=0;
  const brush={image(){images++},art(){images++},box(){},path(){},text(){}} as unknown as Drawing;
  screen.render(brush);
  const baseline=images;
  for(const field of host.game.farm.fields)for(const plant of field.plants)plant.ground=100;
  images=0;
  screen.render(brush);
  equal(images,baseline);
  ok(host.game.farm.fields.every(field=>field.plants.every(a=>a.ground===100)));
});

test('cancel releases movement and a new game resets zoom and footsteps', async () => {
  const { host, screen, draw } = await start();
  const f = host.game.farm;
  screen.key('d', true);
  screen.tick(.22);
  screen.hide();
  const point = { ...f.player };
  screen.tick(.05);
  deepEqual(f.player, point);
  f.fields[7].open = true;
  screen.magnify(1.25);
  equal(draw().images.get('farm20')!.w, 84 * 1.25);
  host.game = new Game();
  await screen.enter();
  const { images } = draw();
  equal(images.get('farm16')!.w, 84 * overviewScale);
  ok(!images.has('farm44'));
  ok(!host.game.farm.fields[7].open);
  deepEqual(host.game.farm.player, layout.spawn);
});

test('the truck and all eight packers render without a dispatch sign or route guides', async () => {
  const { host, screen } = await start();
  const farm = host.game.farm;
  farm.applyPreset(3);
  Object.assign(farm.player, layout.dispatch);
  await screen.enter();
  for (const factor of [.6, .01]) {
    screen.magnify(factor);
    let aprons = 0;
    const brush: Brush = {
      art() {}, box() {},
      image(id) { if (id === 'rgApron' || id === 'cornApron') ++aprons; },
      path(_points, color) { ok(color !== '#fff6c7db'); },
      text(label) { ok(label !== '统一发车'); },
    };
    screen.render(brush as Drawing);
    if (factor === .01) equal(aprons, 8);
  }
});

test('panorama combines uniform rows without moving roots or merging mixed crops', () => {
  const farm = new Game().farm;
  for (const area of [0, 2, 3, 4, 6]) {
    const field = farm.fields[area], {plot, plants} = field;
    const rows: [number, number, number][] = [];
    const draw = () => {
      rows.length = 0;
      crops({
        art() {}, box() {}, text() {},
        image(id, x, y, w, h) {
          if (atlas[id]?.page === 'planting-rows') rows.push([x, y + h / 2, w]);
        },
      }, farm, field, area, 0, 0, 0, layout.height, layout.width, true, true);
    };
    for (const time of [0, 15]) {
      for (const plant of plants) plant.readyAt = time;
      draw();
      equal(rows.length, plot.rows);
      for (let i = 0; i < plot.rows; i++) {
        const root = plants[i * plot.cols];
        deepEqual(rows[i], [root.x + (plot.cols - 1) * plot.dx / 2, root.y, plot.width]);
      }
      plants[plot.cols - 1].readyAt = time ? 0 : 15;
      draw();
      const mixed = rows.filter(([, y]) => y === plants[0].y);
      ok(mixed.length > 1);
      equal(mixed.reduce((total, [, , width]) => total + width, 0), plot.width);
      equal(mixed[mixed.length - 1][0], plants[plot.cols - 1].x);
      equal(rows[mixed.length][1], plants[plot.cols].y);
    }
  }
});

test('world culling preserves rotated sprites and the safe-area bleed', () => {
  const drawn: string[] = [];
  const p = farmBrush({
    text() {}, art() {}, box() {}, image(id) { drawn.push(id); },
  }, 2, 0, 0, { height: H, bleed: 80 });
  p.image('outside', -80, 0, 10, 10);
  p.image('top', 20, -36, 20, 8);
  p.image('rotated', -42, 40, 20, 100, 1, Math.PI / 2);
  p.image('bottom', 10, H, 20, 20);
  deepEqual(drawn, ['top', 'rotated']);
});

test('a partial pickup leaves real stock behind and loads the basket only at impact', () => {
  const farm = new Game().farm, field = farm.fields[0];
  const plant = field.plants[0], motion = new FarmMotion();
  Object.assign(farm.player, { x: plant.x, y: plant.y });
  plant.ground = 5;
  plant.readyAt = field.plot.grow;
  field.line.mill = true;
  farm.bags[0] = farm.capacity;
  motion.follow(farm, 0);
  farm.control(.01);
  equal(farm.rewards.length, 0);
  equal(plant.ground, 5);
  farm.bags[0] -= 1;
  farm.control(.01);
  equal(plant.ground, 4);
  equal(farm.pack, farm.capacity);
  equal(motion.carried(farm), farm.capacity - 1);
  equal(farm.rewards[0].pile, 5);
  farm.control(.32);
  farm.elapse(.32);
  equal(motion.catchAge(farm), Infinity);
  farm.control(.04);
  farm.elapse(.04);
  ok(Math.abs(motion.catchAge(farm) - .02) < 1e-7);
  equal(motion.carried(farm), farm.capacity);
  const before = farm.snapshot();
  const p: Brush = { art() { throw Error('overview pickup'); }, text() {}, box() {}, image() {} };
  harvestEffects(p, farm, -plant.x, -plant.y, { x: 0, y: 0 }, H, W, true);
  deepEqual(farm.snapshot(), before);
});

test('the mill and belt can finish together without a phantom bag or replay on load', () => {
  const farm = new Game().farm, field = farm.fields[0], {line} = field;
  const fx = new FarmMotion();
  line.mill = line.packer = line.belt = true;
  line.feed(line.raw);
  line.output = 1;
  fx.follow(farm, 0);
  farm.elapse(1);
  fx.follow(farm, 1);
  equal(line.output, 1);
  equal(fx.lines[0].milled, 0);
  const images: string[] = [];
  const brush: Brush = { art() {}, box() {}, text() {}, image(id) { images.push(id); } };
  machines(brush, field, 0, 0, 0, farm.clock, false, fx.lines[0], fx.lines[0].build);
  equal(images.filter(id => id === 'linenBag').length, 2);
  ok(images.includes('beltSlats'));
  const saved = farm.snapshot();
  const restored = Farm.load(saved);
  fx.follow(restored, 0);
  equal(fx.lines[0].milled, Infinity);
  equal(fx.lines[0].build.mill, Infinity);
  deepEqual(restored.snapshot(), saved);
});

test('building lands in fixed pieces, then the active machine takes over', () => {
  const game = new Game(), farm = game.farm, field = farm.fields[0];
  const station = field.stations.find(s => s.action === 'mill')!;
  Object.assign(farm.player, { x: station.x, y: station.y });
  const motion = new FarmMotion();
  motion.follow(farm, 0);
  ok(farm.purchase(station));
  const draw = (dt: number) => {
    farm.elapse(dt);
    motion.follow(farm, dt);
    const frames: string[] = [], fx = motion.lines[0];
    machines({ art() {}, box() {}, text() {}, image(id) { frames.push(id); } },
      field, 0, 0, 0, farm.clock, false, fx, fx.build);
    return frames;
  };
  draw(.01);
  equal(draw(.26).filter(id => id === 'cropMill').length, 3);
  const landing = draw(.26);
  ok(landing.includes('farm44') && landing.includes('farm37'));
  const still = draw(.5);
  equal(still.filter(id => id === 'cropMill').length, 1);
  ok(!still.includes('farm44') && !still.includes('farm37'));
});

test('sealing follows the press stroke, cash precedes the truck, and re-entry clears transit', () => {
  const game = new Game(), farm = game.farm, field = farm.fields[0], {line} = field;
  const motion = new FarmMotion(), before = game.cash;
  line.mill = line.packer = true;
  line.packing = 10;
  motion.follow(farm, 0);
  const draw = (dt: number) => {
    game.advance(dt, true);
    motion.follow(farm, dt);
    const images: {id:string; x:number; angle:number}[] = [];
    const p: Brush = {art() {}, text() {}, box() {}, image(id, x, y, w, h, a, angle = 0) { images.push({id,x,angle}); }};
    machines(p, field, 0, 0, 0, farm.clock, false, motion.lines[0]);
    motion.dispatch.draw(p, 0, 0, farm.clock, false, layout.width, layout.height, 0);
    return (id: string) => images.find(sprite => sprite.id === id);
  };
  const fold = draw(1.8);
  ok(fold('cartonFlap')!.angle && fold('pressJaw') && !fold('cartonSeal'));
  ok(draw(1.6)('cartonSeal'));
  equal(game.cash, before);
  const departure = draw(.6);
  equal(game.cash, before + 10 * line.unitPrice);
  equal(departure('carton')!.x, layout.fields[0].packer.x);
  equal(departure('truckBody')!.x, layout.dispatch.x);
  const arrive = draw(1.6);
  ok(arrive('carton'));
  const driving = draw(.65);
  ok(driving('truckWheel')!.angle < 0 && driving('truckDust'));
  equal(game.cash, before + 10 * line.unitPrice);
  motion.follow(farm, 0);
  const idle = draw(.1);
  ok(!idle('carton') && !idle('truckDust'));
  equal(idle('truckWheel')!.angle, 0);
});
