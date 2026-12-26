// Shared by the offline atlas baker, the scene and the pointer hit tests.
export const maxLevel = 6;
export type Point = [number, number];
type Recipe = {
  key: string;
  trim: string;
  frames: [number, number, number, number][];
};

// Original PNG frame rectangles, in upgrade order.
export const recipes: Recipe[] = [
  {
    key: 'butter-popcorn', trim: '#c83422', frames: [
      [75, 142, 424, 301], [509, 1, 429, 452], [1037, 4, 444, 447],
      [61, 461, 331, 529], [396, 473, 518, 512], [941, 470, 560, 518]
    ]
  },
  {
    key: 'caramel-popcorn', trim: '#138a74', frames: [
      [76, 0, 387, 465], [521, 3, 447, 463], [1065, 2, 405, 459],
      [29, 468, 432, 536], [498, 491, 482, 513], [1004, 468, 510, 538]
    ]
  },
  {
    key: 'strawberry-popcorn-balls', trim: '#dc477c', frames: [
      [68, 93, 402, 383], [576, 3, 352, 476], [1069, 3, 408, 476],
      [74, 485, 328, 526], [493, 513, 486, 479], [1023, 485, 466, 526]
    ]
  },
  {
    key: 'nut-popcorn-bars', trim: '#739328', frames: [
      [48, 77, 424, 403], [504, 30, 517, 455], [1043, 4, 440, 492],
      [12, 491, 434, 512], [470, 513, 474, 497], [980, 497, 539, 514]
    ]
  },
  {
    key: 'waffle-popcorn-cones', trim: '#9753b7', frames: [
      [42, 23, 412, 432], [546, 20, 448, 446], [1057, 15, 419, 458],
      [50, 477, 388, 529], [461, 504, 500, 502], [1003, 477, 484, 533]
    ]
  },
  {
    key: 'chocolate-popcorn-squares', trim: '#8d2637', frames: [
      [80, 33, 381, 458], [526, 13, 429, 476], [1051, 6, 419, 493],
      [42, 506, 387, 491], [450, 534, 464, 462], [952, 514, 564, 481]
    ]
  }
];
export const building = (id: number, level: number) => 'machine' + id + '-' + level;
export const ricePress = (flavour: number, tier: number) => 'press' + flavour + '-' + tier;
export const riceCake = (flavour: number, grade: number) => 'rice' + flavour + '-' + grade;

// Coordinates are shared by the texture baker, the transport scheduler and hit testing.
// Stage is zero-based. The initial building ends just beyond the common aisle.
export const bounds = [
  [-730, 0, 170, 1050], [-730, 0, 730, 1120],
  [-965, 0, 965, 1150], [-1010, 18, 1010, 1398]
];
export const capacityByStage = [2, 6, 10, 12];
export const sides = [[2, 0], [4, 2], [5, 5], [6, 6]];
export const sign = (series: number) => series ? 1 : -1;
export const seriesOf = (id: number) => id < 2 || id >= 14 ? id % 2 : id >= 8 ? 1 : 0;
export const flavour = (id: number) => (id - 2) % 6;
export const storeModel = (id: number) => id === 18 ? 'granary' : 'shipping';

// Shared machines change housing at the same speed as their upgraded plinth.
export const deluxeEquipment = (id: number, speed: number) =>
  (id < 2 || id === 14 || id === 15) && speed >= (id === 0 ? 4 : 6);

// Motor speed determines the machine, never the grade of the food on its tray.
export function machineModel(id: number, speed: number) {
  if (id < 2 || id === 14 || id === 15) {
    const name = id === 0 ? 'popper' : id === 1 ? 'steamer' : id === 14 ? 'bucketPack' : 'ricePack';
    return deluxeEquipment(id, speed) ? name + 'Deluxe' : name;
  }
  const tier = Math.min(maxLevel, 1 + Math.floor(speed / 2));
  return seriesOf(id) ? ricePress(flavour(id), tier) : building(flavour(id), tier);
}
const angle = (i: number) => .36 + i * .48;
const columns = [335, 565, 565, 335, 795];
function ellipse(s: number, t: number, rx: number, ry: number): Point {
  return [sign(s) * rx * Math.sin(t), 708 - ry * Math.cos(t)];
}
export function location(stage: number, id: number): Point {
  const s = seriesOf(id), side = sign(s), ring = stage === 3;
  if (id === 18) return [0, ring ? 123 : 112];
  if (id === 19) return [0, ring ? 1280 : 909];
  if (id < 2) return ring ? [side * 135, 748] : [side * 110, 334];
  if (id >= 14) return ring ? [side * 147, 1089] : [side * 145, 708];
  const i = flavour(id);
  if (!ring) return [side * columns[i], i === 2 || i === 3 ? 781 : 334];
  const site = ellipse(s, angle(i), 862, 566);
  // The middle pair share a column. Leave room for the lower sign below
  // the upper machine's deluxe base, even at minimum zoom.
  if (i === 3) site[1] += 27;
  return site;
}

export function route(nodes: Point[]) {
  let length = 0;
  const points = nodes.map(([x,y],i) => {
    if (i) length += Math.hypot(x - nodes[i-1][0], y - nodes[i-1][1]);
    return {x,y,d:length};
  });
  function at(distance: number): Point {
    const d = Math.min(length, Math.max(0, distance));
    let lo = 0, hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid].d < d) lo = mid; else hi = mid;
    }
    const a = points[lo], b = points[hi], k = (d - a.d) / (b.d - a.d || 1);
    return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k];
  }
  return {length,points,at};
}

function makeLine(stage: number, series: number) {
  const side = sign(series), count = sides[stage][series];
  const ports = Array<number>(6).fill(-1);
  let path: ReturnType<typeof route>;
  if (stage === 3) {
    // Fixed angular samples put the six junctions exactly on the rendered arc.
    const nodes = Array.from({length:137}, (_, i) => ellipse(series, .24 + .02*i, 625, 405));
    path = route(nodes);
    for (let i = 0; i < count; i++) ports[i] = path.length - path.points[6 + 24*i].d;
  } else {
    const x = count === 5 ? 840 : 610;
    const nodes: Point[] = [[side*x,518]];
    for (let i = 0; i <= 16; i++) {
      const t = Math.PI * i / 32;
      nodes.push([side * (205 - 60 * Math.sin(t)), 578 - 60 * Math.cos(t)]);
    }
    nodes.push([side*145,647]);
    path = route(nodes);
    for (let i = 0; i < count; i++) ports[i] = path.length - (x - columns[i]);
  }
  return {...path, ports};
}
const lines = bounds.map((_,i) => [makeLine(i,0),makeLine(i,1)]);
export function lineLayout(stage: number, series: number) { return lines[stage][series]; }
