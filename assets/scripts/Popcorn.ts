import {
    _decorator, Asset, assetManager, AudioClip, AudioSource, Camera, Canvas, Color, Component, EventTouch,
    game, Game, Graphics, input, Input, JsonAsset, Label, Mask, Node, Rect, resources, screen, Size, Sprite,
    SpriteFrame, sys, Texture2D, UITransform, view,
} from 'cc';
import type { AssetManager } from 'cc';
import { atlas, saveKey } from './Paint';
import type { Effect, Host, Paint, Sheet } from './Paint';
import { Play } from './Play';
import { farmKey, harvestKinds } from './Farm';
import { FarmDemo, harvestVibration } from './FarmDemo';
import type { FarmDevice } from './FarmDemo';
import { farmArt } from './FarmView';
import type { Point } from './FactoryMap';
import { decorated, texturePages } from './Decor';
import type { Drawing, SkinAtlas } from './Decor';
import { Viewport, W, H } from './Viewport';
import type { SafeBounds } from './Viewport';

const { ccclass } = _decorator;
const SHOW_FPS = true;
const sheets = (Object.keys(atlas) as Sheet[]).filter(name => name !== 'tiles');
const tracks: (Effect | 'bgm')[] = ['bgm', 'pop', 'merge', 'unlock', 'debut', 'order', 'buy', 'click'];

interface Douyin extends FarmDevice {
    getSystemInfoSync(): {
        windowWidth: number; windowHeight: number;
        platform?: string;
        safeArea?: SafeBounds;
    };
    getMenuButtonLayout?(): SafeBounds;
    setPreferredFramesPerSecond?(fps: number): void;
}
declare const tt: Douyin | undefined;

function child(parent: Node, name: string): Node {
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
    index: SkinAtlas = {};
    textures: Record<string, Texture2D> = {};
    cache = new Map<string, SpriteFrame>();
    frames: Partial<Record<Sheet, SpriteFrame[]>> = {};
}

class Stage implements Drawing {
    private root: Node;
    private shift = 0;
    private frame?: Node;
    private backdrop?: Sprite;
    readonly fps?: Label;
    readonly viewport = new Viewport();
    readonly paint = decorated(this);
    private reveals: Pool<{node: Node; pen: Graphics; content: Stage}>;
    private images: Pool<{ node: Node; sprite: Sprite; ui: UITransform }>;
    private labels: Pool<Label>;
    private shapes: Pool<Group>;
    private clips: Pool<{ node: Node; ui: UITransform; content: Stage }>;
    private colors = new Map<string, Color>();
    private order = 0;
    private group: Group | null = null;
    private boxCount = 0;
    private changed = false;

    constructor(canvas: Node, readonly bank = new ArtBank(), nested = false) {
        if (!nested) {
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
        if (SHOW_FPS && this.frame) {
            const fps = this.fps = child(this.frame, 'FPS').addComponent(Label);
            fps.fontSize = 22;
            fps.lineHeight = 26;
            fps.isBold = true;
            fps.enableOutline = true;
            fps.string = 'FPS --';
        }
        this.images = new Pool(root, 'Art', node => {
            const sprite = node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            return { node, sprite, ui: node.getComponent(UITransform)! };
        });
        this.labels = new Pool(root, 'Text', node => {
            const label = node.addComponent(Label);
            label.useSystemFont = true;
            label.fontFamily = 'sans-serif';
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
            const content = new Stage(node, bank, true);
            return { node, ui: node.getComponent(UITransform)!, content };
        });
        this.reveals = new Pool(root, 'Track', node => {
            node.addComponent(Mask).type = Mask.Type.GRAPHICS_STENCIL;
            return {node, pen: node.getComponent(Graphics)!, content: new Stage(node, bank, true)};
        });
    }

    fit(): void {
        const layout = this.viewport;
        if (typeof tt !== 'undefined') {
            let info: ReturnType<Douyin['getSystemInfoSync']> | undefined, menu: SafeBounds | undefined;
            try { info = tt.getSystemInfoSync(); }
            catch (error) { console.warn('无法读取显示区域', error); }
            try { menu = tt.getMenuButtonLayout?.(); }
            catch (error) { console.warn('无法读取菜单位置', error); }
            if (info && info.windowWidth > 0 && info.windowHeight > 0) {
                layout.fitDouyin(info.windowWidth, info.windowHeight, info.safeArea, menu);
            } else layout.fitDouyin(screen.windowSize.width, screen.windowSize.height);
        } else layout.fit(screen.windowSize.width, screen.windowSize.height);
        const {dx, dy, scale, extra} = layout;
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
        this.fps?.node.setPosition(60 - W / 2, 20 - (H + extra + bleed) / 2, 0);
    }

    point(e: Pick<EventTouch, 'getUILocation'>) {
        return this.viewport.point(e.getUILocation());
    }

    slice(sheet: Sheet, texture: Texture2D): void {
        const [cols, rows] = atlas[sheet];
        const frames: SpriteFrame[] = [];
        for (let row = 0; row < rows; ++row) {
            for (let col = 0; col < cols; ++col) {
                const x = Math.round(col * texture.width / cols);
                const y = Math.round(row * texture.height / rows);
                const w = Math.round((col + 1) * texture.width / cols) - x;
                const h = Math.round((row + 1) * texture.height / rows) - y;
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

    entry(id: string) { return this.bank.index[id] ?? farmArt[id]; }

    image(id: string, x: number, y: number, w: number, h: number, opacity = 1, angle = 0, flip = false,
          slice?: [number, number, number], crop?: [number, number, number, number]): void {
        this.stamp(this.skinFrame(id, slice, crop), x, y, w, h, opacity, angle, flip, slice && slice[2] / slice[0]);
    }

    private skinFrame(id: string, slice?: [number, number, number], crop?: [number, number, number, number]) {
        const key = slice ? id + ':' + slice[0] + ',' + slice[1] : crop ? id + '/' + crop.join(',') : id;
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
        const alpha = Math.round(255 * Math.min(1, opacity));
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
        if (label.isBold !== bold) label.isBold = bold;
        const ink = this.color(color);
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
        draw(content.paint);
        content.finish();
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
        pen.stroke();
        content.shift = this.shift;
        draw(content);
        content.finish();
    }

    box(x: number, y: number, w: number, h: number, r: number, color: string): void {
        if (w <= 0 || h <= 0) return;
        y += this.shift;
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
            for (const b of boxes) {
                pen.fillColor = this.color(b.color);
                if (b.points) {
                    b.points.forEach(([x, y], i) => {
                        if (!i) pen.moveTo(x - W / 2, H / 2 - y);
                        else pen.lineTo(x - W / 2, H / 2 - y);
                    });
                    if (b.w) {
                        pen.strokeColor = this.color(b.color);
                        pen.lineWidth = b.w;
                        pen.stroke();
                    } else {
                        pen.close();
                        pen.fill();
                    }
                    continue;
                }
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

    destroy(): void {
        for (const frame of this.bank.cache.values()) frame.destroy();
        for (const sheet of sheets) {
            for (const frame of this.bank.frames[sheet] || []) frame.destroy();
        }
    }
}

@ccclass('Popcorn')
export class Popcorn extends Component implements Host {
    private stage!: Stage;
    private play: Play | null = null;
    private farm?: FarmDemo;
    private assets: Asset[] = [];
    private sounds: Partial<Record<Effect, AudioClip>> = {};
    private bgm!: AudioSource;
    private fx!: AudioSource;
    private wantMusic = false;
    readonly supportsPinch = true;
    private finger: number | null = null;
    private spread?: { x: number; y: number; length: number };
    private hidden = false;
    private fpsStart?: number;
    private fpsFrames = 0;
    private retry = false;
    private workshopArt: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
    private readError = false;

    protected onLoad(): void {
        game.frameRate = 60;
        // Cocos skips the platform call when the target already matches its 60 FPS default.
        if (typeof tt !== 'undefined') {
            try { tt.setPreferredFramesPerSecond?.(game.frameRate); }
            catch (error) { console.warn('无法设置抖音目标帧率', error); }
        }
        const camera = this.node.getComponent(Canvas)?.cameraComponent || this.node.getComponentInChildren(Camera);
        if (camera) camera.clearColor = new Color().fromHEX('#352324');
        this.stage = new Stage(this.node);
        this.stage.fit();
        view.on('canvas-resize', this.resize, this);
        this.bgm = child(this.node, 'Music').addComponent(AudioSource);
        this.bgm.playOnAwake = false;
        this.bgm.volume = 0.36;
        this.bgm.loop = true;
        this.fx = child(this.node, 'Effects').addComponent(AudioSource);
        this.fx.playOnAwake = false;
        game.on(Game.EVENT_HIDE, this.hide, this);
        game.on(Game.EVENT_SHOW, this.show, this);
        input.on(Input.EventType.TOUCH_START, this.press, this);
        input.on(Input.EventType.TOUCH_MOVE, this.drag, this);
        input.on(Input.EventType.TOUCH_END, this.release, this);
        input.on(Input.EventType.TOUCH_CANCEL, this.cancelTouch, this);
        void this.loadArt();
        for (const key of tracks) this.loadTrack(resources, 'audio/' + key, key);
    }

    private loadTrack(bundle: AssetManager.Bundle, path: string, key: Effect | 'bgm') {
        bundle.load(path, AudioClip, (err, clip) => {
            if (!this.isValid) return;
            if (err) { console.warn(err); return; }
            this.assets.push(clip.addRef());
            if (key === 'bgm') {
                this.bgm.clip = clip;
                if (this.wantMusic && !this.hidden) this.bgm.play();
            } else {
                this.sounds[key] = clip;
            }
        });
    }

    private resize(): void {
        this.finger = null;
        this.spread = undefined;
        this.farm?.cancel();
        this.play?.cancel();
        this.stage.fit();
        if (this.play) this.play.dirty = true;
    }

    private loadingText(text: string): void {
        this.stage.text(text, W / 2, H / 2, 30, '#fff5da');
        this.stage.finish();
    }

    private async loadArt(): Promise<void> {
        this.retry = false;
        this.loadingText('正在预热爆米花机…');
        try {
            await this.prepareArt('board');
        } catch (error) {
            if (!this.isValid) return;
            console.warn(error);
            this.retry = true;
            this.loadingText('画面加载失败，轻触重试');
            return;
        }
        if (this.isValid) this.startGame();
    }

    private async prepareArt(name: 'board' | 'workshop' | 'farm'): Promise<void> {
        // Creator routes loadBundle through tt.loadSubpackage on Douyin and uses local bundles in preview.
        const options = name === 'board' && typeof tt !== 'undefined' ? {
            onFileProgress: ({progress}: {progress: number}) => {
                if (this.isValid && !this.play && !this.retry && Number.isFinite(progress)) {
                    this.loadingText('正在预热爆米花机… ' + Math.round(progress) + '%');
                }
            },
        } : {};
        const bundle = await new Promise<AssetManager.Bundle>((resolve, reject) => {
            assetManager.loadBundle(name, options, (err, result) => err ? reject(err) : resolve(result));
        });
        if (!this.isValid) return;
        const bank = this.stage.bank;
        if (name === 'board' && !Object.keys(bank.index).length) {
            const data = await new Promise<JsonAsset>((resolve, reject) => {
                bundle.load('atlas', JsonAsset, (err, result) => err ? reject(err) : resolve(result));
            });
            if (!this.isValid) return;
            if (!data.json) throw new Error('棋盘图集索引缺失');
            bank.index = data.json as SkinAtlas;
            this.assets.push(data.addRef());
        }
        const pages = name === 'farm' ? new Set(Object.values(farmArt).map(entry => entry.page))
            : texturePages(bank.index, name);
        const grid = name === 'board' ? sheets : [];
        // Creator compiles array spread to concat, which would treat a Set as a single path.
        const paths = [...grid, ...Array.from(pages)].map(page => page + '/texture');
        // Install only complete batches so retries never acquire duplicate texture references.
        const textures = await new Promise<Texture2D[]>((resolve, reject) => {
            bundle.load(paths, Texture2D, (err, result) => err ? reject(err) : resolve(result));
        });
        if (!this.isValid) return;
        if (textures.length !== paths.length || textures.some(texture => !texture)) {
            throw new Error('分包贴图不完整 ' + name);
        }
        this.assets.push(...textures.map(texture => texture.addRef()));
        grid.forEach((sheet, i) => this.stage.slice(sheet, textures[i]));
        let i = grid.length;
        for (const page of pages) bank.textures[page] = textures[i++];
        // Optional audio travels with the farm. A missing clip must not block entry.
        if (name === 'farm') for (const key of harvestKinds) this.loadTrack(bundle, key, key);
    }

    private async loadWorkshop(): Promise<void> {
        this.workshopArt = 'loading';
        try {
            await this.prepareArt('workshop');
            this.workshopArt = 'ready';
        } catch (error) {
            console.warn(error);
            this.workshopArt = 'failed';
        }
        if (this.isValid && this.play) this.play.dirty = true;
    }

    private get waitingForWorkshop() {
        return this.play?.workshopVisible && this.workshopArt !== 'ready';
    }

    private loadingWorkshop(): void {
        const p = this.stage.paint, y = (H + this.stage.viewport.extra) / 2;
        const failed = this.workshopArt === 'failed';
        p.box(0, 0, W, y*2, 0, '#352324');
        p.art('harvest', 79, W/2, y - 130, 175);
        p.text(failed ? '工厂画面加载失败' : '正在准备工厂…', W/2, y, 30, '#fff5da');
        if (failed) {
            p.surface!('mint', 245, y + 46, 260, 82, 22);
            p.text('重新加载', W/2, y + 87, 30, '#ffffff');
        }
        p.surface!('gold', 245, y + 164, 260, 82, 22);
        p.text('返回棋盘', W/2, y + 205, 30, '#502611');
    }

    private startGame(): void {
        let saved: string | undefined;
        try {
            saved = sys.localStorage.getItem(saveKey) || undefined;
        } catch (error) {
            this.readError = true;
            console.warn(error);
        }
        this.stage.fit();
        let demo:string|null=null;
        try { demo=sys.localStorage.getItem(farmKey); } catch(error) { console.warn(error); }
        this.play = new Play(this,saved,this.stage.viewport,demo);
        this.farm = new FarmDemo(this.stage.viewport,this.play,()=>this.prepareArt('farm'),
            typeof tt!=='undefined'?harvestVibration(tt):undefined);
        this.play.openFarm=()=>{void this.farm?.enter()};
        this.play.dirty = true;
        if (this.hidden) this.play.hide();
    }

    save(data: string): void {
        // Don't replace a potentially valid save after a storage read error.
        // Play reports both kinds of storage failure to the player.
        if (this.readError) throw new Error('读取本机存档失败');
        sys.localStorage.setItem(saveKey, data);
    }

    sound(effect: Effect, variation = 0): void {
        const clip = this.sounds[effect];
        if (!clip || this.hidden) return;
        // Creator's one-shot API supports volume but has no per-voice pitch.
        this.fx.playOneShot(clip, 0.7 + 0.025 * Math.min(4, Math.max(0, variation | 0)));
    }

    music(enabled: boolean): void {
        if (enabled === this.wantMusic) return;
        this.wantMusic = enabled;
        if (!this.bgm.clip) return;
        if (enabled && !this.hidden) this.bgm.play();
        else this.bgm.pause();
    }

    protected update(dt: number): void {
        if (this.hidden) return;
        const fps = this.stage.fps;
        if (fps) {
            const now = game.frameStartTime;
            if (this.fpsStart === undefined) this.fpsStart = now;
            else ++this.fpsFrames;
            const elapsed = now - this.fpsStart;
            if (elapsed >= 500) {
                fps.string = 'FPS ' + Math.round(this.fpsFrames * 1000 / elapsed);
                this.fpsStart = now;
                this.fpsFrames = 0;
            }
        }
        if (!this.play) return;
        if (this.farm?.active) {
            this.farm.tick(dt);
            this.farm.render(this.stage);
            this.stage.finish();
            return;
        }
        this.play.tick(dt);
        if (!this.play.dirty) return;
        this.play.dirty = false;
        if (this.waitingForWorkshop) {
            if (this.workshopArt === 'idle') void this.loadWorkshop();
            this.loadingWorkshop();
        } else this.play.render(this.stage.paint);
        this.stage.finish();
    }

    private get controls() { return this.farm?.active ? this.farm : this.play; }

    private pinch(e: EventTouch) {
        if (this.farm?.active || !this.play?.inWorkshop || this.waitingForWorkshop) return false;
        const touches = e.getAllTouches();
        if (touches.length !== 2) return false;
        const a = this.stage.point(touches[0]), b = this.stage.point(touches[1]);
        const x = (a.x + b.x) / 2, y = H - (a.y + b.y) / 2;
        const length = Math.hypot(a.x - b.x, (a.y - b.y) * (H + this.play.extraHeight()) / H);
        const prev = this.spread;
        this.finger = null;
        if (prev && prev.length > 5) this.play.pinch(prev.x, prev.y, length / prev.length, x, y);
        else this.play.cancel();
        this.spread = { x, y, length };
        return true;
    }

    private press(e: EventTouch): void {
        if (this.hidden || this.pinch(e) || this.finger !== null) return;
        if (this.retry) { void this.loadArt(); return; }
        if (!this.play) return;
        const pos = this.stage.point(e);
        if (pos.x < 0 || pos.x > W || pos.y < 0 || pos.y > H) return;
        if (!this.farm?.active && this.waitingForWorkshop) {
            const dy = (H/2 - pos.y) * (H + this.stage.viewport.extra) / H;
            if (Math.abs(pos.x - W/2) <= 130) {
                if (Math.abs(dy - 205) <= 41) this.play.toBoard();
                else if (Math.abs(dy - 87) <= 41 && this.workshopArt === 'failed') {
                    void this.loadWorkshop();
                    this.play.dirty = true;
                }
            }
            return;
        }
        this.finger = e.getID() ?? 0;
        this.controls?.down(pos.x, H - pos.y);
    }

    private drag(e: EventTouch): void {
        if (this.pinch(e)) return;
        if ((e.getID() ?? 0) !== this.finger) return;
        const pos = this.stage.point(e);
        this.controls?.move(pos.x, H - pos.y);
    }

    private release(e: EventTouch): void {
        this.spread = undefined;
        if ((e.getID() ?? 0) !== this.finger) return;
        this.finger = null;
        const pos = this.stage.point(e);
        this.controls?.up(pos.x, H - pos.y);
    }

    private cancelTouch(e: EventTouch): void {
        this.spread = undefined;
        if ((e.getID() ?? 0) !== this.finger) return;
        this.finger = null;
        this.controls?.cancel();
    }

    private hide(): void {
        if (this.hidden) return;
        this.hidden = true;
        this.fpsStart = undefined;
        this.fpsFrames = 0;
        this.spread = undefined;
        this.finger = null;
        if (this.farm?.active) this.farm.hide();
        this.play?.cancel();
        this.play?.hide();
    }

    private show(): void {
        if (!this.hidden) return;
        this.hidden = false;
        this.resize();
        this.play?.show();
        if (this.play) this.play.dirty = true;
    }

    protected onDestroy(): void {
        view.off('canvas-resize', this.resize, this);
        input.off(Input.EventType.TOUCH_START, this.press, this);
        input.off(Input.EventType.TOUCH_MOVE, this.drag, this);
        input.off(Input.EventType.TOUCH_END, this.release, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.cancelTouch, this);
        game.off(Game.EVENT_HIDE, this.hide, this);
        game.off(Game.EVENT_SHOW, this.show, this);
        this.stage.destroy();
        for (const asset of this.assets) asset.decRef();
    }
}
