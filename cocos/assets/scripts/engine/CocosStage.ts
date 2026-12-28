import { Color, Graphics, Label, Mask, Node, Rect, screen, Size, Sprite, SpriteFrame, UITransform, view } from 'cc';
import type { EventTouch, Texture2D, TTFFont } from 'cc';
import { atlas } from '../Paint';
import type { Paint, Sheet } from '../Paint';
import type { Point } from '../workshop/FactoryMap';
import { counterPaint, decorated } from '../Decor';
import type { Drawing, SkinAtlas } from '../Decor';
import { Viewport, W, H } from '../Viewport';
import type { SafeBounds } from '../Viewport';

export interface DouyinDisplay {
    getSystemInfoSync(): {
        windowWidth: number; windowHeight: number; safeArea?: SafeBounds;
        deviceScore?: { memory?: number; overall?: number };
    };
    getMenuButtonLayout?(): SafeBounds;
}

export function child(parent: Node, name: string): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    return node;
}

// Keep one pool per component type, so toggling an overlay or removing one
// sprite from the board never requires recreating the following labels.
class Pool<T extends { node: Node }> {
    private entries: T[] = [];
    private used = 0;
    private previous = 0;

    constructor(private parent: Node, private name: string, private create: (n: Node) => T) {}

    take(order: number): T {
        let item = this.entries[this.used];
        if (!item) {
            const node = child(this.parent, this.name);
            node.addComponent(UITransform);
            item = this.create(node);
            this.entries.push(item);
        }
        ++this.used;
        if (!item.node.active) item.node.active = true;
        if (item.node.getSiblingIndex() !== order) item.node.setSiblingIndex(order);
        return item;
    }

    forEach(visit: (entry: T) => void) {
        this.entries.forEach(visit);
    }

    finish(): void {
        for (let i = this.used; i < this.previous; ++i) this.entries[i].node.active = false;
        this.previous = this.used;
        this.used = 0;
    }
}

interface Box {
    points?: Point[];
    x: number;
    y: number;
    w: number;
    h: number;
    r: number;
    color: string;
}

interface Group {
    node: Node;
    pen: Graphics;
    boxes: Box[];
}

class ArtBank {
    constructor(readonly font: TTFFont | null) {}
    index: SkinAtlas = {};
    textures: Record<string, Texture2D> = {};
    cache = new Map<string, SpriteFrame>();
    frames: Partial<Record<Sheet, SpriteFrame[]>> = {};
}

export class CocosStage implements Drawing {
    readonly bank: ArtBank;
    private root: Node;
    private shift = 0;
    private layerAlpha = 1;
    private frame?: Node;
    private backdrop?: Sprite;
    readonly viewport = new Viewport();
    limitedDevice = false;
    readonly paint = decorated(this);
    counter = this.paint;
    private reveals: Pool<{node: Node; pen: Graphics; content: CocosStage}>;
    private images: Pool<{ node: Node; sprite: Sprite; ui: UITransform }>;
    private labels: Pool<Label>;
    private shapes: Pool<Group>;
    private clips: Pool<{ node: Node; ui: UITransform; content: CocosStage }>;
    private colors = new Map<string, Color>();
    private order = 0;
    private group: Group | null = null;
    private boxCount = 0;
    private changed = false;

    constructor(canvas: Node, { bank, font = null }: { bank?: ArtBank; font?: TTFFont | null } = {}) {
        this.bank = bank ?? new ArtBank(font);
        if (!bank) {
            const background = child(canvas, 'Backdrop');
            background.addComponent(UITransform);
            this.backdrop = background.addComponent(Sprite);
            this.backdrop.sizeMode = Sprite.SizeMode.CUSTOM;
            background.active = false;
            this.frame = child(canvas, 'SafeArea');
            this.frame.addComponent(UITransform).setContentSize(W, H);
            this.frame.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        }
        const root = this.root = child(this.frame ?? canvas, 'Stage');
        root.addComponent(UITransform).setContentSize(W, H);
        this.images = new Pool(root, 'Art', node => {
            const sprite = node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            return { node, sprite, ui: node.getComponent(UITransform)! };
        });
        this.labels = new Pool(root, 'Text', node => {
            const label = node.addComponent(Label);
            if (this.bank.font) label.font = this.bank.font;
            else label.fontFamily = 'sans-serif';
            label.enableWrapText = false;
            label.overflow = Label.Overflow.NONE;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            return label;
        });
        this.shapes = new Pool<Group>(root, 'Boxes', node => ({
            node, pen: node.addComponent(Graphics), boxes: [],
        }));
        this.clips = new Pool(root, 'Clip', node => {
            node.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
            const content = new CocosStage(node, { bank: this.bank });
            return { node, ui: node.getComponent(UITransform)!, content };
        });
        this.reveals = new Pool(root, 'Track', node => {
            node.addComponent(Mask).type = Mask.Type.GRAPHICS_STENCIL;
            return {node, pen: node.getComponent(Graphics)!, content: new CocosStage(node, { bank: this.bank })};
        });
    }

    fit(display?: DouyinDisplay): void {
        const layout = this.viewport;
        if (display) {
            let info: ReturnType<DouyinDisplay['getSystemInfoSync']> | undefined, menu: SafeBounds | undefined;
            try { info = display.getSystemInfoSync(); }
            catch (error) { console.warn('无法读取显示区域', error); }
            try { menu = display.getMenuButtonLayout?.(); }
            catch (error) { console.warn('无法读取菜单位置', error); }
            const score = info?.deviceScore;
            if ([score?.overall, score?.memory].some(n => n !== undefined && n > 0 && n < 7.3))
                this.limitedDevice = true;
            if (info && info.windowWidth > 0 && info.windowHeight > 0) {
                layout.fitDouyin(info.windowWidth, info.windowHeight, info.safeArea, menu);
            } else layout.fitDouyin(screen.windowSize.width, screen.windowSize.height);
        } else layout.fit(screen.windowSize.width, screen.windowSize.height);
        const {dx, dy, scale, extra} = layout;
        this.counter = counterPaint(this.paint, scale * view.getScaleX());
        const bleed = layout.menuRow?.bleed ?? 0;
        const width = screen.windowSize.width / view.getScaleX(), height = screen.windowSize.height / view.getScaleY();
        if (this.backdrop && this.bank.index.backdrop && this.bank.textures[this.entry('backdrop').page]) {
            const visible = width > W*scale + 1 || height > (H+extra)*scale + 1;
            this.backdrop.node.active = visible;
            if (visible) {
                this.backdrop.spriteFrame = this.skinFrame('backdrop');
                const size = Math.max(width, height * 1.5) * 1.05;
                this.backdrop.node.getComponent(UITransform)!.setContentSize(size, size / 1.5);
            }
        }
        // Extend only the top of the clip. The stage origin and inverse touch
        // transform stay together, even when the artwork reaches behind the notch.
        this.frame!.getComponent(UITransform)!.setContentSize(W, H + extra + bleed);
        this.frame!.setPosition(dx, dy + scale * bleed / 2, 0);
        this.frame!.setScale(scale, scale, 1);
        this.root.setPosition(0, (extra - bleed) / 2, 0);
    }

    point(e: Pick<EventTouch, 'getUILocation'>) {
        return this.viewport.point(e.getUILocation());
    }

    slice(sheet: Sheet, texture: Texture2D, region?: [number, number, number, number]): void {
        const [cols, rows] = atlas[sheet];
        const [left, top, width, height] = region ?? [0, 0, texture.width, texture.height];
        const frames: SpriteFrame[] = [];
        for (let row = 0; row < rows; ++row) {
            for (let col = 0; col < cols; ++col) {
                const x = left + Math.round(col * width / cols);
                const y = top + Math.round(row * height / rows);
                const w = left + Math.round((col + 1) * width / cols) - x;
                const h = top + Math.round((row + 1) * height / rows) - y;
                const frame = new SpriteFrame();
                frame.reset({ texture, rect: new Rect(x, y, w, h), originalSize: new Size(w, h) });
                frame.packable = false;
                frames.push(frame);
            }
        }
        this.bank.frames[sheet] = frames;
    }

    private color(value: string): Color {
        let color = this.colors.get(value);
        if (!color) {
            color = new Color().fromHEX(value);
            this.colors.set(value, color);
        }
        return color;
    }

    private place(node: Node, x: number, y: number): void {
        const cx = x - W / 2, cy = H / 2 - y - this.shift;
        if (node.position.x !== cx || node.position.y !== cy) node.setPosition(cx, cy, 0);
    }

    art(sheet: Sheet, index: number, x: number, y: number, w: number, h = w, opacity = 1, flip = false): void {
        const frame = this.bank.frames[sheet]?.[index];
        if (frame) this.stamp(frame, x, y, w, h, opacity, 0, flip);
    }

    entry(id: string) { return this.bank.index[id]; }

    image(id: string, x: number, y: number, w: number, h: number, opacity = 1, angle = 0, flip = false,
          slice?: [number, number, number], crop?: [number, number, number, number]): void {
        this.stamp(this.skinFrame(id, slice, crop), x, y, w, h, opacity, angle, flip, slice && slice[2] / slice[0]);
    }

    private skinFrame(id: string, slice?: [number, number, number], crop?: [number, number, number, number]) {
        // A cutout can itself be sliced. Two capped ends on the same shelf
        // share insets but sample different texels. Screen scale is per node.
        const key = id + (crop ? '/' + crop.join(',') : '') + (slice ? ':' + slice[0] + ',' + slice[1] : '');
        let frame = this.bank.cache.get(key);
        if (!frame) {
            const {page, rect: [u, v, a, b]} = this.entry(id);
            const [dx, dy, sw, sh] = crop ?? [0, 0, a, b];
            const texture = this.bank.textures[page];
            frame = new SpriteFrame();
            frame.reset({ texture, rect: new Rect(u+dx, v+dy, sw, sh), originalSize: new Size(sw, sh) });
            frame.packable = false;
            if (slice) {
                frame.insetLeft = frame.insetRight = slice[0];
                frame.insetTop = frame.insetBottom = slice[1];
            }
            this.bank.cache.set(key, frame);
        }
        return frame;
    }

    private stamp(frame: SpriteFrame, x: number, y: number, w: number, h: number, opacity: number,
                  angle: number, flip: boolean, corners?: number): void {
        if (w <= 0 || h <= 0 || opacity <= 0) return;
        this.flush();
        const { node, sprite, ui } = this.images.take(this.order++);
        this.place(node, x, y);
        const type = corners ? Sprite.Type.SLICED : Sprite.Type.SIMPLE;
        if (sprite.type !== type) sprite.type = type;
        if (sprite.spriteFrame !== frame) sprite.spriteFrame = frame;
        const sy = corners || 1, sx = flip ? -sy : sy;
        if (node.scale.x !== sx || node.scale.y !== sy) node.setScale(sx, sy, 1);
        const degrees = -angle * 180 / Math.PI;
        if (node.angle !== degrees) node.angle = degrees;
        if (ui.width !== w/sy || ui.height !== h/sy) ui.setContentSize(w/sy, h/sy);
        const alpha = Math.round(255 * Math.min(1, opacity) * this.layerAlpha);
        if (sprite.color.a !== alpha) sprite.color = new Color(255, 255, 255, alpha);
    }

    text(s: string, x: number, y: number, size: number, color: string, bold = true,
         align: 'left' | 'center' | 'right' = 'center', maxWidth?: number): void {
        if (!s) return;
        this.flush();
        const label = this.labels.take(this.order++);
        const ui = label.node.getComponent(UITransform)!;
        const anchor = align === 'left' ? 0 : align === 'right' ? 1 : 0.5;
        if (ui.anchorX !== anchor) ui.setAnchorPoint(anchor, 0.5);
        // The same pooled label can change between a bounded card and a free-floating caption.
        const overflow = maxWidth ? Label.Overflow.SHRINK : Label.Overflow.NONE;
        const direction = align === 'left' ? Label.HorizontalAlign.LEFT :
            align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER;
        if (label.overflow !== overflow) label.overflow = overflow;
        if (label.horizontalAlign !== direction) label.horizontalAlign = direction;
        if (maxWidth) {
            const h = Math.ceil(size * 1.5);
            if (ui.width !== maxWidth || ui.height !== h) ui.setContentSize(maxWidth, h);
        }
        this.place(label.node, x, y);
        if (label.fontSize !== size) label.fontSize = size;
        if (label.lineHeight !== size) label.lineHeight = size;
        // The bundled outlines already have weight 700. Only synthesize bold on the fallback.
        const syntheticBold = !this.bank.font && bold;
        if (label.isBold !== syntheticBold) label.isBold = syntheticBold;
        const ink = this.color(this.ink(color));
        if (!label.color.equals(ink)) label.color = ink;
        if (label.string !== s) label.string = s;
    }

    clip(x: number, y: number, w: number, h: number, draw: (p: Paint) => void): void {
        this.flush();
        const { node, ui, content } = this.clips.take(this.order++);
        if (ui.width !== w || ui.height !== h) ui.setContentSize(w, h);
        this.place(node, x + w / 2, y + h / 2);
        // Keep the same design coordinates inside the mask. Only the outer stage owns the frames.
        content.root.setPosition(-node.position.x, -node.position.y, 0);
        content.shift = this.shift;
        content.layerAlpha = this.layerAlpha;
        draw(content.paint);
        content.finish();
    }

    faded(alpha: number, draw: () => void): void {
        const before = this.layerAlpha;
        this.layerAlpha *= Math.max(0, Math.min(1, alpha));
        try { draw(); } finally { this.layerAlpha = before; }
    }

    // Encode the effective alpha in the pooled command. A graphics run may
    // be flushed after the enclosing opacity scope has already ended.
    private ink(color: string) {
        if (this.layerAlpha === 1) return color;
        const opacity = color.length === 9 ? parseInt(color.slice(7), 16) : 255;
        return color.slice(0, 7) + Math.round(opacity * this.layerAlpha).toString(16).padStart(2, '0');
    }

    translated(dy: number, draw: () => void): void {
        const prev = this.shift;
        this.shift += dy;
        try { draw(); } finally { this.shift = prev; }
    }

    reveal(points: Point[], width: number, draw: (inside: Drawing) => void): void {
        this.flush();
        const {pen, content} = this.reveals.take(this.order++);
        pen.clear();
        pen.lineWidth = width;
        pen.lineCap = Graphics.LineCap.ROUND;
        for (let i = 0; i < points.length; i++) {
            const x = points[i][0] - W / 2, y = H / 2 - points[i][1] - this.shift;
            if (i) pen.lineTo(x, y);
            else pen.moveTo(x, y);
        }
        if (width) pen.stroke();
        else {
            pen.close();
            pen.fill();
        }
        content.shift = this.shift;
        content.layerAlpha = this.layerAlpha;
        draw(content);
        content.finish();
    }

    box(x: number, y: number, w: number, h: number, r: number, color: string): void {
        if (w <= 0 || h <= 0) return;
        y += this.shift;
        color = this.ink(color);
        if (!this.group) this.group = this.shapes.take(this.order++);
        const boxes = this.group.boxes;
        const old = boxes[this.boxCount];
        if (!old || old.points || old.x !== x || old.y !== y || old.w !== w || old.h !== h ||
            old.r !== r || old.color !== color) {
            boxes[this.boxCount] = { x, y, w, h, r, color };
            this.changed = true;
        }
        ++this.boxCount;
    }

    path(points: Point[], color: string, width: number): void {
        color = this.ink(color);
        if (this.shift) points = points.map(([x, y]) => [x, y + this.shift]);
        if (!this.group) this.group = this.shapes.take(this.order++);
        const shapes = this.group.boxes;
        const old = shapes[this.boxCount];
        if (!old?.points || old.color !== color || old.w !== width || old.points.length !== points.length ||
            points.some(([x, y], i) => old.points![i][0] !== x || old.points![i][1] !== y)) {
            shapes[this.boxCount] = { points, color, w: width, x: 0, y: 0, h: 0, r: 0 };
            this.changed = true;
        }
        ++this.boxCount;
    }

    // Consecutive boxes share one mesh. Rebuild only the runs whose commands changed.
    private flush(): void {
        if (!this.group) return;
        const { boxes, pen } = this.group;
        if (this.changed || boxes.length !== this.boxCount) {
            boxes.length = this.boxCount;
            pen.clear();
            for (let i = 0; i < boxes.length; ++i) {
                const b = boxes[i];
                if (b.points) {
                    for (let j = 0; j < b.points.length; ++j) {
                        const [x, y] = b.points[j];
                        if (!j) pen.moveTo(x - W / 2, H / 2 - y);
                        else pen.lineTo(x - W / 2, H / 2 - y);
                    }
                    if (b.w) {
                        // Separate subpaths on the same belt share one stroke.
                        const next = boxes[i+1];
                        if (next?.points && next.w === b.w && next.color === b.color) continue;
                        pen.strokeColor = this.color(b.color);
                        pen.lineWidth = b.w;
                        pen.stroke();
                    } else {
                        pen.fillColor = this.color(b.color);
                        pen.close();
                        pen.fill();
                    }
                    continue;
                }
                pen.fillColor = this.color(b.color);
                const x = b.x - W / 2, y = H / 2 - b.y - b.h;
                if (b.r > 0) pen.roundRect(x, y, b.w, b.h, Math.min(b.r, b.w / 2, b.h / 2));
                else pen.rect(x, y, b.w, b.h);
                pen.fill();
            }
        }
        this.group = null;
        this.changed = false;
        this.boxCount = 0;
    }

    finish(): void {
        this.flush();
        this.images.finish();
        this.labels.finish();
        this.shapes.finish();
        this.clips.finish();
        this.reveals.finish();
        this.order = 0;
    }

    private detach(frames: Set<SpriteFrame>) {
        this.images.forEach(({sprite}) => {
            if (sprite.spriteFrame && frames.has(sprite.spriteFrame)) sprite.spriteFrame = null;
        });
        this.clips.forEach(({content}) => content.detach(frames));
        this.reveals.forEach(({content}) => content.detach(frames));
    }

    // Masked subtrees and inactive pool entries can retain the last page's sprites.
    releaseArt(sheets: readonly Sheet[], index: SkinAtlas, textures: readonly Texture2D[]) {
        const frames = new Set<SpriteFrame>();
        for (const sheet of sheets) {
            for (const frame of this.bank.frames[sheet] ?? []) frames.add(frame);
            delete this.bank.frames[sheet];
            if (!index[sheet]) delete this.bank.textures[sheet];
        }
        for (const [key, frame] of this.bank.cache) {
            if (!textures.some(texture => frame.texture === texture)) continue;
            this.bank.cache.delete(key);
            frames.add(frame);
        }
        for (const [id, entry] of Object.entries(index)) {
            delete this.bank.index[id];
            delete this.bank.textures[entry.page];
        }
        this.detach(frames);
        for (const frame of frames) frame.destroy();
    }

    destroy(): void {
        for (const frame of this.bank.cache.values()) frame.destroy();
        for (const frames of Object.values(this.bank.frames)) {
            for (const frame of frames) frame.destroy();
        }
    }
}
