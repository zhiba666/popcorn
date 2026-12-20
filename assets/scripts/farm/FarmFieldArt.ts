import type { SkinAtlas } from '../Decor';
import { harvestKinds } from './Farm';
import { farmArt, pivots, terrain } from './FarmData';
import type { Brush } from './FarmSprites';

type Rect = [number, number, number, number];
type Field = typeof terrain.fields[number];
type Frame = { id: string; x: number; y: number; w: number; h: number; flip: boolean; crop?: Rect };

export const stationArt = {
  active: 'stationActive', basket: 'stationBasket', team: 'stationTeam', label: 'stationLabel',
};

// These textures only appear after the corresponding fields have been cleared.
export const extraFarmPages = new Set(['orchard', 'pasture', 'strawberry', 'strawberry-soil']);

// One ingredient is shared by every flight, field sign, worker, basket and
// inventory indicator. Other screens can load without the farm bundle.
export const fieldArt: Record<string, SkinAtlas[string] & { corner?: number }> = {
  farmWood: { page: 'farm-hud', rect: [640, 4, 112, 120], corner: 54 },
  farmSlot: { page: 'farm-hud', rect: [444, 520, 72, 80], corner: 34 },
  farmLit: { page: 'farm-hud', rect: [520, 520, 72, 80], corner: 34 },
  farmToast: { page: 'farm-hud', rect: [364, 520, 76, 84], corner: 36 },
  farmRound: { page: 'farm-hud', rect: [756, 4, 112, 112] },
  farmPlus: { page: 'farm-hud', rect: [1656, 4, 96, 96] },
  farmMinus: { page: 'farm-hud', rect: [1756, 4, 96, 96] },
  farmFit: { page: 'farm-hud', rect: [1856, 4, 96, 96] },
  farmVignette: { page: 'farm-hud', rect: [4, 4, 512, 512] },
  farm36: { page: 'stations', rect: [0, 0, 256, 256] },
  [stationArt.active]: { page: 'stations', rect: [256, 0, 256, 256] },
  // The construction plans use wooden planks, stone columns and an iron frame.
  harvest61: { page: 'stations', rect: [0, 256, 128, 128] },
  harvest66: { page: 'stations', rect: [128, 256, 128, 128] },
  harvest71: { page: 'stations', rect: [256, 256, 128, 128] },
  [stationArt.basket]: { page: 'stations', rect: [384, 256, 128, 128] },
  [stationArt.team]: { page: 'stations', rect: [0, 384, 176, 128] },
  [stationArt.label]: { page: 'stations', rect: [176, 384, 96, 96], corner: 44 },
  rgTurf: { page: 'pasture', rect: [0, 0, 1232, 668], corner: 200 },
  rgCow: { page: 'orchard', rect: [6, 346, 160, 123] },
  cowBody: { page: 'orchard', rect: [174, 346, 160, 123] },
  cowHead: { page: 'orchard', rect: [342, 346, 94, 79] },
};
// The first frame of each job also appears on hiring pads and the team card.
for (let i = 0; i < 4; i++) {
  fieldArt['harvest' + (88 + i)] = {
    page: 'workers', rect: [i % 2 * 128, Math.floor(i / 2) * 128, 128, 128],
  };
}
export const milkOffset = { x: 61, y: -28 };
const ingredients = ['corn', 'milk', 'cane', 'nut', 'wheat', 'cocoa', 'rgSprout', 'farm55', 'farm50', 'caneChip', 'farm48', 'berry'];
ingredients.forEach((name, i) => {
  const area = harvestKinds.findIndex(kind => kind === name);
  fieldArt[area < 0 ? name : 'harvest' + (72 + area)] = {
    page: 'ingredients', rect: [i % 4 * 192, Math.floor(i / 4) * 192, 192, 192],
  };
});

const rows = new Map<string, Field>();
const trees = new Map<string, Field>();
const beds: Field[] = [];
const furrows: Record<string, Rect> = {
  corn: [0, 4, 960, 780], cane: [0, 792, 960, 420], wheat: [0, 1220, 960, 472],
  berry: [0, 0, 1024, 808],
};

// Each four-plant strip doubles as four individual sprites for harvesting.
// Corn, sugarcane and wheat share a stubble ID in the original atlas.
let stripTop = 6;
for (const field of terrain.fields) {
  const { area, crop, plot } = field, kind = harvestKinds[area];
  if (kind === 'milk') continue;
  if (kind === 'nut' || kind === 'cocoa') {
    for (const id of [crop.ripe, crop.cut]) {
      trees.set(id, field);
      const [, , w, h] = farmArt[id].rect;
      for (let v = 0; v < 3; v++) {
        fieldArt[id + v] = { page: 'orchard',
          rect: [(id === crop.ripe ? 6 : 174) + v * 336, kind === 'nut' ? 6 : 174, w, h] };
      }
    }
    continue;
  }
  const berry = kind === 'berry';
  beds.push(field);
  fieldArt[kind + 'Soil'] = { page: berry ? 'strawberry-soil' : 'furrows', rect: furrows[kind] };
  const cell = berry ? 100 : Math.round(plot.dx * 1.5);
  for (const ripe of [true, false]) {
    const key = 'row' + area + (ripe ? 'ripe' : 'cut');
    rows.set(key, field);
    if (ripe || berry) rows.set(ripe ? crop.ripe : crop.cut, field);
    const h = berry ? (ripe ? 104 : 100) : Math.round(farmArt[key].rect[3] * 1.5);
    const top = berry ? (ripe ? 8 : 324) : stripTop;
    const x = berry ? 12 : 6, page = berry ? 'strawberry' : 'stalks';
    for (let v = 0; v < 3; v++) {
      const y = top + v * h;
      fieldArt[key + v] = { page, rect: [x, y, 4 * cell, h] };
      for (let i = 0; i < 4; i++)
        fieldArt[key + v + '-' + i] = { page, rect: [x + i * cell, y, cell, h] };
    }
    if (!berry) stripTop += h * 3 + 6;
  }
}

// The new cow has a single body and a complete head. Keep the old neck joint
// and turn angle, ignoring the two extra slices used by the original body.
function cowPart(x: number, y: number, w: number, angle: number, flip: boolean, rect: Rect): Frame | null {
  const [u, v, width] = rect, scale = w / width, side = flip ? -1 : 1;
  if (v !== 0) return null;
  if (u === 0) return { id: 'cowBody', x: x + side * (160 - width) * scale / 2, y, w: 160 * scale, h: 123 * scale, flip };
  const dx = -8 * side * scale, dy = 10 * scale, c = Math.cos(angle), s = Math.sin(angle);
  return { id: 'cowHead', x: x + dx * c - dy * s, y: y + dx * s + dy * c, w: 94 * scale, h: 79 * scale, flip };
}

// The shared farm renderer sends screen-relative centers. Use the root in
// world space to keep the same plant through swaying, cutting and batching.
export function fieldFrame(id: string, x: number, y: number, w: number, h: number,
                           angle = 0, flip = false, crop?: Rect): Frame | null | undefined {
  if (id === 'rgSoil') {
    const bed = beds.find(f => {
      const [left, top, width, height] = f.ground[2].world;
      return Math.abs(x - left - width / 2) < 1 && Math.abs(y - top - height / 2) < 1;
    });
    if (!bed) return;
    const { plot, area } = bed, kind = harvestKinds[area];
    if (kind !== 'berry') h = (plot.rows + .75) * plot.dy;
    const top = plot.top - (kind === 'berry' ? 84 : plot.dy * 1.3);
    return { id: kind + 'Soil', x, y: top + h / 2, w, h, flip: false };
  }
  if (crop && id === 'rgCow') return cowPart(x, y, w, angle, flip, crop);
  if (crop && id === 'rgCane') return { id: 'caneChip', x, y, w, h, flip };
  const tree = trees.get(id);
  if (tree) {
    const { plot } = tree;
    const [, , width, height] = farmArt[id].rect;
    const [, top, , partHeight] = crop ?? [0, 0, width, height];
    const rootY = y + (height * pivots[id][1] - top - partHeight / 2) * h / partHeight;
    const row = Math.round((rootY - plot.top) / plot.dy);
    const col = Math.round((x - plot.left - row % 2 * plot.oddRowShiftX) / plot.dx);
    return { id: id + ((row * 13 ^ col * 7) % 3), x, y, w, h, flip, crop };
  }
  const field = id === 'rgStubble' ? beds.find(f => f.crop.cut === id && f.crop.cutWidth === w) : rows.get(id);
  if (!field) return;
  const { plot, area } = field;
  const strip = id.startsWith('row'), ripe = id === field.crop.ripe || id === 'row' + area + 'ripe';
  const offset = strip ? h / 2 : (pivots[id][1] - .5) * h;
  const row = Math.round((y + offset * Math.cos(angle) - plot.top) / plot.dy);
  const start = plot.left + row % 2 * plot.oddRowShiftX;
  const col = Math.round((x - offset * Math.sin(angle) - start) / plot.dx - (strip ? 1.5 : 0));
  const variation = ((row * 13) ^ (Math.floor(col / 4) * 7)) % 3;
  const key = 'row' + area + (ripe ? 'ripe' : 'cut') + variation;
  const size = ripe ? field.crop.width : field.crop.cutWidth;
  return { id: strip ? key : key + '-' + col % 4, x, y, h, w: strip ? 4 * plot.dx : w * plot.dx / size, flip: false };
}

// Only the world zooms. Draw the controls and team card with the same frames
// at the fixed game scale, keeping all touches in viewport coordinates.
export function farmBrush(p: Brush, scale = 1, ox = 0, oy = 0): Brush {
  return {
    art(sheet, i, x, y, w, h = w, alpha, flip) {
      const id = sheet + i;
      if (fieldArt[id]) p.image(id, x * scale, y * scale, w * scale, h * scale, alpha, 0, flip);
      else p.art(sheet, i, x * scale, y * scale, w * scale, h * scale, alpha, flip);
    },
    image(id, x, y, w, h, alpha, angle, flip, slice, crop) {
      const frame = fieldFrame(id, x - ox, y - oy, w, h, angle, flip, crop);
      if (frame === null) return;
      if (frame) {
        ({id, w, h, flip, crop} = frame);
        x = frame.x + ox;
        y = frame.y + oy;
      }
      const corner = fieldArt[id]?.corner;
      if (corner) slice = [corner, corner, Math.min(.5, Math.min(w, h) / (2 * corner + 8)) * corner * scale];
      p.image(id, x * scale, y * scale, w * scale, h * scale, alpha, angle, flip, slice, crop);
    },
    text(label, x, y, size, color, bold, align, width) {
      p.text(label, x * scale, y * scale, Math.round(size * scale), color, bold, align, width && width * scale);
    },
    box(x, y, w, h, r, color) { p.box(x * scale, y * scale, w * scale, h * scale, r * scale, color); },
    path(points, color, width) {
      p.path?.(scale === 1 ? points : points.map(([x, y]) => [x * scale, y * scale]), color, width * scale);
    },
  };
}
