import {
  _decorator, Component, EventKeyboard, EventMouse, EventTouch, game, Game, input, Input, KeyCode,
  Node, screen, UITransform, view,
} from 'cc';
import { Art, child, Layer } from './CocosArt';
import { ground, machinery } from './FactoryView';
import { Hud, text } from './Hud';
import { clamp, Preview } from './Preview';
import type { Point, Room } from './Layout';

const { ccclass } = _decorator;
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

@ccclass('FactoryPreview')
export class FactoryPreview extends Component {
  private root!: Node;
  private map!: Node;
  private world!: Node;
  private state!: Preview;
  private art?: Art;
  private hud?: Hud;
  private floor!: Layer;
  private actors!: Layer;
  private previous?: Room;
  private revealing = false;
  private lastSelection = -1;
  private lastClean = false;
  private lastTime = -1;
  private animating = false;
  private fingers = new Map<number, Point>();
  private dragging = false;
  private ratio = 1;

  protected onLoad() {
    game.frameRate = 60;
    this.root = child(this.node, 'FactoryPreview');
    this.map = child(this.root, 'PanAndZoom');
    this.map.getComponent(UITransform)!.setAnchorPoint(0, 1);
    this.world = child(this.map, 'World');
    const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const expanded = typeof location !== 'undefined' && location.hash === '#workshops';
    this.state = new Preview(1280, 720, reduced, expanded);
    this.resize();
    view.on('canvas-resize', this.resize, this);
    game.on(Game.EVENT_HIDE, this.cancel, this);
    void this.load();
  }

  private async load() {
    const label = text(this.node, '正在布置工厂…', 0, 0, 28);
    try {
      const art = await Art.load();
      if (!this.isValid) { art.destroy(); return; }
      label.node.destroy();
      this.art = art;
      this.floor = new Layer(child(this.world, 'Floor'), art);
      this.actors = new Layer(child(this.world, 'Machinery'), art);
      this.hud = new Hud(child(this.root, 'HUD'), art, this.state);
      this.map.on(Node.EventType.TOUCH_START, this.down, this);
      this.map.on(Node.EventType.TOUCH_MOVE, this.move, this);
      this.map.on(Node.EventType.TOUCH_END, this.up, this);
      this.map.on(Node.EventType.TOUCH_CANCEL, this.cancel, this);
      input.on(Input.EventType.MOUSE_WHEEL, this.wheel, this);
      input.on(Input.EventType.KEY_DOWN, this.key, this);
    } catch (error) {
      if (!this.isValid) return;
      console.error(error);
      label.string = '工厂加载失败，点击重试';
      this.map.once(Node.EventType.TOUCH_END, () => {
        label.node.destroy();
        void this.load();
      });
    }
  }

  private resize() {
    this.cancel();
    const { width, height } = screen.windowSize;
    if (!width || !height) return;
    this.ratio = screen.devicePixelRatio || 1;
    const w = width / this.ratio, h = height / this.ratio;
    const sx = this.ratio / view.getScaleX(), sy = this.ratio / view.getScaleY();
    this.root.setPosition(-w * sx / 2, h * sy / 2, 0);
    this.root.setScale(sx, sy, 1);
    this.map.getComponent(UITransform)!.setContentSize(w, h);
    this.state.resize(w, h);
  }

  protected update(dt: number) {
    if (!this.hud) return;
    const s = this.state;
    s.tick(dt);
    const { dx, dy, scale } = s.view;
    // Do not dirty every descendant's transform while the camera is still.
    if (this.world.position.x !== dx || this.world.position.y !== -dy) this.world.setPosition(dx, -dy, 0);
    if (this.world.scale.x !== scale) this.world.setScale(scale, scale, 1);
    const changed = this.previous !== s.room;
    const building = s.change?.from === 0 && s.change.age < .97;
    if (changed || this.revealing || building) {
      ground(this.floor, s.room, s.change);
      this.floor.finish();
      this.previous = s.room;
      this.revealing = building;
    }
    if (changed || s.change || this.animating || s.time !== this.lastTime || s.selected !== this.lastSelection || s.clean !== this.lastClean) {
      machinery(this.actors, s.room, s.time, s.selected, s.clean, s.change);
      this.actors.finish();
      this.lastTime = s.time;
      this.lastClean = s.clean;
      this.lastSelection = s.selected;
      this.animating = !!s.change;
    }
    this.hud.update();
  }

  private point(event: EventTouch | EventMouse): Point {
    const { x, y } = event.getLocation();
    return [x / this.ratio, this.state.hud.height - y / this.ratio];
  }

  private down(e: EventTouch) {
    if (this.fingers.size >= 2) return;
    this.fingers.set(e.getID() ?? 0, this.point(e));
    this.dragging = this.fingers.size > 1;
  }

  private move(e: EventTouch) {
    const id = e.getID() ?? 0, start = this.fingers.get(id);
    if (!start) return;
    const end = this.point(e);
    if (!this.dragging && distance(start, end) <= 6) return;
    this.dragging = true;
    const other = Array.from(this.fingers.entries()).find(([key]) => key !== id)?.[1];
    if (other) {
      this.state.zoom(distance(other, end) / Math.max(1, distance(other, start)),
        (start[0] + other[0]) / 2, (start[1] + other[1]) / 2, (end[0] + other[0]) / 2, (end[1] + other[1]) / 2);
    } else this.state.zoom(1, ...start, ...end);
    this.fingers.set(id, end);
  }

  private up(e: EventTouch) {
    if (!this.fingers.delete(e.getID() ?? 0) || this.dragging) return;
    const id = this.state.pick(...this.point(e));
    if (id !== undefined) this.state.select(id);
  }

  private cancel() {
    this.fingers.clear();
    this.dragging = false;
  }

  private wheel(e: EventMouse) {
    if (!this.state.menu) this.state.zoom(Math.exp(clamp(e.getScrollY() / 5, -240, 240) * .00175), ...this.point(e));
  }

  private key(e: EventKeyboard) {
    const s = this.state;
    switch (e.keyCode) {
      case KeyCode.ESCAPE:
        if (s.menu) s.menu = false;
        else if (s.clean) s.toggleView();
        break;
      case KeyCode.DIGIT_0: case KeyCode.NUM_0: s.overview(); break;
      case KeyCode.EQUAL: case KeyCode.NUM_PLUS: s.zoom(1.25); break;
      case KeyCode.DASH: case KeyCode.NUM_SUBTRACT: s.zoom(.8); break;
    }
  }

  protected onDestroy() {
    view.off('canvas-resize', this.resize, this);
    game.off(Game.EVENT_HIDE, this.cancel, this);
    input.off(Input.EventType.MOUSE_WHEEL, this.wheel, this);
    input.off(Input.EventType.KEY_DOWN, this.key, this);
    this.art?.destroy();
  }
}
