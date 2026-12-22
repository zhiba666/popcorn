import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import sharp from 'sharp';
import { layout, plantPosition } from '../assets/scripts/farm/FarmMap';
import { playerCapacity, harvestKinds } from '../assets/scripts/farm/Farm';
import type { FarmStation } from '../assets/scripts/farm/Farm';
import { cropSizes, farmArt, pivots, terrain } from '../assets/scripts/farm/FarmData';
import { crops, harvestEffects } from '../assets/scripts/farm/FarmHarvest';
import { frameHeight } from '../assets/scripts/farm/FarmSprites';
import type { Brush } from '../assets/scripts/farm/FarmSprites';
import { extraFarmPages, fieldArt, fieldFrame, stationArt } from '../assets/scripts/farm/FarmFieldArt';
import { FarmScreen } from '../assets/scripts/farm/FarmScreen';
import { farmArt as atlas, overviewScale } from '../assets/scripts/farm/FarmView';
import { tabTop, goldRight } from '../assets/scripts/ui/Navigation';
import type { Drawing } from '../assets/scripts/Decor';
import { Game } from '../assets/scripts/Game';
import { W, H, Viewport, type SafeBounds } from '../assets/scripts/Viewport';

test('crop geometry and pivots need no old texture frames', () => {
  for (const id of [...Object.keys(cropSizes), 'rgBrush', 'rgSoil', 'rgTurf']) ok(!(id in farmArt), id);
  equal(Object.keys(cropSizes).filter(k => k.startsWith('row')).length, 8);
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
  equal(atlas.farm36.page, 'stations');
  const sheet = await sharp('assets/farm/stations.png').metadata();
  deepEqual([sheet.width, sheet.height], [512, 384]);
  deepEqual(Object.keys(atlas).filter(id => atlas[id].page === 'workers').sort(),
    ['farmWorker0', 'farmWorker1']);
  for (const id of ['farm48', 'farm50', 'farm55']) equal(atlas[id].page, 'ingredients');
  deepEqual(Object.keys(atlas).filter(id => atlas[id].page === 'farm-hud').sort(),
    ['farmToast', 'farmVignette', 'farmWood']);
});

test('the compact map uses only the grass tile and machine apron from the old terrain', () => {
  const frames = (page: string) => Object.keys(atlas).filter(id => atlas[id].page === page);
  deepEqual(frames('ring-houses'), []);
  deepEqual(frames('ring-land'), ['rgLand']);
  deepEqual(frames('ring-ground'), ['rgApron']);
  deepEqual(atlas.rgLand.rect, [0, 0, 530, 530]);
  deepEqual(atlas.rgApron.rect, [0, 0, 671, 419]);
  for (const id of ['farm28', 'farm29', 'rgBrokenRail', 'rgDirt', 'rgBridge', 'rgRailFront'])
    ok(!(id in atlas), id);
});

async function start(height = H, menu?: SafeBounds | null) {
  const host = { game: new Game(), sound() {}, persist() {}, selectPage() {} };
  const v = new Viewport();
  if (menu === null) v.fit(W, height);
  else v.fitDouyin(W, height,undefined,menu);
  const screen = new FarmScreen(v, host, async () => {});
  await screen.enter();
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
    const labels: string[] = [];
    let progressRing = false;
    const colors = new Map<string,string>();
    const p: Brush = {
      text(label,x,y,size,color) { labels.push(label); colors.set(label,color); },
      box() {},
      path(_points, color) { if (color === '#144737') progressRing = true; },
      art(sheet, i) {
        ok(sheet === 'icons' && [0, 12, 13].includes(i) || sheet === 'harvest' && i === 79,
          'Missing farm art ' + sheet + i);
      },
      image(id, x, y, w, h, alpha, angle, flip, slice, crop) {
        ok(atlas[id], id);
        ok(Number.isFinite(x + y + w + h) && w > 0 && h > 0, id);
        const [, , a, b] = atlas[id].rect;
        if (slice) ok(slice[0] * 2 <= a && slice[1] * 2 <= b && slice[2] > 0, id);
        if (crop) ok(crop[0] + crop[2] <= a && crop[1] + crop[3] <= b, id);
        // The personal upgrade pad also includes a cropped portrait.
        if (id !== 'farm16' || !crop) images.set(id, { x, y, w, h, angle: angle ?? 0 });
      },
    };
    screen.render(p as Drawing);
    return { images, labels, colors, progressRing };
  };
  return { host, screen, draw, stand, tap, row: v.menuRow };
}

test('a newly hired worker uses both frames at the field gate', async () => {
  const { host, screen, stand, draw } = await start();
  const farm = host.game.farm, field = farm.fields[0];
  farm.coins = 100;
  field.line.mill = true;
  stand('worker');
  ok(farm.purchase(farm.station!));
  Object.assign(farm.player, field.gate);
  await screen.enter();
  for (const frame of [0, 1]) {
    farm.visualClock = frame * .1;
    const { images } = draw();
    const id = 'farmWorker' + frame;
    deepEqual(atlas[id].rect, [frame * 128, 0, 128, 128]);
    const worker = images.get(id)!, player = images.get('farm16')!;
    equal(worker.x, player.x);
    ok(Math.abs(worker.y - player.y) < 10);
    equal(worker.w, 82); // The hire pad uses a smaller portrait.
  }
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
    const hud = full.images.get('farmWood')!, tray = full.images.get('farmToast')!;
    ok(tray.y - tray.h / 2 >= hud.y + hud.h / 2 - 2);
    ok(tray.x - tray.w / 2 > 0 && tray.x + tray.w / 2 < W);
    ok(tray.y - tray.h / 2 > 119 || tray.x - tray.w / 2 > goldRight(host.game, row) - 8);
    for (const area of farm.bags.keys()) {
      const icon = full.images.get('harvest' + (72 + area))!;
      ok(Math.abs(icon.x - tray.x) + icon.w / 2 <= tray.w / 2);
      ok(Math.abs(icon.y - tray.y) + icon.h / 2 <= tray.h / 2);
    }
    farm.bags[1] = 0;
    const after = draw();
    ok(!after.images.has('harvest73'));
    ok(after.labels.includes((playerCapacity - 1) + '/' + playerCapacity));
  }
});

test('the balance only flashes after packing an entire box', async () => {
  const { host, screen, draw } = await start(H, { left: 340, right: 730, top: 20, bottom: 70 });
  const game = host.game;
  game.cash = 1234567;
  const line = game.farm.fields[0].line;
  line.mill = line.packer = true;
  line.packing = 10;
  screen.tick(3.95);
  ok(!draw().labels.includes('+10'));
  screen.tick(.05);
  const { labels } = draw();
  ok(labels.includes('123.4万') && labels.includes('+10'));
  equal(game.cash, 1234577);
  screen.tick(1.3);
  ok(!draw().labels.includes('+10'));
});

test('buying machines opens the next construction ring without adding cargo pads', async () => {
  const { host, screen, draw, stand } = await start();
  const farm = host.game.farm;
  Object.assign(farm.player, farm.fields[0].gate);
  await screen.enter();
  const first = draw();
  ok(first.labels.includes('加工机') && first.labels.includes('60'));
  ok(!first.labels.includes('卸原料'));
  for (const action of ['mill','packer'] as const) {
    stand(action);
    await screen.enter();
    ok(draw().images.has(stationArt.active));
    ok(farm.purchase(farm.station!));
    Object.assign(farm.player, layout.fields[0].intake);
    await screen.enter();
    const next = draw();
    ok(!next.images.has(stationArt.basket));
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
    farm.bags[0] = line.output = 4;
    screen.magnify(scale);
    const contact = async (point: { x: number; y: number }) => {
      Object.assign(farm.player, point);
      await screen.enter();
      screen.tick(.2);
      const { images, progressRing } = draw();
      equal(images.get('farm16')!.w, 71 * scale);
      equal(farm.station, undefined);
      ok(!images.has(stationArt.active) && !images.has(stationArt.basket));
      ok(!progressRing);
      screen.tick(1);
      ok(!screen.upgradeOpen);
    };
    await contact(intake);
    equal(line.input, 4);
    equal(farm.pack, 0);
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

test('all seven fields show complete grids at unlock with no house or expansion stages', async () => {
  const { host, screen, draw } = await start();
  for(const [i,f] of host.game.farm.fields.entries()){
    f.open=true;
    const {rows,cols} = terrain.fields[i].plot;
    equal(f.plants.length, rows*cols);
    Object.assign(host.game.farm.player, f.gate);
    await screen.enter();
    const {images, labels} = draw();
    ok(labels.includes('加工机'));
    ok(images.has('rgApron'));
    ok(!labels.some(label => /农舍|扩建/.test(label)));
  }
});

test('all seven ingredient icons are present in the base farm texture', async () => {
  const icons = new Set<string>();
  for (const [i, kind] of harvestKinds.entries()) {
    const icon = fieldArt['harvest' + (72 + i)];
    equal(icon.page, 'ingredients', kind);
    const [left, top, width, height] = icon.rect;
    const alpha = await sharp('assets/farm/ingredients.png').extract({ left, top, width, height })
      .ensureAlpha().extractChannel('alpha').raw().toBuffer();
    ok(alpha.some(value => value > 127), kind + ' icon is empty');
    icons.add(JSON.stringify(icon));
  }
  equal(icons.size, harvestKinds.length);
  for (const id of ['rgSprout', 'farm48', 'farm50', 'farm55', 'caneChip']) equal(fieldArt[id].page, 'ingredients');
  equal(fieldFrame('rgCane', 50, 2500, 9, 24, .2, false, [66, 101, 16, 43])?.id, 'caneChip');
});

test('opening a field draws its complete crop bed and loads only the required extra pages', async () => {
  const { host, screen, draw } = await start(H + 466);
  const farm = host.game.farm;
  for (const field of farm.fields) {
    field.open = true;
    const { x, y, kind } = field.plot;
    Object.assign(farm.player, { x, y });
    await screen.enter();
    const { images, labels } = draw();
    ok(!labels.some(s => /后开放|时开放/.test(s)));
    ok(!images.has('farmToast') && !images.has('farm38'));
    const turf = ['milk', 'nut', 'cocoa'].includes(kind);
    const bed = images.get(turf ? 'rgTurf' : kind + 'Soil');
    ok(bed, field.plot.name);
    const turned = !turf && field.plot.vertical;
    equal(bed.angle, turned ? Math.PI / 2 : 0);
    ok((turned ? bed.h : bed.w) >= field.plot.width);
    ok((turned ? bed.w : bed.h) >= field.plot.height);
    const needsExtra = ['milk', 'nut', 'berry', 'cocoa'].includes(kind);
    equal(screen.view.needsExtraArt(farm), needsExtra, field.plot.name);
    if (needsExtra) ok([...images.keys()].some(id => extraFarmPages.has(atlas[id].page)));
  }
});

test('all crop strips, individual plants and cut stems match across the entire field', () => {
  equal(fieldArt.rgTurf.page, 'pasture');
  for (const { area, plot, crop } of terrain.fields) {
    const kind = harvestKinds[area];
    if (['milk', 'nut', 'cocoa'].includes(kind)) continue;
    const { vertical } = layout.fields[area].plot;
    for (const ripe of [true, false]) {
      const strip = 'row' + area + (ripe ? 'ripe' : 'cut');
      const [w, h] = cropSizes[strip];
      const plant = ripe ? crop.ripe : crop.cut, size = ripe ? crop.width : crop.cutWidth;
      for (let row = 0; row < plot.rows; row++) for (let col = 0; col < plot.cols; col++) {
        const { x, y } = plantPosition(area, row * plot.cols + col);
        // Vertical beds use individual sprites. Horizontal rows run right to left.
        const slot = vertical ? col % 4 : 3 - col % 4;
        const batchX = vertical ? x : x + (1.5 - slot) * plot.dx;
        const batch = fieldFrame(strip, batchX, y - h / 2, w, h)!;
        const [u, v, width, height] = fieldArt[batch.id].rect;
        for (const angle of ripe ? [0, .14, -1.56] : [0]) {
          const ph = frameHeight(plant, size), arm = (pivots[plant][1] - .5) * ph;
          const single = fieldFrame(plant, x + arm * Math.sin(angle), y - arm * Math.cos(angle), size, ph, angle)!;
          equal(fieldArt[single.id].page, kind === 'berry' ? 'strawberry' : 'stalks');
          deepEqual(fieldArt[single.id].rect, [u + slot * width / 4, v, width / 4, height]);
          if (vertical) ok(single.w > 0 && single.w <= plot.dx);
          else equal(single.w * 4, batch.w);
        }
      }
    }
  }
});

test('the cow head rotates on its shoulder and orchard crowns use the same trees after harvest', () => {
  for (const flip of [false, true]) {
    const side = flip ? -1 : 1;
    const body = fieldFrame('rgCow', -38 * side, 0, 84, 123, 0, flip, [0, 0, 84, 123])!;
    equal(body.id, 'cowBody');
    equal(body.x, 0);
    const head = fieldFrame('rgCow', 40 * side, 33, 80, 66, 0, flip, [80, 0, 80, 66])!;
    equal(head.id, 'cowHead');
    equal(head.x, 32 * side);
    equal(head.y, 43);
  }
  for (const kind of ['nut', 'cocoa'] as const) {
    const { area, plot, crop } = terrain.fields[harvestKinds.indexOf(kind)];
    for (let row = 0; row < plot.rows; row++) for (let col = 0; col < plot.cols; col++) {
      const { x, y } = plantPosition(area, row * plot.cols + col);
      const h = frameHeight(crop.ripe, crop.width);
      const ripe = fieldFrame(crop.ripe, x, y - h / 2, crop.width, h)!;
      const bareH = frameHeight(crop.cut, crop.cutWidth);
      const bare = fieldFrame(crop.cut, x, y - bareH / 2, crop.cutWidth, bareH)!;
      equal(fieldArt[ripe.id].page, 'orchard');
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
      const { images, labels } = draw();
      for (const id of ['farmSlot', 'farmLit', 'farm38', 'farmToast']) ok(!images.has(id), id);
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
    screen.key('right', true);
    for (let i = 0; i < 60 && !f.fields[0].line.input; i++) screen.tick(1 / 60);
    screen.key('right', false);
    ok(f.player.x > f.fields[0].gate.x && f.fields[0].line.input > 0);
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
  equal(host.game.cash, 0);
  equal(f.fields[0].line.input + f.fields[0].line.output * 5, 7);
});

test('the next field shows its price and reveals crops only after purchase', async () => {
  const { host, screen, draw } = await start();
  const f = host.game.farm, field=f.fields[1];
  const point = field.stations.find(s=>s.action==='unlock')!;
  Object.assign(f.player,{x:point.x,y:point.y});
  await screen.enter();
  const locked = draw();
  ok(locked.labels.includes(field.plot.name) && locked.labels.includes(String(f.price(point))));
  ok(!locked.images.has('rgCow'));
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
    ok(images.has(stationArt.active) && progressRing);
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
      equal(draw().images.get('farm16')!.w, 71);
    }
    for (const field of f.fields) {
      field.open = true;
      Object.assign(f.player, field.gate);
      await screen.enter();
      for (const [factor, scale] of [[.01, overviewScale], [20, 1.9]]) {
        screen.magnify(factor);
        const { images } = draw();
        equal(images.get('farm16')!.w, 71 * scale);
        ok(images.has('rgLand'));
        deepEqual(images.get('farm34'), controls.get('farm34'));
        equal(draw().labels.includes(field.plot.name),scale === overviewScale);
      }
    }
    f.coins = 100;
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
    equal(draw().images.get('farm16')!.w, 71 * overviewScale);
    screen.key('d', true);
    screen.tick(.1);
    screen.key('d', false);
    ok(f.player.x > layout.playerStation.x);
    equal(f.fields[0].workers.length, 1);
    equal(f.fields[0].workers[0].bag, 0);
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
    const scale=marker.w/71;
    const left=marker.x-f.player.x*scale;
    const top=marker.y-(f.player.y-32)*scale;
    ok(left>0 && left+layout.width*scale<W);
    ok(Math.abs(left+layout.width*scale/2-W/2)<.001);
    const stick=first.images.get('farm34')!;
    ok(top>150 && top+layout.height*scale<stick.y-stick.h/2);
    deepEqual(stick, normal.get('farm34'));
    for (const label of ['农 庄', '合 成', '工 坊']) ok(first.labels.includes(label));
    ok(!first.labels.includes('调试'));
    for(const field of f.fields) ok(first.labels.includes(field.plot.name));
    const apron=first.images.get('rgApron')!;
    ok(apron && !first.images.has('rgBridge'));
    host.game.farm.applyPreset(3);
    for(const field of f.fields) {
      Object.assign(f.player,field.gate);
      await screen.enter();
      screen.magnify(.01);
      const {images,labels}=draw();
      deepEqual(images.get('rgApron'),apron);
      const player=images.get('farm16')!;
      ok(Math.abs(player.x-left-f.player.x*scale)<.001);
      ok(Math.abs(player.y-top-(f.player.y-32)*scale)<.001);
      for (const a of f.fields) ok(labels.includes(a.plot.name));
    }
    screen.magnify(1/scale);
    const close=draw().images.get('farm16')!;
    ok(Math.abs(close.w-71)<.001 && Math.abs(close.x-W/2)<.001);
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
  f.fields[6].open = true;
  screen.magnify(1.25);
  equal(draw().images.get('farm20')!.w, 71 * 1.25);
  host.game = new Game();
  await screen.enter();
  const { images } = draw();
  equal(images.get('farm16')!.w, 71);
  ok(!images.has('farm44'));
  ok(!host.game.farm.fields[6].open);
  deepEqual(host.game.farm.player, layout.spawn);
});

test('the truck and all seven packers render without a dispatch sign or route guides', async () => {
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
      image(id) { if (id === 'rgApron') ++aprons; },
      path(_points, color) { ok(color !== '#fff6c7db'); },
      text(label) { ok(label !== '统一发车'); },
    };
    screen.render(brush as Drawing);
    if (factor === .01) equal(aprons, 7);
  }
});
