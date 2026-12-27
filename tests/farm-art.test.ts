import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { fields, layout, plantPosition } from '../cocos/assets/scripts/farm/FarmMap';
import { construction, loadingPrices, loadingValues, startingCash } from '../cocos/assets/scripts/farm/FarmGrowth';
import { Farm, harvestKinds, loaderStation, playerCapacity, plots } from '../cocos/assets/scripts/farm/Farm';
import type { FarmStation } from '../cocos/assets/scripts/farm/Farm';
import { cropSizes, farmArt, pageOffsets, pivots, sceneSlots, terrain } from '../cocos/assets/scripts/farm/FarmData';
import { crops, drawTool, harvestEffects } from '../cocos/assets/scripts/farm/FarmHarvest';
import { fallow } from '../cocos/assets/scripts/farm/FarmFallow';
import { pond } from '../cocos/assets/scripts/farm/FarmPond';
import { plotGround } from '../cocos/assets/scripts/farm/FarmValley';
import { machines, machineIcon } from '../cocos/assets/scripts/farm/FarmMachines';
import { FarmMotion } from '../cocos/assets/scripts/farm/FarmMotion';
import { drawWorker } from '../cocos/assets/scripts/farm/FarmCrew';
import { frameHeight } from '../cocos/assets/scripts/farm/FarmSprites';
import type { Brush } from '../cocos/assets/scripts/farm/FarmSprites';
import { defaultFarmScale, farmBrush, fieldArt, fieldFrame, stripId } from '../cocos/assets/scripts/farm/FarmFieldArt';
import { FarmScreen } from '../cocos/assets/scripts/farm/FarmScreen';
import { farmArt as atlas } from '../cocos/assets/scripts/farm/FarmView';
import type { Drawing } from '../cocos/assets/scripts/Decor';
import { Game } from '../cocos/assets/scripts/Game';
import { goldRight, tabTop } from '../cocos/assets/scripts/ui/Navigation';
import { W, H, Viewport, type SafeBounds } from '../cocos/assets/scripts/Viewport';
import { resourcesArt } from './cocosDrawing';

test('crop geometry and pivots need no old texture frames', () => {
  for (const id of [...Object.keys(cropSizes), 'rgBrush', 'rgSoil', 'rgTurf']) ok(!(id in farmArt), id);
  equal(Object.keys(cropSizes).filter(k => k.startsWith('row')).length, 8);
  deepEqual(terrain.fields.map(({ name, plot, crop }) => [
    name, plot.dx, plot.dy, plot.oddRowShiftX, crop.ripe, crop.cut, crop.width, crop.cutWidth, crop.cutOpacity,
  ]), [
    ['玉米田', 50, 43, 11, 'rgCorn', 'rgStubble', 71, 32, 1],
    ['奶牛牧场', 154, 75, 33.88, 'rgCow', 'rgCow', 111, 111, .65],
    ['甘蔗田', 62, 32, 13.64, 'rgCane', 'rgStubble', 73, 37, 1],
    ['草莓园', 67, 64, 14.74, 'rgBerry', 'rgBerryBare', 86, 78, 1],
    ['坚果林', 151, 98, 33.22, 'rgHazel', 'rgHazelBare', 137, 137, 1],
    ['小麦田', 54, 41, 11.88, 'rgWheat', 'rgStubble', 69, 33, 1],
    ['可可园', 126, 135, 27.72, 'rgCocoa', 'rgCocoaBare', 138, 138, 1],
  ]);
  ok(!('rgSprout' in cropSizes));
  for (const id of ['rgSprout', 'rgBasket', 'rgApron', 'rgBrokenRail']) ok(!(id in pivots), id);
  for (const { crop } of terrain.fields) {
    ok(!('sprout' in crop || 'sproutWidth' in crop));
    for (const id of [crop.ripe, crop.cut]) {
      const [w, h] = cropSizes[id];
      ok(w > 0 && h > 0 && pivots[id], id);
      const [x, y] = pivots[id];
      ok(x === .5 && y > .98 && y <= 1, id);
    }
  }
});

test('the farm atlas keeps one copy of each station, tool and effect', async () => {
  for (const id of ['farm33', 'farm36', 'farm38', 'farm48', 'farm50', 'farm55', 'rgSign'])
    ok(!(id in farmArt), id);
  for (const id of ['farm36', 'stationActive', 'rgBasket', 'farm34', 'farm35', 'upgradeArrow'])
    equal(atlas[id].page, 'farm-controls');
  const sheet = await sharp('cocos/assets/farm/farm-controls.png').metadata();
  deepEqual([sheet.width, sheet.height], [600, 1410]);
  for (let i = 0; i < 12; i++) equal(atlas['farmWorker' + i].page, 'bear-crew');
  for (const start of [16, 20, 24, 58, 62]) for (let i = start; i < start + 4; ++i) {
    equal(atlas['farm' + i].page, 'raccoon');
    ok(!('farm' + i in farmArt));
  }
  for (const id of ['farm48', 'farm50', 'farm55']) equal(atlas[id].page, 'ingredients');
});

test('joined sheets preserve local crop rectangles and keep the HUD clear of the truck', () => {
  const pages = {
    cornSprout0: 'upgrade-panel', riceSprout0: 'rice-land', cowBody: 'field-harvest',
    truckBody: 'farm-controls', farm32: 'farm-controls', farm37: 'farm-controls',
  };
  for (const [id, page] of Object.entries(pages)) equal(atlas[id].page, page, id);
  for (const [id, frame] of Object.entries(fieldArt)) {
    const offset = pageOffsets[frame.page];
    if (!offset) continue;
    const [page, left, top] = offset, [x, y, w, h] = frame.rect;
    equal(atlas[id].page, page, id);
    deepEqual(atlas[id].rect, [x + left, y + top, w, h], id);
  }
  for (const id of ['farmWood', 'farmToast', 'farm32', 'farm37', 'farm44', 'farm49']) {
    const [x, y, w, h] = atlas[id].rect;
    for (const [name, frame] of Object.entries(atlas)) {
      if (name === id || frame.page !== 'farm-controls') continue;
      const [u, v, a, b] = frame.rect;
      ok(x + w <= u || y + h <= v || u + a <= x || v + b <= y, id + ' overlaps ' + name);
    }
  }
});

// Compare decoded pixels so a palette change under fully transparent pixels is harmless.
function checkPackedPixels(data: Buffer, width: number, ids: string[], left = 0, top = 0) {
  const visible = new Set<string>();
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) {
      data.writeUInt32LE(0, i);
      continue;
    }
    const x = left + (i / 4) % width, y = top + Math.floor(i / 4 / width);
    const id = ids.find(id => {
      const [u, v, w, h] = atlas[id].rect;
      return x >= u && x < u + w && y >= v && y < v + h;
    });
    ok(id, 'unexpected visible pixel in gutter at ' + x + ',' + y);
    visible.add(id);
  }
  for (const id of ids) ok(visible.has(id), id + ' is empty');
  return createHash('sha256').update(data).digest('hex');
}

test('the compact farm HUD preserves both nine-slice panels and their gutters', async () => {
  const [page, left, top] = pageOffsets['farm-hud'];
  deepEqual([page, left, top], ['farm-controls', 480, 1194]);
  equal(atlas.farmWood.page, page);
  equal(atlas.farmToast.page, page);
  deepEqual(atlas.farmWood.rect, [left + 4, top + 4, 112, 120]);
  deepEqual(atlas.farmToast.rect, [left + 4, top + 128, 76, 84]);
  deepEqual([atlas.farmWood.corner, atlas.farmToast.corner], [54, 36]);
  const data = await sharp('cocos/assets/farm/' + page + '.png')
    .extract({left, top, width: 120, height: 216}).ensureAlpha().raw().toBuffer();
  equal(checkPackedPixels(data, 120, ['farmWood', 'farmToast'], left, top),
    'b5a7f3cf2476bca5a6e87dbc95ef58dd77064a41de7760c4873e7cc7878f0501');
});

test('the garden atlas preserves all six sprites, their visible pixels and clear gutters', async () => {
  ok(!('rgBasket' in farmArt));
  const packed = sharp('cocos/assets/farm/ring-garden.png');
  const { width, height } = await packed.metadata();
  deepEqual([width, height], [736, 244]);
  const ids = Object.keys(atlas).filter(id => atlas[id].page === 'ring-garden').sort();
  deepEqual(Object.fromEntries(ids.map(id => [id, atlas[id].rect])), {
    rgBush: [572, 4, 160, 111],
    rgFlowers: [404, 4, 160, 126],
    rgRail: [236, 4, 160, 90],
    rgStone: [236, 102, 160, 93],
    rgTree: [4, 4, 224, 220],
    rgWhiteRail: [404, 138, 160, 90],
  });
  const data = await packed.ensureAlpha().raw().toBuffer();
  equal(checkPackedPixels(data, width, ids),
    '02ca96592def728cda56b8a0fbb41a82b279cc4c0657e19b155429f6373ed84f');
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

async function start(height = H, menu?: SafeBounds | null) {
  const host = { game: new Game(), cue() {}, persist() {}, selectPage() {} };
  const v = new Viewport();
  if (menu === null) v.fit(W, height);
  else v.fitDouyin(W, height,undefined,menu);
  const screen = new FarmScreen(v, host, async () => {});
  await screen.enter();
  const stand = (action: FarmStation['action']) => {
    const { x, y } = action === 'loader' ? loaderStation : host.game.farm.fields[0].stations.find(t => t.action === action)!;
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
    let covered = false;
    const colors = new Map<string,string>();
    const p: Brush = {
      text(label,x,y,size,color) { labels.push(label); colors.set(label,color); },
      box(x, y, w, h) {
        if (x <= 0 && x + w >= W && y <= 0 && y + h >= H / 2) covered = true;
      },
      path(_points, color) { if (color === '#144737') progressRing = true; },
      art(sheet, i) {
        ok(sheet === 'icons' && [0, 1, 5].includes(i) || sheet === 'navigation',
          'Missing farm art ' + sheet + i);
      },
      image(id, x, y, w, h, alpha, angle, flip, slice, crop) {
        const frame = atlas[id] ?? resourcesArt[id];
        ok(frame, id);
        ok(Number.isFinite(x + y + w + h) && w > 0 && h > 0, id);
        const [, , a, b] = frame.rect;
        if (slice) ok(slice[0] * 2 <= a && slice[1] * 2 <= b && slice[2] > 0, id);
        if (crop) ok(crop[0] + crop[2] <= a && crop[1] + crop[3] <= b, id);
        if (id === 'packLeather' || images.has('packLeather')) hud.add(id);
        images.set(id, { x, y, w, h, angle: angle ?? 0 });
      },
    };
    screen.render(p as Drawing);
    return { images, hud, labels, colors, progressRing, actor:images.get('farm16'), covered };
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
        if (id === 'packLeather') world = false;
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

test('worker poses follow picking, carrying and handoff without changing inventory', () => {
  const w = { x: 0, y: 0, bag: 0, cursor: 0, right: true, returning: false, actionTime: 0 };
  const frames: string[] = [];
  const p: Brush = {
    text() {}, box() {}, art(sheet, i) { frames.push(sheet + i); },
    image(id) { frames.push(id); },
  };
  function pose(step: number) {
    frames.length = 0;
    const before = { ...w };
    drawWorker(p, w, 0, 0, 0, 0, step, true, 32);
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
});

test('crop gutters stay clear and fallow artwork is available before the scene finishes loading', async () => {
  const alpha = async (sheet: string, left: number, top: number, width: number, height: number) =>
    (await sharp('cocos/assets/' + sheet + '.png').extract({left, top, width, height})
      .extractChannel('alpha').raw().toBuffer()).some(Boolean);
  const [corn, x, y] = pageOffsets['corn-stalks'];
  ok(!await alpha('farm/' + corn, x + 316, y + 606, 40, 75));
  ok(!await alpha('farm-extra/field-harvest', 514, 1054, 244, 105));
  const [rice, rx, ry] = pageOffsets['rice-stalks'];
  ok(!await alpha('farm-extra/' + rice, rx + 214, ry + 450, 192, 90));
  ok(!await alpha('farm-extra/' + rice, rx, ry + 540, 412, 196));
  const [left] = sceneSlots.fallow;
  ok(!await alpha('farm-scene/fallow', 0, 768, 704, 32));
  ok(!await alpha('farm/scene-preview', left, 192, 176, 8));
  for (const id of ['fallowLock', 'fallowMeadow', 'fallowStraw', 'fallowMarsh']) {
    equal(atlas[id].page, 'fallow');
    equal(atlas[id + 'Preview'].page, 'scene-preview');
    ok(await alpha('farm-scene/fallow', ...atlas[id].rect), id);
    ok(await alpha('farm/scene-preview', ...atlas[id + 'Preview'].rect), id);
  }
});

test('corn and rice strips place all four stalks on their actual planting roots', () => {
  const farm = new Game().farm;
  Object.assign(farm.player, layout.dispatch);
  for (const area of [0, 4]) for (const time of [0, 16]) {
    const field = farm.fields[area];
    const prefix = area === 0 ? (time ? 'row0cut' : 'row0ripe') : (time ? 'riceCut' : 'riceRipe');
    for (const plant of field.plants) plant.readyAt = time;
    let count = 0;
    const p = farmBrush({
      text() {}, box() {}, art() {},
      image(id, x, y, w, h) {
        ok(id.startsWith(prefix), id);
        equal(atlas[id].page, area === 0 ? 'upgrade-panel' : 'rice-land');
        for (let j = 0; j < 4; j++) {
          const root = field.plants[count++];
          ok(Math.abs(x - w / 2 + (j + .5) * w / 4 - root.x) < 1e-6);
          ok(Math.abs(y + h / 2 - root.y) < 1e-6);
        }
      },
    });
    crops(p, farm, field, area, 0, 0, 0, layout.height, layout.width);
    equal(count, field.plants.length);
  }
});

test('all eight mills face the centre with stock meters on opposite sides of the same machine', () => {
  for (const i of layout.fields.keys()) {
    const f = new Game().farm.fields[i], {line} = f;
    const {mill, intake, pickup} = layout.fields[i];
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
    const draw = () => {
      images.clear();
      labels.length = 0;
      const before = line.snapshot();
      machines(p, f, i, 0, 0, 1);
      deepEqual(line.snapshot(), before);
    };
    draw();
    ok(images.get('cropMill')![0].alpha < 1);
    ok(labels.includes('加工机') && !images.has('boxPress') && !images.has('conveyor'));
    line.mill = true;
    draw();
    ok(labels.includes('原料 0/1') && labels.includes('成品 0/20'));
    ok(!images.has('linenBag'));
    line.input = 10;
    line.advance(line.millSeconds * 1.2);
    draw();
    ok(labels.includes('原料 9') && images.has('hopperRim') && images.has('linenBag'));
    equal(images.get('signTimber')![0].y, intake.y);
    equal(images.get('signTeal')![0].y, pickup.y);
    ok(Math.abs(images.get('linenBag')![0].y - pickup.y) < 30);
    ok(Math.abs(pickup.y - layout.dispatch.y) < Math.abs(mill.y - layout.dispatch.y));
    line.input = 25;
    line.advance(line.millSeconds * 40);
    draw();
    ok(labels.includes('满 20/20'));
    ok(!images.has('conveyor') && !images.has('boxPress') && !images.has('carton'));
    images.clear();
    machineIcon(p, i, 'mill', 50, 50, 100);
    ok(images.has('cropMill') && images.has('farmCrop' + i));
  }
});

test('each upgrade drawer zooms in on the player and a scene tap restores the original framing', async () => {
  const stations = ['worker', 'mill', 'loader'] as const;
  for (const height of [H, H + 466]) for (const station of stations) {
    const { host, screen, draw, stand, tap, row } = await start(height);
    const farm = host.game.farm;
    farm.applyPreset(1);
    stand(station);
    // The subject is the player, even when standing off-centre inside the ring.
    farm.player.x += 34;
    farm.player.y -= 18;
    await screen.enter();
    const before = draw(), position = { ...farm.player };
    const headerTop = (frame: ReturnType<typeof draw>) => {
      const title = frame.images.get('upgradeTitle')!;
      return title.y - title.h / 2;
    };
    screen.tick(1.49);
    ok(!screen.upgradeOpen);
    screen.tick(.01);
    ok(screen.upgradeOpen);
    screen.tick(.08);
    const opening = draw();
    screen.tick(.3);
    const open = draw(), top = headerTop(open), tabs = tabTop(height - H, row);
    const panel = open.images.get('upgradePanel')!;
    ok(top > tabs * .4 && top < headerTop(opening) && headerTop(opening) < tabs);
    ok(panel.y + panel.h / 2 >= tabs - 1);
    ok(!open.covered && !open.images.has('farm34') && !open.images.has('farm35'));
    const centred = (frame: ReturnType<typeof draw>) => {
      const player = frame.actor;
      ok(player, station);
      // Allow the idle animation to move the sprite slightly around the centre of the visible scene.
      ok(Math.abs(player.x - W / 2) < 8, station);
      ok(Math.abs(player.y - (100 + top) / 2) < 12, station);
      ok(player.y - player.h / 2 > 100 && player.y + player.h / 2 < top, station);
    };
    centred(open);
    ok(before.actor && opening.actor && open.actor);
    equal(before.actor.w, 84 * defaultFarmScale);
    ok(open.actor.y < opening.actor.y && opening.actor.y < before.actor.y);
    if (station === 'worker') {
      const worker = farm.fields[0].workers[0], oldX = worker.x;
      screen.tick(.5);
      ok(worker.x !== oldX);
      centred(draw());
    }
    tap(W / 6, top / 2);
    ok(!screen.upgradeOpen);
    screen.tick(.08);
    const closing = draw();
    ok(headerTop(closing) > top && headerTop(closing) < tabs);
    for (const frame of [opening, open, closing]) {
      const progress = (tabs - headerTop(frame)) / (tabs - top);
      const scale = defaultFarmScale + (1.32 - defaultFarmScale) * progress;
      ok(Math.abs(frame.actor!.w / 84 - scale) < 1e-6, station);
      deepEqual(frame.images.get('packLeather'), before.images.get('packLeather'));
    }
    ok(open.actor.y < closing.actor!.y && closing.actor!.y < before.actor.y);
    screen.tick(.3);
    const after = draw();
    ok(!after.images.has('upgradePanel') && after.images.has('farm34'));
    equal(after.actor?.w, before.actor.w);
    ok(Math.abs(after.actor!.y - before.actor.y) < 2);
    deepEqual(farm.player, position);
    screen.tick(2);
    ok(!screen.upgradeOpen);
  }
});

test('the player stays above the open drawer while the mill keeps running', async () => {
  const { host, screen, draw, stand } = await start();
  const line = host.game.farm.fields[0].line;
  line.mill = true;
  line.input = 10;
  stand('mill');
  await screen.enter();
  const before = draw().actor!;
  screen.tick(1.5);
  screen.tick(.3);
  const { actor, images } = draw(), title = images.get('upgradeTitle');
  ok(actor && actor.w > before.w && title);
  ok(Math.abs(actor.y - (100 + title.y - title.h / 2) / 2) < 12);
  const progress = line.millProgress;
  screen.tick(.1);
  ok(line.millProgress > progress);
  screen.tick(2);
  equal(line.output, 3);
  equal(host.game.cash, startingCash);
  ok(screen.upgradeOpen);
});

test('the dock drawer upgrades speed without a hire and exposes a single hire and close target', async () => {
  for (const height of [H, H + 466]) {
    const { host, screen, draw, tap, stand } = await start(height);
    const game = host.game, farm = game.farm;
    farm.fields[0].line.mill = true;
    game.cash = loadingPrices[0] - 1;
    stand('loader');
    await screen.enter();
    screen.tick(1.6);
    ok(screen.upgradeOpen);
    screen.tick(.3);
    const first = draw().images;
    for (const id of ['upgradePanel', 'upgradeTitle', 'upgradeWallet',
      'skillTimer', 'upgradeDisabled']) {
      ok(first.has(id), id);
      equal(atlas[id].page, 'upgrade-panel');
    }
    ok(!first.has('upgradeAction'));
    game.cash = 1000;
    const enabled = draw().images;
    const x = enabled.get('upgradeAction')!.x, y = enabled.get('skillTimer')!.y;
    screen.down(x, y * H / height);
    ok(draw().images.has('upgradePressed'));
    screen.up(x, y * H / height);
    equal(farm.loadLevel, 1);
    equal(farm.loader, false);
    equal(game.cash, 1000 - loadingPrices[0]);
    farm.loadLevel = loadingValues.length - 1;
    const hire = draw().images.get('upgradeAction')!;
    tap(hire.x, hire.y);
    ok(farm.loader);
    equal(game.cash, 1000 - loadingPrices[0] - construction.loader);
    ok(!draw().images.has('upgradeAction'));
    ok(draw().images.has('upgradeComplete'));
    const close = enabled.get('uiClose')!;
    ok(resourcesArt.uiClose && !atlas.uiClose && !atlas.upgradeClose);
    equal(close.w, 70);
    const v = close.y * H / height;
    screen.down(close.x, v);
    const pressed = draw().images.get('uiClose')!;
    deepEqual([pressed.w, pressed.h, pressed.y], [60, 60, close.y + 4]);
    screen.move(close.x - 45, v);
    deepEqual(draw().images.get('uiClose'), close);
    screen.up(close.x - 45, v);
    ok(screen.upgradeOpen);
    screen.down(close.x, v);
    screen.cancel();
    screen.up(close.x, v);
    deepEqual(draw().images.get('uiClose'), close);
    tap(close.x + 43, close.y);
    ok(!screen.upgradeOpen);
    screen.tick(.1);
    ok(Math.abs(draw().actor!.w / 84 - (1.32 + defaultFarmScale) / 2) < 1e-6);
    screen.tick(.2);
    equal(draw().actor!.w, 84 * defaultFarmScale);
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
      if (frames.includes('packLeather')) return;
      frames.push(id);
      // Other stations share this column. Only the first label above the active ring is relevant.
      if (!labelBottom && id === 'signTeal' && Math.abs(x - W / 2) < 1) labelBottom = y + h / 2;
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

test('the balance flashes when the first unit is loaded and never waits for the truck', async () => {
  const { host, screen, draw } = await start();
  const game = host.game, f = game.farm;
  game.cash = 1234567;
  f.fields[0].line.mill = true;
  f.goods[0] = 1;
  Object.assign(f.player, layout.dispatch);
  await screen.enter();
  screen.tick(loadingValues[0] - .05);
  ok(draw().labels.includes('待发货 1'));
  ok(!draw().labels.includes('+2'));
  screen.tick(.05);
  const { labels } = draw();
  ok(labels.includes('1,234,569') && labels.includes('+2'));
  equal(game.cash, 1234569);
  screen.tick(1.3);
  ok(!draw().labels.includes('+2'));
});

test('both the dock and the wallet count mixed shipments settled within one fast frame', async () => {
  const { host, screen, draw } = await start();
  const game = host.game, f = game.farm;
  f.fields[0].line.mill = f.fields[1].line.mill = f.fields[1].open = true;
  f.goods[0] = 2;
  f.goods[1] = 1;
  game.speed = 16;
  Object.assign(f.player, layout.dispatch);
  await screen.enter();
  const before = game.cash;
  screen.tick(.2);
  const total = 2 * f.fields[0].line.unitPrice + f.fields[1].line.unitPrice;
  equal(game.cash - before, total);
  equal(draw().labels.filter(s => s === '+' + total).length, 2);
  await screen.enter();
  ok(!draw().labels.includes('+' + total));
});

test('the first mill exposes harvest workers and shared loading without a packing line', async () => {
  const { host, screen, draw, stand } = await start();
  const farm = host.game.farm;
  stand('mill');
  await screen.enter();
  const first = draw();
  ok(first.labels.includes('加工机') && first.labels.includes(String(construction.mill)));
  ok(first.images.has('stationActive'));
  ok(farm.purchase(farm.station!));
  for (const action of ['worker','loader'] as const) {
    stand(action);
    await screen.enter();
    const next = draw();
    ok(next.images.has('stationActive') && farm.station?.action === action);
    ok(!next.images.has('stationBasket'));
    ok(!next.labels.some(label => /传送带|装箱机|个人提升/.test(label)));
  }
  for (const field of farm.fields)
    deepEqual(field.stations.map(s => s.action).sort(), ['mill','unlock','worker']);
});

test('raw input and finished pickup have no dwell rings and do not replace the dock', async () => {
  const { host, screen, draw } = await start();
  const farm = host.game.farm, line = farm.fields[0].line;
  const { pickup, intake } = layout.fields[0];
  line.mill = true;
  farm.bags[0] = 4;
  const contact = async (point: { x: number; y: number }) => {
    Object.assign(farm.player, point);
    await screen.enter();
    screen.tick(.2);
    const { images, progressRing } = draw();
    equal(images.get('farm16')!.w, 84 * defaultFarmScale);
    equal(farm.station, undefined);
    // Picking up a sack lights the shared dock, never the mill pad.
    const active = images.get('stationActive');
    if (farm.goods[0]) {
      ok(active && Math.abs(active.x - W/2 - (layout.dispatch.x - point.x)*defaultFarmScale) < 1);
    } else ok(!active);
    ok(!images.has('stationBasket'));
    ok(!progressRing);
    screen.tick(.41);
    ok(!screen.upgradeOpen);
  };
  await contact(intake);
  equal(line.input, 4);
  equal(farm.pack, 0);
  screen.tick(4);
  equal(line.output, 4);
  ok(draw().labels.includes('4/20'));
  await contact(pickup);
  equal(farm.goods[0], 4);
  equal(line.output, 0);
  ok(!draw().labels.includes('4/20'));
  equal(farm.waiting, 0);
  Object.assign(farm.player, layout.dispatch);
  await screen.enter();
  screen.tick(.25);
  equal(farm.waiting, 4);
  equal(farm.pack, 0);
  ok(draw().images.has('stationActive'));
  equal(host.game.cash, startingCash);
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
});

test('mixed crop strips never cross a path or borrow a plant from the next row', () => {
  const farm = new Game().farm;
  Object.assign(farm.player, layout.dispatch);
  for (const area of [0, 2, 3, 4, 6]) {
    const field = farm.fields[area], { plot, plants } = field;
    for (const cut of [false, true]) {
      for (const plant of plants) plant.readyAt = cut ? plot.grow : 0;
      plants[plot.cols - 1].readyAt = cut ? 0 : plot.grow;
      let count = 0;
      const p = farmBrush({
        art() {}, text() {}, box() {},
        image(id, x, y, w, h, _alpha, angle = 0) {
          const width = Math.round(w / plot.dx);
          ok(width === 4 || width === 1, id);
          ok(count % plot.cols + width <= plot.cols, id);
          const ripe = id.startsWith(area === 4 ? 'riceRipe' : stripId(area, true));
          // Individual stalks can sway, but the pivot at the root must stay put.
          const crop = fields[area].crop;
          const offset = width === 4 || area === 4 ? h / 2 : (pivots[ripe ? crop.ripe : crop.cut][1] - .5) * h;
          const mid = x - Math.sin(angle) * offset, base = y + Math.cos(angle) * offset;
          for (let j = 0; j < width; ++j) {
            const plant = plants[count++];
            equal(ripe, plant.readyAt === 0, id);
            ok(Math.abs(mid + (j - (width - 1) / 2) * plot.dx - plant.x) < 1e-5, id);
            ok(Math.abs(base - plant.y) < 1e-5, id);
          }
        },
      });
      crops(p, farm, field, area, 0, 0, 0, layout.height, layout.width);
      equal(count, plants.length, field.plot.name);
    }
  }
});

test('the paddy keeps a north–south crossing and animates the water beneath it', async () => {
  const { host, screen, draw } = await start();
  const farm = host.game.farm, field = farm.fields[4];
  const { x, y, height, gap } = field.plot;
  Object.assign(farm.player, { x, y });
  await screen.enter();
  const before = draw().images;
  ok(before.has('fallowMarsh') && !before.has('riceBoardwalk'));
  for (const area of farm.fields) area.open = true;
  await screen.enter();
  const after = draw().images, planks = after.get('riceBoardwalk')!;
  ok(!after.has('fallowMarsh') && after.has('riceBed'));
  equal(planks.angle, Math.PI / 2);
  ok(planks.w >= height * defaultFarmScale && planks.h >= gap * defaultFarmScale);
  equal(planks.x, after.get('farm16')!.x);
  equal(planks.y, after.get('farm16')!.y + 38.5 * defaultFarmScale);
  screen.tick(.4);
  const current = draw().images;
  deepEqual(current.get('riceBoardwalk'), planks);
  ok(current.get('riceRipples')!.h !== after.get('riceRipples')!.h);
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
  f.fields[0].line.mill = true;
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
  equal(f.fields[0].line.input + f.fields[0].line.output, 7);
});

test('working landmarks and planting surfaces replace only their own fallow plots', async () => {
  const {host, screen, draw} = await start();
  const farm = host.game.farm;
  const props = ['cornRack', 'dairyTrough', 'caneSpout', 'berryStand', 'riceRack', 'nutBasket', 'wheatCart', 'cocoaTable'];
  const surfaces = ['cornBed', 'rgTurf', 'caneSoil', 'berrySoil', 'riceBed', 'nutTurf', 'wheatSoil', 'cocoaTurf'];
  for (const [i, field] of farm.fields.entries()) {
    field.open = true;
    for (const [j, {plot}] of farm.fields.entries()) {
      Object.assign(farm.player, { x: plot.x, y: plot.y });
      screen.view.relocate(farm);
      const {images} = draw();
      equal(images.has(props[j]), j <= i, props[j]);
      equal(images.has(surfaces[j]), j <= i, surfaces[j]);
    }
  }
});

test('the front rails leave room for hiring signs, including a three-digit price', () => {
  const game = new Game();
  for (const field of game.farm.fields) field.open = true;
  for (const area of [0, 3, 5]) {
    const field = game.farm.fields[area];
    const worker = field.stations.find(s => s.action === 'worker')!;
    let rails = 0;
    const p: Brush = {art() {}, image() {}, text() {}, box() {}};
    plotGround(p, field, area, 0, 0, (id, x, y, width) => {
      if (id !== 'rgRail' || y <= field.plot.y) return;
      rails++;
      ok(Math.abs(y - (worker.y - 108)) > 110 || Math.abs(x - worker.x) - width / 2 >= 121, field.plot.name);
    }, 0);
    ok(rails > 0);
  }
});

test('ducks stay in the pond with glints and ripples on both banks', () => {
  for (const flip of [false, true]) {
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
      pond(p, 0, 0, t, flip);
      equal(seen.filter(id => id.startsWith('duckling')).length, 3);
      ok(seen.includes('pondGlint') && seen.includes('pondRipple'));
    }
    equal(poses.size, 3);
  }
});

function completeCorn(farm: Farm) {
  const preset = new Farm();
  preset.applyPreset(3);
  const { line, training, workers } = preset.fields[0];
  Object.assign(farm.fields[0], { line, training, workers });
}

test('locked plots have individual landmarks, a single active gate and a clear rice crossing', () => {
  const farm = new Game().farm;
  completeCorn(farm);
  const types = ['Trough', 'Flume', 'Basket', 'Pond', 'Stump', 'Rake', 'Crate'];
  for (const [i, type] of types.entries()) {
    const field = farm.fields[i + 1], seen: string[] = [];
    const p: Brush = {
      art() {}, text() {}, box() {},
      image(id, x, _y, w, h, _alpha, angle) {
        ok(atlas[id], id);
        seen.push(id);
        const {gap, x: middle} = field.plot;
        if (gap) ok(Math.abs(x - middle) >= (gap + (angle === Math.PI / 2 ? h : w)) / 2, id);
      },
    };
    fallow(p, field, 0, 0);
    ok(seen.includes('fallow' + type));
    equal(seen.filter(id => id === 'fallowLock').length, 1);
    equal(seen.includes('farm37'), i === 0);
  }
});

test('reclamation fades after purchase and does not replay on load', async () => {
  const {host, screen, draw} = await start();
  const f = host.game.farm, field = f.fields[1];
  completeCorn(f);
  const point = field.stations.find(s => s.action === 'unlock')!;
  Object.assign(f.player, field.gate);
  screen.view.relocate(f);
  host.game.cash += construction.unlock[1];
  ok(f.purchase(point));
  screen.tick(.05);
  screen.tick(.12);
  const during = draw().images;
  ok(during.has('fallowTrough') && during.has('rgCow') && during.has('farm44'));
  const saved = host.game.save();
  screen.tick(1);
  ok(!draw().images.has('fallowTrough'));
  host.game = new Game(saved);
  ok(!host.game.loadFailed);
  await screen.enter();
  equal(draw().images.get('farm16')!.w, 84 * defaultFarmScale);
  screen.tick(.12);
  const loaded = draw().images;
  ok(loaded.has('rgCow') && !loaded.has('fallowTrough') && !loaded.has('farm44'));
});

test('the next field guides upgrades before showing a price and reveals crops only after purchase', async () => {
  const { host, screen, draw } = await start();
  const f = host.game.farm, field=f.fields[1];
  const point = field.stations.find(s=>s.action==='unlock')!;
  Object.assign(f.player,{x:point.x,y:point.y});
  await screen.enter();
  const waiting = draw();
  ok(waiting.labels.includes('玉米田工人和设备满级后开放') && waiting.labels.includes('加工机'));
  ok(!waiting.labels.includes('开放') && !waiting.labels.includes('下一区') && !waiting.images.has('stationActive'));
  completeCorn(f);
  f.fields[0].training.speed--;
  // The compact layout makes the worker station itself visible here.
  ok(draw().labels.includes('工人 3/3') && !field.canUnlock());
  f.fields[0].training.speed++;
  host.game.cash = construction.unlock[1] - 1;
  const locked = draw();
  ok(!locked.labels.includes(field.plot.name));
  ok(locked.labels.includes('开放') && locked.labels.includes(String(f.price(point))));
  ok(!locked.images.has('rgCow'));
  ok(!f.purchase(point));
  host.game.cash++;
  ok(f.purchase(point));
  const opened = draw();
  ok(opened.images.has('rgCow'));
  ok(opened.labels.includes('加工机'));
});

test('upgrade and hiring rings still activate and show progress without legacy controls', async () => {
  const { host, screen, draw, stand } = await start(H + 466);
  host.game.farm.applyPreset(3);
  for (const action of ['mill','worker','loader'] as const) {
    stand(action);
    await screen.enter();
    screen.tick(.2);
    const { images, labels, progressRing } = draw();
    ok(images.has('stationActive') && progressRing);
    ok(!labels.some(s => /农舍|扩建|收割工|搬运工/.test(s)));
  }
});

test('right-edge drags and keyboard movement work across fields and after an upgrade', async () => {
  for (const h of [H, H + 466]) {
    const { host, screen, draw, stand } = await start(h);
    const f = host.game.farm, controls = draw().images;
    const x = W - 57, middle = h * .42;
    for (const offset of [-91, 0, 91]) {
      const y = (middle + offset) * H / h;
      screen.down(x, y);
      screen.move(x - 100, y);
      equal(draw().images.get('farm34')!.x, x);
      equal(draw().images.get('farm35')!.x, x - 62);
      screen.up(x - 100, y);
      equal(draw().images.get('farm16')!.w, 84 * defaultFarmScale);
    }
    for (const field of f.fields) {
      field.open = true;
      Object.assign(f.player, field.gate);
      await screen.enter();
      const { images, labels } = draw();
      equal(images.get('farm16')!.w, 84 * defaultFarmScale);
      ok(images.has('rgLand'));
      deepEqual(images.get('farm34'), controls.get('farm34'));
      ok(!labels.includes(field.plot.name));
    }
    host.game.cash += construction.worker[0];
    f.fields[0].line.mill=true;
    stand('worker');
    ok(f.purchase(f.station!));
    stand('loader');
    await screen.enter();
    screen.tick(1.6);
    screen.tick(.3);
    const { images, labels } = draw();
    ok(!images.has('stationTeam'));
    ok(!labels.some(s => /岗位状态|岗位 \d|在岗|休息|召回/.test(s)));
    ok(screen.upgradeOpen);
    screen.down(375,30);screen.up(375,30);ok(!screen.upgradeOpen);
    screen.tick(.3);
    equal(draw().images.get('farm16')!.w, 84 * defaultFarmScale);
    screen.key('d', true);
    screen.tick(.1);
    screen.key('d', false);
    ok(f.player.x > loaderStation.x);
    equal(f.fields[0].workers.length, 1);
    equal(f.fields[0].workers[0].bag, 0);
  }
});

function sideWidth({ images }: { images: ReadonlyMap<string, { w: number }> }) {
  return [...images].find(([id]) => /^farm2[0-3]$/.test(id))![1].w;
}

test('walking eases the camera in over .30s and stopping eases it back over .36s without scaling the HUD', async () => {
  for (const height of [H, H + 466]) {
    const { host, screen, draw } = await start(height);
    const initial = draw(), width = 84 * defaultFarmScale;
    equal(initial.actor!.w, width);
    equal(initial.actor!.x, W / 2);
    for (const plot of plots) ok(!initial.labels.includes(plot.name));
    const check = (dt: number, t: number) => {
      screen.tick(dt);
      const current = draw(), ratio = 1 + .06 * t * t * (3 - 2 * t);
      ok(Math.abs(sideWidth(current) / width - ratio) < 1e-6);
      ok(Math.abs(current.images.get('rgLand')!.w / initial.images.get('rgLand')!.w - ratio) < 1e-6);
      for (const id of ['farm34', 'farm35', 'packLeather'])
        deepEqual(current.images.get(id), initial.images.get(id));
    };
    screen.key('d', true);
    check(.075, .25);
    check(.075, .5);
    check(.15, 1);
    check(.01, 1);
    const x = host.game.farm.player.x;
    ok(x > layout.spawn.x);
    screen.key('d', false);
    check(.09, .75);
    check(.09, .5);
    check(.18, 0);
    check(.02, 0);
    equal(host.game.farm.player.x, x);
  }
});

test('the player remains visible when pushing against the boundary', async () => {
  const { host, screen, draw } = await start();
  const farm = host.game.farm;
  screen.key('d', true);
  screen.tick(.2);
  ok(farm.moving);
  ok(sideWidth(draw()) > 84 * defaultFarmScale);
  farm.player.x = layout.width - 40;
  screen.tick(.4);
  ok(!farm.moving);
  const stopped = draw();
  equal(sideWidth(stopped), 84 * defaultFarmScale);
  const actor = stopped.images.get('farm20')!;
  ok(actor.x > W / 2 && actor.x + actor.w / 2 < W);
});

test('the camera follows visits to every gate while the joystick and backpack remain fixed', async () => {
  for (const height of [H, H + 466]) {
    const { host, screen, draw } = await start(height);
    const farm = host.game.farm;
    farm.applyPreset(3);
    const initial = draw().images;
    for (const field of farm.fields) {
      Object.assign(farm.player, field.gate);
      screen.view.relocate(farm);
      const { images, actor } = draw();
      ok(actor);
      equal(actor.w, 84 * defaultFarmScale);
      ok(Math.abs(actor.x - W / 2) < .001);
      ok(actor.y - actor.h / 2 > 100 && actor.y + actor.h / 2 < images.get('farm34')!.y);
      for (const id of ['farm34', 'packLeather']) deepEqual(images.get(id), initial.get(id));
      if (field.plot.kind === 'rice') {
        const bridge = images.get('riceBoardwalk')!;
        ok(bridge && images.has('riceBed'));
        ok(Math.abs(bridge.x - actor.x - (field.plot.x - field.gate.x) * defaultFarmScale) < .001);
      }
    }
  }
});

test('off-screen stock is culled and a visible pile draws once without changing inventory', async () => {
  const { host, screen } = await start();
  const farm = host.game.farm;
  farm.applyPreset(3);
  const field = farm.fields[0], first = field.plants[0];
  Object.assign(farm.player, layout.fields[7].pickup);
  screen.view.relocate(farm);
  const count = () => {
    let images = 0;
    const brush: Brush = { image(id) { if (id === 'farmCrop0') images++; }, art() {}, box() {}, path() {}, text() {} };
    screen.render(brush as Drawing);
    return images;
  };
  const hidden = count();
  for (const plant of field.plants) plant.ground = 100;
  equal(count(), hidden);
  Object.assign(farm.player, { x: first.x, y: first.y });
  screen.view.relocate(farm);
  const visible = count();
  ok(field.plants.every(plant => plant.ground === 100));
  first.ground = 0;
  equal(count(), visible - 1);
});

test('cancel releases movement and a new game resets the camera and footsteps', async () => {
  const { host, screen, draw } = await start();
  const f = host.game.farm;
  screen.key('d', true);
  screen.tick(.22);
  screen.hide();
  const point = { ...f.player };
  screen.tick(.05);
  deepEqual(f.player, point);
  f.fields[7].open = true;
  await screen.enter();
  equal(draw().images.get('farm20')!.w, 84 * defaultFarmScale);
  host.game = new Game();
  await screen.enter();
  const { images } = draw();
  equal(images.get('farm16')!.w, 84 * defaultFarmScale);
  ok(!images.has('farm44'));
  ok(!host.game.farm.fields[7].open);
  deepEqual(host.game.farm.player, layout.spawn);
});

test('the truck, dock and eight mills render without legacy packing equipment', async () => {
  const { host, screen } = await start();
  const farm = host.game.farm;
  farm.applyPreset(3);
  const seen = new Set<string>();
  const labels: string[] = [];
  const brush: Brush = {
    art() {}, box() {},
    image(id) { seen.add(id); },
    path(_points, color) { ok(color !== '#fff6c7db'); },
    text(label) { labels.push(label); },
  };
  const visit = ({x, y}: {x: number; y: number}) => {
    seen.clear();
    Object.assign(farm.player, { x, y });
    screen.view.relocate(farm);
    screen.render(brush as Drawing);
  };
  visit(layout.dispatch);
  ok(seen.has('truckBody') && seen.has('truckWheel'));
  ok(labels.includes('待发货 0') && labels.includes('发货区'));
  for (const [i, site] of layout.fields.entries()) {
    visit(site.pickup);
    ok(seen.has('cropMill') && seen.has('farmCrop' + i), String(i));
    ok(!seen.has('boxPress') && !seen.has('conveyor'));
  }
});

test('scene previews line up with detailed sprites at the fallow pasture and shipping plaza', async () => {
  const { host, screen, draw } = await start();
  const farm = host.game.farm;
  const pasture = layout.fields[1].plot, plaza = layout.dispatch;
  for (const [x, y, id] of [[pasture.x, pasture.y, 'fallowMeadow'], [plaza.x, plaza.y, 'harvestPlaza']] as const) {
    Object.assign(farm.player, { x, y });
    screen.view.relocate(farm);
    screen.sceneReady = false;
    const before = draw().images;
    ok(before.has(id + 'Preview') && !before.has(id));
    screen.sceneReady = true;
    const after = draw().images;
    ok(after.has(id) && !after.has(id + 'Preview'));
    deepEqual(after.get(id), before.get(id + 'Preview'));
    deepEqual(after.get('farm16'), before.get('farm16'));
  }
});

test('world culling preserves rotated sprites and the safe-area bleed', () => {
  const drawn: string[] = [];
  const p = farmBrush({
    text() {}, art() {}, box() {}, image(id) { drawn.push(id); },
  }, { ox: 0, oy: 0, height: H, bleed: 80, scale: defaultFarmScale });
  p.image('outside', -80, 0, 10, 10);
  p.image('above', 20, -80 / defaultFarmScale - 5, 20, 8);
  p.image('top', 20, -80 / defaultFarmScale, 20, 8);
  p.image('rotated', -42, 40, 20, 100, 1, Math.PI / 2);
  p.image('bottom', 10, H / defaultFarmScale + 30, 20, 20);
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
  const p: Brush = { art() { throw Error('pickup repeated after impact'); }, text() {}, box() {}, image() {} };
  harvestEffects(p, farm, -plant.x, -plant.y, { x: 0, y: 0 }, H, W);
  deepEqual(farm.snapshot(), before);
});

test('the mill retains finished goods on its shelf without an automatic transfer or replay on load', () => {
  const farm = new Game().farm, field = farm.fields[0], {line} = field;
  const fx = new FarmMotion();
  line.mill = true;
  line.feed(line.raw);
  line.output = 1;
  fx.follow(farm, 0);
  farm.elapse(1);
  fx.follow(farm, 1);
  equal(line.output, 2);
  equal(farm.waiting, 0);
  equal(fx.lines[0].milled, 0);
  const images: string[] = [];
  const brush: Brush = { art() {}, box() {}, text() {}, image(id) { images.push(id); } };
  machines(brush, field, 0, 0, 0, farm.clock, fx.lines[0], fx.lines[0].build);
  equal(images.filter(id => id === 'linenBag').length, 1);
  ok(!images.includes('beltSlats'));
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
      field, 0, 0, 0, farm.clock, fx, fx.build);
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

test('loading visualizes real stock, unit payments and a single departure without replay', () => {
  const game = new Game(), farm = game.farm, field = farm.fields[0], {line} = field;
  const motion = new FarmMotion(), before = game.cash;
  line.mill = true;
  farm.goods[0] = 2;
  Object.assign(farm.player, layout.dispatch);
  motion.follow(farm, 0);
  farm.control(.01);
  const draw = (dt: number) => {
    game.advance(dt, true);
    motion.follow(farm, dt);
    const images: {id:string; x:number; angle:number}[] = [];
    const p: Brush = {art() {}, text() {}, box() {}, image(id, x, y, w, h, a, angle = 0) { images.push({id,x,angle}); }};
    const old = farm.snapshot();
    motion.dispatch.draw(p, 0, 0, farm, layout.width, layout.height, 0);
    deepEqual(farm.snapshot(), old);
    return (id: string) => images.find(sprite => sprite.id === id);
  };
  const waiting = draw(.5);
  ok(waiting('linenBag') && waiting('linenBag')!.x < layout.dispatch.x);
  equal(game.cash, before);
  const first = draw(.5);
  equal(game.cash, before + line.unitPrice);
  equal(first('truckBody')!.x, layout.truck.x);
  equal(farm.waiting, 1);
  ok(first('linenBag') && first('linenBag')!.x > layout.truck.x);
  Object.assign(farm.player, layout.fields[0].pickup);
  const stopped = draw(2);
  equal(stopped('truckBody')!.x, layout.truck.x);
  equal(farm.waiting, 1);
  farm.loader = true;
  const active = draw(.5);
  ok(active('farmWorker6') && active('linenBag'));
  const departure = draw(.5);
  equal(game.cash, before + 2 * line.unitPrice);
  equal(farm.waiting, 0);
  equal(departure('truckBody')!.x, layout.truck.x);
  const driving = draw(.65);
  ok(driving('truckWheel')!.angle < 0 && driving('truckDust'));
  equal(game.cash, before + 2 * line.unitPrice);
  motion.follow(farm, 0);
  const idle = draw(.1);
  ok(!idle('linenBag') && !idle('truckDust'));
  equal(idle('truckWheel')!.angle, 0);
});
