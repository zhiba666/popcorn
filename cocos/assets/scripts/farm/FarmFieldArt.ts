import type { SkinAtlas } from '../Decor';
import { W } from '../Viewport';
import { harvestKinds } from './Farm';
import { cropSizes, pivots } from './FarmData';
import { fields, gridIndex } from './FarmMap';
import { orchardArt } from './FarmOrchard';
import { registerRows } from './FarmRows';
import type { Brush } from './FarmSprites';

type Rect = [number, number, number, number];
type Field = typeof fields[number];
type Frame = { id: string; x: number; y: number; w: number; h: number; flip: boolean; crop?: Rect };

// Extra crops load once the first non-corn field opens. All UI icons stay in the base bundle.
export const extraFarmPages = new Set(['district-land', 'rice-land', 'field-harvest']);

// One ingredient is shared by every flight, worker, basket and
// inventory indicator. Other screens can load without the farm bundle.
export const fieldArt: SkinAtlas = {
  farmWood: { page: 'farm-hud', rect: [4, 4, 112, 120], corner: 54 },
  farmToast: { page: 'farm-hud', rect: [4, 128, 76, 84], corner: 36 },
  ...orchardArt,
  rgTurf:    { page: 'district-land', rect: [0, 0, 384, 512] },
  nutTurf:   { page: 'district-land', rect: [384, 0, 384, 512] },
  cocoaTurf: { page: 'district-land', rect: [768, 0, 384, 512] },
  caneSoil:  { page: 'district-land', rect: [0, 512, 384, 512] },
  berrySoil: { page: 'district-land', rect: [384, 512, 384, 512] },
  wheatSoil: { page: 'district-land', rect: [768, 512, 384, 512] },
};
export const milkOffset = { x: 61, y: -28 };
const ingredients = ['corn', 'milk', 'cane', 'nut', 'wheat', 'cocoa', 'rice', 'farm55', 'farm50', 'caneChip', 'farm48', 'berry'];
ingredients.forEach((name, i) => {
  const area = harvestKinds.findIndex(kind => kind === name);
  fieldArt[area < 0 ? name : 'farmCrop' + area] = {
    page: 'ingredients', rect: [i % 4 * 192, Math.floor(i / 4) * 192, 192, 192],
  };
});

const riceArea = harvestKinds.indexOf('rice');

// Seven source plots still determine the strip dimensions and atlas offsets.
// World coordinates and inventory use the eight-area order, with rice inserted.
export function stripId(area: number, ripe: boolean) {
  return 'row' + (area > riceArea ? area - 1 : area) + (ripe ? 'ripe' : 'cut');
}

const rows = new Map<string, Field>();
const trees = new Map<string, Field>();
const beds: Field[] = [];

// Each four-plant strip doubles as four individual sprites for harvesting.
function registerStrip(id: string, page: string, x: number, y: number, cell: number, h: number) {
  fieldArt[id] = { page, rect: [x, y, 4 * cell, h] };
  for (let i = 0; i < 4; i++) fieldArt[id + '-' + i] = { page, rect: [x + i * cell, y, cell, h] };
}

for (let v = 0; v < 3; v++) {
  const page = 'rice-stalks';
  registerStrip('riceRipe' + v, page, 6, 6 + v * 110, 100, 110);
  registerStrip('riceCut' + v, page, 6, 342 + v * 34, 100, 34);
  if (v < 2) fieldArt['riceSprout' + v] = { page, rect: [6 + v * 100, 450, 100, 84] };
}

registerRows(registerStrip, fieldArt);
for (let v = 0; v < 3; v++) {
  const page = 'corn-stalks';
  const ripe = stripId(0, true) + v, cut = stripId(0, false) + v;
  registerStrip(ripe, page, 6, 6 + v * 154, 100, 154);
  registerStrip(cut, page, 6, 474 + v * 42, 100, 42);
  fieldArt['cornSprout' + v] = { page, rect: [6 + v * 100, 606, 100, 84] };
}

// Resolve legacy plant identifiers to the current planting grids. Corn, cane
// and wheat share rgStubble and are distinguished by their cut widths.
for (const field of fields) {
  const { area, crop } = field, kind = harvestKinds[area];
  if (kind === 'milk' || kind === 'rice') continue;
  if (kind === 'nut' || kind === 'cocoa') {
    trees.set(crop.ripe, field);
    trees.set(crop.cut, field);
  } else {
    beds.push(field);
    rows.set(stripId(area, true), field);
    rows.set(stripId(area, false), field);
    rows.set(crop.ripe, field);
    if (kind === 'berry') rows.set(crop.cut, field);
  }
}

// Align the head with the neck joint as the cow nods.
function cowPart(x: number, y: number, w: number, angle: number, flip: boolean, rect: Rect): Frame {
  const [u, , width] = rect, scale = w / width, side = flip ? -1 : 1;
  if (u === 0) return { id: 'cowBody', x: x + side * (160 - width) * scale / 2, y, w: 160 * scale, h: 123 * scale, flip };
  const dx = -8 * side * scale, dy = 10 * scale, c = Math.cos(angle), s = Math.sin(angle);
  return { id: 'cowHead', x: x + dx * c - dy * s, y: y + dx * s + dy * c, w: 94 * scale, h: 79 * scale, flip };
}

export function fieldFrame(id: string, x: number, y: number, w: number, h: number,
                           angle = 0, flip = false, crop?: Rect): Frame | undefined {
  if (crop && id === 'rgCow') return cowPart(x, y, w, angle, flip, crop);
  const tree = trees.get(id);
  if (tree) {
    const [width, height] = cropSizes[id];
    const [, top, , partHeight] = crop ?? [0, 0, width, height];
    const rootY = y + (height * pivots[id][1] - top - partHeight / 2) * h / partHeight;
    const { row, col } = gridIndex(tree.area, x, rootY);
    return { id: id + ((row * 13 ^ col * 7) % 3), x, y, w, h, flip, crop };
  }
  const field = id === 'rgStubble' ? beds.find(f => f.crop.cut === id && f.crop.cutWidth === w) : rows.get(id);
  if (!field) return;
  const { plot, area } = field;
  const strip = id.startsWith('row'), ripe = id === field.crop.ripe || id === stripId(area, true);
  const offset = strip ? h / 2 : (pivots[id][1] - .5) * h;
  const { row, col } = gridIndex(area, x - offset * Math.sin(angle), y + offset * Math.cos(angle));
  const variation = ((row * 13) ^ (Math.floor(col / 4) * 7)) % 3;
  const key = stripId(area, ripe) + variation;
  const size = ripe ? field.crop.width : field.crop.cutWidth;
  return { id: strip ? key : key + '-' + col % 4, x, y, h, w: strip ? 4 * plot.dx : w * plot.dx / size, flip: false };
}

// The camera affects the world only. Controls stay in screen coordinates.
export const defaultFarmScale = .64;
type WorldView = { scale: number; ox: number; oy: number; height: number; bleed: number; previews?: ReadonlySet<string> };
export function farmBrush(p: Brush, clip?: WorldView): Brush {
  const scale = clip?.scale ?? 1;
  const ox = clip?.ox ?? 0, oy = clip?.oy ?? 0;
  const right = W / scale, bottom = clip ? clip.height / scale : Infinity;
  const top = clip ? -clip.bleed / scale : -Infinity;
  const outside = (x: number, y: number, rx: number, ry: number) =>
    x + rx < 0 || x - rx > right || y + ry < top || y - ry > bottom;
  return {
    art(sheet, i, x, y, w, h = w, alpha, flip) {
      if (clip && outside(x, y, w / 2, h / 2)) return;
      const id = sheet === 'harvest' ? 'farmCrop' + (i - 72) : sheet + i;
      if (fieldArt[id]) p.image(id, x * scale, y * scale, w * scale, h * scale, alpha, 0, flip);
      else p.art(sheet, i, x * scale, y * scale, w * scale, h * scale, alpha, flip);
    },
    image(id, x, y, w, h, alpha, angle, flip, slice, crop) {
      const frame = fieldFrame(id, x - ox, y - oy, w, h, angle, flip, crop);
      if (frame) {
        ({id, w, h, flip, crop} = frame);
        x = frame.x + ox;
        y = frame.y + oy;
      } else if (id.startsWith('riceSprout') || id.startsWith('riceCut') && id.includes('-') ||
                 id.startsWith('riceRipe') && id.includes('-')) {
        // Single stalks share the same spacing as the batched four-stalk strip.
        w *= fields[riceArea].plot.dx / 50;
      }
      // Cull the final frame, after applying pivots and row substitutions.
      // A rotating blade or rotor can extend beyond the unrotated bounds.
      if (clip) {
        const radius = angle ? Math.hypot(w, h) / 2 : 0;
        if (outside(x, y, radius || w / 2, radius || h / 2)) return;
      }
      if (clip?.previews?.has(id)) {
        id += 'Preview';
        if (crop) {
          // Match adjacent edges during the eight-strip reclamation animation.
          const [u,v,a,b] = crop, l = Math.round(u/4), t = Math.round(v/4);
          crop = [l,t,Math.round((u+a)/4)-l,Math.round((v+b)/4)-t];
        }
      }
      const corner = fieldArt[id]?.corner;
      if (corner) slice = [corner, corner, Math.min(.5, Math.min(w, h) / (2 * corner + 8)) * corner * scale];
      else if (slice && scale !== 1) slice = [slice[0], slice[1], slice[2] * scale];
      p.image(id, x * scale, y * scale, w * scale, h * scale, alpha, angle, flip, slice, crop);
    },
    text(label, x, y, size, color, bold, align, width) {
      if (clip && outside(x, y, width ?? size * label.length, size)) return;
      p.text(label, x * scale, y * scale, Math.round(size * scale), color, bold, align, width && width * scale);
    },
    box(x, y, w, h, r, color) {
      if (clip && (x + w < 0 || y + h < top || x > right || y > bottom)) return;
      p.box(x * scale, y * scale, w * scale, h * scale, r * scale, color);
    },
    path(points, color, width) {
      p.path?.(scale === 1 ? points : points.map(([x, y]) => [x * scale, y * scale]), color, width * scale);
    },
  };
}
