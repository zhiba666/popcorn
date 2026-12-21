// Offline only. Preserve the cut rectangles of the original illustration sheets.
const fs = require('node:fs');
const { join } = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const sharp = require('sharp');
const { layout, building, recipes, maxLevel, project, merge, route, clockWidths, PACK, drop, warehouse } =
  require('../../../assets/scripts/workshop/WorkshopLayout.ts');
const fullFactory = level => Array(recipes.length + 2).fill(level);
const createFactoryYard = require('./yard.cjs');
const art = join(__dirname, '../../../art');
const workshop = join(art, 'workshop');
const assets = join(__dirname, '../../../assets');
const output = join(assets, 'workshop/');
const index = {};
const parts = [];
const images = {};

const files = {
  equipment: join(workshop, 'equipment/equipment.png'),
  yard: join(workshop, 'props/yard-kit.png'),
  flooring: join(workshop, 'environment/flooring.jpg'),
  supplies: join(workshop, 'props/supplies.png'),
  buildings: join(workshop, 'environment/workshop-buildings.png'),
  platforms: join(workshop, 'environment/workshop-platforms.png'),
  park: join(workshop, 'environment/workshop-park.png'),
  kit: join(workshop, 'props/workshop-kit.png'),
  metal: join(workshop, 'equipment/hardware.png'),
  chambers: join(workshop, 'equipment/ranks.png'),
  fixtures: join(workshop, 'equipment/fixtures.png'),
  field: join(workshop, 'environment/ground-samples.png'),
  farm: join(art, 'shared/farm.png'),
  machines: join(art, 'shared/machines.png'),
  icons: join(art, 'shared/icons.png')
};

// Keep sprite IDs stable when repacking the source sheets.
const sprites = {};
function cut(name, page, x, y, w, h = w) { sprites[name] = { page, x, y, w, h }; }
function grid(name, page, count, cols, size, x = 0, y = 0) {
  for (let i = 0; i < count; i++)
    cut(name + i, page, x + i % cols * size, y + Math.floor(i / cols) * size, size);
}
function cells(page, names, rects) {
  names.split(' ').forEach((name, i) => cut(name, page, ...rects[i]));
}
recipes.forEach(({ key, frames }, id) => {
  const sheet = 'line' + id;
  files[sheet] = join(workshop, 'machines', key + '-machine.png');
  frames.forEach(([x, y, w, h], i) => {
    cut(building(id, i + 1), sheet, x, y, w, h);
  });
});
cells('equipment', 'packing warehouse delivery', [
  [0, 841, 416, 406], [422, 840, 401, 409], [838, 911, 416, 302]
]);
cells('kit', 'plan grain timber tools barrier vessel bush cart flowers', [
  [0, 0, 435, 405], [435, 29, 392, 361], [832, 0, 422, 401], [12, 406, 407, 416], [435, 423, 388, 385],
  [874, 403, 334, 415], [0, 837, 412, 376], [414, 817, 412, 437], [832, 843, 422, 411]
]);
cut('valve', 'metal', 832, 434, 405, 345);
cells('buildings', 'window clock gate tank boiler loading rail pier farmGate', [
  [48, 112, 342, 311], [444, 9, 367, 417], [861, 38, 373, 388],
  [54, 468, 322, 351], [419, 451, 355, 369], [835, 494, 413, 323],
  [27, 973, 400, 209], [560, 844, 134, 381], [824, 884, 403, 330]
]);
cut('brickPost', 'buildings', 27, 973, 108, 209);
cells('platforms', 'base0 base1 base2 base3 base4 base5 turntable plinth palletBase oakSteps creamSteps oakRail', [
  [22, 83, 446, 179], [501, 83, 445, 179], [978, 81, 444, 180],
  [18, 338, 451, 189], [492, 338, 463, 189], [974, 338, 457, 189],
  [27, 598, 436, 174], [505, 601, 435, 168], [974, 605, 452, 160],
  [23, 842, 443, 200], [496, 842, 447, 200], [979, 841, 430, 201]
]);
cut('oakPost', 'platforms', 979, 841, 93, 201);
cells('park', 'silo waterTower power depot greenhouse arch courier planter grove sweetcorn berries border', [
  [30, 49, 310, 317], [428, 15, 231, 349], [732, 28, 323, 337], [1083, 73, 355, 288],
  [17, 384, 327, 323], [357, 389, 367, 303], [736, 416, 335, 283], [1083, 443, 350, 240],
  [9, 739, 333, 311], [374, 745, 331, 302], [735, 782, 319, 264], [1075, 835, 368, 178]
]);
cells('yard', 'pallet bench hydrangea shadeTree rocks', [
  [785, 402, 343, 252], [1190, 383, 305, 278], [11, 720, 364, 280], [774, 687, 360, 315], [1150, 770, 373, 212]
]);
cells('supplies', 'supply0 supply1 supply2 supply3 supply4 supply5 maize', [
  [40, 19, 341, 366], [441, 13, 360, 374], [868, 31, 358, 355],
  [35, 432, 347, 340], [411, 401, 387, 377], [859, 437, 362, 339],
  [832, 848, 415, 378]
]);
cells('chambers', 'pot1 pot2 pot3 pot4 pot5 pot6 pot7 gear', [
  [45, 59, 330, 331], [425, 35, 365, 358], [839, 57, 372, 335], [32, 441, 361, 350], [424, 414, 362, 374],
  [808, 473, 432, 320], [0, 795, 428, 429], [452, 855, 351, 345]
]);
cut('prop0', 'fixtures', 0, 0, 627);
cut('prop3', 'fixtures', 627, 0, 627);
cut('m3', 'machines', 1152, 0, 384);
grid('icon', 'icons', 16, 4, 160);
cut('barn0', 'farm', 0, 0, 280);
grid('worker', 'farm', 8, 2, 160, 1120, 0);
cells('farm', 'apple wheat grass flower fence boxes wings tower shadow glint chick', [
  [560, 280, 180], [140, 560, 140], [560, 560, 140], [700, 560, 140], [0, 840, 140],
  [420, 840, 140], [560, 840, 280], [840, 840, 280], [0, 1120, 160], [800, 1120, 160], [1280, 960, 160]
]);

// Canvas filtering depends on the source origin and mipmap dimensions. Restore
// the transparent margins offline so the cropped masters bake the same pixels.
const margins = {
  equipment: { top: 838, bottom: 3, left: 0, right: 0 },
  metal: { top: 432, bottom: 473, left: 830, right: 15 },
  machines: { top: 0, bottom: 768, left: 1152, right: 0 }
};

async function load() {
  await Promise.all(Object.entries(files).map(async ([key, src]) => {
    const input = margins[key]
      ? await sharp(src).extend({ ...margins[key], background: '#00000000' }).png().toBuffer()
      : src;
    images[key] = await loadImage(input);
  }));
  yard.prepare(images.flooring, tile(0, 0, 286, 188), tile(0, 188, 215, 80));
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

function gradient(c, x, y, dx, dy, ...colors) {
  const g = c.createLinearGradient(x, y, x + dx, y + dy);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

const spriteHeight = (name, w) => w * sprites[name].h / sprites[name].w;
const yard = createFactoryYard({ draw, spriteHeight, shadow, project, onFloor, round, spot, gradient });
const park = require('./park.cjs')({ patterns: yard.patterns, place: yard.place, project, onFloor, round, spot });
const { conveyor, junction } = require('./conveyor.cjs')({ gradient, round, spot });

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
  density *= .68;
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
  for (const [name, w, h, scale] of [['horizon', 11000, 6600, .108], ['meadow', 4096, 3904, .40]]) {
    const image = bitmap(w * scale, h * scale, c => {
      c.translate(w * scale / 2, (h / 2 + 800) * scale);
      c.scale(scale, scale);
      park.land(c);
    });
    // Both landscape passes fill the entire canvas. Only the layers above them need alpha.
    await sharp(image.toBuffer('image/png')).removeAlpha()
      .jpeg({ quality: 88, mozjpeg: true }).toFile(output + name + '.jpg');
    index[name] = { page: name, rect: [0, 0, image.width, image.height], world: [0, -800, w, h] };
  }
  park.layers(layer);
  layer('bench', c => yard.place(c, 'bench', 0, 0, 112, false, true));
  for (const s of [-1, 1]) {
    layer('tools' + s, c => yard.place(c, 'tools', 0, 0, 94, s < 0));
    layer('walk' + s, c => yard.walk(c, s));
    layer('utility' + s, c => yard.utility(c, s));
    for (const style of ['window', 'rail', 'wood', 'back'])
      layer(style + s, c => yard.facade(c, s, style));
  }
  for (const w of clockWidths) layer('clock' + w, c => yard.place(c, 'clock', 0, 0, w, false, true));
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
      layer('track' + id + '-' + lv, c => {
        onFloor(c, () => {
          c.save(); c.scale(s, 1);
          conveyor(c, path, belt);
          c.restore();
          junction(c);
        });
        yard.platform(c, 'turntable', s * merge, 10, pot * 1.02, pot * .43);
      }, 1.12, [-590, -280, 1200, 430]);
    }
  }
}

function collector() {
  for (let count = 1; count <= 6; count++) {
    const levels = fullFactory(1);
    levels.fill(0, count, 6);
    const room = layout(levels);
    layer('spine' + count, c => {
      yard.spine(c, room, PACK);
      onFloor(c, () => conveyor(c, route([[0, room.top], [0, PACK]]), 64));
    }, 1, [-180, -1730, 670, 2080]);
  }
  // The two dock halves meet at x=drop on the floor, regardless of level.
  for (const count of [1, 6]) for (let lv = 1; lv <= maxLevel; lv++) {
    const levels = fullFactory(lv);
    levels.fill(0, count, 6);
    const room = layout(levels);
    for (const east of [false, true]) {
      // With at most two lines, capacity upgrades only reach storage tiers 1 and 2.
      if (east && count === 1) continue;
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
    layer('packer' + lv, c => {
      if (lv >= 4) onFloor(c, () => conveyor(c, route([[-250, PACK], [0, PACK]]), 54));
      yard.platform(c, 'plinth', 0, PACK + 14, room.packW * 1.08, lv >= 4 ? 94 : 77);
      if (lv >= 3) yard.platform(c, 'turntable', drop - 126, PACK + 10, 128, 56);
      if (lv >= 4) yard.platform(c, 'plinth', -250, PACK + 13, lv === maxLevel ? 213 : 163, 73);
      if (lv >= 5) yard.platform(c, 'turntable', 129, PACK + 10, 100, 45);
    }, 1, [-580, 90, 1000, 300]);
    layer('store' + lv, c => {
      yard.platform(c, 'palletBase', warehouse, PACK + (lv < 3 ? 13 : 24), lv === 1 ? 167 : lv === 2 ? 195 : 230, lv < 3 ? 85 : 91);
      if (lv >= 5) yard.platform(c, 'palletBase', warehouse + 220, PACK + 22, 216, 88);
    }, 1, [300, 100, 650, 400]);
  }
  layer('exit', c => onFloor(c, () => conveyor(c, route([[0, PACK], [warehouse, PACK]]), 57)), 1, [-160, 90, 800, 300]);
}

function moving() {
  for (const [name, f] of Object.entries(sprites)) {
    const cap = name.startsWith('machine') ? 356 :
      /^pot\d$/.test(name) ? 210 : /^(packing|warehouse|m3|wings|barn0|delivery|courier)$/.test(name) ? 286 :
        /^(worker[0-7]|icon(10|12|15)|plan|timber|tools|barrier|vessel|boxes|prop[03]|gear|shadow|glint)$/.test(name) ? 176 : 0;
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
      .png({ palette: true, colours: 256, compressionLevel: 9, effort: 8, dither: .15 })
      .toFile(output + page + '.png');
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
  require('./controls.cjs')({ bitmap, add, round });
  await pack('hud');
  fs.writeFileSync(output + 'atlas.json', JSON.stringify(Object.fromEntries(Object.entries(index).map(([id, entry]) => ['works/' + id, entry]))) + '\n');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
