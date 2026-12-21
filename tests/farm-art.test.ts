import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import sharp from 'sharp';
import { harvestKinds } from '../assets/scripts/farm/Farm';
import type { FarmStation } from '../assets/scripts/farm/Farm';
import { cropSizes, farmArt, pivots, terrain } from '../assets/scripts/farm/FarmData';
import { crops, harvestEffects } from '../assets/scripts/farm/FarmHarvest';
import { frameHeight } from '../assets/scripts/farm/FarmSprites';
import type { Brush } from '../assets/scripts/farm/FarmSprites';
import { extraFarmPages, fieldArt, fieldFrame, stationArt } from '../assets/scripts/farm/FarmFieldArt';
import { FarmScreen } from '../assets/scripts/farm/FarmScreen';
import { farmArt as atlas } from '../assets/scripts/farm/FarmView';
import { tabTop } from '../assets/scripts/ui/Navigation';
import type { Drawing } from '../assets/scripts/Decor';
import { Game } from '../assets/scripts/Game';
import { W, H, Viewport } from '../assets/scripts/Viewport';

test('crop geometry and legacy save coordinates need no old texture frames', () => {
  for (const id of [...Object.keys(cropSizes), 'rgBrush', 'rgSoil', 'rgTurf']) ok(!(id in farmArt), id);
  equal(Object.keys(cropSizes).filter(k => k.startsWith('row')).length, 8);
  for (const { crop, brush } of terrain.fields) {
    for (const id of [crop.ripe, crop.cut]) {
      const [w, h] = cropSizes[id];
      ok(w > 0 && h > 0 && pivots[id], id);
    }
    for (const point of brush) deepEqual(Object.keys(point), ['x', 'y']);
  }
});

test('the farm atlas keeps one copy of each station, tool and effect', async () => {
  for (const id of ['farm33', 'farm36', 'farm38', 'farm48', 'farm50', 'farm55', 'rgSign'])
    ok(!(id in farmArt), id);
  equal(atlas.farm36.page, 'stations');
  const sheet = await sharp('assets/farm/stations.png').metadata();
  deepEqual([sheet.width, sheet.height], [512, 384]);
  for (let i = 0; i < 4; i++) equal(atlas['farmWorker' + i].page, 'workers');
  for (const id of ['farm48', 'farm50', 'farm55']) equal(atlas[id].page, 'ingredients');
  deepEqual(Object.keys(atlas).filter(id => atlas[id].page === 'farm-hud').sort(),
    ['farmToast', 'farmVignette', 'farmWood']);
});

async function start(height = H) {
  const host = { game: new Game(), sound() {}, persist() {}, selectPage() {} };
  const v = new Viewport();
  v.fitDouyin(W, height);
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
    const images = new Map<string, { x: number; y: number; w: number; h: number }>();
    const labels: string[] = [];
    const p: Brush = {
      text(label) { labels.push(label); }, box() {}, path() {},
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
        images.set(id, { x, y, w, h });
      },
    };
    screen.render(p as Drawing);
    return { images, labels };
  };
  return { host, screen, draw, stand, tap, row: v.menuRow };
}

test('station icons match the construction stages and clear the occupied pad', async () => {
  const { host, screen, draw, stand } = await start(), field = host.game.farm.fields[0];
  for (const [level, material] of ['harvest61', 'harvest66', 'harvest71'].entries()) {
    field.level = level;
    if (level === 2) {
      host.game.farm.coins = 100;
      stand(0);
      ok(host.game.farm.hire(0, 0));
    }
    Object.assign(host.game.farm.player, terrain.spawn);
    await screen.enter();
    const idle = draw().images;
    ok(idle.has(material) && idle.has(stationArt.basket));
    ok(!idle.has('stationLabel'));
    ok(!idle.has('stationTeam'));
    equal(idle.has(stationArt.active), false);
    stand('build');
    const entered = draw().images;
    ok(entered.has(stationArt.active) && !entered.has(material));
    equal(fieldArt[material].page, 'stations');
  }
  stand('unload');
  ok(!draw().images.has(stationArt.basket));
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

test('locked fields use only the base bundle and show their crops as soon as they open', async () => {
  const { host, screen, draw } = await start(H + 466);
  screen.magnify(.5);
  const farm = host.game.farm;
  for (const field of farm.fields) {
    Object.assign(farm.player, field.gate);
    await screen.enter();
    const { images, labels } = draw();
    ok(!labels.some(s => /后开放|时开放/.test(s)));
    for (const id of images.keys()) ok(!extraFarmPages.has(atlas[id].page), field.plot.name + ' ' + id);
    if (field.open) continue;
    field.open = true;
    const open = draw();
    ok(!open.images.has('farmToast') && !open.images.has('farm38'));
    const extra = [...open.images.keys()].some(id => extraFarmPages.has(atlas[id].page));
    equal(screen.view.needsExtraArt(farm), extra, field.plot.name);
    field.open = false;
  }
});

test('all crop strips, individual plants and cut stems match across the entire field', () => {
  for (const { area, plot, crop, ground } of terrain.fields) {
    const { frame, world: [gx, gy, gw, gh] } = ground[2];
    if (frame === 'rgTurf') { equal(fieldArt[frame].page, 'pasture'); continue; }
    const kind = harvestKinds[area];
    const bed = fieldFrame(frame, gx + gw / 2, gy + gh / 2, gw, gh)!;
    equal(bed.id, kind + 'Soil');
    ok(bed.y - bed.h / 2 < plot.top && bed.y + bed.h / 2 > plot.top + (plot.rows - 1) * plot.dy);
    for (const ripe of [true, false]) {
      const strip = 'row' + area + (ripe ? 'ripe' : 'cut');
      const [w, h] = cropSizes[strip];
      const plant = ripe ? crop.ripe : crop.cut, size = ripe ? crop.width : crop.cutWidth;
      for (let row = 0; row < plot.rows; row++) for (let col = 0; col < plot.cols; col++) {
        const x = plot.left + plot.dx * col + row % 2 * plot.oddRowShiftX;
        const y = plot.top + plot.dy * row, slot = col % 4;
        const batch = fieldFrame(strip, x + (1.5 - slot) * plot.dx, y - h / 2, w, h)!;
        const [u, v, width, height] = fieldArt[batch.id].rect;
        for (const angle of ripe ? [0, .14, -1.56] : [0]) {
          const ph = frameHeight(plant, size), arm = (pivots[plant][1] - .5) * ph;
          const single = fieldFrame(plant, x + arm * Math.sin(angle), y - arm * Math.cos(angle), size, ph, angle)!;
          equal(fieldArt[single.id].page, kind === 'berry' ? 'strawberry' : 'stalks');
          deepEqual(fieldArt[single.id].rect, [u + slot * width / 4, v, width / 4, height]);
          equal(single.w * 4, batch.w);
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
    const { plot, crop } = terrain.fields[harvestKinds.indexOf(kind)];
    for (let row = 0; row < plot.rows; row++) for (let col = 0; col < plot.cols; col++) {
      const x = plot.left + plot.dx * col + row % 2 * plot.oddRowShiftX, y = plot.top + plot.dy * row;
      const h = frameHeight(crop.ripe, crop.width);
      const ripe = fieldFrame(crop.ripe, x, y - h / 2, crop.width, h)!;
      const bareH = frameHeight(crop.cut, crop.cutWidth);
      const bare = fieldFrame(crop.cut, x, y - bareH / 2, crop.cutWidth, bareH)!;
      equal(fieldArt[ripe.id].page, 'orchard');
      equal(fieldArt[bare.id].rect[0] - fieldArt[ripe.id].rect[0], 168);
    }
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
  const first = points[0];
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
    ok(!f.fields[1].open);
    f.bags[0] = 7;
    screen.down(375, y * H / h);
    equal(Math.round(draw().images.get('farm34')!.y), y);
    screen.up(375, y * H / h);
    check();
    deepEqual(f.player, startAt);
    equal(f.pack, 7);
    screen.key('up', true);
    for (let i = 0; i < 60 && f.gate !== 0; i++) screen.tick(1 / 60);
    screen.key('up', false);
    equal(f.gate, 0);
    check();
    screen.tick(1);
    equal(f.pack, 0);
  }
});

test('field and station labels stay hidden on and off the pads', async () => {
  const { host, screen, draw, stand } = await start(H + 466);
  const farm = host.game.farm;
  farm.coins = 1000;
  farm.fields[0].level = 1;
  for (const action of ['unload', 'build', 0, 1] as const) {
    stand(action);
    await screen.enter();
    const { images, labels } = draw();
    ok(images.has(stationArt.active));
    ok(!images.has('stationLabel'));
    ok(!labels.some(s => /玉米田|待修|未开放|\d级|修复|升级|收割工|搬运工|金币/.test(s)), labels.join(', '));
  }
});

test('old zoom button positions accept drags while gesture zoom and movement still work', async () => {
  for (const h of [H, H + 466]) {
    const { host, screen, draw, stand, row } = await start(h);
    const f = host.game.farm, controls = draw().images;
    const x = W - 57, middle = tabTop(h - H, row) * .42;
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
      for (const [factor, scale] of [[.1, .65], [10, 1.9]]) {
        screen.magnify(factor);
        const { images } = draw();
        equal(images.get('farm16')!.w, 71 * scale);
        const { x, y, w, h: height } = images.get('rgLand')!;
        ok(x <= w / 2 + .01 && x + w / 2 >= W - .01 && y <= height / 2 + .01 && y + height / 2 >= h - .01);
        deepEqual(images.get('farm34'), controls.get('farm34'));
        ok(!draw().labels.some(s => s.includes(field.plot.name)));
      }
    }
    f.coins = 100;
    f.fields[0].level = 1;
    stand(0);
    ok(f.hire(0, 0));
    Object.assign(f.player, { x: 2622, y: 1983 });
    await screen.enter();
    screen.tick(1.6);
    const { images, labels } = draw();
    ok(!images.has('stationTeam'));
    ok(!labels.some(s => /岗位状态|岗位 \d|在岗|休息|召回/.test(s)));
    screen.magnify(.1);
    equal(draw().images.get('farm16')!.w, 71 * .65);
    screen.key('d', true);
    screen.tick(.1);
    screen.key('d', false);
    ok(f.player.x > 2622);
    equal(f.fields[0].workers.length, 1);
    equal(f.fields[0].workers[0].job, 0);
  }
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
  host.game = new Game();
  await screen.enter();
  const { images } = draw();
  equal(images.get('farm16')!.w, 71);
  ok(!images.has('farm44'));
  ok(!host.game.farm.fields[6].open);
  deepEqual(host.game.farm.player, terrain.spawn);
});
