import { Button, Color, Label, Node, Sprite, UITransform } from 'cc';
import { Art, child } from './CocosArt';
import { brief, building, food, maxLevel, models, names, packArt, storeArt } from './Layout';
import { plans, Preview } from './Preview';
import type { Pin } from './Preview';

function button(parent: Node, name: string, x: number, y: number, w: number, h: number, click: () => void) {
  const node = child(parent, name, x, y);
  node.getComponent(UITransform)!.setContentSize(w, h);
  const target = node.addComponent(Button);
  target.transition = Button.Transition.SCALE;
  target.duration = .07;
  target.zoomScale = .95;
  node.on(Button.EventType.CLICK, click);
  return node;
}

export function text(parent: Node, str: string, x: number, y: number, size: number, ink = '#fff6ce', outline = false) {
  const label = child(parent, 'Label', x, y).addComponent(Label);
  label.useSystemFont = true;
  label.fontFamily = 'Microsoft YaHei, PingFang SC, sans-serif';
  label.enableWrapText = false;
  label.overflow = Label.Overflow.NONE;
  label.isBold = true;
  label.fontSize = Math.round(size);
  label.lineHeight = Math.ceil(size * 1.28);
  label.color = new Color().fromHEX(ink);
  if (outline) {
    label.enableOutline = true;
    label.outlineColor = new Color().fromHEX('#693515');
    label.outlineWidth = 1.3;
  }
  label.string = str;
  return label;
}

export class Hud {
  private panels: Node;
  private markers: Node;
  private pins = new Map<number, { node: Node; style: string }>();
  private key = '';
  private lastCamera?: Preview['camera'];
  private lastNotice = '';
  private changing = false;
  private zoom: Sprite[] = [];
  private toast: Node;
  private message: Label;

  constructor(root: Node, private art: Art, private state: Preview) {
    this.markers = child(root, 'Markers');
    this.panels = child(root, 'Controls');
    this.toast = child(root, 'Notice');
    art.sprite(this.toast, 'toast', 0, 0, 254, 42);
    this.message = text(this.toast, '', 0, -1, 15);
  }

  update() {
    const s = this.state, h = s.hud;
    const key = [h.width, h.height, s.room.levels.join(','), s.selected, s.paused, s.clean, s.menu, s.canUndo].join('/');
    // Markers only move with the camera or during an installation.
    if (this.key === key && this.lastCamera === s.camera && this.lastNotice === s.notice && !this.changing && !s.change && !s.moving) return;
    this.changing = !!s.change || s.moving;
    this.lastCamera = s.camera;
    this.lastNotice = s.notice;
    if (this.key !== key) {
      this.key = key;
      this.panels.destroyAllChildren();
      this.zoom = [];
      this.draw();
    }
    if (!s.clean) {
      this.zoom[0].color = new Color(255, 255, 255, s.camera.scale >= s.maxZoom - .0001 ? 145 : 255);
      this.zoom[1].color = new Color(255, 255, 255, s.camera.scale <= s.minZoom + .0001 ? 145 : 255);
    }
    this.toast.active = !s.clean && !!s.notice && !s.menu;
    if (this.toast.active) {
      this.toast.setPosition(h.width / 2, 30 - (h.phone ? h.railY - h.railH / 2 : h.cardY - h.cardH / 2), 0);
      this.message.string = s.notice;
    }
    const visible = s.pins();
    for (const [id, pin] of this.pins) pin.node.active = visible.some(p => p.id === id);
    for (const pin of visible) this.marker(pin);
  }

  private marker({ id, x, y, w, h, short, angle }: Pin) {
    const s = this.state, lv = s.room.levels[id], selected = id === s.selected;
    const style = [w, h, lv, selected, short, angle].join('/');
    let entry = this.pins.get(id);
    if (!entry || entry.style !== style) {
      entry?.node.destroy();
      const node = button(this.markers, brief[id], x, y, w, h, () => s.select(id));
      entry = { node, style };
      this.pins.set(id, entry);
      const dx = angle === 90 ? -w / 2 - 2 : angle === -90 ? w / 2 + 2 : 0;
      const dy = dx ? 0 : (angle === 180 ? -1 : 1) * (h / 2 + 1);
      this.art.sprite(node, 'arrowhead', dx, dy, 15, 9, angle * Math.PI / 180);
      this.art.sprite(node, lv ? selected ? 'chosen' : 'pin' : 'build', 0, 0, w, h);
      if (lv) {
        text(node, brief[id], short ? 0 : -14, -2, h < 30 ? 11 : 13);
        if (!short) text(node, lv + '级', w * .243, -2, h < 30 ? 11 : 13, '#ffdf70');
      } else text(node, '＋ 建造' + brief[id] + '产线', 0, -2, h < 38 ? 14 : 16, '#ffffff', true);
    }
    if (!entry.node.active) entry.node.active = true;
    entry.node.setPosition(x, -y, 0);
  }

  private draw() {
    const s = this.state, art = this.art, root = this.panels;
    const { width, height, phone, small, short, gap, step, button: size, toolsY, rightX, zoomY,
      railW, railH, railY, rows, tile, pitch, stageX, stageY, stageW, stageH } = s.hud;
    art.sprite(root, 'vignette', width / 2, height / 2, width, height);
    const round = (glyph: string, x: number, y: number, fn: () => void, enabled = true) => {
      const node = button(root, glyph, x, y, size, size, fn);
      node.getComponent(Button)!.interactable = enabled;
      const bg = art.sprite(node, 'round', 0, 0, size, size, 0, enabled ? 1 : .74);
      art.sprite(node, glyph, 0, -1, size * .5, size * .5, 0, enabled ? 1 : .5);
      return bg;
    };
    round(s.clean ? 'show' : 'hide', rightX, toolsY, () => s.toggleView());
    if (s.clean) return;
    round(s.paused ? 'play' : 'pause', rightX - step, toolsY, () => s.paused = !s.paused);
    round('undo', rightX - 2 * step, toolsY, () => s.undo(), s.canUndo);
    this.zoom.push(round('plus', rightX, zoomY - step, () => s.zoom(1.25)));
    round('fit', rightX, zoomY, () => s.overview());
    this.zoom.push(round('minus', rightX, zoomY + step, () => s.zoom(.8)));

    if (!short || width >= 730) {
      const scale = short ? .59 : phone ? Math.min(.69, (width - 3 * step - 3 * gap) / 275) : small ? .76 : width < 1060 ? .82 : 1;
      const brand = child(root, 'Brand', gap, gap);
      brand.setScale(scale, scale, 1);
      art.sprite(brand, 'wooden', 145, 39, 238, 82);
      art.sprite(brand, food(0, 6), 45, 36, 92, 92, -.16);
      text(brand, '爆米花工厂', 170, 23, 25, '#fff4c2', true);
      text(brand, '●', 105, 55, 13, '#b8fa5d');
      text(brand, '已建产线', 147, 54, 14);
      text(brand, s.room.count + ' / 6', 209, 54, 17, '#ffdf61');
    }

    const bar = child(root, 'Stages', stageX, stageY);
    const planW = small ? 56 : 72, spacing = (stageW - 15 - planW) / maxLevel;
    art.sprite(bar, 'wooden', 0, 0, stageW, stageH);
    const planX = -stageW / 2 + 8 + planW / 2;
    const menu = button(bar, '试建', planX, -2, planW, stageH - 10, () => s.menu = true);
    text(menu, '试建', -6, 0, small ? 13 : 15);
    art.sprite(menu, 'arrowhead', planW * .3, 0, 10, 6);
    for (let i = 1; i <= maxLevel; i++) {
      const chosen = s.room.levels.every(lv => lv === i);
      const node = button(bar, i + '级', -stageW / 2 + 8 + planW + spacing * (i - .5), -1, spacing, stageH - 8, () => s.all(i));
      if (chosen) art.sprite(node, 'gold', 0, 0, spacing - 2, stageH - 12);
      text(node, i + '级', 0, -1, small ? 12 : 15, chosen ? '#733309' : '#ffedc4');
    }
    const rail = child(root, 'Facilities', gap + railW / 2, railY);
    art.sprite(rail, 'wooden', 0, 0, railW, railH);
    const primary = s.room.targets.filter(t => t.primary);
    for (const [i, t] of primary.entries()) {
      const id = t.id, built = s.room.levels[id] > 0, active = id === s.selected;
      const x = (Math.floor(i / rows) - (Math.ceil(primary.length / rows) - 1) / 2) * pitch;
      const y = (i % rows - (rows - 1) / 2) * pitch - 1;
      const node = button(rail, brief[id], x, y, tile + 3, tile + 3, () => s.select(id, true));
      const side = tile + (active ? 6 : 1);
      art.sprite(node, built ? active ? 'lit' : 'tile' : 'green', 0, 0, side, side);
      if (built) art.sprite(node, id === 7 ? 'icon15' : id === 6 ? 'm3' : food(id, 1), 0, -1, tile * .88);
      else text(node, '＋', 0, -2, tile * .7, '#ffffde');
      if (active && !phone && !short) art.sprite(node, 'arrowhead', tile / 2 + 5, 0, 14, 10, -Math.PI / 2);
    }
    this.details();
    if (s.menu) {
      const backdrop = button(root, 'Close menu', width / 2, height / 2, width, height, () => s.menu = false);
      backdrop.getComponent(Button)!.transition = Button.Transition.NONE;
      const x = Math.max(95, stageX + planX + 32), y = stageY + stageH / 2 + 4;
      art.sprite(root, 'wooden', x, y + 100, 170, 201);
      plans.forEach((str, i) => {
        const node = button(root, str, x, y + 31 + i * 45, 150, 43, () => s.plan(i));
        art.sprite(node, 'tile', 0, 0, 150, 43);
        text(node, str, 0, -1, 16, '#653317');
      });
    }
  }

  private details() {
    const s = this.state, art = this.art, id = s.selected, lv = s.room.levels[id];
    const { width, cardY, cardW: w, cardH: h, small, phone, short } = s.hud;
    const card = child(this.panels, 'Device', width / 2, cardY);
    art.sprite(card, 'card', 0, 0, w, h);
    const max = lv === maxLevel;
    const key = id === 7 ? storeArt(lv) : id === 6 ? packArt(lv) : building(id, lv);
    const side = phone ? Math.min(width * .218, 94) : short ? 72 : small ? 94 : 126;
    const x = -w / 2 + side / 2 + 5, y = (h - side) / 2 - 8;
    const size = Math.min(side, side * side / art.height(key, side));
    art.sprite(card, key, x, y, size, art.height(key, size));
    if (id === 7 && lv === 1) art.sprite(card, food(0, 6), x, y - side * .1, side * .55);
    const bw = phone ? Math.min(105, w * .25) : short ? 86 : small ? 104 : 138;
    const margin = small ? 14 : 22, left = x + side / 2 + (small ? 4 : 12), right = w / 2 - bw - margin - (small ? 9 : 18);
    const facts = right - left, labelW = small ? 35 : 46;
    const sizeTitle = Math.min(small ? 17 : 21, Math.floor((facts - labelW - 4) / names[id].length));
    text(card, names[id], left + names[id].length * sizeTitle / 2, -h * .247, sizeTitle, '#522a12');
    const tag = left + names[id].length * sizeTitle + labelW / 2 + 5;
    art.sprite(card, 'level', tag, -h * .247, labelW, small ? 19 : 23);
    text(card, lv + ' 级', tag, -h * .247, small ? 11 : 13);
    for (let i = 0; i < maxLevel; i++) {
      art.sprite(card, i < lv ? 'progress' : 'bar', left + (i + .5) * facts / maxLevel, 0, facts / maxLevel - 3, small ? 9 : 12);
    }
    const effect = models[id][lv - 1] + (max ? ' · 已满级' : ' → ' + models[id][lv]);
    const sizeEffect = Math.min(small ? 12 : 14, Math.floor(facts / (effect.length - 1)));
    text(card, effect, (left + right) / 2, h * .2, sizeEffect, '#80481b');
    const action = button(card, 'Upgrade', w / 2 - bw / 2 - margin, 0, bw, h * .58, () => s.upgrade());
    action.getComponent(Button)!.interactable = !max;
    art.sprite(action, max ? 'maxed' : 'green', 0, 0, bw, h * .58);
    if (!max || !phone) art.sprite(action, max ? 'done' : 'up', -bw * .257, -2, bw * .21);
    text(action, max ? '已满级' : '升级', max && phone ? 0 : bw * .111, -2, Math.min(max ? 19 : 24, bw * (max ? .171 : .205)), '#ffffec', true);
  }
}
