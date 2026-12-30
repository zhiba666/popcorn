import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { fields, layout, plantPosition } from '../cocos/assets/scripts/farm/FarmMap';
import { machineFrames, mapPixels, mapTiles, millSize, plotFrames, renderArt } from '../cocos/assets/scripts/farm/FarmRenders';
import { construction, loadingPrices, loadingValues, startingCash, workerPrices } from '../cocos/assets/scripts/farm/FarmGrowth';
import { Farm, newWorker, cargoFlightSeconds, harvestKinds, loaderStation, officeStation, playerCapacity, plots, ringDepth, workerStations } from '../cocos/assets/scripts/farm/Farm';
import type { FarmStation } from '../cocos/assets/scripts/farm/Farm';
import { cropSizes, farmArt, pivots } from '../cocos/assets/scripts/farm/FarmData';
import { updateHandful, pickingPose } from '../cocos/assets/scripts/farm/FarmRaccoon';
import { carryFruit, crops, drawTool, harvestEffects } from '../cocos/assets/scripts/farm/FarmHarvest';
import { plotGround, pondDepth, revealPlot } from '../cocos/assets/scripts/farm/FarmValley';
import { truck } from '../cocos/assets/scripts/farm/FarmTruck';
import { machines, machineIcon } from '../cocos/assets/scripts/farm/FarmMachines';
import { FarmMotion } from '../cocos/assets/scripts/farm/FarmMotion';
import { FarmBirds } from '../cocos/assets/scripts/farm/FarmBirds';
import { CrewMotion, drawWorker, staffPortrait } from '../cocos/assets/scripts/farm/FarmCrew';
import { frameHeight } from '../cocos/assets/scripts/farm/FarmSprites';
import type { Brush } from '../cocos/assets/scripts/farm/FarmSprites';
import { defaultFarmScale, farmBrush, fieldArt, fieldFrame, fieldSkins, stripId } from '../cocos/assets/scripts/farm/FarmFieldArt';
import { FarmScreen } from '../cocos/assets/scripts/farm/FarmScreen';
import { farmArt as atlas } from '../cocos/assets/scripts/farm/FarmView';
import type { Drawing } from '../cocos/assets/scripts/Decor';
import { Game } from '../cocos/assets/scripts/Game';
import { goldRight, tabTop } from '../cocos/assets/scripts/ui/Navigation';
import { W, H, Viewport, headerY, type SafeBounds } from '../cocos/assets/scripts/Viewport';
import { resourcesArt, recorder } from './cocosDrawing';

test('all four JPEG joins decode to the same pixels including the sampling margins', async () => {
  const tiles = await Promise.all(mapTiles.map(async ({id}) => {
    const tile = sharp('cocos/assets/farm-scene/' + atlas[id].page + '.jpg');
    const {width, height, chromaSubsampling} = await tile.metadata();
    deepEqual([width, height, chromaSubsampling], [1088, 1256, '4:4:4'], id);
    return tile;
  }));
  for (const [a, b, dx, dy] of [[0,1,1072,0],[2,3,1072,0],[0,2,0,1240],[1,3,0,1240]]) {
    const cut = (index: number, left: number, top: number) => tiles[index].clone()
      .extract({left, top, width:1088 - dx, height:1256 - dy}).raw().toBuffer();
    const [first, second] = await Promise.all([cut(a,dx,dy), cut(b,0,0)]);
    ok(first.equals(second), mapTiles[a].id + ' / ' + mapTiles[b].id);
  }
});

test('crop geometry and pivots need no old texture frames', () => {
  for (const id of [...Object.keys(cropSizes), 'rgBrush', 'rgSoil', 'rgTurf']) ok(!(id in farmArt), id);
  equal(Object.keys(cropSizes).filter(k => k.startsWith('row')).length, 8);
  deepEqual(fieldSkins.map(({ name, plot, crop }) => [
    name, plot.width, plot.height, plot.cols, plot.rows, crop.width, crop.cutWidth, crop.cutOpacity,
  ]), [
    ['玉米田', 320, 300, 8, 6, 71, 32, 1],
    ['奶牛牧场', 450, 308, 3, 4, 111, 111, 1],
    ['甘蔗田', 256, 186, 4, 6, 73, 37, 1],
    ['草莓园', 384, 268, 6, 4, 86, 78, 1],
    ['水稻田', 320, 300, 8, 6, 71, 32, 1],
    ['坚果林', 490, 362, 4, 3, 137, 137, 1],
    ['小麦田', 246, 216, 4, 6, 69, 33, 1],
    ['可可园', 540, 378, 4, 3, 138, 138, 1],
  ]);
  ok(!('rgSprout' in cropSizes));
  for (const id of ['rgSprout', 'rgBasket', 'rgApron', 'rgBrokenRail']) ok(!(id in pivots), id);
  for (const { area, plot, crop } of fieldSkins) {
    equal(plot, fields[area].plot);
    const first = plantPosition(area, 0), nextRow = plantPosition(area, plot.cols);
    ok(Math.abs(nextRow.x - first.x - .22 * plot.width / plot.cols) < 1e-6);
    ok(Math.abs(nextRow.y - first.y - plot.height / plot.rows) < 1e-6);
    ok(!('sprout' in crop || 'sproutWidth' in crop));
    for (const id of [crop.ripe, crop.cut]) {
      const [w, h] = cropSizes[id];
      ok(w > 0 && h > 0 && pivots[id], id);
      const [x, y] = pivots[id];
      ok(x === .5 && y > .8 && y <= 1, id);
    }
  }
});

test('the farm atlas keeps one copy of each station, tool and effect', async () => {
  for (const id of ['farm33', 'farm36', 'farm38', 'farm48', 'farm50', 'farm55', 'rgSign'])
    ok(!(id in farmArt), id);
  for (const id of ['compassArrow', 'rgBarn', 'rgWindmill', 'rgRotor', 'raccoonPortrait', 'farmWood', 'areaMedal', 'upgradeClose'])
    ok(!(id in atlas), id);
  for (const id of ['duckPond', 'duckling0', 'duckling1', 'duckling2', 'pondGlint'])
    ok(!(id in atlas) && !(id + 'Preview' in atlas), id);
  for (const id of ['farm36', 'stationActive', 'fundMeter', 'workMeter', 'farm34', 'farm35', 'upgradeArrow'])
    equal(atlas[id].page, 'farm-controls');
  for (const id of ['rgBasket', 'farm48', 'cornSite', 'cornRaw', 'cropMill0', 'linenBag', 'produceStand'])
    equal(atlas[id].page, 'corn-land');
  const sheet = await sharp('cocos/assets/farm/farm-controls.png').metadata();
  deepEqual([sheet.width, sheet.height], [832, 843]);
  for (let i = 0; i < 28; i++) equal(atlas['farmWorker' + i].page, 'bear-crew');
  for (const [row, start] of [16, 20, 24, 58, 62].entries()) for (let step = 0; step < 4; ++step) {
    const id = 'farm' + (start + step);
    equal(atlas[id].page, 'raccoon');
    deepEqual(atlas[id].rect, [4 + step * 200, 4 + row * 200, 192, 192], id);
    ok(!(id in farmArt));
  }
  for (const id of ['farm50', 'farm55']) equal(atlas[id].page, 'farm-controls');
});

test('the farm HUD and controls have distinct, non-overlapping rectangles', () => {
  const pages = {
    cornSprout0: 'corn-stalks', riceSprout0: 'field-harvest', cowBody: 'field-harvest',
    truckBody: 'stead', farm32: 'farm-controls', farm37: 'farm-controls',
  };
  for (const [id, page] of Object.entries(pages)) equal(atlas[id].page, page, id);
  for (const [id, slot] of Object.entries(atlas)) {
    if (slot.page !== 'farm-controls' && slot.page !== 'farm-hud') continue;
    const [x, y, w, h] = atlas[id].rect;
    for (const [name, frame] of Object.entries(atlas)) {
      if (name === id || frame.page !== slot.page) continue;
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

test('the farm HUD packs the full basket above the leather tray with clear gutters', async () => {
  const page = 'farm-hud', left = 0, top = 0;
  equal(atlas.fullPack.page, page);
  deepEqual(atlas.fullPack.rect, [left + 4, top + 4, 112, 116]);
  equal(atlas.farmToast.page, page);
  deepEqual(atlas.farmToast.rect, [left + 4, top + 128, 76, 84]);
  equal(atlas.farmToast.corner, 36);
  const data = await sharp('cocos/assets/farm/' + page + '.png')
    .extract({left, top, width: 120, height: 216}).ensureAlpha().raw().toBuffer();
  equal(checkPackedPixels(data, 120, ['fullPack', 'farmToast'], left, top),
    '6d56f66b1204971cc8f7e9a5c959eb460f05c011190ad02639193aa566a3cf19');
});

test('rendered fields, workers and dock have clear gutters and complete frames', async () => {
  for (const [bundle, page] of [
    ['farm-extra','district-land'], ['farm-work','bear-crew'], ['farm','stead'],
    ['farm-scene','fallow'], ['farm','scene-preview'], ['farm','corn-land'],
    ['farm-extra','production-line'], ['farm-work','mill-preview'],
    ['farm','farm-controls'], ['farm','farm-hud'],
  ]) {
    const ids = Object.keys(atlas).filter(id => atlas[id].page === page);
    const {data, info} = await sharp('cocos/assets/' + bundle + '/' + page + '.png')
      .ensureAlpha().raw().toBuffer({resolveWithObject:true});
    ok(ids.length > 0);
    checkPackedPixels(data, info.width, ids);
  }
  for (const kind of harvestKinds) {
    const {width, height, rails} = plotFrames[kind];
    deepEqual(atlas[kind+'Bed'].rect.slice(2), [width,height]);
    deepEqual(atlas[kind+'Locked'].rect.slice(2), [width,height]);
    rails.forEach(([x,y,w,h], i) => {
      ok(x+w <= width && y+h <= height, kind);
      deepEqual(atlas[kind+(i?'RailR':'RailL')].rect.slice(2), [w,h]);
    });
  }
});

test('the compact map retains the original water ripple and both landscape resolutions', async () => {
  const frames = (page: string) => Object.keys(atlas).filter(id => atlas[id].page === page);
  for (const [id, sheet, rect, hash] of [
    ['pondRipple', 'farm/farm-hud', [124, 4, 378, 134], 'd5c34d5cc114bd4cdb2d1f48ad43a7706016c0f7a5ed1f2d342659e5c09b403b'],
  ] as const) {
    const [left, top, width, height] = rect;
    equal(atlas[id].page, sheet.split('/')[1]);
    deepEqual(atlas[id].rect, rect, id);
    const data = await sharp('cocos/assets/' + sheet + '.png')
      .extract({left, top, width, height}).ensureAlpha().raw().toBuffer();
    equal(checkPackedPixels(data, width, [id], left, top), hash, id);
  }
  deepEqual(frames('ring-land'), ['rgLandPreview']);
  for (const page of ['farm-land','ring-ground','ring-houses','ring-garden']) deepEqual(frames(page), []);
  deepEqual(mapPixels, {width:2160, height:2496});
  deepEqual(mapTiles.map(t => t.id), ['rgLandNW','rgLandNE','rgLandSW','rgLandSE']);
  for (const [i, {id, left, top}] of mapTiles.entries()) {
    const col = i % 2, row = Math.floor(i / 2);
    deepEqual(frames('farm-land-' + id.slice(-2).toLowerCase()), [id]);
    deepEqual([left, top], [1076 * col, 1244 * row]);
    deepEqual(atlas[id].rect, [4 * col, 4 * row, 1084, 1252]);
  }
  deepEqual(atlas.rgLandPreview.rect, [0, 0, 884, 1024]);
  for (const id of ['rgApron','rgRail','rgWhiteRail','rgBrokenRail','fallowLock']) ok(!(id in atlas));
  for (const id of ['cornApron','harvestPlaza','loadingDeck','valleyHills','farmTrack']) ok(!(id in atlas));
  for (const id of ['farm28', 'farm29', 'rgDirt', 'rgRailFront'])
    ok(!(id in atlas), id);
});

// Scene fixtures opt into working plots. New-game tests use the real two-step
// purchase/land-opening flow and never get a pre-built mill from start().
function openPlots(farm: Farm, count = 1) {
  for (const field of farm.fields.slice(0, count)) field.open = field.line.mill = true;
}

async function start(height = H, menu?: SafeBounds | null) {
  const host = { game: new Game(), cue() {}, persist() {}, selectPage() {} };
  const v = new Viewport();
  if (menu === null) v.fit(W, height);
  else v.fitDouyin(W, height,undefined,menu);
  const screen = new FarmScreen(v, host, async () => {});
  await screen.enter();
  const stand = (action: Exclude<FarmStation['action'], 'loader' | 'worker'>, area = 0) => {
    const { x, y } = action === 'office' ? officeStation : host.game.farm.fields[area].stations.find(t => t.action === action)!;
    Object.assign(host.game.farm.player, { x, y });
  };
  const tap = (x: number, y: number) => {
    screen.down(x, y * H / height);
    screen.up(x, y * H / height);
  };
  const draw = () => {
    const images = new Map<string, { x: number; y: number; w: number; h: number; angle: number }>();
    const hud = new Set<string>();
    const mills = new Map<string, {x: number; y: number; w: number; h: number}>();
    const alertRows: number[] = [];
    const labels: string[] = [];
    const arcs: [number,number][][] = [];
    const cashIcons: { x: number; y: number; w: number }[] = [];
    const positions = new Map<string, [number, number]>();
    let locks = 0;
    let covered = false;
    const colors = new Map<string,string>();
    const p: Brush = {
      text(label,x,y,size,color) { labels.push(label); colors.set(label,color); positions.set(label,[x,y]); },
      box(x, y, w, h) {
        if (x <= 0 && x + w >= W && y <= 0 && y + h >= H / 2) covered = true;
      },
      path(points, color) { if (color === '#144737') arcs.push(points); },
      art(sheet, i, x, y, w) {
        if (sheet === 'icons' && i === 1) cashIcons.push({ x, y, w });
        if (sheet === 'icons' && i === 3) ++locks;
        ok(sheet === 'icons' && [0, 1, 3, 5].includes(i) || sheet === 'navigation',
          'Missing farm art ' + sheet + i);
      },
      image(id, x, y, w, h, alpha, angle, flip, slice, crop) {
        const frame = atlas[id] ?? resourcesArt[id];
        ok(frame, id);
        ok(Number.isFinite(x + y + w + h) && w > 0 && h > 0, id);
        const [, , a, b] = frame.rect;
        if (slice) ok(slice[0] * 2 <= a && slice[1] * 2 <= b && slice[2] > 0, id);
        if (crop) ok(crop[0] + crop[2] <= a && crop[1] + crop[3] <= b, id);
        if (id.startsWith('cropMill') && !images.has('packLeather')) mills.set(id, { x, y, w, h });
        if (id === 'packLeather' || images.has('packLeather')) hud.add(id);
        if (id === 'uiAlert') alertRows.push(y);
        images.set(id, { x, y, w, h, angle: angle ?? 0 });
      },
    };
    screen.render(p as Drawing);
    return { images, mills, hud, labels, colors, positions, locks, arcs, cashIcons, alertRows, progressRing:!!arcs.length, actor:images.get('farm16'), covered };
  };
  const tapLabel = (label: string) => {
    const target = draw().positions.get(label);
    ok(target, label);
    tap(...target);
  };
  return { host, screen, draw, stand, tap, tapLabel, row: v.menuRow, extra: v.extra };
}

test('wading hides the boots, clears dust and puts a ripple on the waterline without slowing the player', async () => {
  const { host, screen, draw } = await start();
  const { farm } = host.game, { player } = farm;
  const y = layout.fields[4].plot.top + 89;
  const wade = (x: number) => {
    Object.assign(player, { x, y });
    farm.visualClock = 0;
    farm.moving = true;
    farm.heading = Math.PI / 2;
    screen.view.relocate(farm);
    const { images } = draw();
    deepEqual([player.x, player.y], [x, y]);
    ok(farm.moving);
    return images;
  };
  const dry = wade(441);
  equal(pondDepth(player), 0);
  ok(!dry.has('pondSplash') && dry.has('swim0'));
  const shore = wade(373);
  ok(pondDepth(player) > 0 && pondDepth(player) < 1);
  const wet = wade(230);
  equal(pondDepth(player), 1);
  ok(wet.has('pondSplash') && !wet.has('soilDust'));
  ok(![...wet.keys()].some(id => id.startsWith('swim')));
  ok(wet.get('farm16')!.h < shore.get('farm16')!.h && shore.get('farm16')!.h < dry.get('farm16')!.h);
  deepEqual(wade(441).get('farm16'), dry.get('farm16'));
});

test('the farmer blinks and waves on the boot baseline only while idle', async () => {
  const { host, screen, draw } = await start();
  const { farm } = host.game;
  const foot = (id: string) => {
    const player = draw().images.get(id)!;
    equal(player.w, 84 * defaultFarmScale, id);
    return player.y + 38.5 * defaultFarmScale * Math.cos(player.angle);
  };
  const origin = foot('farm16');
  for (const [dt, pose] of [[2.75,1],[2.02,0],[.17,1],[.08,2],[.19,3],[.24,2],[.2,3]] as const) {
    screen.tick(dt);
    ok(Math.abs(foot('greet' + pose) - origin) < 1, 'planted boots ' + pose);
  }
  // Input owns the actor immediately. Returning to the page is a clean start.
  screen.key('s', true);
  screen.tick(.04);
  ok(![...draw().images.keys()].some(k => k.startsWith('greet')));
  screen.key('s', false);
  await screen.enter();
  foot('farm16');
  farm.bags[0] = 1;
  screen.tick(5.4);
  foot('farm16');
});

test('cargo stacks track the current capacity, with processed sacks distinct from raw produce', async () => {
  const {host, screen} = await start();
  const farm = host.game.farm;
  openPlots(farm);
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
      equal(raw('cornRaw') - empty('cornRaw'), layers);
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

test('worker strides advance evenly between simulation beats and carry the basket on the visible side', () => {
  const f = new Farm(), field = f.fields[0], crew = new CrewMotion();
  const w = newWorker(field, 0);
  field.workers.push(w);
  w.bag = 12;
  f.clock = 7 / 32;
  crew.follow(f, 0);
  const frames: string[] = [], brush: Brush = {
    text() {}, box() {}, art() {}, image(id) { frames.push(id); }
  };
  for (const direction of [-1, 1]) {
    const start = w.y;
    w.y += direction * 56;
    const unchanged = { ...w };
    for (let j = 0; j < 8; j++) {
      f.clock = (direction > 0 ? .5 : .25) + j / 32;
      crew.follow(f, 1 / 32);
      const a = crew.get(w)!;
      ok(Math.abs(a.y - start - direction * (j + 1) * 7) < .0001);
      equal(a.direction, direction < 0 ? 'away' : 'toward');
      frames.length = 0;
      drawWorker(brush, w, 0, a.x, a.y, f.clock, a.steps, a.moving, 32, a);
      const body = frames.findIndex(id => id.startsWith('farmWorker'));
      const basket = frames.indexOf('rgBasket');
      ok(basket >= 0 && body >= 0);
      equal(body < basket, direction < 0);
      deepEqual(w, unchanged);
    }
  }
});

test('crowded intakes keep the crew, ingredient count and landing point distinct on both sides of the aisle', () => {
  for (const [area, kind] of harvestKinds.entries()) {
    const f = new Farm(), field = f.fields[area], crew = new CrewMotion();
    const { intake, mill } = layout.fields[area];
    field.open = field.line.mill = true;
    field.line.input = 82;
    for (let i = 0; i < 3; i++) field.workers.push(Object.assign(newWorker(field, i), intake,
      { returning: true, bag: 4, actionTime: .04 }));
    crew.follow(f, 0);
    const origin = { ...intake }, positions = field.workers.map(w => crew.get(w)!);
    deepEqual(positions.map(a => a.x - intake.x), [-56, 0, 56]);
    let label = 0, landing = [0, 0];
    const brush: Brush = {
      image() {}, box() {}, text(s, x) { if (s === '82') label = x; },
      art(_sheet, i, x, y) { if (i === 72 + area) landing = [x, y]; },
    };
    for (const side of [-1, 1]) {
      machines(brush, field, area, 0, 0, 0, undefined, undefined,
        { x: intake.x + 165 * side, y: intake.y }, crew);
      ok((label - intake.x) * side < -130);
      for (const w of field.workers) {
        const a = crew.get(w)!;
        drawWorker(brush, w, area, a.x, a.y, .08, 0, false, 8, a);
        const [u,v] = machineFrames[kind].inlet;
        ok(Math.abs(landing[0] - (mill.x + (u-150)*.88)) < .001,kind);
        ok(Math.abs(landing[1] - (mill.y + (v-150)*.88)) < .001,kind);
        deepEqual({ x: w.x, y: w.y }, origin);
      }
    }
  }
});

test('staff portraits celebrate with a planted crouch, airborne cheer and salute, and idle later', () => {
  const poses: string[] = [], brush: Brush = {
    text() {}, art() {}, box() {}, image(id, _x, y) { poses.push(id + (y < 90 ? '*' : '')); }
  };
  for (const age of [.03, .22, .39, .51, .68]) staffPortrait(brush, 0, 90, 68, 0, age);
  deepEqual(poses, ['farmWorker23', 'farmWorker24*', 'farmWorker23', 'farmWorker25', 'farmWorker0']);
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
  const corn = atlas.cornSprout0.page;
  for (const id of ['dewDrop', 'pondSplash', 'soilDust'])
    ok(await alpha('farm/farm-controls', ...atlas[id].rect), id);
  ok(!await alpha('farm-work/upgrade-panel', 854, 486, 160, 160));
  ok(await alpha('farm-work/upgrade-panel', ...atlas.skillTimer.rect));
  // Eight distinct mill housings, each with its own matching foreground lip.
  const bodies = new Set<string>();
  for (let i = 0; i < 8; ++i) {
    const [x, y, width, height] = atlas['cropMill' + i].rect;
    const [u, v, w, h] = atlas['hopperRim' + i].rect;
    const sheet = (i ? 'farm-extra/' : 'farm/') + atlas['cropMill' + i].page;
    equal(atlas['hopperRim' + i].page, atlas['cropMill' + i].page);
    const kind = harvestKinds[i];
    deepEqual([width, height, w, h], [millSize, millSize, ...machineFrames[kind].rim.slice(2)]);
    ok(y + height <= v || v + h <= y || x + width <= u || u + w <= x);
    equal(atlas[kind+'Site'].page, atlas['cropMill' + i].page);
    ok(await alpha(sheet, ...atlas[kind+'Site'].rect));
    equal(atlas[kind+'Raw'].page, 'corn-land');
    ok(await alpha('farm/corn-land', ...atlas[kind+'Raw'].rect));
    if (i) {
      for (const id of [kind+'Site', 'cropMill'+i, 'hopperRim'+i]) {
        const preview = atlas[id+'Preview'];
        equal(preview.page, 'mill-preview', id);
        deepEqual(preview.rect.slice(2), atlas[id].rect.slice(2).map(n => Math.round(n * .46)), id);
        ok(await alpha('farm-work/mill-preview', ...preview.rect), id);
      }
    }
    ok(await alpha(sheet, u, v, w, h));
    ok(!await alpha(sheet, x - 4, y, 4, height));
    ok(!await alpha(sheet, x, y - 4, width, 4));
    const bytes = await sharp('cocos/assets/' + sheet + '.png')
      .extract({left: x, top: y, width, height}).raw().toBuffer();
    bodies.add(createHash('sha256').update(bytes).digest('hex'));
  }
  equal(bodies.size, 8);
  ok(await alpha('farm/corn-land', ...atlas.linenBag.rect));
  ok(!await alpha('farm-work/' + corn, 312, 640, 96, 84));
  for (const [id, {page,rect:[x,y,w,h]}] of Object.entries(renderArt)) {
    if (page !== 'field-harvest') continue;
    ok(!await alpha('farm-extra/' + page, x-4, y, 4, h),id);
    ok(!await alpha('farm-extra/' + page, x, y-4, w, 4),id);
  }
  for (const kind of harvestKinds.slice(1)) {
    const id = kind+'Locked';
    deepEqual(atlas[id+'Preview'].rect.slice(2), atlas[id].rect.slice(2).map(n => Math.round(n/2)));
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
        equal(atlas[id].page, area === 0 ? 'corn-stalks' : 'field-harvest');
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

test('each mill has a stocked display on its right and an independent raw input meter', () => {
  for (const i of layout.fields.keys()) {
    const f = new Game().farm.fields[i], {line} = f;
    const {mill, intake, shelf} = layout.fields[i];
    const images = new Map<string, {x: number, y: number, alpha: number}[]>();
    const labels: string[] = [];
    const p = farmBrush({
      box() {}, path() {}, text(label) { labels.push(label); },
      art() { throw Error('unmapped ingredient'); },
      image(id, x, y, _w, _h, alpha = 1) {
        ok(atlas[id] ?? resourcesArt[id], id);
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
    const site = harvestKinds[i]+'Site';
    equal(images.get(site)![0].alpha, 1);
    ok(!images.has('cropMill'+i));
    ok(!images.has('produceStand'));
    ok(labels.includes('加工机') && !images.has('boxPress') && !images.has('conveyor'));
    line.mill = true;
    draw();
    equal(images.get('cropMill' + i)![0].alpha, 1);
    ok(!images.has(site));
    ok(shelf.x - shelf.w / 2 > mill.x + mill.w / 2 && shelf.y === mill.y);
    equal(images.get('produceStand')!.length, 1);
    const stand = images.get('produceStand')![0];
    equal(stand.x, shelf.x);
    ok(Math.abs(stand.y - shelf.y) < shelf.h / 2);
    ok(!images.has('truckRail'));
    ok(!images.has('signTimber') && !images.has('linenBag'));
    ok(!labels.some(label => /原料|成品/.test(label)));
    f.open = true;
    draw();
    ok(labels.includes('原料 0/1') && labels.includes('成品 0/60'));
    equal(images.get('signFaded')![0].x, shelf.x);
    ok(!images.has('linenBag'));
    line.input = 10;
    line.advance(line.millSeconds * 1.2);
    draw();
    ok(labels.includes('原料 9') && images.has('hopperRim' + i) && images.has('linenBag'));
    equal(images.get('signTimber')![0].y, intake.y);
    equal(images.get('signTeal')![0].x, shelf.x);
    ok(!images.has('compassArrow'));
    equal(images.get('linenBag')!.length, 1);
    equal(images.get('linenBag')![0].x, shelf.x);
    ok(Math.abs(images.get('linenBag')![0].y - shelf.y) < shelf.h / 2);
    line.input = 64;
    line.advance(line.millSeconds * 19);
    draw();
    ok(labels.includes('20/60') && !labels.some(label => label.startsWith('满 ')));
    equal(images.get('linenBag')!.length, 4);
    line.advance(line.millSeconds * 50);
    draw();
    ok(labels.includes('满 60/60'));
    const pile = images.get('linenBag')!;
    equal(pile.length, 6);
    ok(pile.every(bag => Math.abs(bag.x - shelf.x) < shelf.w / 2 && bag.y < shelf.y));
    ok(pile.at(-1)!.y < pile[0].y);
    equal(line.output, 60);
    equal(line.input, 5);
    ok(!images.has('conveyor') && !images.has('boxPress') && !images.has('carton'));
    images.clear();
    machineIcon(p, i, 'mill', 50, 50, 100);
    ok(images.has('cropMill' + i + (i ? 'Preview' : '')));
    ok(!images.has('farmCrop' + i), 'the rendered badge must not be stamped twice');
  }
});

test('every hopper masks its moving stock at the housing anchor through vibration', () => {
  for (const [area, kind] of harvestKinds.entries()) {
    const field = new Game().farm.fields[area];
    field.open = field.line.mill = true;
    field.line.input = 12;
    const {mill} = layout.fields[area];
    const [rimX,rimY,rimW,rimH] = machineFrames[kind].rim;
    for (const dt of [.08, .10, .12]) {
      field.line.advance(dt);
      const seen: {id:string,x:number,y:number,w:number,h:number}[] = [];
      const p = farmBrush({
        image(id,x,y,w,h) { seen.push({id,x,y,w,h}); }, art() {}, text() {}, box() {},
      }, {ox:375-mill.x, oy:500-mill.y, scale:1, height:H, bleed:0});
      machines(p,field,area,375-mill.x,500-mill.y,dt);
      const ids = seen.map(s => s.id), body = seen[ids.indexOf('cropMill'+area)];
      const lip = seen[ids.indexOf('hopperRim'+area)], raw = ids.indexOf(kind+'Raw');
      ok(body && lip && ids.indexOf(body.id) < raw && raw < ids.indexOf(lip.id),kind);
      const size = body.w / millSize;
      ok(Math.abs(lip.x - lip.w/2 - (body.x - body.w/2 + rimX * size)) < .001);
      ok(Math.abs(lip.y - lip.h/2 - (body.y - body.h/2 + rimY * size)) < .001);
      ok(Math.abs(lip.w - rimW*size) < .001 && Math.abs(lip.h - rimH*size) < .001);
      ok(!ids.includes(kind+'Site') && !ids.includes(kind+'Locked'));
    }
  }
});

test('each upgrade drawer zooms in on the player and a scene tap restores the original framing', async () => {
  const stations = ['office', 'mill'] as const;
  for (const height of [H, H + 466]) for (const station of stations) {
    const { host, screen, draw, stand, tap, row } = await start(height);
    const farm = host.game.farm;
    farm.applyPreset(1);
    stand(station);
    // Include a stopping point away from the station centre.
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
      ok(Math.abs(player.x - W / 2) < 8, station);
      if (station === 'office') ok(Math.abs(player.y - (100 + top) / 2) < 12);
      else {
        const mill = frame.mills.get('cropMill0')!;
        ok(mill && mill.y - mill.h / 2 > 100 && mill.y + mill.h / 2 < top);
      }
      ok(player.y - player.h / 2 > 100 && player.y + player.h / 2 < top, station);
    };
    centred(open);
    ok(before.actor && opening.actor && open.actor);
    equal(before.actor.w, 84 * defaultFarmScale);
    ok(open.actor.y < opening.actor.y && opening.actor.y < before.actor.y);
    if (station === 'office') {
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
      const end = open.actor.w / 84;
      ok(end > defaultFarmScale && end <= 1.321);
      if (station === 'office') ok(Math.abs(end - 1.32) < 1e-6);
      const scale = defaultFarmScale + (end - defaultFarmScale) * progress;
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

test('the stand label and supply gauge fade as a unit before any digit can be clipped', () => {
  const game = new Game(), field = game.farm.fields[0];
  field.open = field.line.mill = true;
  field.line.input = 29;
  field.line.output = 26;
  field.line.advance(.28);
  const { intake, shelf } = layout.fields[0];
  const scale = 1.24;
  for (const side of [-1, 1]) for (const output of [false, true]) for (const margin of [-13, 7, 23]) {
    const pos = output ? shelf : intake, width = output ? 153 : 222;
    const cx = (side === 1 ? W : 0) - side * (width * scale / 2 + margin);
    const ox = cx / scale - pos.x, oy = 450 - pos.y;
    const alpha = new Map<string, number>();
    const brush = farmBrush({
      box() {}, art() {},
      image(id, x, y, w, h, opacity = 1) { alpha.set(id, opacity); },
      text(text, x, y, size, ink) {
        if (text === '26/60' || text.startsWith('原料'))
          alpha.set(text === '26/60' ? 'output' : 'input', ink.length > 7 ? parseInt(ink.slice(-2), 16) / 255 : 1);
      },
    }, { scale, ox, oy, height: H, bleed: 0 });
    machines(brush, field, 0, ox, oy, 0);
    const names = output ? ['signTeal', 'output'] : ['signTimber', 'meterTrack', 'meterJade', 'input'];
    for (const id of names) {
      if (margin < 0) ok(!alpha.has(id), id);
      else ok(Math.abs((alpha.get(id) ?? -1) - (margin === 7 ? .5 : 1)) < .004, id);
    }
    if (output) ok(alpha.has('produceStand'));
  }
});

test('both rows of mills fit the open upgrade view even at the edge of the interaction ring', async () => {
  for (const height of [H, H + 466]) for (const area of layout.fields.keys()) {
    for (const [dx, dy] of [[-56, 0], [0, -46], [0, 46], [57, 0]]) {
      const { host, screen, draw, stand } = await start(height);
      host.game = Game.preset('complete');
      const { farm } = host.game;
      stand('mill', area);
      farm.player.x += dx;
      farm.player.y += dy;
      await screen.enter();
      screen.tick(1.5);
      screen.tick(.31);
      const { mills, images, actor } = draw();
      const where = [height, area, dx, dy].join('/');
      ok(screen.upgradeOpen && actor, where);
      const title = images.get('upgradeTitle')!;
      const bottom = title.y - title.h / 2;
      const mill = mills.get('cropMill' + area)!;
      for (const piece of [actor, mill]) {
        ok(piece && piece.y - piece.h / 2 >= 98 && piece.y + piece.h / 2 < bottom, where);
        ok(piece.x > piece.w / 2 && piece.x + piece.w / 2 < W, where);
      }
      const scale = actor.w / 84;
      ok(scale > defaultFarmScale && scale <= 1.321, where);
      ok(mill.x + (216 + 81) * scale < W, where);
      const entry = mill.y + (area < 4 ? -145 : 145) * scale;
      ok(entry >= 97 + 32 * scale && entry + 32 * scale <= bottom, where);
    }
  }
});

test('the player stays above the open drawer while the mill keeps running', async () => {
  const { host, screen, draw, stand } = await start();
  const line = host.game.farm.fields[0].line;
  openPlots(host.game.farm);
  line.input = 10;
  stand('mill');
  await screen.enter();
  const before = draw().actor!;
  screen.tick(1.5);
  screen.tick(.3);
  const { actor, images } = draw(), title = images.get('upgradeTitle');
  ok(actor && actor.w > before.w && title);
  ok(actor.y - actor.h / 2 > 100 && actor.y + actor.h / 2 < title.y - title.h / 2);
  const progress = line.millProgress;
  screen.tick(.1);
  ok(line.millProgress > progress);
  screen.tick(3 * line.millSeconds - 1.9);
  equal(line.output, 3);
  equal(host.game.cash, startingCash);
  ok(screen.upgradeOpen);
});

test('office tabs hire and train each crew independently, with no harvest range control', async () => {
  for (const height of [H, H + 466]) {
    const { host, screen, draw, tap, tapLabel, stand } = await start(height);
    const { game } = host, { farm } = game;
    const cost = construction.worker[0] + workerPrices.speed[0];
    game.cash = cost * farm.fields.length;
    for (const [area, field] of farm.fields.entries()) {
      field.open = field.line.mill = true;
      Object.assign(farm.player, layout.dispatch);
      screen.tick(.05);
      stand('office');
      await screen.enter();
      screen.tick(1.5);
      screen.tick(.3);
      ok(screen.upgradeOpen);
      const panel = draw();
      equal(panel.locks, farm.fields.length - area - 1);
      for (const f of farm.fields) ok(panel.labels.includes(f.plot.name));
      tapLabel(field.plot.name);
      const vacant = draw();
      ok(vacant.labels.includes('0 / 3 人') && vacant.labels.includes('待雇佣'));
      if (area + 1 < farm.fields.length) {
        tapLabel(farm.fields[area + 1].plot.name);
        deepEqual(draw().labels, vacant.labels);
      }
      tapLabel('雇佣');
      equal(farm.funding, undefined);
      equal(farm.paid(workerStations[area]), 0);
      equal(field.workers.length, 1);
      ok(screen.upgradeOpen);
      screen.tick(.3);
      const active = draw();
      ok(active.images.has('clerk5'));
      ok(active.labels.includes('1 / 3 人'));
      for (const name of ['移动速度', '背包容量', '收割效率']) ok(active.labels.includes(name));
      ok(!active.labels.includes('收割范围') && !active.images.has('skillReach'));
      tap(active.images.get('upgradeAction')!.x, active.images.get('skillSpeed')!.y);
      equal(game.cash, cost * (farm.fields.length - area - 1));
      for (const [index, f] of farm.fields.entries())
        deepEqual(f.training, { speed: Number(index <= area), bag: 0, swing: 0 });
      const close = active.images.get('uiClose')!;
      tap(close.x, close.y);
      screen.tick(.25);
    }
    ok(!farm.loader && farm.loadLevel === 0);
  }
});

test('the office dispatch tab upgrades speed without a hire and exposes a single hire and close target', async () => {
  for (const height of [H, H + 466]) {
    const { host, screen, draw, tap, tapLabel, stand } = await start(height);
    const game = host.game, farm = game.farm;
    openPlots(farm);
    game.cash = 0;
    stand('office');
    await screen.enter();
    screen.tick(1.6);
    ok(screen.upgradeOpen);
    screen.tick(.3);
    const initial = draw();
    ok(initial.labels.includes('员工管理间') && initial.labels.includes('本田工人'));
    equal(initial.locks, 7);
    tapLabel('发货区');
    const first = draw().images;
    deepEqual(first.get('upgradeTitle'), initial.images.get('upgradeTitle'));
    for (const id of ['upgradePanel', 'upgradeTitle', 'upgradeWallet',
      'skillTimer', 'upgradeDisabled']) {
      ok(first.has(id), id);
      equal(atlas[id].page, 'upgrade-panel');
    }
    ok(!first.has('upgradeAction'));
    const timerY = first.get('skillTimer')!.y;
    tap(first.get('upgradeDisabled')!.x, timerY);
    screen.tick(.16);
    const denied = draw();
    // The bottom navigation also has a notification jewel.
    const onRow = (y: number) => Math.abs(y - timerY) < 48;
    ok(denied.alertRows.some(onRow) && !denied.images.has('uiUp'));
    deepEqual(denied.images.get('upgradeDisabled'), first.get('upgradeDisabled'));
    equal(farm.loadLevel, 0);
    game.cash = 1000;
    const enabled = draw().images;
    const x = enabled.get('upgradeAction')!.x, y = enabled.get('skillTimer')!.y;
    screen.down(x, y * H / height);
    ok(draw().images.has('upgradePressed'));
    screen.move(x - 100, y * H / height);
    ok(!draw().images.has('upgradePressed'));
    screen.move(x, y * H / height);
    ok(draw().images.has('upgradePressed'));
    screen.up(x, (y + 103) * H / height);
    ok(!draw().images.has('upgradePressed'));
    equal(farm.loadLevel, 0);
    equal(game.cash, 1000);
    screen.down(x, y * H / height);
    screen.up(x, y * H / height);
    equal(farm.loadLevel, 1);
    equal(farm.loader, false);
    equal(game.cash, 1000 - loadingPrices[0]);
    screen.tick(.12);
    const { images: success, alertRows } = draw();
    ok(success.has('uiUp') && !alertRows.some(onRow));
    deepEqual(success.get('upgradeAction'), enabled.get('upgradeAction'));
    screen.tick(.2);
    ok(draw().images.get('uiUp')!.y < success.get('uiUp')!.y);
    screen.tick(.3);
    ok(!draw().images.has('uiUp'));
    farm.loadLevel = loadingValues.length - 1;
    const hire = draw().images.get('upgradeAction')!;
    tap(hire.x, hire.y);
    ok(screen.upgradeOpen && farm.loader);
    equal(farm.funding, undefined);
    equal(farm.paid(loaderStation), 0);
    screen.tick(.1);
    ok(draw().images.has('uiUp'));
    equal(game.cash, 1000 - loadingPrices[0] - construction.loader);
    ok(screen.upgradeOpen);
    screen.tick(.3);
    ok(draw().labels.includes('已雇佣'));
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

test('dispatch requires the full price and hires the loader without a payment animation', async () => {
  const { host, screen, draw, tap, tapLabel, stand } = await start();
  const farm = host.game.farm;
  openPlots(farm);
  host.game.cash = construction.loader - 1;
  stand('office');
  await screen.enter();
  screen.tick(1.5);
  screen.tick(.3);
  tapLabel('发货区');
  const panel = draw();
  ok(panel.labels.includes(String(construction.loader)));
  ok(panel.labels.includes('手动装货'));
  tapLabel('钞票不足');
  screen.tick(2);
  ok(!farm.loader && screen.upgradeOpen && !farm.funding);
  equal(farm.cash, construction.loader - 1);
  equal(farm.price(loaderStation), construction.loader);
  equal(farm.paid(loaderStation), 0);
  host.game.cash = construction.loader;
  tapLabel('雇佣');
  ok(farm.loader && screen.upgradeOpen && !farm.funding);
  equal(farm.cash, 0);
  const hired = draw();
  ok(hired.labels.includes('已雇佣') && hired.labels.includes('自动装货'));
  equal(hired.arcs.length, 0);
  const close = hired.images.get('uiClose')!;
  tap(close.x, close.y);
  screen.tick(2);
  ok(!screen.upgradeOpen && !farm.funding);
  equal(farm.cash, 0);
});

test('nearby workers stay behind the player and a full basket has no upgrade sign beside it', async () => {
  const { host, screen, stand } = await start();
  const { game } = host;
  game.farm.applyPreset(3);
  const farm = game.farm;
  stand('mill');
  farm.player.y -= 39;
  farm.bags[0] = farm.capacity;
  Object.assign(farm.fields[0].workers[0], { x: farm.player.x, y: farm.player.y + 8 });
  await screen.enter();
  const frames: string[] = [];
  const workers: { index:number; x:number; y:number }[] = [];
  let playerY = 0;
  let ringY = 0, labelLeft = Infinity, stackRight = 0, layers = 0;
  const p: Brush = {
    text() {}, box() {}, art() {},
    image(id, x, y, w) {
      if (frames.includes('packLeather')) return;
      if (id === 'farmWorker0') workers.push({ index: frames.length, x, y });
      if (id === 'farm16') playerY = y;
      frames.push(id);
      if (id === 'stationActive') ringY = y;
      if (id === 'signTeal' && Math.abs(y - ringY) < 1 && x > W / 2) labelLeft = Math.min(labelLeft, x - w / 2);
      if (id === 'cornRaw' && Math.abs(y - ringY) < 100 && Math.abs(x - W / 2) < 55) {
        ++layers;
        stackRight = Math.max(stackRight, x + w / 2);
      }
    },
  };
  screen.render(p as Drawing);
  ok(frames.includes('stationActive'));
  // The compact map can show other crews on the far side of the central aisle.
  const nearby = workers.filter(w => Math.abs(w.x - W / 2) < 1 && Math.abs(w.y - playerY) < 28);
  equal(nearby.length, 1);
  ok(nearby[0].index < frames.indexOf('farm16'));
  equal(layers, 6);
  ok(stackRight > 0);
  equal(labelLeft, Infinity);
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
    ok(full.hud.has('fullPack') && !empty.hud.has('fullPack'));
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
    ok(!after.images.has('farmCrop1') && !after.hud.has('fullPack'));
    ok(after.labels.includes((playerCapacity - 1) + '/' + playerCapacity));
  }
});

test('full baskets only celebrate a new arrival, never a save restore or capacity upgrade', async () => {
  for (const menu of [null, { left: 340, right: 730, top: 20, bottom: 70 }]) {
    const { host, screen, draw } = await start(H, menu);
    const farm = host.game.farm;
    openPlots(farm, 8);
    farm.bags.fill(1);
    farm.goods.fill(1);
    farm.skills.bag = 9;
    farm.bags[0] += farm.capacity - farm.pack - 1;
    screen.view.relocate(farm);
    const before = draw();
    ok(!before.hud.has('fullPack'));
    farm.goods[7]++;
    screen.tick(.016);
    screen.tick(.14);
    const arriving = draw(), tray = arriving.images.get('farmToast')!;
    ok(arriving.hud.has('fullPack') && arriving.hud.has('farm37'));
    for (const i of farm.bags.keys()) {
      const icon = arriving.images.get('farmCrop' + i)!;
      ok(Math.abs(icon.x - tray.x) + icon.w / 2 <= tray.w / 2);
      ok(Math.abs(icon.y - tray.y) + icon.h / 2 <= tray.h / 2);
    }
    screen.view.relocate(farm);
    const back = draw();
    ok(back.hud.has('fullPack') && !back.hud.has('farm37'));
    ok(back.images.get('fullPack')!.w < arriving.images.get('fullPack')!.w);
    farm.skills.bag++;
    screen.tick(.02);
    const room = draw();
    ok(!room.hud.has('fullPack') && !room.hud.has('farm37'));
    ok(room.labels.includes('896/1024') && room.hud.has('farmToast'));
  }
});

test('the balance flashes when the first unit is loaded and never waits for the truck', async () => {
  const { host, screen, draw } = await start();
  const game = host.game, f = game.farm;
  game.cash = 1234567;
  openPlots(f);
  f.goods[0] = 1;
  Object.assign(f.player, layout.dispatch);
  await screen.enter();
  screen.tick(.45);
  equal(f.waiting,1);
  equal(f.loadProgress,0);
  screen.tick(loadingValues[0] - .05);
  ok(draw().labels.includes('待发货 1'));
  ok(!draw().labels.includes('+4'));
  screen.tick(.05);
  const { labels } = draw();
  ok(labels.includes('1,234,571') && labels.includes('+4'));
  equal(game.cash, 1234571);
  screen.tick(1.3);
  ok(!draw().labels.includes('+4'));
});

test('both the dock and the wallet count mixed shipments settled within one fast frame', async () => {
  const { host, screen, draw } = await start();
  const game = host.game, f = game.farm;
  openPlots(f, 2);
  f.goods[0] = 2;
  f.goods[1] = 1;
  game.speed = 16;
  Object.assign(f.player, layout.dispatch);
  await screen.enter();
  const before = game.cash;
  screen.tick(.39);
  equal(f.pack,3);
  equal(game.cash,before);
  screen.tick(.3);
  const total = 2 * f.fields[0].line.unitPrice + f.fields[1].line.unitPrice;
  equal(game.cash - before, total);
  equal(draw().labels.filter(s => s === '+' + total).length, 2);
  await screen.enter();
  ok(!draw().labels.includes('+' + total));
});

test('a fresh farm needs separate mill construction and free corn reclamation before upgrades', async () => {
  const { host, screen, draw, stand } = await start();
  const farm = host.game.farm, [corn, dairy] = farm.fields;
  const machine = corn.stations.find(s => s.action === 'mill')!;
  equal(farm.cash, 40);
  ok(farm.fields.every(f => !f.open && !f.line.mill && !f.canUnlock()));
  ok(corn.canBuild() && !dairy.canBuild());
  const first = draw();
  ok(first.images.has('cornSite') && first.images.has('cornLocked'));
  ok(!first.images.has('cornBed') && !first.images.has('cornRailL'));
  ok(first.labels.includes('加工机') && first.labels.includes('20'));
  ok(!first.labels.some(label => /开放|免费|工人|个人提升/.test(label)));
  stand('unlock');
  await screen.enter();
  screen.tick(1.6);
  ok(!farm.station && !corn.open);
  stand('mill');
  await screen.enter();
  screen.tick(1.49);
  ok(draw().progressRing && !corn.line.mill);
  screen.tick(.01);
  equal(farm.cash, 20);
  ok(corn.line.mill && !corn.open && corn.canUnlock());
  ok(!dairy.canBuild());
  screen.tick(1.6);
  ok(!screen.upgradeOpen && !corn.open);
  deepEqual(farm.options(machine), []);
  const built = draw();
  ok(built.labels.includes('开放') && built.labels.includes('免费'));
  ok(built.images.has('cropMill0') && built.images.has('cornLocked') && !built.images.has('cornSite'));
  ok(!built.images.has('cornBed') && !built.labels.some(label => label.startsWith('工人')));
  stand('unlock');
  await screen.enter();
  screen.tick(1.49);
  ok(draw().progressRing && !corn.open);
  screen.tick(.01);
  ok(corn.open && dairy.canBuild());
  equal(farm.cash, 20);
  ok(farm.options(machine).length > 0);
  screen.tick(.15);
  const opening = draw();
  ok(opening.images.has('cornBed') && opening.images.has('farm44'));
  screen.tick(1);
  const reclaimed = draw();
  ok(reclaimed.images.has('cornBed') && !reclaimed.images.has('cornLocked'));
  ok(reclaimed.images.has('cornRailL') && reclaimed.images.has('cornRailR'));
  ok([...reclaimed.images.keys()].some(id => id.startsWith('row0ripe')));
  ok(!reclaimed.labels.includes('免费'));
  stand('office');
  await screen.enter();
  const next = draw();
  ok(next.images.has('stationActive'));
  equal(farm.station, officeStation);
  ok(next.labels.includes('员工管理间') && officeStation.y > layout.dispatch.y);
  ok(!next.images.has('stationBasket'));
  ok(!next.labels.some(label => /传送带|装箱机|个人提升/.test(label)));
  for (const field of farm.fields)
    deepEqual(field.stations.map(s => s.action).sort(), ['mill','unlock']);
});

test('bills arc from the balance to a mill, pause on leaving and land on the final payment', async () => {
  for (const h of [H, H + 466]) {
    const { host, screen, draw, stand, row } = await start(h, h === H ? null : undefined);
    const farm = host.game.farm;
    stand('mill');
    await screen.enter();
    const station = farm.station!;
    // In-flight bills shrink below the price icon's width just before landing.
    const bills = () => draw().cashIcons.filter(c => c.y > headerY && c.w !== 30 * defaultFarmScale);
    const ring = draw().images.get('stationActive')!;
    const radius = station.radius * defaultFarmScale;
    screen.tick(.25);
    const flight = bills();
    ok(flight.length > 1 && !draw().progressRing);
    equal(farm.cash, startingCash);
    ok(flight.some(c => c.y < 120 && c.x < goldRight(host.game, row)));
    ok(flight.some(c => c.y < ring.y && c.x > ring.x + radius * 2));
    screen.tick(.65);
    equal(farm.paid(station), construction.mill / 2);
    farm.player.y += 130;
    screen.tick(.1);
    equal(bills().length, 0);
    const paused = draw();
    ok(paused.labels.includes(String(construction.mill / 2)));
    equal(paused.arcs.length, 1);
    const arc = paused.arcs[0], end = arc[arc.length - 1];
    ok(Math.abs(arc[0][0] - end[0] - 2 * radius) < .01);
    ok(Math.abs(end[1] - arc[0][1]) < .01);
    stand('mill');
    await screen.enter();
    screen.tick(.89);
    const last = bills();
    equal(last.length, 1);
    ok(Math.hypot(last[0].x - ring.x, last[0].y - ring.y) < radius * 1.6);
    screen.tick(.01);
    ok(farm.fields[0].line.mill && !draw().progressRing);
    equal(bills().length, 0);
  }
});

test('insufficient cash for a worker stays available for partial land payments', async () => {
  const { host, screen, draw, stand, tap, tapLabel } = await start();
  const farm = host.game.farm;
  openPlots(farm);
  farm.fields[1].line.mill = true;
  stand('office');
  await screen.enter();
  host.game.cash = construction.worker[0] / 2;
  screen.tick(1.5);
  screen.tick(.3);
  tapLabel('钞票不足');
  screen.tick(1.5);
  equal(farm.fields[0].workers.length, 0);
  equal(farm.cash, construction.worker[0] / 2);
  equal(farm.price(workerStations[0]), construction.worker[0]);
  ok(screen.upgradeOpen && !farm.funding);
  const close = draw().images.get('uiClose')!;
  tap(close.x, close.y);
  screen.tick(.25);
  stand('unlock', 1);
  host.game.cash = construction.unlock[1] / 2;
  screen.tick(.9);
  equal(farm.cash, 0);
  farm.player.x -= 220;
  screen.tick(.5);
  const both = draw();
  equal(both.arcs.length, 1);
  ok(!both.labels.includes(String(construction.worker[0] / 2)));
  ok(both.labels.includes(String(construction.unlock[1] / 2)));
  ok(!farm.funding && !farm.fields[1].open);
  stand('office');
  await screen.enter();
  screen.tick(1.5);
  screen.tick(.3);
  ok(draw().labels.includes(String(construction.worker[0])));
});

test('raw input and finished pickup have no dwell rings and do not replace the dock', async () => {
  const { host, screen, draw } = await start();
  const farm = host.game.farm, line = farm.fields[0].line;
  const { pickup, intake } = layout.fields[0];
  openPlots(farm);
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
    screen.tick(.51);
    ok(!screen.upgradeOpen);
  };
  await contact(intake);
  equal(line.input, 4);
  equal(farm.pack, 0);
  screen.tick(4 * line.millSeconds);
  equal(line.output, 4);
  ok(draw().labels.includes('4/60'));
  await contact(pickup);
  equal(farm.goods[0], 4);
  equal(line.output, 0);
  ok(!draw().labels.includes('4/60'));
  equal(farm.waiting, 0);
  Object.assign(farm.player, layout.dispatch);
  await screen.enter();
  screen.tick(.25);
  equal(farm.waiting,0);
  equal(farm.pack,4);
  screen.tick(.45);
  equal(farm.waiting, 3);
  equal(farm.shipped[0], 1);
  equal(farm.pack, 0);
  ok(draw().images.has('stationActive'));
  equal(host.game.cash, startingCash + line.unitPrice);
});

test('all eight mill pads face the central aisle during construction and upgrades', async () => {
  const { host, screen, draw, stand } = await start();
  const farm = host.game.farm;
  deepEqual(farm.fields.map(({ plot:p }) => [p.cols, p.rows, p.width, p.height, p.grow]), [
    [8, 6, 320, 300, 48], [3, 4, 450, 308, 36],
    [4, 6, 256, 186, 72], [6, 4, 384, 268, 72],
    [8, 6, 320, 300, 48], [4, 3, 490, 362, 36],
    [4, 6, 246, 216, 72], [4, 3, 540, 378, 36],
  ]);
  host.game.cash = construction.unlock.reduce((a,b) => a+b, 0) + 8*construction.mill;
  for (const [i, f] of farm.fields.entries()) {
    const {rows, cols} = fields[i].plot;
    equal(f.plants.length, rows*cols);
    ok(f.canBuild() && !f.canUnlock() && !f.open);
    stand('mill', i);
    await screen.enter();
    const before = draw();
    ok(before.labels.includes('加工机') && before.images.has('stationActive'));
    equal(farm.station?.area, i);
    equal(farm.station?.action, 'mill');
    ok(farm.purchase(farm.station!));
    ok(f.canUnlock() && !f.open);
    stand('unlock', i);
    await screen.enter();
    const gate = draw();
    ok(gate.labels.includes('开放') && gate.images.has('stationActive'));
    equal(farm.price(farm.station!), construction.unlock[i]);
    ok(farm.purchase(farm.station!));
    ok(f.open);
    stand('mill', i);
    await screen.enter();
    const upgrade = draw(), mill = layout.fields[i].mill;
    deepEqual(upgrade.images.get('stationActive'), before.images.get('stationActive'));
    equal(farm.station?.action, 'mill');
    equal(farm.station?.area, i);
    equal(farm.station?.x, mill.x);
    ok((i < 4 ? 1 : -1) * (farm.station!.y - mill.y) > mill.h / 2);
    ok(Math.abs(farm.station!.y - layout.dispatch.y) < Math.abs(mill.y - layout.dispatch.y));
    const nextBuild = upgrade.positions.get('加工机');
    if (nextBuild) ok(Math.abs(nextBuild[0] - before.positions.get('加工机')![0]) > 10 ||
      Math.abs(nextBuild[1] - before.positions.get('加工机')![1]) > 10);
  }
  equal(farm.cash, 0);
});

test('built mill rings only prompt for affordable upgrades, including unlocked gene changes', async () => {
  const { host, screen, draw } = await start();
  const { game } = host, farm = game.farm;
  openPlots(farm, 8);
  for (const { line } of farm.fields) {
    line.millLevel = line.option('millLevel').max;
    line.priceLevel = line.option('priceLevel').max;
  }
  const dairy = farm.fields[1].line;
  const max = dairy.priceLevel;
  dairy.priceLevel = 0;
  Object.assign(farm.player, { x: layout.fields[1].mill.x, y: layout.dispatch.y });
  await screen.enter();
  const arrow = () => draw().images.get('upgradeArrow');
  const mark = (id: string) => {
    const rec = recorder(atlas);
    screen.render(rec.stage);
    // The lower row shares the same x. Inspect only the dairy above the aisle.
    const image = rec.sprites.find(img => img.sprite === id && Math.abs(img.x - W / 2) < .001 && img.y < 725);
    return image && Math.round(image.x);
  };
  game.cash = 39;
  ok(!draw().labels.includes('加工机'));
  ok(!arrow());
  equal(mark('millIdle'), W / 2);
  game.cash++;
  ok(Math.abs(arrow()!.x - W / 2) < .001);
  dairy.priceLevel = max;
  game.genes = 10;
  ok(!arrow());
  equal(mark('millIdle'), W / 2);
  game.day = 2;
  game.supply.state.genes.fill(6, 1);
  ok(Math.abs(arrow()!.x - W / 2) < .001);
  game.supply.state.genes[0] = 6;
  ok(!arrow());
  equal(mark('millMaster'), W / 2);
  const pad = farm.fields[1].stations.find(s => s.action === 'mill')!;
  Object.assign(farm.player, { x: pad.x, y: pad.y });
  screen.view.relocate(farm);
  equal(mark('millMaster'), undefined);
});

test('the compact inventory row follows the same eight-area order as field pickups', () => {
  deepEqual(harvestKinds, ['corn', 'milk', 'cane', 'berry', 'rice', 'nut', 'wheat', 'cocoa']);
  const icons = new Set<string>();
  for (const [i, kind] of harvestKinds.entries()) {
    const icon = fieldArt['farmCrop' + i];
    equal(icon.page, 'farm-controls', kind);
    deepEqual(icon.rect, [4 + 104 * i, 743, 96, 96], kind);
    icons.add(JSON.stringify(icon));
  }
  equal(icons.size, harvestKinds.length);
  for (const id of ['farm50', 'farm55', 'caneChip']) equal(fieldArt[id].page, 'farm-controls');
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
          const crop = fieldSkins[area].crop;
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

test('the paddy is a continuous bed with animated water across the former crossing', async () => {
  const { host, screen, draw } = await start();
  const farm = host.game.farm, field = farm.fields[4];
  const { x, y, width, height } = field.plot;
  Object.assign(farm.player, { x, y });
  await screen.enter();
  const before = draw().images;
  ok(before.has('riceLocked') && !before.has('riceBoardwalk'));
  openPlots(farm, farm.fields.length);
  await screen.enter();
  const after = draw().images, bed = after.get('riceBed')!;
  ok(!after.has('riceLocked') && !after.has('riceBoardwalk'));
  ok(bed.w >= width * defaultFarmScale && bed.h >= height * defaultFarmScale);
  equal(bed.x, after.get('farm16')!.x);
  ok(Math.abs(bed.y - after.get('farm16')!.y - (38.5 + plotFrames.rice.height/2 - plotFrames.rice.y) * defaultFarmScale) < .001);
  screen.tick(.4);
  const current = draw().images;
  deepEqual(current.get('riceBed'), bed);
  ok(current.get('riceRipples')!.h !== after.get('riceRipples')!.h);
});

test('rice sprouts, ripens and is reaped into its own basket icon', () => {
  const farm = new Game().farm, rice = farm.fields[4], root = rice.plants[0];
  rice.open = rice.line.mill = true;
  const sprites = new Set<string>(), health: number[] = [];
  const p = farmBrush({
    art() { throw Error('unmapped rice icon'); }, text() {},
    image(id, _x, _y, w) {
      ok(atlas[id] ?? resourcesArt[id], id);
      if (id === 'farm48') equal(w, 80);
      if (id === 'meterGold' || id === 'meterCoral') health.push(w);
      sprites.add(id);
    },
    box() { throw Error('Expected painted health meter'); },
    path(points) { ok(points.flat().every(Number.isFinite)); },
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
  let strikes = 0;
  for (let i = 0; i < 20 && strikes < 4; i++) {
    farm.elapse(.1);
    const result = farm.control(.1);
    if (!result.hit) continue;
    strikes++;
    equal(result.harvested, strikes === 4);
    health.length = 0;
    crops(p, farm, rice, 4, ox, oy, 0, 180, 180);
    if (strikes < 4) {
      equal(root.damage, 28 * strikes);
      ok(Math.abs(health[0] - (rice.plot.dx - 6) * (1 - .28 * strikes)) < .001);
    } else equal(health.length, 0);
  }
  equal(strikes, 4);
  equal(farm.toolKind, 'rice');
  ok(farm.bags[4] > 0);
  drawTool(p, farm, 80, 112);
  harvestEffects(p, farm, ox, oy, {x: 170, y: 60}, 180, 180);
  for (const id of ['farm48', 'farm49', 'farm50', 'farmCrop4']) ok(sprites.has(id), id);
  ok(!sprites.has('farmCrop6'));
});

test('resizing different cut stems to the same width preserves their planting grid and strip', () => {
  for (const area of [0, 2, 6]) {
    const { crop, plot } = fieldSkins[area];
    const { x, y } = plantPosition(area, 0);
    const width = 32, height = frameHeight(crop.cut, width);
    const frame = fieldFrame(crop.cut, x, y - (pivots[crop.cut][1] - .5) * height, width, height);
    equal(frame?.id, stripId(area, false) + '0-0');
    equal(frame?.w, width * plot.dx / crop.cutWidth);
  }
});

test('all crop strips, individual plants and cut stems match across the entire field', () => {
  for (const { area, plot, crop } of fieldSkins) {
    const kind = harvestKinds[area];
    if (kind === 'rice') continue;
    if (kind === 'milk' || kind === 'nut' || kind === 'cocoa') {
      equal(atlas[kind + 'Bed'].page, 'district-land');
      continue;
    }
    ok(atlas[kind + 'Bed']);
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
          ok((atlas[id] ?? resourcesArt[id]) && w > 0 && h > 0 && alpha >= 0 && alpha <= 1, id);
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
        equal(id, age ? 'cowSmile' : 'cowHead');
        ok(body);
        equal(flip, body.flip);
        directions.add(flip);
        const side = flip ? -1 : 1, c = Math.cos(angle), s = Math.sin(angle);
        const dx = (x - body.x) / body.scale + 10 * side;
        const dy = (y - body.y) / body.scale - .5;
        ok(Math.abs(dx * c + dy * s + side * 11) < 1e-8);
        ok(Math.abs(dy * c - dx * s + 8.5) < 1e-8);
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

test('resting cows stay solid, stand up before refill and keep their feet planted through reloads', () => {
  const g = new Game(), farm = g.farm, area = harvestKinds.indexOf('milk'), field = farm.fields[area];
  for (const f of farm.fields.slice(0, area + 1)) f.open = true;
  const calf = field.plants[0];
  calf.readyAt = calf.cycle;
  const nap = (f: Farm) => {
    const animals: { id: string; bottom: number; visibility: number }[] = [];
    let bottles = 0;
    const p: Brush = {
      text() {}, box() {},
      art() {},
      image(id, x, y, w, h, alpha = 1) {
        if (id === 'farmCrop' + area) bottles++;
        if (['cowKneel', 'cowSit', 'cowNap', 'cowNibble'].includes(id))
          animals.push({ id, bottom: y + (pivots[id][1] - .5) * h, visibility: alpha });
      },
    };
    crops(farmBrush(p), f, f.fields[area], area, 0, 0, 0, layout.height, layout.width);
    return { animals, bottles };
  };
  for (const [i, age] of [.52, .73, 4, 5.24, calf.cycle - .27, calf.cycle - .07].entries()) {
    farm.clock = farm.visualClock = age;
    const { animals, bottles } = nap(farm);
    equal(bottles, field.plants.length - 1);
    equal(animals.length, 1);
    const a = animals[0];
    equal(a.id, ['cowKneel', 'cowSit', 'cowNap', 'cowNibble', 'cowSit', 'cowKneel'][i]);
    ok(Math.abs(a.bottom - calf.y) < 1e-6);
    equal(a.visibility, 1);
    const loaded = new Game(g.save());
    ok(!loaded.loadFailed);
    deepEqual(nap(loaded.farm), { animals, bottles });
  }
  Object.assign(farm.player, { x: calf.x, y: calf.y - 23 });
  equal(nap(farm).animals[0].visibility, .44);
  farm.clock = calf.cycle;
  deepEqual(nap(farm), { animals: [], bottles: field.plants.length });
});

test('orchard crowns use the same trees after harvest', () => {
  for (const kind of ['nut', 'cocoa'] as const) {
    const { area, plot, crop } = fieldSkins[harvestKinds.indexOf(kind)];
    for (let row = 0; row < plot.rows; row++) for (let col = 0; col < plot.cols; col++) {
      const { x, y } = plantPosition(area, row * plot.cols + col);
      const h = frameHeight(crop.ripe, crop.width);
      const ripe = fieldFrame(crop.ripe, x, y - h / 2, crop.width, h, 0, false)!;
      const bareH = frameHeight(crop.cut, crop.cutWidth);
      const bare = fieldFrame(crop.cut, x, y - bareH / 2, crop.cutWidth, bareH, 0, false)!;
      equal(fieldArt[ripe.id].page, 'field-harvest');
      equal(bare.id, ripe.id.replace(/(\d)$/, 'Bare$1'));
      deepEqual(fieldArt[bare.id].rect.slice(2), [200,220]);
      deepEqual(fieldArt[ripe.id].rect.slice(2), [200,220]);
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


test('the farmer only holds fresh fruit, tracks the boots, and never lifts an empty pail as a reward', async () => {
  for (const [area, set] of [[1, 'pail'], [3, 'berryPick'], [5, 'reach'], [7, 'reach']] as const) {
    for (const full of [false, true]) {
      const { host, screen, draw } = await start();
      const farm = host.game.farm;
      openPlots(farm, 8);
      const { x, y } = farm.fields[area].plants[0];
      Object.assign(farm.player, { x, y });
      screen.view.relocate(farm);
      if (full) farm.bags[0] = farm.capacity;
      const idle = draw().images.get('farm16')!;
      const planted = idle.y + idle.h * 88 / 192;
      const poses = new Set<string>();
      for (let i = 0; i < 44; i++) {
        screen.tick(1 / 30);
        const images = draw().images;
        const key = [...images.keys()].find(k => k.startsWith(set));
        if (!key) continue;
        equal(atlas[key].page, 'picking');
        const { y: cy, h, angle } = images.get(key)!;
        const foot = cy + h * 66 / 160 * Math.cos(angle);
        if (key !== 'reach2') ok(Math.abs(foot - planted) < 1.75, key + ' boot drift ' + (foot - planted));
        poses.add(key);
      }
      for (let phase = 0; phase < 4; phase++)
        equal(poses.has(set + phase), phase < 2 || !full, set + phase + ' full=' + full);
      ok(full ? !farm.bags[area] : farm.bags[area] > 0);
    }
  }
});

test('a carried berry can leave either paw early without duplicating the reward or moving its launch point', () => {
  for (const side of [-1, 1]) {
    const farm = new Game().farm;
    openPlots(farm, 4);
    const { x, y } = farm.fields[3].plants[0];
    Object.assign(farm.player, { x, y });
    farm.facing = side < 0 ? 'left' : 'right';
    farm.heading = side < 0 ? Math.PI : 0;
    for (let n = 0; !farm.pack && n < 60; ++n) farm.control(1/30);
    const held = updateHandful(farm);
    ok(held);
    equal(held.side, side);
    equal(pickingPose(farm, held)?.id, 'berryPick2');
    const points: number[][] = [];
    const p: Brush = {
      image() {}, text() {}, box() {},
      art(_sheet, i, x, y) { equal(i, 75); points.push([x, y]); },
    };
    const bag = { x: 60, y: 70 };
    ok(farm.rewards.length > 1);
    farm.advanceRewards(.18);
    harvestEffects(p, farm, 115 - x, 205 - y, bag, 500, 750, held);
    equal(points.length, farm.rewards.length - 1, 'each extra strawberry has its own trajectory');
    points.length = 0;
    carryFruit(p, held, -x, -y, bag);
    equal(points.length, 0);
    farm.moving = true;
    equal(held, updateHandful(farm, held));
    equal(pickingPose(farm, held), undefined);
    farm.player.x += 125;
    carryFruit(p, held, -x, -y, bag);
    deepEqual(points, [[16 * side, -32]]);
    farm.advanceRewards(.4);
    equal(farm.rewards.length, 0);
    carryFruit(p, held, -x, -y, bag);
    deepEqual(points.at(-1)!.map(Math.round), [60, 70]);
    farm.moving = false;
    equal(updateHandful(farm, held), undefined);
    farm.rewards.splice(0, farm.rewards.length, { ...held.crop, age: 0, pickupOnly: true });
    equal(updateHandful(farm), undefined);
  }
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
    openPlots(f);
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
  openPlots(f);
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

test('each planting surface replaces only its own fallow plot without a duplicate stall', async () => {
  const {host, screen, draw} = await start();
  const farm = host.game.farm;
  const props = ['cornRack', 'dairyTrough', 'caneSpout', 'berryStand', 'riceRack', 'nutBasket', 'wheatCart', 'cocoaTable'];
  const surfaces = harvestKinds.map(kind => kind+'Bed');
  for (let i = -1; i < farm.fields.length; i++) {
    if (i >= 0) farm.fields[i].open = farm.fields[i].line.mill = true;
    for (const [j, {plot}] of farm.fields.entries()) {
      Object.assign(farm.player, { x: plot.x, y: plot.y });
      screen.view.relocate(farm);
      const {images} = draw();
      ok(!images.has(props[j]), props[j]);
      equal(images.has(harvestKinds[j]+'Locked'), j > i);
      equal(images.has(surfaces[j]), j <= i, surfaces[j]);
    }
  }
});

test('each gate leaves the rail open on the path to its mill, with no local hiring pad', () => {
  const game = new Game();
  openPlots(game.farm, game.farm.fields.length);
  for (const [area, field] of game.farm.fields.entries()) {
    const { intake, edge } = layout.fields[area];
    ok(!field.stations.some(s => s.action === 'worker'));
    let rails = 0;
    const check = (id: string, x: number, y: number, width: number) => {
      if (!id.startsWith(field.plot.kind+'Rail')) return;
      rails++;
      if (area < 4) {
        ok(Math.abs(y - edge.y) <= 70, field.plot.name);
        ok(Math.abs(x - intake.x) - width / 2 >= 50, field.plot.name);
      } else ok(y > edge.y + field.plot.height, field.plot.name);
    };
    const p: Brush = {art() {}, image: check, text() {}, box() {}};
    plotGround(p, field, 0, 0, check, 0);
    equal(rails, area < 4 ? 2 : 1);
  }
});

test('rice harvest ripples keep their position when the detailed scene loads', async () => {
  const { host, screen, draw } = await start();
  const farm = host.game.farm, area = harvestKinds.indexOf('rice');
  openPlots(farm, area + 1);
  const { x, y } = farm.fields[area].plants[0];
  Object.assign(farm.player, { x, y });
  screen.view.relocate(farm);
  farm.rewards.push({ area, x, y, age: .1, angle: 0 });
  screen.sceneReady = false;
  const before = draw().images;
  ok(before.has('pondRipple') && !before.has('pondRipplePreview'));
  screen.sceneReady = true;
  const after = draw().images;
  ok(after.has('pondRipple') && !after.has('pondRipplePreview'));
  deepEqual(after.get('pondRipple'), before.get('pondRipple'));
});

test('locked plots have individual landmarks aligned to their planting grids and a single active gate', () => {
  const farm = new Game().farm;
  for (const [i, kind] of harvestKinds.entries()) {
    const field = farm.fields[i], seen: string[] = [];
    const p: Brush = {
      art() {}, text() {}, box() {},
      image(id, x, y, w, h) {
        ok(atlas[id] ?? resourcesArt[id], id);
        seen.push(id);
        if (id === kind + 'Locked') {
          const anchor = plotFrames[kind];
          equal(x - w / 2 + anchor.x, field.plot.x, id);
          equal(y - h / 2 + anchor.y, field.plot.y, id);
        }
      },
    };
    for (const built of [false, true]) {
      field.line.mill = built;
      seen.length = 0;
      plotGround(p, field, 0, 0, () => {}, 0);
      equal(seen.filter(id => id === kind+'Locked').length, 1);
      ok(!seen.includes('fallowLock') && !seen.includes(kind+'Bed'));
      equal(seen.includes('farm37'), built);
      equal(farm.fields.filter(f => f.canUnlock()).length, Number(built));
    }
    field.open = true;
  }
});

test('reclamation starts at each gate and covers every row in both texture resolutions', () => {
  for (const field of new Farm().fields) {
    const {kind,x,y} = field.plot, id = kind+'Locked';
    for (const preview of kind === 'corn' ? [false] : [true,false]) {
      const key = preview ? id+'Preview' : id;
      const [, , w, h] = atlas[key].rect;
      let nextRow = 0;
      const opacity: number[] = [];
      const ox = 375-x, oy = 490-y;
      const p = farmBrush({
        box() {}, text() {}, art() {},
        image(name, _x, _y, _w, _h, alpha=1, _angle, _flip, _slice, crop) {
          if (!name.endsWith('Locked') && !name.endsWith('LockedPreview')) return;
          equal(name,key);
          ok(crop && crop[0] === 0 && crop[1] === nextRow && crop[2] === w && crop[3] > 0);
          nextRow += crop[3];
          opacity.push(alpha);
        },
      }, {scale:1,ox,oy,height:H,bleed:0,previews:preview ? new Set([id]) : undefined});
      revealPlot(p,field,ox,oy,.2);
      equal(opacity.length,8);
      equal(nextRow,h);
      if (field.gate.y < y) ok(opacity[0] < opacity[7],kind);
      else ok(opacity[0] > opacity[7],kind);
      revealPlot(p,field,ox,oy,.99);
      equal(opacity.length,8);
    }
  }
});

test('reclamation fades after purchase and does not replay on load', async () => {
  const {host, screen, draw} = await start();
  const f = host.game.farm, field = f.fields[1];
  openPlots(f);
  field.line.mill = true;
  const point = field.stations.find(s => s.action === 'unlock')!;
  Object.assign(f.player, field.gate);
  screen.view.relocate(f);
  host.game.cash += construction.unlock[1];
  ok(f.purchase(point));
  screen.tick(.05);
  screen.tick(.12);
  const during = draw().images;
  ok(during.has('milkLocked') && during.has('rgCow') && during.has('farm44'));
  ok(during.has('milkBed') && during.has('milkRailL'));
  const saved = host.game.save();
  screen.tick(1);
  ok(!draw().images.has('milkLocked'));
  host.game = new Game(saved);
  ok(!host.game.loadFailed);
  await screen.enter();
  equal(draw().images.get('farm16')!.w, 84 * defaultFarmScale);
  screen.tick(.12);
  const loaded = draw().images;
  ok(loaded.has('rgCow') && !loaded.has('milkLocked') && !loaded.has('farm44'));
});

test('dairy is buildable immediately after opening corn, but remains fallow until its own gate is paid', async () => {
  const { host, screen, draw, stand } = await start();
  const f = host.game.farm, [corn, dairy, cane] = f.fields;
  stand('mill', 1);
  await screen.enter();
  ok(!f.station && !dairy.canBuild());
  openPlots(f);
  ok(dairy.canBuild() && !cane.canBuild());
  equal(corn.workers.length, 0);
  equal(corn.line.priceLevel, 0);
  equal(corn.line.millLevel, 0);
  const waiting = draw();
  ok(waiting.labels.includes('加工机') && waiting.images.has('stationActive'));
  ok(!waiting.labels.some(label => /满级后开放|开放/.test(label)));
  ok(!waiting.images.has('rgCow'));
  screen.tick(1.5);
  ok(dairy.line.mill && dairy.canUnlock() && !dairy.open && !cane.canBuild());
  equal(f.cash, startingCash - construction.mill);
  const point = dairy.stations.find(s => s.action === 'unlock')!;
  stand('unlock', 1);
  await screen.enter();
  host.game.cash = construction.unlock[1] - 1;
  const locked = draw();
  ok(locked.labels.includes('开放') && locked.labels.includes(String(f.price(point))));
  ok(!locked.images.has('rgCow'));
  ok(!f.purchase(point));
  ok(!dairy.open && !cane.canBuild());
  host.game.cash++;
  ok(f.purchase(point));
  equal(f.cash, 0);
  ok(cane.canBuild());
  const opened = draw();
  ok(opened.images.has('rgCow'));
});

test('mill and shared office rings activate and show progress without legacy controls', async () => {
  const { host, screen, draw, stand } = await start(H + 466);
  host.game.farm.applyPreset(3);
  for (const action of ['mill','office'] as const) {
    stand(action);
    await screen.enter();
    screen.tick(.2);
    const { images, labels, progressRing } = draw();
    ok(images.has('stationActive') && progressRing);
    ok(!labels.some(s => /农舍|扩建|收割工|搬运工/.test(s)));
  }
});

test('the compass clears both thumbs and turns around the pin for the selected load', async () => {
  for (const height of [H, H + 466]) {
    const { screen, host, draw } = await start(height);
    const farm = host.game.farm;
    for (const field of farm.fields) field.line.mill = field.open = true;
    Object.assign(farm.player, { x: 2160, y: 1200 });
    farm.bags[0] = 12;
    screen.view.relocate(farm);
    const target = layout.fields[0].intake;
    const a = Math.atan2(target.y - farm.player.y, target.x - farm.player.x);
    const initial = draw();
    ok(initial.labels.includes('卸原料') && initial.hud.has('farmCrop0'));
    const dial = initial.images.get('compassDial')!;
    ok(dial && dial.x > W / 2);
    const y = dial.y * H / height;
    for (const x of [dial.x, 160]) {
      screen.down(x, y);
      for (const d of [-85, 85]) {
        screen.move(x+d, y);
        const { images } = draw();
        const rose = images.get('compassDial')!, pin = images.get('compassNeedle')!;
        equal(pin.angle, a);
        equal(rose.x < W/2, x > W/2);
        const knob = images.get('farm35')!, plaque = images.get('signCream')!;
        for (const part of [plaque, rose]) {
          ok(Math.abs(part.x - knob.x) > (knob.w + part.w) / 2);
          ok(part.x > part.w / 2 && part.x < W - part.w / 2);
        }
        ok(Math.abs(pin.x - pin.w * .19 * Math.cos(a) - rose.x) < .001);
        ok(Math.abs(pin.y - pin.w * .19 * Math.sin(a) - rose.y) < .001);
      }
      screen.up(x, y);
    }
    farm.goods[1] = 1;
    const dock = draw();
    ok(dock.labels.includes('发货区') && dock.hud.has('rgBasket'));
    deepEqual(dock.images.get('compassDial'), dial);
    Object.assign(farm.player, layout.dispatch);
    screen.view.relocate(farm);
    ok(!draw().images.has('compassNeedle'));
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
      field.open = field.line.mill = true;
      Object.assign(f.player, field.gate);
      await screen.enter();
      const { images, labels } = draw();
      equal(images.get('farm16')!.w, 84 * defaultFarmScale);
      ok(mapTiles.some(tile => images.has(tile.id)));
      deepEqual(images.get('farm34'), controls.get('farm34'));
      ok(!labels.includes(field.plot.name));
    }
    host.game.cash += construction.worker[0];
    stand('office');
    ok(f.purchase(workerStations[0]));
    Object.assign(f.player, layout.dispatch);
    screen.tick(.05);
    stand('office');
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
    ok(f.player.x > officeStation.x);
    equal(f.fields[0].workers.length, 1);
    equal(f.fields[0].workers[0].bag, 0);
  }
});

function sideWidth({ images }: { images: ReadonlyMap<string, { w: number }> }) {
  return [...images].find(([id]) => /^farm2[0-3]$/.test(id))![1].w;
}

test('the closer spawn view keeps the institute and the staff office clear of fixed controls', async () => {
  for (const h of [H, H + 120, H + 466]) {
    const { draw, row } = await start(h);
    const { images, positions } = draw();
    const bag = images.get('packLeather')!, institute = images.get('researchInstitute')!;
    ok(institute.x - institute.w / 2 > 0);
    ok(institute.y - institute.h / 2 > bag.y + bag.h / 2);
    const [officeX, officeY] = positions.get('员工管理间')!, stick = images.get('farm34')!;
    ok(officeY + 24 * defaultFarmScale < tabTop(h - H, row));
    ok(officeX + 92 * defaultFarmScale < stick.x - stick.w / 2);
    ok(positions.has('研究院') && positions.has(String(construction.mill)));
  }
});

test('walking eases the camera out over .30s and stopping eases it back over .36s without scaling the HUD', async () => {
  for (const height of [H, H + 466]) {
    const { host, screen, draw } = await start(height);
    const initial = draw(), width = 84 * defaultFarmScale;
    equal(initial.actor!.w, width);
    equal(initial.actor!.x, W / 2);
    for (const plot of plots) ok(!initial.labels.includes(plot.name));
    const check = (dt: number, t: number) => {
      screen.tick(dt);
      const current = draw(), ratio = 1 - .06 * t * t * (3 - 2 * t);
      ok(Math.abs(sideWidth(current) / width - ratio) < 1e-6);
      ok(Math.abs(current.images.get('rgLandNW')!.w / initial.images.get('rgLandNW')!.w - ratio) < 1e-6);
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

test('walking leaves more room ahead of the player in all four directions and eases through reversals', async () => {
  for (const height of [H, H + 466]) {
    const { host, screen, draw } = await start(height);
    const farm = host.game.farm;
    const actor = () => [...draw().images].find(([id]) => /^farm(1[6-9]|2[0-7])$/.test(id))![1];
    for (const [key, axis, direction] of [['a','x',-1], ['d','x',1], ['w','y',-1], ['s','y',1]] as const) {
      Object.assign(farm.player, { x: layout.fields[1].mill.x - 159, y: layout.dispatch.y });
      screen.view.relocate(farm);
      screen.key(key, true);
      for (let i = 0; i < 24; ++i) screen.tick(1 / 60);
      const running = actor();
      screen.key(key, false);
      screen.tick(.5);
      const idle = actor();
      const lead = (idle[axis] - running[axis]) * direction;
      ok(lead > 25 && lead < 65, key + ' ' + lead);
    }
    screen.key('d', true);
    for (let i = 0; i < 24; ++i) screen.tick(1 / 60);
    const east = actor();
    screen.key('d', false);
    screen.key('a', true);
    screen.tick(1 / 60);
    const turning = actor();
    ok(east.x < W / 2 && turning.x < W / 2 && Math.abs(east.x - turning.x) < 25);
    for (let i = 0; i < 22; ++i) screen.tick(1 / 60);
    ok(actor().x > W / 2 + 25);
    screen.key('a', false);
  }
});

test('the player remains visible when pushing against the boundary', async () => {
  const { host, screen, draw } = await start();
  const farm = host.game.farm;
  screen.key('d', true);
  screen.tick(.2);
  ok(farm.moving);
  ok(sideWidth(draw()) < 84 * defaultFarmScale);
  farm.player.x = layout.width - 40;
  screen.tick(.4);
  ok(!farm.moving);
  const stopped = draw();
  equal(sideWidth(stopped), 84 * defaultFarmScale);
  const actor = stopped.images.get('farm20')!;
  ok(actor.x > W / 2 && actor.x + actor.w / 2 < W);
});

test('every gate frames the compact plot and its output shelf while the joystick and backpack remain fixed', async () => {
  for (const height of [H, H + 466]) {
    const { host, screen, draw } = await start(height);
    const farm = host.game.farm;
    farm.applyPreset(3);
    const initial = draw().images;
    for (const [area, field] of farm.fields.entries()) {
      field.line.output = area + 1;
      Object.assign(farm.player, field.gate);
      screen.view.relocate(farm);
      const { images, actor, labels } = draw();
      ok(actor);
      equal(actor.w, 84 * defaultFarmScale);
      // At the east gates the camera reaches the farm's right margin first.
      const rightEdge = layout.width + 158;
      const expectedX = Math.max(W / 2, W - (rightEdge - field.gate.x) * defaultFarmScale);
      ok(Math.abs(actor.x - expectedX) < .001);
      ok(actor.y - actor.h / 2 > 100 && actor.y + actor.h / 2 < images.get('farm34')!.y);
      for (const id of ['farm34', 'packLeather']) deepEqual(images.get(id), initial.get(id));
      const { plot, gate } = field, joystick = images.get('farm34')!;
      const x = actor.x + (plot.left - gate.x) * defaultFarmScale;
      const y = actor.y + (38.5 + plot.top - gate.y) * defaultFarmScale;
      ok(x >= 0 && x + plot.width * defaultFarmScale <= W, plot.name);
      ok(y > 120 && y + plot.height * defaultFarmScale < joystick.y - joystick.h / 2, plot.name);
      ok(labels.includes(field.line.output + '/60'), plot.name);
      if (field.plot.kind === 'rice') {
        const bed = images.get('riceBed')!;
        ok(bed && !images.has('riceBoardwalk'));
        ok(Math.abs(bed.x - actor.x - (field.plot.x - field.gate.x) * defaultFarmScale) < .001);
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
    const brush: Brush = { image(id) { if (id === 'cornRaw') images++; }, art() {}, box() {}, path() {}, text() {} };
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
    ok(seen.has('cropMill' + i), String(i));
    ok(seen.has('produceStand'));
    ok(!seen.has(harvestKinds[i]+'Site'));
    ok(!seen.has('boxPress') && !seen.has('conveyor'));
  }
});

function compareGround(scene: Awaited<ReturnType<typeof start>>) {
  const { screen, draw, row, extra } = scene;
  screen.sceneReady = false;
  const before = draw().images, preview = before.get('rgLandPreview')!;
  const bottom = tabTop(extra, row), bleed = row?.bleed ?? 0;
  const x = preview.x - preview.w / 2, y = preview.y - preview.h / 2;
  ok(x <= .001 && x + preview.w >= W - .001);
  ok(y <= .001 - bleed && y + preview.h >= bottom - .001);
  screen.sceneReady = true;
  const after = draw().images;
  ok(!after.has('rgLandPreview'));
  deepEqual(after.get('farm16'), before.get('farm16'));
  const sx = preview.w / mapPixels.width, sy = preview.h / mapPixels.height;
  for (const {id, left, top} of mapTiles) {
    ok(!before.has(id));
    const tile = after.get(id), [, , w, h] = atlas[id].rect;
    const u = x + left * sx, v = y + top * sy;
    if (!tile) {
      ok(u + w * sx <= 0 || u >= W || v + h * sy <= -bleed || v >= bottom, id + ' missing');
      continue;
    }
    ok(Math.abs(tile.w - w * sx) < .001 && Math.abs(tile.h - h * sy) < .001, id);
    ok(Math.abs(tile.x - tile.w / 2 - u) < .001 && Math.abs(tile.y - tile.h / 2 - v) < .001, id);
  }
  return {before, after};
}

test('the pasture, shipping plaza and centre keep their framing during a complete map swap', async () => {
  const scene = await start(), farm = scene.host.game.farm;
  const pasture = layout.fields[1].plot;
  for (const point of [pasture, layout.dispatch, {x:1245.25,y:1005.75}]) {
    Object.assign(farm.player, {x: point.x, y: point.y});
    scene.screen.view.relocate(farm);
    const {before, after} = compareGround(scene);
    if (point === pasture) {
      ok(before.has('milkLockedPreview') && !before.has('milkLocked'));
      ok(after.has('milkLocked') && !after.has('milkLockedPreview'));
      deepEqual(after.get('milkLocked'), before.get('milkLockedPreview'));
    } else if (point !== layout.dispatch) {
      for (const tile of mapTiles) ok(after.has(tile.id),tile.id);
    }
  }
});

test('both farm backgrounds cover the safe area at every corner, even while zooming out', async () => {
  for (const h of [H, H + 466]) {
    const scene = await start(h, {left: 548, right: 730, top: 68, bottom: 132});
    const {host, screen} = scene, farm = host.game.farm;
    for (const x of [0, layout.width]) for (const y of [0, layout.height]) {
      Object.assign(farm.player, {x,y});
      screen.view.relocate(farm);
      const key = x ? 'a' : 'd';
      screen.key(key, true);
      for (let step = 0; step <= 4; ++step) {
        if (step) screen.tick(.08);
        compareGround(scene);
      }
      screen.key(key, false);
    }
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

test('a partial pickup on open land works independently of the mill and loads the basket only at impact', () => {
  const farm = new Game().farm, field = farm.fields[0];
  const plant = field.plants[0], motion = new FarmMotion();
  Object.assign(farm.player, { x: plant.x, y: plant.y });
  plant.ground = 5;
  plant.readyAt = field.plot.grow;
  field.open = true;
  ok(!field.line.mill);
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

test('finished parcels arc from the shelf to the bag and onward to the dock before stock changes', () => {
  for (const area of [0,4]) {
    const farm = new Game().farm, motion = new FarmMotion();
    openPlots(farm, area + 1);
    const {line} = farm.fields[area];
    line.output = 6;
    Object.assign(farm.player, layout.fields[area].pickup);
    motion.follow(farm, 0);
    const stack: [number, number][] = [];
    machines({art() {}, box() {}, text() {}, image(id,x,y) {
      if (id === 'linenBag') stack.push([x, y]);
    }}, farm.fields[area], area, 0, 0, 0);
    const [sx, sy] = stack.at(-1)!;
    function frame(dt: number) {
      farm.control(dt);
      farm.elapse(dt);
      motion.follow(farm, dt);
      const packets: number[][] = [];
      const p: Brush = {art() {}, box() {}, text() {}, image(id,x,y,w) {
        if (id === 'linenBag') packets.push([x, y, w]);
      }};
      const bag = {x:farm.player.x - 30, y:farm.player.y - 45};
      motion.handoffs(p, farm, 0, 0, bag);
      ok(packets.every(([x,y,w]) => Number.isFinite(x+y+w) && w>0));
      return packets;
    }
    const launchAt = .4 - cargoFlightSeconds + 1e-8;
    equal(frame(.04).length, 0);
    const takeoff = frame(launchAt - .04);
    equal(takeoff.length, 1);
    ok(Math.hypot(takeoff[0][0] - sx, takeoff[0][1] - sy) < .001);
    const pickup = frame(.24 - launchAt);
    ok(pickup.length >= 2 && pickup[0][1] < farm.player.y - 65);
    equal(line.output,6);
    equal(motion.carried(farm),0);
    frame(.16);
    equal(line.output,5);
    equal(motion.carried(farm),1);
    frame(.1);
    equal(line.output,4);
    equal(motion.carried(farm),2);
    equal(frame(.34).length,0);
    equal(motion.carried(farm),6);
    Object.assign(farm.player, layout.dispatch);
    const discharge = frame(.25);
    ok(discharge.length >= 2 && discharge[0][0] < discharge[1][0]);
    equal(farm.waiting,0);
    equal(farm.pack,6);
    frame(.15);
    equal(farm.pending[area],1);
    equal(farm.pack,5);
    frame(.1);
    equal(farm.pending[area],2);
    equal(farm.pack,4);
    equal(frame(.34).length,0);
    equal(farm.pending[area],6);
    equal(farm.pack,0);
  }
});

test('the mill retains finished goods on its shelf without an automatic transfer or replay on load', () => {
  const farm = new Game().farm, field = farm.fields[0], {line} = field;
  const fx = new FarmMotion();
  openPlots(farm);
  line.feed(line.raw);
  line.output = 1;
  fx.follow(farm, 0);
  farm.elapse(line.millSeconds);
  fx.follow(farm, line.millSeconds);
  equal(line.output, 2);
  equal(farm.waiting, 0);
  equal(fx.lines[0].milled, 0);
  const images: string[] = [];
  const brush: Brush = { art() {}, box() {}, text() {}, image(id) { images.push(id); } };
  machines(brush, field, 0, 0, 0, farm.clock, fx.lines[0], fx.lines[0].build);
  equal(images.filter(id => id === 'linenBag').length, 2);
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
  equal(draw(.26).filter(id => id === 'cropMill0').length, 3);
  const landing = draw(.26);
  ok(landing.includes('soilDust') && landing.includes('farm37'));
  const still = draw(.5);
  equal(still.filter(id => id === 'cropMill0').length, 1);
  ok(!still.includes('soilDust') && !still.includes('farm44') && !still.includes('farm37'));
});

test('the loaded truck keeps wheels below the arches and parcels inside the moving rail', () => {
  const load = [1,4,7].map(area => ({area,at:0,byHand:false}));
  for (const phase of [0,.27,.42,.60,.81]) {
    const parts: {id:string,x:number,y:number,w:number,h:number}[] = [];
    const p: Brush = { art() {}, text() {}, box() {},
      image(id,x,y,w,h) { parts.push({id,x,y,w,h}); } };
    truck(p,288,620,load,phase,.43,1);
    const ids = parts.map(s => s.id), body = parts[ids.indexOf('truckBody')];
    const wheels = parts.filter(s => s.id === 'truckWheel');
    equal(wheels.length,2);
    ok(ids.lastIndexOf('truckWheel') < ids.indexOf('truckBody'));
    ok(wheels[0].x < body.x && wheels[1].x > body.x);
    const driver = parts.find(s => s.id.startsWith('driver'))!;
    ok(driver.x < body.x && driver.x > body.x-body.w/4);
    const parcels = parts.filter(s => s.id === 'linenBag');
    if (phase > .65) {
      equal(parcels.length,0);
      ok(!ids.includes('truckRail'));
      continue;
    }
    const rail = parts[ids.indexOf('truckRail')];
    equal(parcels.length,3);
    ok(ids.indexOf('truckRail') > ids.lastIndexOf('linenBag'));
    for (const bag of parcels) ok(Math.abs(bag.x-rail.x) + bag.w/2 < rail.w/2 && bag.y < rail.y);
    ok(Math.abs((rail.x-body.x)/body.w - 91/576) < .0001);
    ok(Math.abs((rail.y-body.y)/body.h - 42/228) < .0001);
  }
});

test('loading visualizes real stock, unit payments and a single departure without replay', () => {
  const game = new Game(), farm = game.farm, field = farm.fields[0], {line} = field;
  const motion = new FarmMotion(), before = game.cash;
  openPlots(farm);
  farm.goods[0] = 2;
  Object.assign(farm.player, layout.dispatch);
  motion.follow(farm, 0);
  farm.control(.6);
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
  const halfLoad = loadingValues[farm.loadLevel] / 2;
  const waiting = draw(halfLoad);
  equal(farm.loadProgress, .5);
  ok(waiting('linenBag') && waiting('linenBag')!.x < layout.dispatch.x);
  equal(game.cash, before);
  const first = draw(halfLoad);
  equal(game.cash, before + line.unitPrice);
  equal(first('truckBody')!.x, layout.truck.x);
  equal(farm.waiting, 1);
  ok(first('linenBag') && first('linenBag')!.x < layout.truck.x);
  ok(first('driver1'));
  Object.assign(farm.player, layout.fields[0].pickup);
  const stopped = draw(2);
  equal(stopped('truckBody')!.x, layout.truck.x);
  ok(stopped('linenBag')!.x > layout.truck.x);
  equal(farm.waiting, 1);
  farm.loader = true;
  const active = draw(halfLoad);
  equal(farm.loadProgress, .5);
  ok(active('farmWorker6') && active('linenBag'));
  const departure = draw(halfLoad);
  equal(game.cash, before + 2 * line.unitPrice);
  equal(farm.waiting, 0);
  equal(departure('truckBody')!.x, layout.truck.x);
  const cheer = draw(.13);
  ok(cheer('driver2'));
  const driving = draw(.52);
  ok(driving('truckWheel')!.angle < 0 && driving('truckDust') && driving('driver3'));
  equal(game.cash, before + 2 * line.unitPrice);
  motion.follow(farm, 0);
  const idle = draw(.1);
  ok(!idle('linenBag') && !idle('truckDust'));
  equal(idle('truckWheel')!.angle, 0);
});

test('payment and dwell masks scale with the farmer and start at different points on a station', async () => {
  for (const height of [H, H + 482]) {
    const { host, screen, stand } = await start(height);
    const drawing = recorder(atlas);
    const masks: [number, number][][] = [];
    const reveal = drawing.stage.reveal.bind(drawing.stage);
    drawing.stage.reveal = (points, width, draw) => {
      masks.push(points);
      reveal(points, width, draw);
    };
    function capture(id: string) {
      masks.length = 0;
      drawing.clear();
      screen.render(drawing.stage, drawing.p);
      const ring = drawing.sprites.find(s => s.sprite === id);
      ok(ring);
      const wedge = masks.find(points => Math.hypot(points[0][0] - ring.x, points[0][1] - ring.y) < .01);
      ok(wedge);
      const [x, y] = wedge[1];
      if (id === 'fundMeter') ok(x > ring.x && Math.abs(y - ring.y) < .01);
      else ok(y < ring.y && Math.abs(x - ring.x) < .01);
      ok(Math.abs(Math.hypot(x - ring.x, (y - ring.y) / ringDepth) - 1.2 * ring.width / 2.16) < .01);
    }
    host.game.cash = 100;
    stand('mill');
    screen.tick(.92);
    capture('fundMeter');
    screen.tick(.81);
    stand('unlock');
    screen.tick(.97);
    capture('workMeter');
    screen.tick(.81);
    ok(host.game.farm.fields[0].open);
    screen.tick(.21);
    drawing.clear();
    screen.render(drawing.stage, drawing.p);
    ok(!drawing.images.includes('workMeter') && !drawing.images.includes('fundMeter'));
  }
});

test('sparrows finish each flight and wait beyond the path before returning to forage', () => {
    const birds = new FarmBirds(), view = recorder(atlas);
    const {x, y} = layout.fields[0].gate;
    const here = { x: x - 90, y }, away = { x: x + 220, y };
    function frame(spot: typeof here, dt: number) {
        birds.follow(spot, dt);
        view.clear();
        birds.draw(view.stage, 0, 0, 1);
        const seen = view.sprites.filter(s => s.sprite.startsWith('sparrow'));
        equal(seen.length, 2);
        ok(seen.every(s => resourcesArt[s.sprite]));
        return seen[0];
    }
    const ground = frame(away, 0);
    ok(Math.abs(ground.y - y) < 45);
    equal(frame(here, .02).sprite, 'sparrow3');
    equal(frame(away, .06).sprite, 'sparrow4');
    equal(frame(here, .06).sprite, 'sparrow5');
    const high = frame(away, .64);
    ok(high.x < ground.x && high.y < 320);
    const top = frame(away, .5);
    ok(top.y > high.y && top.x < high.x);
    for (const dx of [30, 60, 90]) equal(frame({ x: x + dx, y }, .8).x, top.x);
    equal(frame(away, .01).sprite, 'sparrow3');
    ok(Math.abs(frame(away, 1).y - y) < 45);
    equal(frame(here, 0).x, top.x);
    equal(frame(away, 0).x, ground.x);
});
