import type { Drawing } from '../Decor';
import { limit as clamp, same, screen, workshopLayout } from './FactoryMap';
import type { Scenery, View } from './FactoryMap';
import { goodsArt, productInk } from '../Paint';
import { maxLevel, merge, PACK, packArt, project, storeArt } from './WorkshopLayout';
import type { Change, Point, Room } from './WorkshopLayout';

class Layer {
  constructor(readonly paint: Drawing, readonly view: View) {}

  height(key: string, w: number) {
    const [, , a, b] = this.paint.entry('works/' + key).rect;
    return w * b / a;
  }

  image(key: string, x: number, y: number, w: number, h = this.height(key, w), angle = 0, flip = false, opacity = 1) {
    if (w <= 0 || h <= 0 || opacity <= 0) return;
    const [px, py] = screen(this.view, x, y);
    const width = w * this.view.scale, height = h * this.view.scale;
    if (px + width < 0 || px - width > 750 || py + height < 94 || py - height > this.view.bottom) return;
    this.paint.image('works/' + key, px, py, width, height, opacity, angle, flip);
  }

  layer(key: string, u = 0, v = 0, scale = 1) {
    const [a, b, w, h] = this.paint.entry('works/' + key).world!, [x, y] = project(u, v);
    this.image(key, x + a * scale, y + b, w * scale, h);
  }

  reveal(points: Point[], width: number, children: (target: Layer) => void) {
    this.paint.reveal(points.map(pt => screen(this.view, ...pt)), width * this.view.scale,
      brush => children(new Layer(brush, this.view)));
  }

  goods(id: number, rank: number, x: number, y: number, w: number) {
    goodsArt(this.paint, id, rank, ...screen(this.view, x, y), w * this.view.scale);
  }
}

function disc(p: Drawing, x: number, y: number, r: number, fill: string) {
    p.box(x - r, y - r, 2 * r, 2 * r, r, fill);
}

// Centre of the glass and radius within each trimmed illustration.
const chambers = [
    [108, .503, .601, .186], [119, .512, .623, .169], [124, .500, .600, .166],
    [120, .503, .606, .171], [121, .511, .636, .171], [148, .502, .578, .144],
    [139, .500, .618, .144],
];

function chamber(p: Drawing, id: number, rank: number, batch: number, phase: number,
    x: number, y: number, w: number) {
    const key = 'works/pot' + rank;
    const [, , a, b] = p.entry(key).rect;
    const [, cx, cy, radius] = chambers[rank - 1], h = w * b / a;
    p.image(key, x, y, w, h);
    const u = x + (cx - .5) * w, v = y + (cy - .5) * h, r = w * radius;
    disc(p, u, v, r, productInk[id]);
    const pulse = Math.sin(phase * Math.PI);
    goodsArt(p, id, batch, u, v + r * (.08 - pulse * .1), r * (1.82 + pulse * .18));
    p.image('works/steam', u, v - r * .56, r * 1.85, r * .88, .46);
    disc(p, u - r * .41, v - r * .5, r * .16, '#fffef5d4');
    disc(p, u + r * .51, v + r * .31, r * .1, '#fff4de9e');
}

export function previewChamber(p: Drawing, id: number, rank: number, x: number, y: number, size: number) {
    chamber(p, id, rank, rank, 0, x, y, size);
}

// Building anchors also locate their moving parts in the projected scene.
const mill: Point = [-832, -221], dispatch: Point = [1360, -633], power: Point = [-1070, -1710];

function surroundings(p: Layer, room: Room) {
  const { count, store } = room;
  p.layer('horizon');
  p.layer('meadow');
  if (count >= 4) p.layer('reservoir', 791, -1854);
  if (count >= 5) p.layer('powerHouse', ...power);
  p.layer(count >= 6 ? 'freight' : 'orchard', 1276, -1150);
  if (count >= 3) {
    p.layer('glasshouse', -1048, -1335);
    p.layer('dispatch', ...dispatch);
  }
  if (count >= 2) p.layer('granary', -981, -867);
  p.layer('mill', ...mill);
  if (store < 3) p.layer('orchard', 859, 230);
  if (count < 3) p.layer('stall', -815, 286);
  else p.layer('entrance', -878, 280);
  for (let i = room.lines.length; i < 6; i++) p.layer('field' + i, 0, room.rows[Math.floor(i / 2)]);
}

function ground(p: Layer, room: Room, change?: Change) {
  const construction = change?.from === 0 && change.age < .97 ? change : undefined;
  const { developed, clock } = room, early = room.count < 3;
  const side = (width: number) => Math.max(590, width + 40);
  surroundings(p, room);
  for (let i = room.lines.length - 1; i >= 0; i--) {
    const line = room.lines[i], { id, s, y, lv } = line;
    if (!lv) {
      p.layer('clearing', s * line.center, y);
      p.layer('site' + id, 0, y);
      continue;
    }
    const width = side(line.width), behind = room.lines[id + 2];
    const face = behind?.lv ? 'back' : room.count === 6 && developed >= 3 ? 'window' : !early || lv >= 3 ? 'rail' : 'wood';
    const draw = (p: Layer) => {
      if (behind?.lv) p.layer('walk' + s, 0, y, Math.min(width, side(behind.width)) / 590);
      p.layer((early && lv < 3 ? 'early' : 'bay') + id + '-' + lv, 0, y);
      p.layer(face + s, 0, y, width / 590);
      if (id >= 4 && developed >= 2) p.layer('utility' + s, s * (width + 78), y);
    };
    if (construction?.id === id && construction.age < .52) {
      const progress = 1 - (1 - Math.max(0, construction.age) / .52) ** 2;
      const far = s * (width + 200) * progress;
      if (progress > 0) p.reveal([project(0, y - 720), project(far, y - 720), project(far, y + 230), project(0, y + 230)], 0, draw);
    } else draw(p);
  }
  p.layer('packing' + (early ? 'Early' : '') + room.pack);
  p.layer('storage' + (early && room.store >= 3 ? 'Early' : '') + room.store);
  const spine = (p: Layer) => p.layer('spine' + room.count);
  if (construction && construction.id % 2 === 0 && construction.age < .45) {
    const head = room.top + 660 * (1 - Math.max(0, construction.age) / .45) - 50;
    p.reveal([project(-125, head), project(125, head), project(125, 390), project(-125, 390)], 0, spine);
  } else spine(p);
  if (clock) p.layer('clock' + clock.w, 0, clock.y);
  for (const line of room.lines) {
    if (!('path' in line)) continue;
    const { id, lv, s, y, path } = line;
    // Keep the tools in front of the rear wall and the clock tower's lower wings.
    if (lv >= 3 && (id === 0 || id === 3 || id === 4)) p.layer('bench', s * 131, y - 288);
    else if (lv >= 2) p.layer('tools' + s, s * 144, y - 292);
    const track = (p: Layer) => p.layer('track' + id + '-' + lv, 0, y);
    if (construction?.id !== id) { track(p); continue; }
    const len = path.length * clamp((construction.age - .23) / .73, 0, 1);
    if (len > 0) {
      const points = path.points.filter(pt => pt.d < len).map(pt => project(s * pt.x, y + pt.y));
      const [u, v] = path.at(len);
      points.push(project(s * u, y + v));
      p.reveal(points, 116, track);
    }
  }
  p.layer('exit');
  p.layer('packer' + room.pack);
  p.layer('store' + room.store);
}

function shadow(p: Layer, x: number, y: number, w: number) {
  p.image('shadow', x + 4, y, w * 1.32, w * .4);
}

function steam(p: Layer, x: number, y: number, time: number, scale = 1) {
  for (let i = 0; i < 3; i++) {
    const a = (time * .74 + i / 3) % 1;
    const r = (7 + 21 * a) * scale, u = x + Math.sin(a * 6 + i) * 11 * scale, v = y - a * 63 * scale;
    p.image('steam', u, v, 2 * r, 2 * r, 0, false, .62 * Math.sin(a * Math.PI));
  }
}

function flash(p: Layer, x: number, y: number, w: number, age: number) {
  for (let i = 0; i < 20; i++) {
    const a = (age - i % 4 * .055) / 1.1;
    if (a <= 0 || a >= 1) continue;
    const u = x + Math.cos(i * 41) * w * .8 * a, v = y - w * (.21 + (1.5 + i % 4 * .17) * a - 1.96 * a * a);
    const size = w * (i % 3 === 0 ? .20 : .125) * (1 - .55 * a);
    p.image(i % 3 === 0 ? 'icon10' : 'glint', u, v, size, size, i * a * .8, false, 1 - a * a);
  }
}

type Decorate = (x: number, y: number, w: number, h: number) => void;
function machinery(p: Layer, room: Room, scene: Scenery, change?: Change) {
  const { factory, time, target, view } = scene;
  const { products, feeding, packing } = factory.state;
  const { count, lines, levels, pack, store, warehouse, drop } = room;
  const items: { x: number; y: number; depth: number; draw: (x: number, y: number) => void }[] = [];
  function add(u: number, v: number, draw: (x: number, y: number) => void, bias = 0) {
    const [x, y] = project(u, v);
    items.push({ x, y, draw, depth: y + bias });
  }
  function prop(name: string, x: number, y: number, w: number, flip = false) {
    add(x, y, (u, v) => {
      const h = p.height(name, w);
      shadow(p, u, v, w);
      p.image(name, u, v - h * .405, w, h, 0, flip);
    }, 1);
  }
  function equipment(id: number, name: string, u: number, v: number, w: number, flip = false, delay = 0, extra?: Decorate) {
    add(u, v, (x, y) => {
      const age = change?.id === id ? change.age - delay : Infinity;
      if (age < 0) return;
      shadow(p, x, y, w);
      const t = Math.min(1, age / .55);
      const k = 1 + .085 * Math.sin(t * Math.PI);
      const size = w * k, h = p.height(name, size);
      const bounce = packing && id === 6 ? Math.sin(time * (2.7 + levels[id] * .44) + id) * 1.8 * k : 0;
      p.image(name, x, y - .414 * h + bounce, size, h, 0, flip);
      extra?.(x, y, size, h);
      if (age < 1.3) flash(p, x, y, w, age);
    }, 24);
  }
  const [mx, my] = project(...mill);
  p.image('wings', mx, my - 128, 226, 226, time * .36);
  if (count >= 3) {
    const phase = time * .54;
    prop('courier', dispatch[0] - 125 + Math.sin(phase) * 365, dispatch[1] + 232, 156, Math.cos(phase) < 0);
  }
  if (count >= 5) {
    const [x, y] = project(...power);
    steam(p, x + 41, y - 290, time * .61, 1.48);
    steam(p, x - 22, y - 235, time * .61 + .52, 1.1);
  }
  const selected = scene.stations.find(st => same(st, target));
  if (selected) {
    const [x, y] = project(selected.u, selected.v);
    const w = selected.size * .51 + Math.sin(time * 3) * 3;
    p.image('selection', x, y, w * 2.32, Math.min(116, w * .775));
  }
  const feed = scene.stations.find(st => st.device === 'feed')!;
  add(feed.u, feed.v, (x, y) => {
    shadow(p, x, y, feed.size);
    p.paint.art('harvest', 79, ...screen(view, x, y - feed.lift), feed.size * view.scale);
    if (change?.id === 8 && change.age < 1.3) flash(p, x, y, feed.size, change.age);
  });
  for (const line of lines) {
    const { id, s, y, lv, center } = line;
    if (!('path' in line)) {
      prop('timber', s * (center + 70), y - 157, 116, s < 0);
      prop('plan', s * (center - 55), y - 114, 127, s < 0);
      prop('barrier', s * (center + 85), y - 51, 86);
      continue;
    }
    const { front, name, w, h, path, pot } = line;
    const state = products[id];
    const fresh = change?.id === id && change.from === 0;
    const age = change?.id === id ? change.age - (fresh ? .25 : 0) : Infinity;
    add(s * center, y + front, (x, v) => {
      if (age < 0) return;
      shadow(p, x, v - h * .044, w * .89);
      const t = Math.min(1, age / .55), k = 1 - .18 * (1 - t) ** 3 + .045 * Math.sin(t * Math.PI);
      p.image(name, x, v - h * k / 2, w * k, h * k, 0, false, 1 - (1 - t) ** 4);
      const phase = time * 2.2 + id;
      if (state.cooking && (id === 0 || id === 1 || id === 4)) steam(p, x, v - h * .93 * k, phase * .45, k);
      if (lv === maxLevel) for (const [dx, dy] of [[-.24, .69], [.29, .32], [0, .91]]) {
        const size = Math.max(0, Math.sin(phase + dx * 10)) ** 10 * w * .085;
        if (size > 1) p.image('glint', x + dx * w * k, v - dy * h * k, size, size, phase * .32);
      }
      if (state.cooking) {
        const z = view.scale, [sx, sy] = screen(view, x, v + 7);
        const progress = 1 - state.cooking.left / state.cooking.duration;
        p.paint.box(sx - 48*z, sy, 96*z, 10*z, 5*z, '#632e11');
        p.paint.box(sx - 46*z, sy + 2*z, 92*z * progress, 6*z, 3*z, '#99f567');
      }
      if (age < 1.35) flash(p, x, v, Math.min(w, 259), age);
    }, 14);
    if (feeding?.product === id) {
      const t = 1 - feeding.left / feeding.duration;
      const [x, v] = project(s * center * t, feed.v + (y + front - feed.v) * t);
      const [sx, sy] = screen(view, x, v - 65 - Math.sin(t * Math.PI) * 72), z = view.scale;
      p.paint.art('harvest', 72, sx - 15*z, sy, 47*z);
      p.paint.art('harvest', 73 + id, sx + 15*z, sy, 47*z);
    }
    add(s * merge, y, (x, v) => {
      const elapsed = change?.id === id ? change.age - (fresh ? .76 : 0) : Infinity;
      if (elapsed <= 0) return;
      const t = Math.min(1, elapsed / .55);
      const k = fresh ? Math.max(.001, 1 + (t - 1) ** 2 * (2.55 * (t - 1) + 1.55)) : 1 + .085 * Math.sin(t * Math.PI);
      const rank = state.rank, batch = state.merging;
      const width = chambers[rank - 1][0] * k, height = p.height('pot' + rank, width);
      shadow(p, x, v, pot);
      chamber(p.paint, id, rank, batch?.rank ?? rank, batch ? 1 - batch.left / batch.duration : 0,
        ...screen(view, x, v - height * .414), width * view.scale);
      if (elapsed < 1.3) flash(p, x, v, pot, elapsed);
    }, 24);
    const len = path.length;
    if (fresh && change.age < .97) {
      const [a, b] = path.at(Math.max(0, (change.age - .23) / .73) * len);
      if (change.age >= .23) add(s * a, y + b, (x, v) => p.image('glint', x, v, 68), 33);
    }
  }
  for (const item of scene.cargo) {
    const { x, y, size } = item;
    items.push({ x, y, depth: y, draw: () => {
      shadow(p, x, y, size * .78);
      if (item.lit) disc(p.paint, ...screen(view, x, y - size * .22), size * view.scale * .56, '#fff190');
      p.goods(item.product, item.level, x, y - size * .28, size);
    } });
  }
  if (packing) {
    const t = 1 - packing.left / packing.duration;
    add(50 + (warehouse - 104) * t, PACK, (x, y) => {
      shadow(p, x, y, 49);
      p.goods(packing.product, packing.rank, x, y - 16, 55);
    }, 26);
  }
  equipment(6, packArt(pack), 0, PACK, room.packW, false, 0, (x, y, w, h) => {
    if (packing && pack > 1 && pack < 4) p.image('gear', x - w * .31, y - h * .24, 43, 43, time * pack * 1.2);
    if (packing && pack < 4) steam(p, x + 38, y - h * .84, time + .4);
  });
  if (pack < 4) prop('tools', -248, PACK - 13, 124);
  if (pack === 1) prop('boxes', -158, PACK - 24, 105, true);
  if (pack >= 2) prop('icon15', pack >= 4 ? -305 : -152, PACK - 19, 95);
  if (pack < 3) prop('boxes', 265, PACK - 56, 100);
  if (pack >= 3) equipment(6, pack >= 5 ? 'prop3' : 'vessel', drop - 126, PACK, 128, false, .1);
  if (pack >= 4) equipment(6, pack === maxLevel ? 'packing' : 'm3', -250, PACK, pack === maxLevel ? 199 : 149, true, .14);
  if (pack >= 5) equipment(6, 'vessel', 129, PACK, 104, true, .12);
  if (packing && pack === maxLevel) {
    const x = (time * 107) % 140 - 202;
    prop('icon15', x, PACK + 5, 44);
  }
  equipment(7, storeArt(store), warehouse, PACK + 15, store >= 3 ? 217 : 147, false, 0, (x, y, w, h) => {
    if (store === 1) {
      const stocked = products.findIndex(line => line.stock > 0);
      if (stocked >= 0) p.goods(stocked, products[stocked].rank, x, y - .54 * h, w * .54);
    }
    if (store === 3) p.image('icon12', x, y - h * .621, 46);
  });
  if (store === 2) prop('icon15', warehouse + 87, PACK + 48, 101);
  if (store >= 3) prop('boxes', warehouse + 103, PACK + 73, 102, true);
  if (store >= 5) {
    equipment(7, 'warehouse', warehouse + 220, PACK + 12, 205, false, .1);
    prop('icon15', warehouse + 336, PACK + 59, 108, true);
  }
  if (count >= 3) {
    const x = 104 + Math.sin(time * .56) * 209, y = 437 + .001 * (x - 194) ** 2;
    add(x, y, (u, v) => {
      shadow(p, u, v, 76);
      p.image('worker' + ((Math.cos(time * .56) > 0 ? 4 : 0) + Math.floor(time * 8) % 4), u, v - 44, 97);
    });
  }
  function truck(x: number, phase: number) {
    add(x, 454 - .045 * (x - 394), (u, v) => {
      shadow(p, u, v, 155);
      p.image('delivery', u, v - 61 + 2 * Math.sin(time * 10), 185, 133, 0, Math.cos(phase) < 0);
    });
  }
  if (store >= 4) {
    const t = time * .52;
    truck(warehouse + (store >= 5 ? 266 : 120) + Math.sin(t) * 123, t);
    if (store === maxLevel) truck(warehouse - 62 + Math.sin(t + .65) * 96, t + .65);
  }
  items.sort((a, b) => a.depth - b.depth).forEach(o => o.draw(o.x, o.y));
}


export function drawWorkshop(p: Drawing, scene: Scenery) {
  const { changed, time, view, factory } = scene;
  const room = workshopLayout(factory), layer = new Layer(p, view);
  let change: Change | undefined;
  if (changed && time - changed.start < 2.07) {
    const { upgrade, product } = changed;
    const id = upgrade === 'pack' ? 6 : upgrade === 'capacity' ? 7 : upgrade === 'feed' ? 8 : product;
    change = { id, age: time - changed.start, from: upgrade === 'repair' ? 0 : 1 };
  }
  ground(layer, room, change);
  machinery(layer, room, scene, change);
  p.image('works/vignette', 375, (view.bottom + 94) / 2, 750, view.bottom - 94);
}
