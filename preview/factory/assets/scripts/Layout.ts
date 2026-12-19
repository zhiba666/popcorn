// Shared by the offline atlas baker, the scene and the pointer hit tests.
export const maxLevel = 6;
export type Point = [number, number];
type Recipe = {
  key: string;
  version?: string;
  center: number;
  trim: string;
  frames: [number, number, number, number, number][];
};

// Each frame gives x, y, w, h and the centre X of its one active chute
// in the original PNG. Use an existing nozzle even on multi-nozzle art.
export const recipes: Recipe[] = [
  {
    key: 'butter-popcorn', version: '-v2', center: 371, trim: '#c83422', frames: [
      [75, 142, 424, 301, 202], [509, 1, 429, 452, 642], [1037, 4, 444, 447, 1145],
      [61, 461, 331, 529, 185], [396, 473, 518, 512, 622], [941, 470, 560, 518, 1211]
    ]
  },
  {
    key: 'caramel-popcorn', center: 387, trim: '#138a74', frames: [
      [76, 0, 387, 465, 193], [521, 3, 447, 463, 717], [1065, 2, 405, 459, 1203],
      [29, 468, 432, 536, 249], [498, 491, 482, 513, 740], [1004, 468, 510, 538, 1261]
    ]
  },
  {
    key: 'strawberry-popcorn-balls', center: 392, trim: '#dc477c', frames: [
      [68, 93, 402, 383, 203], [576, 3, 352, 476, 663], [1069, 3, 408, 476, 1146],
      [74, 485, 328, 526, 227], [493, 513, 486, 479, 736], [1023, 485, 466, 526, 1251]
    ]
  },
  {
    key: 'nut-popcorn-bars', center: 418, trim: '#739328', frames: [
      [48, 77, 424, 403, 165], [504, 30, 517, 455, 723], [1043, 4, 440, 492, 1198],
      [12, 491, 434, 512, 155], [470, 513, 474, 497, 719], [980, 497, 539, 514, 1272]
    ]
  },
  {
    key: 'waffle-popcorn-cones', center: 379, trim: '#9753b7', frames: [
      [42, 23, 412, 432, 395], [546, 20, 448, 446, 759], [1057, 15, 419, 458, 1226],
      [50, 477, 388, 529, 236], [461, 504, 500, 502, 704], [1003, 477, 484, 533, 1219]
    ]
  },
  {
    key: 'chocolate-popcorn-squares', center: 411, trim: '#8d2637', frames: [
      [80, 33, 381, 458, 194], [526, 13, 429, 476, 713], [1051, 6, 419, 493, 1180],
      [42, 506, 387, 491, 252], [450, 534, 464, 462, 652], [952, 514, 564, 481, 1221]
    ]
  }
];
export const building = (id: number, level: number) => 'machine' + id + '-' + level;
export const food = (id: number, level: number) => 'food' + id + '-' + level;
export const project = (x: number, y: number): Point => [x - .21 * y, .075 * x + .91 * y];
export const unproject = (x: number, y: number): Point => [(.91 * x + .21 * y) / .92575, (y - .075 * x) / .92575];
export const storeArt = (level: number) => ['prop0', 'icon15', 'barn0', 'warehouse', 'warehouse', 'warehouse'][level - 1];
export const packArt = (level: number) => level >= 4 ? 'packing' : 'm3';

export const names = ['黄油爆米花', '焦糖爆米花', '草莓爆米花球', '坚果爆米花棒', '华夫爆米花脆筒', '巧克力爆米花方', '包装中心', '成品仓库'];
export const brief = ['黄油', '焦糖', '草莓球', '坚果棒', '华夫筒', '巧克力方', '包装', '仓库'];
export const models = [
  ['手摇铜锅', '电动搅拌锅', '卧式滚筒机', '热风爆花塔', '双滚筒机', '全自动爆花机'],
  ['手摇淋糖锅', '旋桨淋糖机', '滚筒裹糖机', '焦糖瀑布塔', '双炉熬糖机', '行星裹糖机'],
  ['手压球模', '果浆压球机', '转盘搓球机', '螺旋滚圆机', '双缸淋酱机', '花盘裱花机'],
  ['手压模台', '手摇压辊', '螺旋压棒机', '双辊压片机', '自动切棒机', '多辊压棒机'],
  ['华夫烤盘', '手摇卷筒机', '双筒烘炉', '旋转灌装机', '双炉卷筒机', '星月灌装轮'],
  ['手压方模', '巧克力浇模机', '夹心压合机', '双仓浇注机', '巧克力淋幕机', '全自动成型机'],
  ['单机包装', '装箱台', '封装机', '装箱车间', '自动装箱机', '双机联动包装'],
  ['木箱收货区', '周转货箱', '独立仓房', '货车配送', '双仓联运', '双车配送']
];
export const fullFactory = (level: number): number[] => Array(names.length).fill(level);
export const preset = [
  [1, 0, 0, 0, 0, 0, 1, 1],
  [5, 3, 2, 0, 0, 0, 3, 3],
  [5, 5, 4, 5, 4, 4, 4, 4],
  fullFactory(maxLevel)
];

export const rows = [0, -660, -1320];
export const PACK = 258, merge = 133, packLeft = -408, drop = 397, warehouse = drop + 155;
const storageWidth = [265, 305, 344, 410, 623, 623];
function workshop(id: number, lv: number, y: number) {
  const s = id % 2 ? 1 : -1, spec = recipes[id], name = building(id, lv);
  const { center } = spec, front = -139;
  const [left, , sw, sh, port] = spec.frames[lv - 1];
  // Scale by area so a tall tower and a wide roller feel similarly sized.
  // The height cap keeps the row above clear even at maximum level.
  const size = [211, 239, 267, 301, 337, 378][lv - 1];
  const w = Math.min(size * Math.sqrt(sw / sh), 375 * sw / sh);
  const h = w * sh / sw;
  const width = Math.max(535, center + w / 2 + 46);
  const pot = [111, 117, 122, 126, 132, 144][lv - 1];
  // Art faces the viewer on both banks. Only the belt's local X axis flips.
  const exit = center + s * w * ((port - left) / sw - .5);
  const path = route([[exit, front - 13], [exit, 0], [0, 0]]);
  const belt = 56;
  return { id, lv, s, y, name, w, h, center, front, width, path, pot, spec, belt };
}

export type Line = ReturnType<typeof workshop>;
export type Plot = Pick<Line, 'id' | 's' | 'y' | 'center' | 'width'> & { lv: 0 };
export type Target = { id: number; x: number; y: number; w: number; h: number; primary: boolean };
export type Room = ReturnType<typeof layout>;
export type Change = { id: number; from: number; age: number };

export function layout(levels: readonly number[]) {
  if (levels.length !== recipes.length + 2 || levels.some((lv, id) =>
    !Number.isInteger(lv) || lv < (id > 0 && id < recipes.length ? 0 : 1) || lv > maxLevel))
    throw new RangeError('已建设施的等级须在 1 至 ' + maxLevel + ' 之间');
  const count = levels.slice(0, 6).filter(Boolean).length;
  if (levels.slice(0, count).some(lv => !lv)) throw new RangeError('产线须按顺序建设');
  const top = rows[Math.floor((count - 1) / 2)];
  const pack = levels[6], store = levels[7];
  const end = drop + storageWidth[store - 1];
  const lines: (Line | Plot)[] = [], targets: Target[] = [];
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  function include(x: number, y: number, extra = 0, width = 0) {
    const [px, py] = project(x, y);
    bounds.minX = Math.min(bounds.minX, px - width / 2);
    bounds.minY = Math.min(bounds.minY, py - extra);
    bounds.maxX = Math.max(bounds.maxX, px + width / 2);
    bounds.maxY = Math.max(bounds.maxY, py);
  }
  function target(id: number, x: number, y: number, w: number, h: number, primary = true) {
    const [px, py] = project(x, y);
    targets.push({ id, x: px, y: py, w, h, primary });
    include(x, y, h + 10, w);
  }
  // Reserve a little air above the initial line for its upgrade animation.
  include(-recipes[0].center, -150, 245);
  for (let id = 0; id < Math.min(6, count + 1); id++) {
    const s = id % 2 ? 1 : -1, y = rows[Math.floor(id / 2)], lv = levels[id];
    if (!lv) {
      const { center } = recipes[id];
      lines.push({ id, s, y, lv: 0, center, width: center + 155 });
      target(id, s * center, y - 45, 310, 217);
      include(s * (center + 155), y - 262);
      continue;
    }
    const line = workshop(id, lv, y);
    lines.push(line);
    const { width, center, front, w, h, pot } = line;
    target(id, s * center, y + front, w, h);
    target(id, s * merge, y, pot, pot * .92, false);
    for (const v of [-277, 78]) include(s * width, y + v);
  }
  const packW = pack >= 4 ? 243 : 167 + pack * 8;
  target(6, 0, PACK, packW, packW * .95);
  target(7, warehouse, PACK + 15, store < 3 ? 165 : 226, store < 3 ? 125 : 214);
  if (pack === 2 || pack === 3) target(6, -152, PACK - 19, 95, 95, false);
  if (pack >= 3) target(6, drop - 126, PACK, 130, 129, false);
  if (pack >= 4) target(6, -250, PACK, pack === maxLevel ? 199 : 147, pack === maxLevel ? 198 : 152, false);
  if (pack >= 5) target(6, 129, PACK, 104, 104, false);
  if (store === 2) target(7, warehouse + 87, PACK + 48, 101, 101, false);
  if (store >= 5) target(7, warehouse + 220, PACK + 12, 208, 187, false);
  for (const u of [packLeft, end]) for (const v of [103, 360]) include(u, v);
  return { levels, count, top, rows, lines, pack, packW, store, packLeft, warehouse, drop, end, targets, bounds };
}

// Smooth the corners once. Belt slats, the construction sweep and the goods all
// use the resulting arc lengths, including on mirrored conveyors.
function route(nodes: Point[]) {
  const points: { x: number; y: number; d: number }[] = [];
  let length = 0;
  function append([x, y]: Point) {
    const p = points[points.length - 1];
    if (p) length += Math.hypot(x - p.x, y - p.y);
    points.push({ x, y, d: length });
  }
  append(nodes[0]);
  for (let i = 1; i < nodes.length - 1; i++) {
    const [x, y] = nodes[i], [ax, ay] = nodes[i - 1], [bx, by] = nodes[i + 1];
    const r = Math.min(46, Math.hypot(ax - x, ay - y) * .48, Math.hypot(bx - x, by - y) * .48);
    for (let j = 0; j <= 10; j++) {
      const t = j / 10;
      append([x + r * (Math.sign(ax - x) * (1 - t) ** 2 + Math.sign(bx - x) * t * t),
      y + r * (Math.sign(ay - y) * (1 - t) ** 2 + Math.sign(by - y) * t * t)]);
    }
  }
  append(nodes[nodes.length - 1]);
  function at(d: number): Point {
    let i = 1;
    while (i < points.length - 1 && points[i].d < d) i++;
    const a = points[i - 1], b = points[i];
    const t = Math.max(0, Math.min(1, (d - a.d) / (b.d - a.d)));
    return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
  }
  return { points, length, at };
}
