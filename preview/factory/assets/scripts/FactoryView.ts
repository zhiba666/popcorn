import { food, maxLevel, merge, PACK, packArt, project, storeArt } from './Layout';
import type { Change, Point, Room } from './Layout';
import { clamp } from './Preview';

export interface Images {
  height(name: string, w: number): number;
  image(name: string, x: number, y: number, w: number, h?: number, angle?: number, flip?: boolean, opacity?: number): void;
}
export interface Scenery {
  layer(name: string, u?: number, v?: number, scale?: number): void;
  reveal(points: Point[], width: number, children: (target: Scenery) => void): void;
}

export function ground(p: Scenery, room: Room, change?: Change) {
  const construction = change?.from === 0 && change.age < .97 ? change : undefined;
  const developed = room.lines.filter(l => l.lv >= 3).length, early = room.count < 3;
  const side = (width: number) => Math.max(590, width + 40);
  p.layer('horizon');
  p.layer('meadow');
  if (room.store < 3) p.layer('orchard');
  for (let i = room.lines.length; i < 6; i++)p.layer('field' + (i % 2 ? 1 : -1), 0, room.rows[Math.floor(i / 2)]);
  for (let i = room.lines.length - 1; i >= 0; i--) {
    const line = room.lines[i], { id, s, y, lv } = line;
    if (!lv) { p.layer('site' + id, 0, y); continue; }
    const width = side(line.width), behind = room.lines[id + 2];
    const face = behind?.lv ? 'back' : room.count === 6 && developed >= 3 ? 'window' : !early || lv >= 3 ? 'rail' : 'wood';
    const draw = (p: Scenery) => {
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
  const spine = (p: Scenery) => p.layer('spine' + room.count);
  if (construction && construction.id % 2 === 0 && construction.age < .45) {
    const head = room.top + 660 * (1 - Math.max(0, construction.age) / .45) - 50;
    p.reveal([project(-125, head), project(125, head), project(125, 390), project(-125, 390)], 0, spine);
  } else spine(p);
  if (room.count === 6) p.layer('clock' + (developed >= 3 ? 248 : 179), 0, room.top - 302);
  for (const line of room.lines) {
    if (!('path' in line)) continue;
    const { id, lv, s, y, path } = line;
    const track = (p: Scenery) => p.layer('track' + id + '-' + lv, 0, y);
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

function shadow(p: Images, x: number, y: number, w: number) {
  p.image('shadow', x + 4, y, w * 1.32, w * .4);
}

function steam(p: Images, x: number, y: number, time: number, scale = 1) {
  for (let i = 0; i < 3; i++) {
    const a = (time * .74 + i / 3) % 1;
    const r = (7 + 21 * a) * scale, u = x + Math.sin(a * 6 + i) * 11 * scale, v = y - a * 63 * scale;
    p.image('steam', u, v, 2 * r, 2 * r, 0, false, .62 * Math.sin(a * Math.PI));
  }
}

function flash(p: Images, x: number, y: number, w: number, age: number) {
  for (let i = 0; i < 20; i++) {
    const a = (age - i % 4 * .055) / 1.1;
    if (a <= 0 || a >= 1) continue;
    const u = x + Math.cos(i * 41) * w * .8 * a, v = y - w * (.21 + (1.5 + i % 4 * .17) * a - 1.96 * a * a);
    const size = w * (i % 3 === 0 ? .20 : .125) * (1 - .55 * a);
    p.image(i % 3 === 0 ? 'icon10' : 'glint', u, v, size, size, i * a * .8, false, 1 - a * a);
  }
}

type Decorate = (x: number, y: number, w: number, h: number) => void;
export function machinery(p: Images, room: Room, time: number, selected: number, clean: boolean, change?: Change) {
  const { count, lines, levels, pack, store, packLeft, warehouse, drop } = room;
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
      const fresh = change?.id === id && change.from === 0;
      const start = fresh ? (name === 'pot1' ? .76 : .25) : delay;
      const age = change?.id === id ? change.age - (fresh ? start : 0) : Infinity;
      if (age < 0) return;
      shadow(p, x, y, w);
      const t = Math.min(1, age / .55);
      const k = fresh ? Math.max(.001, 1 + (t - 1) ** 2 * (2.55 * (t - 1) + 1.55)) : 1 + .085 * Math.sin(t * Math.PI);
      const size = w * k, h = p.height(name, size);
      const bounce = Math.sin(time * (2.7 + levels[id] * .44) + id) * 1.8 * k;
      p.image(name, x, y - .414 * h + bounce, size, h, 0, flip);
      extra?.(x, y, size, h);
      if (age < 1.3) flash(p, x, y, w, age);
    }, 24);
  }
  function loadItem(id: number, lv: number, x: number, y: number, w = 51, lift = 0) {
    add(x, y, (u, v) => {
      shadow(p, u, v, w * .78);
      p.image(food(id, lv), u, v - w * .28 - lift, w);
    });
  }
  const [mx, my] = project(-916, -457);
  p.image('wings', mx, my - 128, 226, 226, time * .36);
  if (!clean && !(change?.from === 0 && change.age < .3)) {
    const point = room.targets.find(t => t.id === selected);
    if (point) {
      const w = point.w * .51 + Math.sin(time * 3) * 3;
      p.image('selection', point.x, point.y, w * 2.32, Math.min(116, w * .775));
    }
  }
  for (const line of lines) {
    const { id, s, y, lv, center } = line;
    if (!('path' in line)) {
      prop('timber', s * (center + 70), y - 157, 116, s < 0);
      prop('plan', s * (center - 55), y - 114, 127, s < 0);
      prop('barrier', s * (center + 85), y - 51, 86);
      continue;
    }
    const { front, name, w, h, path, pot, belt } = line;
    const fresh = change?.id === id && change.from === 0;
    const age = change?.id === id ? change.age - (fresh ? .25 : 0) : Infinity;
    add(s * center, y + front, (x, v) => {
      if (age < 0) return;
      shadow(p, x, v - h * .044, w * .89);
      const t = Math.min(1, age / .55), k = 1 - .18 * (1 - t) ** 3 + .045 * Math.sin(t * Math.PI);
      p.image(name, x, v - h * k / 2, w * k, h * k, 0, false, 1 - (1 - t) ** 4);
      const phase = time * 2.2 + id;
      if (id === 0 || id === 1 || id === 4) steam(p, x, v - h * .93 * k, phase * .45, k);
      if (lv === maxLevel) for (const [dx, dy] of [[-.24, .69], [.29, .32], [0, .91]]) {
        const size = Math.max(0, Math.sin(phase + dx * 10)) ** 10 * w * .085;
        if (size > 1) p.image('glint', x + dx * w * k, v - dy * h * k, size, size, phase * .32);
      }
      if (age < 1.35) flash(p, x, v, Math.min(w, 259), age);
    }, 14);
    equipment(id, 'pot' + lv, s * merge, y, pot, false, .1, (x, v, size, height) => {
      const pulse = 1 + Math.sin(time * 4 + id) * .045;
      p.image(food(id, lv), x, v - height * .293, size * .36 * pulse);
    });
    const len = path.length, num = Math.max(1, Math.round(len / (120 - lv * 6)));
    if (fresh && change.age < .97) {
      const [a, b] = path.at(Math.max(0, (change.age - .23) / .73) * len);
      if (change.age >= .23) add(s * a, y + b, (x, v) => p.image('glint', x, v, 68), 33);
      continue;
    }
    for (let i = 0; i < num; i++) {
      const d = (time * (78 + lv * 13) + i * len / num + id * 43) % len;
      const [u, a] = path.at(d);
      if (d < 14 || d > len - 18) continue;
      const lift = 10 * Math.sin(Math.PI * Math.min(1, (d - 14) / 68));
      loadItem(id, u > merge ? 1 : lv, s * u, y + a, Math.min(52, belt), lift);
    }
  }
  const stride = 93 - 4 * pack;
  const flow = time * (91 + 9 * pack);
  // A parcel keeps its flavour as it moves down the collector and turns
  // towards the store. Its slot starts at its own branch junction.
  const running = count - Number(change?.from === 0 && change.age < 1);
  for (let i = Math.ceil((room.top - flow % stride) / stride), d = flow % stride + i * stride; d < PACK + warehouse - 52; i++, d += stride) {
    const id = ((Math.floor(flow / stride) - i) % running + running) % running;
    if (d < room.lines[id].y) continue;
    if (d < PACK) loadItem(id, levels[id], 0, d, 54);
    else loadItem(id, Math.max(3, levels[id]), d - PACK, PACK, 53);
  }
  equipment(6, packArt(pack), 0, PACK, room.packW, false, 0, (x, y, w, h) => {
    if (pack > 1 && pack < 4) p.image('gear', x - w * .31, y - h * .24, 43, 43, time * pack * 1.2);
    if (pack < 4) steam(p, x + 38, y - h * .84, time + .4);
  });
  if (pack < 4) prop('tools', -248, PACK - 13, 124);
  if (pack === 1) prop('boxes', -158, PACK - 24, 105, true);
  if (pack >= 2) prop('icon15', pack >= 4 ? -305 : -152, PACK - 19, 95);
  if (pack < 3) prop('boxes', 265, PACK - 56, 100);
  if (pack >= 3) equipment(6, pack >= 5 ? 'prop3' : 'vessel', drop - 126, PACK, 128, false, .1);
  if (pack >= 4) equipment(6, pack === maxLevel ? 'packing' : 'm3', -250, PACK, pack === maxLevel ? 199 : 149, true, .14);
  if (pack >= 5) equipment(6, 'vessel', 129, PACK, 104, true, .12);
  if (pack === maxLevel) {
    const x = (time * 107) % 140 - 202;
    prop('icon15', x, PACK + 5, 44);
  }
  equipment(7, storeArt(store), warehouse, PACK + 15, store >= 3 ? 217 : 147, false, 0, (x, y, w, h) => {
    if (store === 1) p.image(food(0, maxLevel), x, y - .54 * h, w * .54);
    if (store === 3) p.image('icon12', x, y - h * .621, 46);
  });
  if (store === 2) prop('icon15', warehouse + 87, PACK + 48, 101);
  if (store >= 3) prop('boxes', warehouse + 103, PACK + 73, 102, true);
  if (store >= 5) {
    equipment(7, 'warehouse', warehouse + 220, PACK + 12, 205, false, .1);
    prop('icon15', warehouse + 336, PACK + 59, 108, true);
  }
  const [sx, sy] = project(packLeft + 68, PACK + 158);
  shadow(p, sx, sy, 136);
  items.push({
    x: sx, y: sy, depth: sy + 55, draw: () => {
      p.image('prop2', sx, sy - 61 + Math.sin(time * 3) * 2.2, 147, 147, Math.sin(time * 1.5) * .025);
    }
  });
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
