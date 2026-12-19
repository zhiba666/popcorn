// Offline only. Preserve the cut rectangles of the original illustration sheets.
const fs = require('node:fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const sharp = require('sharp');
const { layout, fullFactory, food, building, recipes, maxLevel, project, merge, rows, PACK, drop, warehouse } =
  require('../assets/scripts/Layout.ts');
const createFactoryYard = require('./yard.cjs');
const output = 'assets/resources/';
const index = {};
const parts = [];
const images = {};

const files = {
  equipment: 'equipment.png',
  yard: 'yard-kit.webp', flooring: 'flooring.webp', supplies: 'supplies.webp',
  kit: '../art/workshop-kit.webp',
  metal: '../art/hardware.webp', chambers: '../art/ranks.webp', fixtures: '../art/fixtures.webp',
  field: '../../assets/farm/ring-ground.png', farm: '../art/farm.png',
  machines: '../../assets/board/machines.png', icons: '../../assets/board/icons.png'
};

// Use the source crop rectangles from preview/Art.ts and FarmView.
const sprites = {};
function cut(name, page, x, y, w, h = w) { sprites[name] = { page, x, y, w, h }; }
function grid(name, page, count, cols, size, x = 0, y = 0) {
  for (let i = 0; i < count; i++)
    cut(name + i, page, x + i % cols * size, y + Math.floor(i / cols) * size, size);
}
function cells(page, names, rects) {
  names.split(' ').forEach((name, i) => cut(name, page, ...rects[i]));
}
recipes.forEach(({ key, version = '', frames }, id) => {
  const sheet = 'line' + id, goods = 'goods' + id;
  files[sheet] = key + '-machine-6-levels' + version + '.png';
  files[goods] = '../art/' + key + '-12-levels-v4.png';
  frames.forEach(([x, y, w, h], i) => {
    cut(building(id, i + 1), sheet, x, y, w, h);
    cut(food(id, i + 1), goods, i % 4 * 362, Math.floor(i / 4) * 362, 362);
  });
});
cells('equipment', 'packing warehouse delivery', [
  [0, 841, 416, 406], [422, 840, 401, 409], [838, 911, 416, 302]
]);
cells('kit', 'plan grain timber tools barrier vessel bush cart flowers', [
  [0, 0, 435, 405], [435, 29, 392, 361], [832, 0, 422, 401], [12, 406, 407, 416], [435, 423, 388, 385],
  [874, 403, 334, 415], [0, 837, 412, 376], [414, 817, 412, 437], [832, 843, 422, 411]
]);
cells('metal', 'belt trunk red jade wood valve', [
  [41, 116, 351, 222], [863, 116, 351, 222], [3, 878, 411, 319], [420, 878, 410, 319], [838, 878, 413, 319],
  [832, 434, 405, 345]
]);
cells('yard', 'gate window boiler tank pier rail pallet bench hydrangea farmGate shadeTree rocks', [
  [33, 8, 353, 338], [410, 86, 351, 259], [814, 12, 305, 330], [1204, 57, 297, 287],
  [109, 366, 192, 302], [396, 468, 356, 183], [785, 402, 343, 252], [1190, 383, 305, 278],
  [11, 720, 364, 280], [403, 759, 341, 235], [774, 687, 360, 315], [1150, 770, 373, 212]
]);
cut('brickPost', 'yard', 398, 469, 73, 181);
cut('oakPost', 'farm', 10, 854, 30, 114);
cells('supplies', 'supply0 supply1 supply2 supply3 supply4 supply5 clock loading maize', [
  [40, 19, 341, 366], [441, 13, 360, 374], [868, 31, 358, 355],
  [35, 432, 347, 340], [411, 401, 387, 377], [859, 437, 362, 339],
  [10, 802, 416, 423], [427, 878, 404, 346], [832, 848, 415, 378]
]);
cells('chambers', 'pot1 pot2 pot3 pot4 pot5 pot6 gear arrow', [
  [45, 59, 330, 331], [425, 35, 365, 358], [839, 57, 372, 335], [32, 441, 361, 350], [424, 414, 362, 374],
  [808, 473, 432, 320], [452, 855, 351, 345], [859, 906, 342, 264]
]);
grid('prop', 'fixtures', 4, 2, 627);
cut('m3', 'machines', 1152, 0, 384);
grid('icon', 'icons', 16, 4, 160);
grid('barn', 'farm', 4, 4, 280);
grid('truck', 'farm', 3, 3, 186, 0, 280);
grid('worker', 'farm', 16, 2, 160, 1120, 0);
cells('farm', 'apple tree corn wheat grass flower fence hedge boxes wings tower shadow glint chick', [
  [560, 280, 180], [740, 280, 180], [0, 560, 140], [140, 560, 140], [560, 560, 140], [700, 560, 140],
  [0, 840, 140], [140, 840, 140], [420, 840, 140], [560, 840, 280], [840, 840, 280],
  [0, 1120, 160], [800, 1120, 160], [1280, 960, 160]
]);

async function load() {
  await Promise.all(Object.entries(files).map(async ([key, src]) => {
    images[key] = await loadImage(src);
  }));
  yard.prepare(images.flooring, tile(187, 566, 286, 188), tile(912, 626, 215, 80));
}

function tile(x, y, w, h) {
  const canvas = createCanvas(w * 2, h * 2);
  const c = canvas.getContext('2d');
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    c.setTransform(sx, 0, 0, sy, w, h);
    c.drawImage(images.field, x, y, w, h, 0, 0, w, h);
  }
  c.resetTransform();
  return canvas;
}
const TAU = Math.PI * 2;

function draw(c, name, x, y, w, h, angle = 0, flip = false) {
  const f = sprites[name];
  h = h ?? w * f.h / f.w;
  if (angle || flip) {
    c.save(); c.translate(x, y); c.rotate(angle); if (flip) c.scale(-1, 1);
    c.drawImage(images[f.page], f.x, f.y, f.w, f.h, -w / 2, -h / 2, w, h);
    c.restore();
  } else c.drawImage(images[f.page], f.x, f.y, f.w, f.h, x - w / 2, y - h / 2, w, h);
}

function shadow(c, x, y, w) {
  draw(c, 'shadow', x + 4, y, w * 1.32, w * .40);
}
function spot(c, x, y, r, color) {
  c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
}
function onFloor(c, fn) {
  c.save();
  c.transform(1, .075, -.21, .91, 0, 0);
  fn();
  c.restore();
}
function round(c, x, y, w, h, r, color) {
  c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
}

const spriteHeight = (name, w) => w * sprites[name].h / sprites[name].w;
const yard = createFactoryYard({ draw, spriteHeight, shadow, project, onFloor, round, spot });

function straight(c, x, y, len, angle = 0, width = 54, name = 'belt') {
  c.save(); c.translate(x, y); c.rotate(angle);
  const n = Math.max(1, Math.round(len / (width * 1.52))), span = len / n;
  round(c, 0, -width / 2 + 6, len, width, 5, '#592a1c99');
  for (let j = 0; j < n; j++) {
    draw(c, name, span * (j + .5), 0, span + 1.4, width);
    if (j % 3 === 1) draw(c, 'arrow', span * (j + .5), 0, 21, 16);
  }
  c.restore();
}

function conveyor(c, path, width) {
  const len = path.length;
  c.save(); c.lineCap = 'butt'; c.lineJoin = 'round';
  // Keep the supports and the rail studs on the same arc as the slats.
  function at(d, fn) {
    const [x, y] = path.at(d), [u, v] = path.at(d + 1);
    c.save(); c.translate(x, y); c.rotate(Math.atan2(v - y, u - x));
    fn(); c.restore();
  }
  for (let d = 58; d < len - 14; d += 113)at(d, () => {
    const w = width + 8;
    round(c, -8, 4 - w / 2, 19, w, 4, '#512c1e73');
    round(c, -9, -w / 2, 18, w, 4, '#6b3a22');
    round(c, -7, 1 - w / 2, 14, w - 3, 3, '#d38436');
  });
  const [endX, endY] = path.at(len);
  function trace(offset) {
    c.beginPath();
    for (const p of path.points) if (p.d <= len) c.lineTo(p.x, p.y + offset);
    c.lineTo(endX, endY + offset);
  }
  trace(6);
  c.lineWidth = width + 3; c.strokeStyle = '#4d2b1c65'; c.stroke();
  trace(0);
  for (const [w, color] of [[55, '#633515'], [52, '#d8852d'], [49, '#ffe899'], [45, '#bc6823'], [41, '#182428'], [36, '#3c5857']]) {
    c.lineWidth = w * width / 55; c.strokeStyle = color; c.stroke();
  }
  const pitch = Math.max(12, width * .31);
  c.setLineDash([2, pitch - 2]); c.strokeStyle = '#172929'; c.stroke();
  c.lineDashOffset = -2; c.strokeStyle = '#728986'; c.stroke();
  c.lineWidth = width * .43; c.lineDashOffset = -5;
  c.setLineDash([pitch * .45, pitch * .55]); c.strokeStyle = '#97b4ad32'; c.stroke();
  c.setLineDash([]);
  for (let d = 28; d < len - 11; d += 56)at(d, () => {
    for (const side of [-1, 1]) {
      const y = width * .435 * side;
      spot(c, 0, y, 2.65, '#723815'); spot(c, -.5, y - .5, 1.8, '#ffeb97');
    }
  });
  for (let d = 81; d < len - 36; d += 175)at(d, () => draw(c, 'arrow', 0, 0, 19, 14));
  c.restore();
}

function bitmap(w, h, paint) {
  const image = createCanvas(Math.ceil(w), Math.ceil(h));
  const ctx = image.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  paint(ctx);
  return image;
}

function add(name, image, world, corner) {
  if (index[name]) throw Error('Duplicate sprite ' + name);
  index[name] = { world, corner };
  parts.push({ name, image });
}

// A separate layer for each independently upgradable part. Store its centre
// in the same projected coordinates used for hit testing and moving cargo.
function layer(name, drawLayer, density = .9, box = [-800, -720, 1700, 920]) {
  const [x, y, w, h] = box;
  const image = bitmap(w * density, h * density, c => {
    c.scale(density, density);
    c.translate(-x, -y);
    drawLayer(c);
  });
  const { width, height } = image;
  const pixels = image.getContext('2d').getImageData(0, 0, width, height).data;
  let l = width, t = height, r = 0, b = 0;
  for (let j = 0; j < height; j++)for (let i = 0; i < width; i++) {
    if (pixels[(j * width + i) * 4 + 3] === 0) continue;
    l = Math.min(l, i); t = Math.min(t, j); r = Math.max(r, i + 1); b = Math.max(b, j + 1);
  }
  if (l >= r || t >= b || l === 0 || t === 0 || r === width || b === height) throw Error('Clipped or empty layer ' + name + ' ' + [l, t, r, b, width, height]);
  const cropped = bitmap(r - l, b - t, c => c.drawImage(image, -l, -t));
  add(name, cropped, [x + (r + l) / 2 / density, y + (b + t) / 2 / density, (r - l) / density, (b - t) / density]);
}

async function landscape() {
  // Use a low resolution perimeter for wide views. The detailed centre
  // uses exactly the same seed, projection, meadow and road textures.
  for (const [name, w, h, scale] of [['horizon', 11000, 6600, .18], ['meadow', 3200, 3200, .64]]) {
    const image = bitmap(w * scale, h * scale, c => {
      c.translate(w * scale / 2, (h / 2 + 800) * scale);
      c.scale(scale, scale);
      yard.countryside(c, 'land');
    });
    await sharp(image.toBuffer('image/png')).jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toFile(output + name + '.jpg');
    index[name] = { page: name, rect: [0, 0, image.width, image.height], world: [0, -800, w, h] };
  }
  layer('orchard', c => yard.countryside(c, 'orchard'), .85, [640, -220, 600, 630]);
  for (const s of [-1, 1]) {
    layer('field' + s, c => yard.countryside(c, s === 1 ? 1 : 0));
    layer('walk' + s, c => yard.walk(c, s));
    layer('utility' + s, c => yard.utility(c, s));
    for (const style of ['window', 'rail', 'wood', 'back'])
      layer(style + s, c => yard.facade(c, s, style));
  }
  for (const w of [179, 248]) layer('clock' + w, c => {
    const h = spriteHeight('clock', w);
    c.transform(1, .075, 0, 1, 0, 0);
    shadow(c, 0, 0, w * .88);
    draw(c, 'clock', 0, -.445 * h, w, h);
  });
}

function buildings() {
  for (const id of [1, 2, 3, 4, 5]) {
    const levels = fullFactory(1);
    levels.fill(0, id, 6);
    const target = layout(levels).lines[id];
    layer('site' + id, c => yard.bay(c, { ...target, y: 0 }, false));
  }
  for (let lv = 1; lv <= maxLevel; lv++) {
    const room = layout(fullFactory(lv));
    for (const line of room.lines) {
      const { s, id, path, pot, belt } = line;
      layer('bay' + id + '-' + lv, c => yard.bay(c, { ...line, y: 0 }, false), .82);
      if (id < 2 && lv < 3) layer('early' + id + '-' + lv, c => yard.bay(c, { ...line, y: 0 }, true), .82);
      layer('track' + id + '-' + lv, c => onFloor(c, () => {
        c.scale(s, 1);
        conveyor(c, path, belt);
        draw(c, lv === maxLevel ? 'red' : 'jade', merge, 0, pot * .9, pot * .55);
      }), 1.12, [-590, -280, 1200, 430]);
    }
  }
}

function collector() {
  for (let count = 1; count <= 6; count++) {
    const levels = fullFactory(1);
    levels.fill(0, count, 6);
    const room = layout(levels);
    layer('spine' + count, c => {
      yard.spine(c, room);
      onFloor(c, () => {
        c.save();
        c.beginPath(); c.rect(-45, room.top - 12, 90, PACK - room.top + 13); c.clip();
        straight(c, 0, rows[2] - 12, PACK - rows[2] + 13, Math.PI / 2, 64, 'trunk');
        c.restore();
        for (let i = 0; i < room.count; i += 2) draw(c, 'gear', 0, room.lines[i].y, 44, 44);
      });
    }, 1, [-180, -1730, 670, 2080]);
  }
  // The two dock halves meet at x=drop on the floor, regardless of level.
  for (const count of [1, 6]) for (let lv = 1; lv <= maxLevel; lv++) {
    const levels = fullFactory(lv);
    levels.fill(0, count, 6);
    const room = layout(levels);
    for (const east of [false, true]) {
      if (east && count === 1 && lv < 3) continue;
      layer((east ? 'storage' : 'packing') + (count === 1 ? 'Early' : '') + lv, c => {
        onFloor(c, () => {
          c.beginPath();
          c.rect(east ? drop - 1 : drop - 1500, -300, 1500, 1100);
        });
        c.clip();
        yard.landing(c, room);
      }, .92, [-870, -200, 2160, 830]);
    }
    if (count === 1) continue;
    layer('packer' + lv, c => onFloor(c, () => {
      if (lv >= 4) straight(c, -250, PACK, 250);
      draw(c, 'red', 0, PACK, room.packW, 113);
      if (lv >= 3) draw(c, 'jade', drop - 126, PACK, 121, 75);
      if (lv >= 4) draw(c, 'red', -250, PACK, lv === maxLevel ? 198 : 144, 97);
    }), 1, [-580, 90, 1000, 300]);
    layer('store' + lv, c => onFloor(c, () => {
      draw(c, 'wood', warehouse, PACK + 13, lv === 1 ? 145 : lv === 2 ? 195 : 263, lv === 1 ? 93 : 132);
      if (lv >= 5) draw(c, 'wood', warehouse + 220, PACK + 13, 231, 125);
    }), 1, [300, 100, 650, 400]);
  }
  layer('exit', c => onFloor(c, () => straight(c, 0, PACK, warehouse, 0, 57, 'trunk')), 1, [-160, 90, 800, 300]);
}

function moving() {
  for (const [name, f] of Object.entries(sprites)) {
    const cap = name.startsWith('machine') ? 396 : name.startsWith('food') ? 136 :
      /^pot\d$/.test(name) ? 210 : /^(packing|warehouse|m3|wings|barn0|delivery)$/.test(name) ? 286 :
        /^(worker[0-7]|icon(10|12|15)|plan|timber|tools|barrier|vessel|boxes|prop[023]|gear|shadow|glint)$/.test(name) ? 176 : 0;
    if (!cap) continue;
    const ratio = Math.min(1, cap / Math.max(f.w, f.h));
    add(name, bitmap(f.w * ratio, f.h * ratio, c => draw(c, name, c.canvas.width / 2, c.canvas.height / 2, c.canvas.width, c.canvas.height)));
  }
  add('steam', bitmap(100, 100, c => {
    const gradient = c.createRadialGradient(50, 50, 0, 50, 50, 50);
    gradient.addColorStop(0, '#ffffeb'); gradient.addColorStop(1, '#ffffe500');
    spot(c, 50, 50, 50, gradient);
  }));
  add('selection', bitmap(380, 116, c => {
    c.translate(190, 58);
    c.transform(1, .075, -.21, .91, 0, 0);
    c.shadowBlur = 9; c.shadowColor = '#ffff8d';
    c.beginPath(); c.ellipse(0, 0, 164, 39, 0, 0, TAU);
    c.lineWidth = 10; c.strokeStyle = '#e0951c'; c.stroke();
    c.lineWidth = 5; c.strokeStyle = '#fff99e'; c.stroke();
  }));
}

// A gutter prevents texture bleeding between unrelated atlas subrectangles.
async function pack(prefix) {
  const size = 2048, gap = 4;
  parts.sort((a, b) => b.image.height - a.image.height);
  for (let pageId = 0; parts.length; pageId++) {
    const page = prefix + pageId;
    const image = createCanvas(size, size), c = image.getContext('2d');
    let y = gap, right = 0;
    while (parts.length) {
      const first = parts.find(p => p.image.height + y + gap <= size);
      if (!first) break;
      const row = first.image.height;
      let x = gap;
      while (true) {
        const i = parts.findIndex(p => p.image.height <= row && x + p.image.width + gap <= size);
        if (i < 0) break;
        const [{ name, image }] = parts.splice(i, 1);
        c.drawImage(image, x, y);
        Object.assign(index[name], { page, rect: [x, y, image.width, image.height] });
        x += image.width + gap;
        right = Math.max(right, x);
      }
      if (x === gap) throw Error('Oversize frame ' + first.name);
      y += row + gap;
    }
    if (right === 0) throw Error('Oversize frame ' + parts[0].name);
    await sharp(image.toBuffer('image/png')).extract({ left: 0, top: 0, width: right, height: y })
      .webp({ quality: 91, alphaQuality: 95, effort: 4, smartSubsample: true }).toFile(output + page + '.webp');
    console.log(page, right, y);
  }
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  await load();
  await landscape();
  buildings();
  collector();
  await pack('ground');
  moving();
  await pack('moving');
  require('./controls.cjs')({ bitmap, add, round, spot });
  await pack('hud');
  fs.writeFileSync(output + 'atlas.json', JSON.stringify(index) + '\n');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
