import type { SkinAtlas } from '../Decor';
import { W } from '../Viewport';
import { harvestKinds } from './Farm';
import { cropSizes, cropSkins, pivots } from './FarmData';
import { renderArt } from './FarmRenders';
import { fields, gridIndex } from './FarmMap';
import type { Brush } from './FarmSprites';

type Rect = [number, number, number, number];
export const fieldSkins = fields.map(field => ({ ...field, crop: cropSkins[harvestKinds[field.area]] }));
type Field = typeof fieldSkins[number];
type Frame = { id: string; x: number; y: number; w: number; h: number; flip: boolean; crop?: Rect };

// Later fields and their full-size machinery arrive together.
export const extraFarmPages = new Set(['district-land', 'rice-land', 'field-harvest', 'picking', 'production-line']);

// Inventory retains the shared icons. In-world crops use the matching Blender props.
export const fieldArt: SkinAtlas = {
  fullPack: { page: 'farm-hud', rect: [4, 4, 112, 116] },
  farmToast: { page: 'farm-hud', rect: [4, 128, 76, 84], corner: 36 },
  farm50: { page: 'farm-controls', rect: [756, 356, 64, 64] },
  farm55: { page: 'farm-controls', rect: [336, 332, 64, 64] },
  caneChip: { page: 'farm-controls', rect: [4, 448, 64, 64] },
};
export const milkOffset = { x: 61, y: -28 };
harvestKinds.forEach((_, i) => {
  fieldArt['farmCrop' + i] = { page: 'farm-controls', rect: [4 + 104 * i, 743, 96, 96] };
});

const riceArea = harvestKinds.indexOf('rice');

// Seven source plots still determine the strip dimensions and atlas offsets.
// World coordinates and inventory use the eight-area order, with rice inserted.
export function stripId(area: number, ripe: boolean) {
  return 'row' + (area > riceArea ? area - 1 : area) + (ripe ? 'ripe' : 'cut');
}

const rows = new Map<string, Field>();
const trees = new Map<string, Field>();

// The same four-plant strip supplies batch draws and individual swaying stems.
for (const [id, frame] of Object.entries(renderArt)) {
  if (frame.page !== 'corn-stalks' && frame.page !== 'field-harvest') continue;
  fieldArt[id] = frame;
  if (!/^(row\d+(ripe|cut)|rice(Ripe|Cut))\d+$/.test(id)) continue;
  const { page, rect: [x,y,w,h] } = frame, cell = w / 4;
  for (let i = 0; i < 4; i++) fieldArt[id + '-' + i] = { page, rect: [x + i * cell, y, cell, h] };
}

// Keep the planting grid fixed even when a single stem is resized or tilted.
for (const field of fieldSkins) {
  const { area, crop } = field, kind = harvestKinds[area];
  if (kind === 'milk' || kind === 'rice') continue;
  if (kind === 'nut' || kind === 'cocoa') {
    trees.set(crop.ripe, field);
    trees.set(crop.cut, field);
  } else {
    rows.set(stripId(area, true), field);
    rows.set(stripId(area, false), field);
    rows.set(crop.ripe, field);
    rows.set(crop.cut, field);
  }
}

export function treeVariant(row: number, col: number) {
  return ((row * 13) ^ (col * 7)) % 3;
}

export function fieldFrame(id: string, x: number, y: number, w: number, h: number,
                           angle = 0, flip = false, crop?: Rect): Frame | undefined {
  const tree = trees.get(id);
  if (tree) {
    const [width, height] = cropSizes[id];
    const [, top, , partHeight] = crop ?? [0, 0, width, height];
    const rootY = y + (height * pivots[id][1] - top - partHeight / 2) * h / partHeight;
    const { row, col } = gridIndex(tree.area, x - (rootY-y)*Math.sin(angle), y + (rootY-y)*Math.cos(angle));
    return { id: id + treeVariant(row, col), x, y, w, h, flip, crop };
  }
  const field = rows.get(id);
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
export const defaultFarmScale = .768;
type WorldView = { scale: number; ox: number; oy: number; height: number; bleed: number; previews?: ReadonlySet<string> };
export function farmBrush(p: Brush, clip?: WorldView): Brush {
  const scale = clip?.scale ?? 1;
  const ox = clip?.ox ?? 0, oy = clip?.oy ?? 0;
  const right = W / scale, bottom = clip ? clip.height / scale : Infinity;
  const top = clip ? -clip.bleed / scale : -Infinity;
  const outside = (x: number, y: number, rx: number, ry: number) =>
    x + rx < 0 || x - rx > right || y + ry < top || y - ry > bottom;
  return {
    labelOpacity(x, width) {
      if (!clip) return 1;
      // Fade the whole sign before any number can be cropped by the viewport.
      const edge = Math.min(x, right - x) - width / 2;
      const t = Math.min(1, Math.max(0, (edge * scale + 2) / 18));
      return t * t * (3 - 2 * t);
    },
    art(sheet, i, x, y, w, h = w, alpha, flip) {
      if (clip && outside(x, y, w / 2, h / 2)) return;
      if (clip && sheet === 'harvest' && harvestKinds[i - 72])
        return p.image(harvestKinds[i - 72] + 'Raw', x * scale, y * scale, w * scale, h * scale, alpha, 0, flip);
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
        if (crop) {
          // Match the edges of adjacent slices, including odd-sized plots.
          const [, , sw, sh] = renderArt[id].rect, [, , pw, ph] = renderArt[id + 'Preview'].rect;
          const [u,v,a,b] = crop, l = Math.round(u*pw/sw), t = Math.round(v*ph/sh);
          crop = [l,t,Math.round((u+a)*pw/sw)-l,Math.round((v+b)*ph/sh)-t];
        }
        id += 'Preview';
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
    reveal: p.reveal && ((points, width, draw) => {
      const polygon: [number, number][] = scale === 1 ? points : points.map(([x, y]) => [x * scale, y * scale]);
      p.reveal!(polygon, width * scale, inside => draw(farmBrush(inside, clip)));
    }),
    path(points, color, width) {
      p.path?.(scale === 1 ? points : points.map(([x, y]) => [x * scale, y * scale]), color, width * scale);
    },
  };
}
