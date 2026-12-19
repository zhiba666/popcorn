import { test } from 'node:test';
import { deepEqual, equal, ok, throws } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { building, fullFactory, layout, maxLevel, preset, project, unproject } from '../assets/scripts/Layout';
import type { Change, Room } from '../assets/scripts/Layout';
import { Preview } from '../assets/scripts/Preview';
import { ground, machinery } from '../assets/scripts/FactoryView';
import type { Images, Scenery } from '../assets/scripts/FactoryView';

const atlas = JSON.parse(readFileSync('assets/resources/atlas.json', 'utf8'));
const near = (a: number, b: number) => ok(Math.abs(a - b) < 1e-6, a + ' != ' + b);

function render(room: Room, change?: Change, time = 2.6) {
  const sprites: string[] = [];
  let masks = 0;
  const art: Images & Scenery = {
    layer(name, u = 0, v = 0, scale = 1) {
      ok(atlas[name]?.world, name);
      ok(Number.isFinite(u + v + scale) && scale > 0);
      sprites.push(name);
    },
    reveal(points, width, draw) {
      ok(points.length >= 2 && points.flat().every(Number.isFinite));
      ok(width >= 0);
      ++masks;
      draw(art);
    },
    height(name, w) {
      ok(atlas[name], name);
      const [, , width, height] = atlas[name].rect;
      return w * height / width;
    },
    image(name, x, y, w, h = w, angle = 0, flip = false, alpha = 1) {
      ok(atlas[name], name);
      ok(Number.isFinite(x + y + w + h + angle) && alpha >= 0 && alpha <= 1, name);
      sprites.push(name);
    }
  };
  ground(art, room, change);
  machinery(art, room, time, change?.id ?? 0, false, change);
  return { sprites, masks };
}

test('only contiguous lines may be built and the first line, packer and store stay open', () => {
  for (const levels of [[1], [1, 0, 0, 0, 1, 0, 1, 1], ...([0, 6, 7].map(id => fullFactory(1).map((v, i) => i === id ? 0 : v)))])
    throws(() => layout(levels), RangeError);
  for (const bad of [1.5, NaN, 7, -1]) throws(() => layout(fullFactory(bad)), RangeError);
  const s = new Preview(1280, 720);
  deepEqual(s.room.levels, fullFactory(1));
  s.plan(0);
  s.upgrade(3);
  equal(s.room.count, 1);
  for (let id = 1; id < 6; id++) {
    equal(s.room.lines.length, id + 1);
    s.select(id, true);
    equal(s.room.count, id + 1);
    equal(s.room.levels[id], 1);
    equal(s.selected, id);
    const during = render(s.room, { id, from: 0, age: .34 });
    equal(during.masks, id % 2 ? 2 : 3);
    const after = render(s.room);
    equal(after.masks, 0);
    equal(after.sprites.filter(name => name.startsWith('track')).length, id + 1);
    ok(after.sprites.includes(building(id, 1)));
  }
});

test('all 36 machine chutes, illustrated tracks and goods share one route', () => {
  for (let level = 1; level <= maxLevel; level++) {
    const room = layout(fullFactory(level));
    for (const line of room.lines) {
      ok('path' in line);
      const [left, , sw, , port] = line.spec.frames[level - 1];
      const start = line.path.at(0);
      near(start[0] * line.s, line.s * line.center + line.w * ((port - left) / sw - .5));
      deepEqual(line.path.at(line.path.length), [0, 0]);
      const [u, v] = unproject(...project(line.s * start[0], start[1] + line.y));
      near(u, line.s * start[0]); near(v, line.y + start[1]);
      const { sprites } = render(room, { id: line.id, from: level - 1, age: .45 });
      ok(sprites.includes(building(line.id, level)));
      ok(sprites.includes('track' + line.id + '-' + level));
    }
  }
});

test('every expansion, uniform level, dock and dispatch phase resolves local artwork', () => {
  for (let count = 1; count <= 6; count++)for (let level = 1; level <= maxLevel; level++) {
    const levels = fullFactory(level);
    levels.fill(0, count, 6);
    for (const time of [.13, 1.84, 4.96, 16.5]) render(layout(levels), undefined, time);
  }
  for (const levels of preset) render(layout(levels));
});

test('all cards cap upgrades at 6 and undo restores the previous camera and selection', () => {
  const s = new Preview(1366, 768, true);
  for (let id = 0; id < 8; id++) {
    s.select(id, true);
    const camera = { ...s.camera };
    for (let i = 1; i <= maxLevel; i++)s.upgrade();
    equal(s.room.levels[id], 6);
    s.undo();
    equal(s.room.levels[id], 5);
    for (let i = 0; i < 4; i++)s.undo();
    equal(s.selected, id);
    deepEqual(s.camera, camera);
    deepEqual(s.room.levels, fullFactory(1));
    equal(s.canUndo, false);
  }
});

test('pause freezes the production clock but leaves camera, construction and undo available', () => {
  const s = new Preview(1280, 720);
  s.tick(.04);
  s.paused = true;
  s.plan(0);
  s.tick(.5);
  s.select(1);
  s.tick(.06);
  ok(s.change && s.moving);
  s.tick(3);
  equal(s.time, .04);
  equal(s.moving, false);
  equal(s.change, undefined);
  equal(s.notice, '');
  s.undo();
  s.tick(.5);
  equal(s.room.count, 1);
  equal(s.selected, 0);
});

test('portrait, landscape and desktop keep controls clear and map picks invert the camera', () => {
  for (const [w, h] of [[320, 568], [390, 844], [480, 320], [568, 320], [844, 390], [768, 1024], [1024, 700], [1920, 1080]]) {
    const s = new Preview(w, h, true);
    const hud = s.hud;
    ok(hud.stageY >= hud.stageH / 2 && hud.cardY + hud.cardH / 2 <= h);
    ok(hud.frame.bottom - hud.frame.top >= 100, w + 'x' + h);
    if (hud.phone) ok(hud.gap + hud.railW < hud.rightX - hud.button / 2);
    for (let i = 0; i < preset.length; i++) {
      s.plan(i);
      const v = s.view;
      for (const t of s.room.targets.filter(t => t.primary)) {
        const x = v.dx + t.x * v.scale, y = v.dy + (t.y - .43 * t.h) * v.scale;
        ok(x > 0 && x < w && y > 0 && y < h);
        equal(s.pick(x, y), t.id, w + 'x' + h + ' id=' + t.id);
      }
      for (const pin of s.pins()) ok(pin.x >= pin.w / 2 && pin.x + pin.w / 2 <= w);
    }
  }
});

test('zoom keeps its focal point, clean view keeps screen positions and resize cancels old motions', () => {
  const s = new Preview(1200, 800, false, true);
  deepEqual(s.room.levels, preset[2]);
  const { x, y } = s.hud.frame;
  const v = s.view;
  const worldX = (x + 20 - v.dx) / v.scale, worldY = (y - 36 - v.dy) / v.scale;
  s.zoom(1.6, x + 20, y - 36, x + 46, y - 18);
  near(s.view.dx + worldX * s.view.scale, x + 46);
  near(s.view.dy + worldY * s.view.scale, y - 18);
  const before = s.view;
  s.toggleView();
  near(s.view.dx, before.dx); near(s.view.dy, before.dy);
  equal(s.pins().length, 0);
  equal(s.pick(x, y), undefined);
  s.toggleView();
  s.select(5, true);
  s.resize(375, 720);
  equal(s.moving, false);
  deepEqual(s.camera, s.fit);
});

test('atlas rectangles stay within the local Cocos texture pages', async () => {
  const sharp = require('sharp');
  const sizes = new Map();
  for (const [key, entry] of Object.entries(atlas) as any) {
    const { page, rect: [x, y, w, h] } = entry;
    if (!sizes.has(page)) {
      const file = 'assets/resources/' + page + (['meadow', 'horizon'].includes(page) ? '.jpg' : '.webp');
      const meta = JSON.parse(readFileSync(file + '.meta', 'utf8'));
      equal(meta.subMetas['6c48a'].importer, 'texture');
      sizes.set(page, await sharp(file).metadata());
    }
    const { width, height } = sizes.get(page);
    ok(width <= 2048 && height <= 2048 && x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= height, key);
  }
});

test('panning at minimum zoom leaves no gap at the landscape edges', () => {
  const [x, y, w, h] = atlas.horizon.world;
  for (const [width, height] of [[320, 568], [390, 844], [480, 320], [844, 390], [1920, 1080]]) {
    const s = new Preview(width, height, true);
    for (const side of [-1, 1]) {
      s.zoom(.001, 0, 0, side * width * 20, side * height * 20);
      const { scale, dx, dy } = s.view;
      ok(dx + (x - w / 2) * scale <= .01);
      ok(dx + (x + w / 2) * scale >= width - .01);
      ok(dy + (y - h / 2) * scale <= .01);
      ok(dy + (y + h / 2) * scale >= height - .01);
    }
  }
});
