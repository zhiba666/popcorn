import { brief, fullFactory, layout, maxLevel, models, preset, project, unproject } from './Layout';
import type { Change, Point, Room, Target } from './Layout';

export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export const plans = ['初始作坊', '三线扩建', '六线投产', '全部满级'];
type Camera = { x: number; y: number; scale: number };
type HistoryEntry = { room: Room; selected: number; camera: Camera; width: number; height: number };
export type Pin = { id: number; x: number; y: number; w: number; h: number; short: boolean; angle: number };

// HUD and camera share the same logical pixels, including in portrait and
// short landscape windows. All positions below use a top-left origin.
export function controls(width: number, height: number, count: number, clean: boolean) {
  const phone = width <= 540 && height > width, short = !phone && height <= 640;
  const small = width <= 830 || height <= 640, stacked = !short && width < 865;
  const gap = phone || short ? 9 : width < 1060 ? 14 : clamp(width * .02, 15, 32);
  const button = short || width < 359 ? 33 : phone ? 37 : small ? 39 : width < 1060 ? 42 : 47;
  const step = button + (small ? 6 : 9);
  const toolsY = gap + button / 2 + 3, rightX = width - gap - button / 2;
  const stageH = short ? 42 : small ? 49 : 57;
  const stageY = (stacked ? gap + (phone ? 56 : 62) : gap) + stageH / 2;
  const stageW = Math.min(width - 2 * gap, short ? Math.min(312, width - 2 * gap - button - 2 * step - 10) : stacked ? 390 : clamp(width * .385, 362, 548));
  const stageX = short && width < 730 ? gap + stageW / 2 : width * (stacked ? .5 : .524);
  const cardW = phone ? width - 20 : short ? Math.min(340, width - 20) : small ? 408 : 526;
  const cardH = short ? 74 : small ? 94 : 114;
  const cardY = height - (short ? 9 : phone ? 14 : gap) - cardH / 2;
  const n = Math.min(6, count + 1) + 2;
  const tile = phone ? Math.min(36, (width - 94 - 7 * 5) / 8)
    : short ? clamp((height - 145) / 5 - 5, 25, 38) : clamp((height - 304) / 9 - 5, 33, 56);
  const pitch = tile + (small ? 5 : 7);
  const columns = phone ? n : short ? 2 : 1, rows = phone ? 1 : short ? Math.ceil(n / 2) : n;
  const railW = columns * pitch + (small ? 12 : 15), railH = rows * pitch + (small ? 12 : 19);
  const railY = phone ? cardY - cardH / 2 - railH / 2 - 12 : height * (stacked ? .52 : .49);
  const zoomY = phone ? cardY - cardH / 2 - step - button / 2 - 13 : height * .49;
  const left = clean ? 18 : phone ? 9 : gap + railW + 12;
  const right = clean ? width - 18 : phone ? width - 9 : width - gap - button - 12;
  const top = clean ? height * .06 : Math.max(stageY + stageH / 2, gap + (short ? 42 : small ? 56 : 75)) + (short ? 5 : 10);
  const bottom = clean ? height * .92 : (phone ? railY - railH / 2 : cardY - cardH / 2) - (short ? 8 : 14);
  const frame = { left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2 };
  return {
    width, height, phone, short, small, gap, button, step, toolsY, rightX, stageH, stageY, stageW, stageX,
    cardW, cardH, cardY, tile, pitch, rows, railW, railH, railY, zoomY, frame
  };
}

function markerPoint(room: Room, t: Target): Point {
  const line = room.lines[t.id];
  if (!line) return [t.x, t.y + 77];
  if (!line.lv) return [t.x, t.y - t.h - 11];
  return project(line.s * line.center, line.y + 81);
}

export class Preview {
  room: Room;
  hud!: ReturnType<typeof controls>;
  camera!: Camera;
  fit!: Camera;
  selected = 0;
  clean = false;
  paused: boolean;
  menu = false;
  time = 0;
  change?: Change;
  notice = '';
  private noticeTime = 0;
  private motion?: { from: Camera; to: Camera; elapsed: number };
  private history: HistoryEntry[] = [];

  constructor(width: number, height: number, readonly reduced = false, expanded = false) {
    this.room = layout(expanded ? preset[2] : fullFactory(1));
    this.paused = reduced;
    this.resize(width, height);
  }

  get canUndo() { return this.history.length > 0; }
  get minZoom() {
    // Keep the projected background covering the screen at the widest overview.
    const { width, height } = this.hud;
    return Math.min(this.fit.scale, Math.max(this.fit.scale * .66, width / 10500, height / 5450));
  }
  get maxZoom() { return Math.max(1.75, (this.hud.frame.right - this.hud.frame.left) / 360); }
  get moving() { return !!this.motion; }
  get view() {
    const { x, y, scale } = this.camera, frame = this.hud.frame;
    return { scale, dx: frame.x - x * scale, dy: frame.y - y * scale };
  }

  resize(width: number, height: number) {
    this.reframe(width, height);
    this.camera = { ...this.fit };
    this.motion = undefined;
  }

  private reframe(width = this.hud.width, height = this.hud.height) {
    const previous = this.hud?.frame;
    this.hud = controls(width, height, this.room.count, this.clean);
    const frame = this.hud.frame;
    // Toggling the HUD must never displace a machine under the pointer.
    if (previous && this.camera) {
      this.camera.x += (frame.x - previous.x) / this.camera.scale;
      this.camera.y += (frame.y - previous.y) / this.camera.scale;
    }
    const { left, right, top, bottom } = frame, { minX, minY, maxX, maxY } = this.room.bounds;
    const h = bottom - top, site = this.room.targets.find(t => !this.room.levels[t.id]);
    let scale = Math.min((right - left) / (maxX - minX), h / (maxY - minY)), y = (minY + maxY) / 2;
    if (site && !this.clean) {
      const anchor = markerPoint(this.room, site)[1], margin = this.hud.small ? 40 : 48;
      scale = Math.min(scale, (h - margin) / (maxY - anchor));
      y = Math.min(y, anchor + (h / 2 - margin) / Math.max(.06, scale));
    }
    this.fit = { x: (minX + maxX) / 2, y, scale: Math.max(.06, scale) };
  }

  private keepInRange(cam: Camera) {
    const b = this.room.bounds, { frame, width, height } = this.hud;
    const scale = clamp(cam.scale, this.minZoom, this.maxZoom);
    const left = Math.max(b.minX - 80, -5500 + frame.x / scale);
    const right = Math.min(b.maxX + 80, 5500 - (width - frame.x) / scale);
    const top = Math.max(b.minY - 80, -4100 + frame.y / scale);
    const bottom = Math.min(b.maxY + 80, 2500 - (height - frame.y) / scale);
    return { x: clamp(cam.x, left, right), y: clamp(cam.y, top, bottom), scale };
  }

  private moveTo(to: Camera) {
    const from = this.camera;
    if (this.reduced || (from.x === to.x && from.y === to.y && from.scale === to.scale)) {
      this.camera = to;
      this.motion = undefined;
    } else this.motion = { from, to, elapsed: 0 };
  }

  overview() { this.moveTo({ ...this.fit }); }

  private atOverview() {
    const cam = this.motion?.to || this.camera;
    return Math.abs(cam.scale - this.fit.scale) < .001 && Math.abs(cam.x - this.fit.x) < 1 && Math.abs(cam.y - this.fit.y) < 1;
  }

  private focus(id: number, closeUp = false) {
    const group = this.room.targets.filter(p => p.id === id), frame = this.hud.frame;
    const left = Math.min(...group.map(p => p.x - p.w * .5)), right = Math.max(...group.map(p => p.x + p.w * .5));
    const top = Math.min(...group.map(p => p.y - p.h));
    const bottom = Math.max(markerPoint(this.room, group[0])[1], ...group.map(p => p.y + p.h * .2));
    const w = frame.right - frame.left, h = frame.bottom - frame.top;
    if (closeUp) {
      const scale = Math.min(w / (right - left + 75), h / (bottom - top + 90), this.fit.scale * 3.5);
      this.moveTo(this.keepInRange({ x: (left + right) / 2, y: (top + bottom) / 2, scale }));
      return;
    }
    const scale = Math.min(this.camera.scale, w / (right - left), h / (bottom - top));
    const halfW = w / (2 * scale), halfH = h / (2 * scale);
    this.moveTo({
      scale, x: clamp(this.camera.x, right - halfW, left + halfW),
      y: clamp(this.camera.y, bottom - halfH, top + halfH)
    });
  }

  zoom(factor: number, x = this.hud.frame.x, y = this.hud.frame.y, toX = x, toY = y) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    this.motion = undefined;
    const cam = this.camera, frame = this.hud.frame;
    const scale = clamp(cam.scale * factor, this.minZoom, this.maxZoom);
    this.camera = this.keepInRange({
      scale, x: cam.x + (x - frame.x) / cam.scale - (toX - frame.x) / scale,
      y: cam.y + (y - frame.y) / cam.scale - (toY - frame.y) / scale
    });
  }

  toggleView() {
    this.clean = !this.clean;
    this.menu = false;
    this.motion = undefined;
    this.reframe();
  }

  private remember() {
    const { width, height } = this.hud;
    this.history.push({ room: this.room, selected: this.selected, camera: { ...this.camera }, width, height });
    if (this.history.length > 100) this.history.shift();
  }

  private message(text: string) {
    this.notice = text;
    this.noticeTime = 1.55;
  }

  select(id: number, fromRail = false) {
    if (!this.room.levels[id]) return this.upgrade(id);
    const closeUp = fromRail || this.selected === id;
    this.selected = id;
    if (closeUp) this.focus(id, true);
  }

  upgrade(id = this.selected) {
    const old = this.room.levels[id];
    if (old === undefined || old >= maxLevel || (!old && id !== this.room.count)) return;
    const allVisible = this.atOverview();
    this.remember();
    const levels = this.room.levels.slice();
    levels[id]++;
    this.selected = id;
    this.room = layout(levels);
    this.reframe();
    if (allVisible) this.overview();
    else this.focus(id);
    this.change = this.reduced ? undefined : { id, from: old, age: this.motion && !old ? -.22 : 0 };
    this.message(old ? brief[id] + ' ' + levels[id] + ' 级 · ' + models[id][old] : '建成' + brief[id] + '产线');
  }

  plan(index: number) { this.menu = false; this.replace(preset[index], false); }
  all(level: number) { this.replace(fullFactory(level), true); }

  private replace(levels: number[], keepFocus: boolean) {
    if (levels.every((lv, i) => lv === this.room.levels[i])) return this.overview();
    const next = layout(levels);
    const zoomed = keepFocus && this.room.count === 6 && !this.atOverview();
    this.remember();
    if (!levels[this.selected] || !keepFocus) this.selected = 0;
    this.room = next;
    this.change = undefined;
    this.reframe();
    if (zoomed) this.focus(this.selected, true);
    else this.overview();
    this.message('');
  }

  undo() {
    const previous = this.history.pop();
    if (!previous) return;
    this.selected = previous.selected;
    this.change = undefined;
    this.room = previous.room;
    this.reframe();
    if (previous.width === this.hud.width && previous.height === this.hud.height) this.moveTo(previous.camera);
    else this.overview();
    this.message('已撤销上一步');
  }

  tick(dt: number) {
    if (!this.paused) this.time += Math.min(.06, dt);
    if (this.notice && (this.noticeTime -= dt) <= 0) this.notice = '';
    if (this.motion) {
      const { from, to } = this.motion;
      const t = clamp((this.motion.elapsed += dt) / .46, 0, 1), a = t * t * (3 - 2 * t);
      this.camera = { x: from.x * (1 - a) + to.x * a, y: from.y * (1 - a) + to.y * a, scale: from.scale * (1 - a) + to.scale * a };
      if (t === 1) this.motion = undefined;
    }
    if (this.change && (this.change.age += dt) > (this.change.from ? 1.53 : 2.07)) this.change = undefined;
  }

  pick(x: number, y: number) {
    if (this.clean) return;
    const v = this.view, room = this.room;
    // Zoomed-out touch areas can overlap. Resolve the nearest device
    // before trying the conveyor and loading-dock fallback regions.
    let nearest: number | undefined, best = Infinity;
    for (const t of room.targets) {
      const dx = (x - v.dx - t.x * v.scale) / Math.max(16, t.w * v.scale * .52);
      const dy = (y - v.dy - (t.y - t.h * .43) * v.scale) / Math.max(16, t.h * v.scale * .55);
      const score = dx * dx + dy * dy;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && score < best) {
        best = score;
        nearest = t.id;
      }
    }
    if (nearest !== undefined) return nearest;
    const [u, z] = unproject((x - v.dx) / v.scale, (y - v.dy) / v.scale);
    if (z >= 97 && z <= 355 && u >= room.packLeft && u <= room.end) return u < room.drop ? 6 : 7;
    return room.lines.find(l => 'front' in l && u * l.s >= 48 && u * l.s <= l.width && z >= l.y + l.front - 130 && z < l.y + 78)?.id;
  }

  pins() {
    const pins: Pin[] = [];
    if (this.clean) return pins;
    const v = this.view, { small, phone, width, height, frame } = this.hud;
    const primary = this.room.targets.filter(t => t.primary);
    // Give the selected marker priority in tight views.
    primary.sort((a, b) => Number(b.id === this.selected) - Number(a.id === this.selected));
    for (const t of primary) {
      const id = t.id, active = id === this.selected, built = this.room.levels[id] > 0;
      const mini = (phone || v.scale < .45) && built && id < 6, short = mini && v.scale < .25;
      const w = built ? (short ? 58 : mini ? 80 : 100) : (small ? 150 : 174);
      const h = built ? (mini ? 26 : 32) : (small ? 36 : 43);
      const [px, py] = markerPoint(this.room, t);
      let x = v.dx + px * v.scale, y = v.dy + py * v.scale - h / 2, angle = 0;
      if (!built) {
        if (this.motion) continue;
        const left = frame.left + w / 2, right = frame.right - w / 2;
        const siteX = x, siteY = v.dy + (t.y - t.h / 2) * v.scale;
        x = clamp(x, left, right);
        y = clamp(y, frame.top + h / 2 + 5, frame.bottom - h / 2 - 4);
        const blocked: Point[] = [];
        for (const p of this.room.targets) {
          if (p === t) continue;
          const base = v.dy + p.y * v.scale;
          if (base + 6 < y - h / 2 || base - p.h * v.scale > y + h / 2 + 6) continue;
          const middle = v.dx + p.x * v.scale, r = p.w * v.scale / 2 + w / 2 + 6;
          blocked.push([middle - r, middle + r]);
        }
        const clear = (u: number) => u >= left && u <= right && blocked.every(([a, b]) => u <= a || u >= b);
        if (!clear(x)) {
          const gaps = blocked.flat().filter(clear);
          if (!gaps.length) continue; // The build shortcut remains in the rail.
          x = gaps.reduce((a, b) => Math.abs(a - x) < Math.abs(b - x) ? a : b);
        }
        angle = siteY < y - h / 2 ? 180 : siteX < x - w / 2 ? 90 : siteX > x + w / 2 ? -90 : 0;
      } else {
        if (this.change?.from === 0 && this.change.id === id && this.change.age < .8) continue;
        if (!active && (v.scale < .25 || v.scale < .38 && id >= 6)) continue;
        if (x < w / 2 || x > width - w / 2 || y < h / 2 || y > height - h / 2) continue;
      }
      if (pins.some(p => Math.abs(p.x - x) < (p.w + w) / 2 && Math.abs(p.y - y) < (p.h + h) / 2 + 3)) continue;
      pins.push({ id, x, y, w, h, short, angle });
    }
    return pins;
  }
}
