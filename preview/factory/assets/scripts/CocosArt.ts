import { Color, Graphics, JsonAsset, Mask, Node, Rect, resources, Size, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { project } from './Layout';
import type { Point } from './Layout';
import type { Images, Scenery } from './FactoryView';

type Box = [number, number, number, number];
type Atlas = Record<string, { page: string; rect: Box; world?: Box; corner?: number }>;

export function child(parent: Node, name: string, x = 0, y = 0) {
  const node = new Node(name);
  node.layer = parent.layer;
  node.setPosition(x, -y, 0);
  parent.addChild(node);
  node.addComponent(UITransform);
  return node;
}

export class Art {
  private frames = new Map<string, SpriteFrame>();
  private constructor(private atlas: Atlas, private textures: Map<string, Texture2D>) { }

  static async load() {
    const atlas = await new Promise<Atlas>((resolve, reject) => {
      resources.load('atlas', JsonAsset, (err, data) => err ? reject(err) : resolve(data.json as Atlas));
    });
    const pages = Array.from(new Set(Object.values(atlas).map(entry => entry.page)));
    const textures = await new Promise<Texture2D[]>((resolve, reject) => {
      resources.load(pages.map(name => name + '/texture'), Texture2D, (err, result) => err ? reject(err) : resolve(result));
    });
    if (textures.length !== pages.length || textures.some(t => !t)) throw Error('工厂贴图不完整');
    for (const texture of textures) texture.addRef();
    const art = new Art(atlas, new Map(pages.map((page, i) => [page, textures[i]])));
    for (const [key, { page, rect: [x, y, w, h], corner }] of Object.entries(atlas)) {
      const frame = new SpriteFrame();
      frame.reset({ texture: art.textures.get(page)!, rect: new Rect(x, y, w, h), originalSize: new Size(w, h) });
      frame.packable = false;
      if (corner) frame.insetTop = frame.insetBottom = frame.insetLeft = frame.insetRight = corner;
      art.frames.set(key, frame);
    }
    return art;
  }

  destroy() {
    for (const frame of this.frames.values()) frame.destroy();
    for (const texture of this.textures.values()) texture.decRef();
  }

  world(key: string) { return this.atlas[key].world!; }
  height(key: string, w: number) {
    const [, , a, b] = this.atlas[key].rect;
    return w * b / a;
  }

  sprite(parent: Node, key: string, x: number, y: number, w: number, h = w, angle = 0, opacity = 1) {
    const sprite = child(parent, key).addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    this.place(sprite, key, x, y, w, h, angle, false, opacity);
    return sprite;
  }

  place(sprite: Sprite, key: string, x: number, y: number, w: number, h: number, angle = 0, flip = false, opacity = 1) {
    const node = sprite.node, ui = node.getComponent(UITransform)!;
    const frame = this.frames.get(key)!;
    if (sprite.spriteFrame !== frame) sprite.spriteFrame = frame;
    if (node.position.x !== x || node.position.y !== -y) node.setPosition(x, -y, 0);
    const degrees = -angle * 180 / Math.PI;
    if (node.angle !== degrees) node.angle = degrees;
    const alpha = Math.round(255 * opacity);
    if (sprite.color.a !== alpha) sprite.color = new Color(255, 255, 255, alpha);
    const corner = this.atlas[key].corner;
    const type = corner ? Sprite.Type.SLICED : Sprite.Type.SIMPLE;
    if (sprite.type !== type) sprite.type = type;
    const scale = corner ? Math.min(.5, Math.min(w, h) / (2 * corner + 8)) : 1;
    const sx = flip ? -scale : scale;
    if (node.scale.x !== sx || node.scale.y !== scale) node.setScale(sx, scale, 1);
    if (ui.width !== w / scale || ui.height !== h / scale) ui.setContentSize(w / scale, h / scale);
  }
}

// Keep stable sprite nodes as parcels change depth. Only a new installation
// needs a mask, and only while the foundation or track is being revealed.
export class Layer implements Images, Scenery {
  private sprites: Sprite[] = [];
  private masks: { pen: Graphics; content: Layer }[] = [];
  private images = 0;
  private clips = 0;
  private order = 0;

  constructor(private root: Node, private art: Art) { }

  private show(node: Node) {
    if (!node.active) node.active = true;
    if (node.getSiblingIndex() !== this.order) node.setSiblingIndex(this.order);
    this.order++;
  }

  height(key: string, w: number) { return this.art.height(key, w); }

  image(key: string, x: number, y: number, w: number, h = this.height(key, w), angle = 0, flip = false, opacity = 1) {
    if (w <= 0 || h <= 0 || opacity <= 0) return;
    let sprite = this.sprites[this.images++];
    if (!sprite) {
      sprite = child(this.root, 'Sprite').addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      this.sprites.push(sprite);
    }
    this.show(sprite.node);
    this.art.place(sprite, key, x, y, w, h, angle, flip, opacity);
  }

  layer(key: string, u = 0, v = 0, scale = 1) {
    const [a, b, w, h] = this.art.world(key), [x, y] = project(u, v);
    this.image(key, x + a * scale, y + b, w * scale, h);
  }

  reveal(points: Point[], width: number, children: (target: Scenery) => void) {
    let clip = this.masks[this.clips++];
    if (!clip) {
      const node = child(this.root, 'Install');
      node.addComponent(Mask).type = Mask.Type.GRAPHICS_STENCIL;
      clip = { pen: node.getComponent(Graphics)!, content: new Layer(node, this.art) };
      this.masks.push(clip);
    }
    const { pen, content } = clip;
    this.show(pen.node);
    pen.clear();
    pen.moveTo(points[0][0], -points[0][1]);
    for (const [x, y] of points.slice(1)) pen.lineTo(x, -y);
    if (width) {
      pen.lineWidth = width;
      pen.lineCap = Graphics.LineCap.ROUND;
      pen.stroke();
    } else { pen.close(); pen.fill(); }
    children(content);
    content.finish();
  }

  finish() {
    for (let i = this.images; i < this.sprites.length && this.sprites[i].node.active; i++)this.sprites[i].node.active = false;
    for (let i = this.clips; i < this.masks.length && this.masks[i].pen.node.active; i++)this.masks[i].pen.node.active = false;
    this.images = this.clips = this.order = 0;
  }
}
