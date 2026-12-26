// Offline only. Preserve the cut rectangles of the original illustration sheets.
const fs = require('node:fs');
const { join } = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const sharp = require('sharp');
const { bounds, building, recipes, lineLayout, maxLevel, riceCake, ricePress } =
  require('../../../assets/scripts/workshop/WorkshopLayout.ts');
const project = (x,y) => [x,y];
const projection = [1,0,0,1];
const art = join(__dirname, '../../../art');
const workshop = join(art, 'workshop');
const assets = join(__dirname, '../../../assets');
const output = join(assets, 'workshop/');
const index = {};
const parts = [];
const images = {};
// Match the PNG and JPEG pages registered by the production Douyin bundle.
const palette = { palette: true, colours: 256, compressionLevel: 9, effort: 8, dither: .15 };

const files = {
  equipment: join(workshop, 'equipment/equipment.png'),
  hardware: join(workshop, 'equipment/hardware.webp'),
  supplies: join(workshop, 'props/supplies.webp'),
  yard: join(workshop, 'props/yard-kit.png'),
  park: join(workshop, 'environment/workshop-park.png'),
  kit: join(workshop, 'props/workshop-kit.png'),
  farm: join(art, 'shared/farm.png'),
  trees: join(workshop, 'environment/trees.png'),
  platforms: join(workshop, 'environment/workshop-platforms.webp'),
  buildings: join(workshop, 'environment/stores-clock.png'),
  mounts: join(workshop, 'equipment/mounts.png'),
  panelIcons: join(workshop, 'equipment/panel-icons.png'),
  panelHeaders: join(workshop, 'equipment/panel-headers.png'),
  lineUpgrades: join(workshop, 'equipment/line-upgrades.png'),
  lineEquipment: join(workshop, 'equipment/line-equipment.png')
};

// Use the source crop rectangles from Art.ts and FarmView.
const sprites = {};
function cut(name, page, x, y, w, h = w) { sprites[name] = { page, x, y, w, h }; }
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
// Each pair of sheets holds two flavours in recipe order, six frames each.
// Press tiers and cake grades share the order but are selected independently.
const riceSheets = [
  {
    suffix: '',
    presses: [
      [21,13,318,338], [385,9,308,342], [728,12,337,339],
      [20,368,322,343], [367,378,345,333], [726,362,354,349],
      [17,735,306,322], [375,733,320,326], [734,732,335,328],
      [7,1078,323,358], [344,1073,350,363], [710,1072,367,364]
    ],
    cakes: [
      [24,69,303,250], [363,66,331,238], [724,40,339,293],
      [25,372,293,323], [361,364,319,331], [734,370,320,326],
      [24,765,303,256], [362,763,333,244], [721,735,345,302],
      [23,1077,296,343], [354,1063,331,354], [729,1070,331,350]
    ]
  }, {
    suffix: '-berry-nut',
    presses: [
      [22,4,313,348], [380,8,315,345], [731,2,335,351],
      [18,361,323,348], [365,372,348,338], [726,361,349,349],
      [14,728,309,331], [362,730,339,331], [729,728,343,333],
      [9,1075,322,360], [350,1077,345,358], [713,1072,366,364]
    ],
    cakes: [
      [24,68,303,251], [363,66,331,238], [724,38,340,296],
      [24,371,295,326], [360,363,320,333], [733,371,322,327],
      [24,769,302,253], [362,762,333,246], [722,735,345,304],
      [22,1078,299,345], [353,1062,332,357], [728,1070,333,353]
    ]
  }, {
    suffix: '-wheat-cocoa',
    presses: [
      [18,13,324,340], [380,11,318,340], [725,14,343,338],
      [15,381,339,328], [372,368,339,340], [725,368,339,342],
      [16,730,308,329], [371,728,326,331], [732,727,336,333],
      [8,1074,323,362], [344,1073,352,363], [706,1071,373,365]
    ],
    cakes: [
      [23,68,305,252], [362,65,333,240], [722,38,343,296],
      [24,372,295,324], [360,363,321,334], [733,370,323,328],
      [22,767,304,255], [357,763,339,246], [720,736,347,303],
      [21,1078,301,344], [351,1063,335,357], [729,1071,332,353]
    ]
  }
];
riceSheets.forEach(({suffix, presses, cakes}, pair) => {
  if (presses.length !== maxLevel*2 || cakes.length !== maxLevel*2)
    throw Error('Incomplete rice sheet: ' + suffix);
  files['presses'+pair] = join(workshop, 'machines/rice-presses'+suffix+'.png');
  files['cakes'+pair] = join(workshop, 'props/rice-cakes'+suffix+'.png');
  presses.forEach(([x,y,w,h],i) => {
    const key = ricePress(2*pair+Math.floor(i/maxLevel), i%maxLevel+1);
    const pad = Math.min(4,x,y);
    cut(key,'presses'+pair,x-pad,y-pad,w+2*pad,h+2*pad);
  });
});
cells('lineEquipment', 'popper steamer', [
  [76, 7, 441, 493], [552, 23, 415, 479]
]);
cells('lineUpgrades', 'popperDeluxe steamerDeluxe bucketPack ricePack bucketPackDeluxe ricePackDeluxe', [
  [37,7,449,518], [525,26,464,498],
  [21,534,440,456], [503,556,501,433],
  [10,996,476,500], [494,1019,517,477]
]);
cells('buildings', 'granary shipping clockLandmark', [
  [38,9,666,700], [741,9,691,700], [1490,6,640,708]
]);
cells('kit', 'plan cornSacks timber tools bush flowers', [
  [0, 0, 435, 405], [435, 29, 392, 361], [832, 0, 422, 401], [12, 406, 407, 416],
  [0, 837, 412, 376], [832, 843, 422, 411]
]);
cells('park', 'courier border', [
  [736, 416, 335, 283], [1075, 835, 368, 178]
]);
cells('yard', 'pallet bench hydrangea shadeTree rocks', [
  [785, 402, 343, 252], [1190, 383, 305, 278], [11, 720, 364, 280], [774, 687, 360, 315], [1150, 770, 373, 212]
]);
cells('hardware', 'pipeCoupling pipeValve', [[20,598,386,166], [845,438,396,340]]);
cells('platforms', 'oakStair marbleStair', [[19,839,451,207], [493,839,453,207]]);
cells('yard', 'boiler boilerTank', [[813,11,306,332], [1203,56,299,289]]);
cut('freight','equipment',838,911,416,302);
cut('loadingShed','supplies',424,877,408,350);
cells('mounts', 'base0 base1 deluxe0 deluxe1', [
  [32,182,704,261], [784,182,726,262], [32,578,704,307], [778,579,738,308]
]);
cut('grain','supplies',405,394,408,389);
cells('farm', 'apple grass flower shadow glint', [
  [560, 280, 180], [560, 560, 140], [700, 560, 140], [0, 1120, 160], [800, 1120, 160]
]);
cells('trees', 'tree hedge', [[0, 0, 180], [180, 0, 140]]);

async function load() {
  await Promise.all(Object.entries(files).map(async ([key, src]) => {
    images[key] = await loadImage(src);
  }));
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
  c.transform(...projection, 0, 0);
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

const brushes = { draw, shadow, project, onFloor, round, spot, gradient };
const landscape = require('./landscape.cjs')(brushes);
const { interior } = require('./hall.cjs')(brushes);
const { conveyor, chute } = require('./conveyor.cjs')({ gradient, round, spot });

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

// A stage owns one floor. Belts are independent overlays, visible only after
// the first machine of the corresponding series has been built.
async function bakeFloor() {
  async function save(key, image, world, opaque = false) {
    const bitmap = sharp(image.toBuffer('image/png'));
    if (opaque) await bitmap.removeAlpha().jpeg({quality:76, mozjpeg:true}).toFile(output+key+'.jpg');
    else await bitmap.png(palette).toFile(output+key+'.png');
    index[key] = {page:key, rect:[0,0,image.width,image.height],world};
  }
  for (const [name,x,y,w,h,zoom] of [
    // At the lowest zoom a tall screen extends about 2,580 units
    // beyond the south wall. Keep that reach in the distant layer.
    ['horizon',-2400,-2440,4800,6480,.25],['meadow',-1500,-1150,3000,3600,.56]
  ]) {
    const image = bitmap(w*zoom,h*zoom,c=>{
      c.scale(zoom,zoom); c.translate(-x,-y); landscape(c);
    });
    await save(name,image,[x+w/2,y+h/2,w,h],true);
  }
  for(let stage=0;stage<4;stage++){
    const [l,t,r,b] = bounds[stage], x=l-32,y=t-[155,198,252,220][stage];
    const w=r-x+32,h=b-y+120, z=Math.min(1.08,1620/Math.max(w,h));
    const image = bitmap(w*z,h*z,c=>{
      c.scale(z,z); c.translate(-x,-y);
      interior(c,stage);
    });
    await save('ground'+stage,image,[x+w/2,y+h/2,w,h]);
  }
}

function belt(i) {
  // Bake one side per shape and mirror it at draw time. Port locations,
  // curves and true travel distances are shared with the live simulation.
  const stage=[0,2,3][i],path=lineLayout(stage,1);
  const x=[102,102,38][i], y=[466,466,245][i];
  const w=[570,798,643][i], h=[237,237,930][i], z=1.25;
  add('track'+i,bitmap(w*z,h*z,c=>{
    c.scale(z,z);c.translate(-x,-y);
    conveyor(c,path,62);
  }),[x+w/2,y+h/2,w,h]);
}

function panelArt() {
  cells('panelIcons', 'settings dismiss speedDial tapHand parcelBelt check', [
    [34,25,443,453], [545,25,443,453], [1057,25,442,453],
    [126,525,292,479], [510,563,485,423], [1057,538,446,455]
  ]);
  cells('panelHeaders', 'redHeader tealHeader', [[11,137,1752,264], [11,521,1752,265]]);
  for (const [name, f] of Object.entries(sprites)) {
    if (f.page !== 'panelIcons' && f.page !== 'panelHeaders') continue;
    const size = f.page === 'panelHeaders' ? 832 : name === 'check' ? 64 : 128;
    const scale = size / Math.max(f.w, f.h);
    add(name, bitmap(f.w*scale,f.h*scale,c=>draw(c,name,c.canvas.width/2,c.canvas.height/2,c.canvas.width,c.canvas.height)));
  }
}

function moving() {
  for (const [name, f] of Object.entries(sprites)) {
    // Eight machine cells with gutters fit in each atlas row, even with wider bases.
    const cap = /^(machine|press|popper|steamer|bucketPack|ricePack)/.test(name) ? 224 :
      /^(granary|shipping|base[01]|deluxe[01])$/.test(name) ? 300 :
      /^(grain|timber|plan)$/.test(name) ? 256 :
        /^(shadow|glint)$/.test(name) ? 160 : 0;
    if (!cap) continue;
    const ratio = Math.min(1, cap / Math.max(f.w, f.h));
    add(name, bitmap(f.w * ratio, f.h * ratio, c => draw(c, name, c.canvas.width / 2, c.canvas.height / 2, c.canvas.width, c.canvas.height)));
  }
  add('selection', bitmap(380, 116, c => {
    c.translate(190, 58);
    c.transform(...projection, 0, 0);
    c.shadowBlur = 9; c.shadowColor = '#ffff8d';
    c.beginPath(); c.ellipse(0, 0, 164, 39, 0, 0, TAU);
    c.lineWidth = 10; c.strokeStyle = '#e0951c'; c.stroke();
    c.lineWidth = 5; c.strokeStyle = '#fff99e'; c.stroke();
  }));
}

function movingParts() {
  const motion = require('./motion.cjs')(brushes);
  for (const [name, [w, h, paint]] of Object.entries(motion)) add(name, bitmap(w, h, paint));
  add('shaft', bitmap(92,22,c=>{
    round(c,4,4,84,14,7,'#59220b');
    round(c,6,6,80,10,5,gradient(c,0,6,0,10,'#ffc44c','#fffabc','#f1a633','#a84009'));
    for (const x of [12,80]) {
      spot(c,x,11,4,'#93370d'); spot(c,x,10,2.7,'#ffed8f');
    }
  }));
  add('warmth', bitmap(80,80,c=>{
    const g=c.createRadialGradient(40,40,1,40,40,38);
    g.addColorStop(0,'#fff8ab'); g.addColorStop(.42,'#ffb427b0'); g.addColorStop(1,'#ff460000');
    spot(c,40,40,38,g);
  }));
  // Two sliding leaves frame the goods on the receiving dock.
  add('shutter', bitmap(60,112,c=>{
    round(c,4,4,52,104,7,'#642809');
    for(let x=6;x<50;x+=16) {
      round(c,x,6,16,100,3,gradient(c,x,0,16,0,'#ffa34c','#dd6b25','#b44a18','#893213'));
      round(c,x+2,8,2,94,1,'#ffdf7466');
    }
    for(const y of [12,83]){
      round(c,4,y,52,16,4,'#692206');
      round(c,5,y+1,50,13,3,gradient(c,0,y,0,14,'#ffe080','#fffac5','#ffc030','#a64a0a'));
      for (const x of [12,46]) {
        spot(c,x,y+8,4,'#752f0b'); spot(c,x,y+7,2.5,'#ffe7a2');
      }
    }
    round(c,37,42,12,27,6,'#803007');
    round(c,39,44,8,22,4,gradient(c,39,0,8,0,'#fd9728','#fff9a8','#d67610'));
  }));
}

// Use the same, aspect-correct square frames on the belt, in the recipe and
// on the inventory shelf. Transparent padding keeps the food off the rim.
function food(name, page, [x,y,w,h]) {
  cut(name, page, x-4, y-4, w+8, h+8);
  const scale = 154 / (Math.max(w,h)+8);
  add(name, bitmap(160,160,c => draw(c,name,80,80,(w+8)*scale,(h+8)*scale)));
}

function riceCakes() {
  food('plainPopcorn', 'lineEquipment', [36,1087,444,405]);
  food('plainRice', 'lineEquipment', [525,1117,466,365]);
  riceSheets.forEach(({cakes},pair) => cakes.forEach((rect,i) => {
    const key = riceCake(2*pair+Math.floor(i/maxLevel), i%maxLevel+1);
    food(key, 'cakes'+pair, rect);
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
      .png(palette).toFile(output + page + '.png');
    console.log(page, right, y);
  }
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  await load();
  await bakeFloor();
  moving();
  movingParts();
  add('spur',bitmap(90,180,chute));
  belt(0);
  belt(1);
  await pack('moving');
  // The tall ring belt fits next to the smaller control and product sprites.
  belt(2);
  panelArt();
  require('./controls.cjs')({ bitmap, add, round, spot });
  riceCakes();
  require('./factory-icons.cjs')({bitmap,add,gradient,spot,round});
  await pack('hud');
  fs.writeFileSync(output + 'atlas.json', JSON.stringify(Object.fromEntries(Object.entries(index).map(([id, entry]) => ['works/' + id, entry]))) + '\n');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
