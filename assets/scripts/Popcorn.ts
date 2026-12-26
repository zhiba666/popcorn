import {
    _decorator, Asset, assetManager, AudioClip, AudioSource, Camera, Canvas, Color, Component,
    EventKeyboard, EventMouse, EventTouch, game, Game, input, Input, JsonAsset, KeyCode,
    resources, sys, Texture2D, view,
} from 'cc';
import type { AssetManager } from 'cc';
import { DEBUG } from 'cc/env';
import { saveKey } from './Paint';
import type { Effect, Host, Sheet } from './Paint';
import { Play } from './Play';
import { DebugPanel } from './ui/DebugPanel';
import { harvestKinds } from './farm/Farm';
import { FarmScreen } from './farm/FarmScreen';
import { grids, inlineArt, PageArt, type ArtName } from './ArtBundles';
import { texturePages } from './Decor';
import type { SkinAtlas } from './Decor';
import { W, H } from './Viewport';
import { child, CocosStage } from './engine/CocosStage';
import type { DouyinDisplay } from './engine/CocosStage';
import { deviceVibration, type Vibrate, type VibrationDevice } from './engine/Vibration';

const { ccclass } = _decorator;
const tracks: (Effect | 'bgm')[] = ['bgm', 'pop', 'merge', 'unlock', 'order', 'buy', 'click'];
const directions = new Map([
    [KeyCode.KEY_W, 'w'], [KeyCode.KEY_A, 'a'], [KeyCode.KEY_S, 's'], [KeyCode.KEY_D, 'd'],
    [KeyCode.ARROW_UP, 'up'], [KeyCode.ARROW_DOWN, 'down'], [KeyCode.ARROW_LEFT, 'left'], [KeyCode.ARROW_RIGHT, 'right'],
]);

type Douyin = VibrationDevice & DouyinDisplay & {
    setPreferredFramesPerSecond?(fps: number): void;
};
declare const tt: Douyin | undefined;

@ccclass('Popcorn')
export class Popcorn extends Component implements Host {
    private stage!: CocosStage;
    private play: Play | null = null;
    private farm?: FarmScreen;
    private panels?: Record<'board' | 'factory' | 'farm', DebugPanel>;
    private get debug() { return this.play && this.panels?.[this.play.currentPage]; }
    private assets: Asset[] = [];
    private sounds: Partial<Record<Effect, AudioClip>> = {};
    private bgm!: AudioSource;
    private fx!: AudioSource;
    private wantMusic = false;
    vibrate?: Vibrate;
    readonly supportsPinch = true;
    private finger: number | null = null;
    private spread?: { x: number; y: number; length: number };
    private hidden = false;
    private resumedAt?: number;
    private fpsStart?: number;
    private fpsFrames = 0;
    private retry = false;
    private readonly pageArt = new PageArt(name => this.prepareArt(name), () => {
        if (this.isValid && this.play) this.play.dirty = true;
    });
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
        this.stage = new CocosStage(this.node, { showFps: DEBUG });
        this.stage.fit(typeof tt !== 'undefined' ? tt : undefined);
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
        input.on(Input.EventType.MOUSE_WHEEL, this.wheel, this);
        input.on(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.on(Input.EventType.KEY_UP, this.keyUp, this);
        if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('blur', this.cancelInput);
        void this.loadArt();
        for (const key of tracks) this.loadTrack(resources, key);
    }

    private loadTrack(bundle: AssetManager.Bundle, key: Effect | 'bgm') {
        bundle.load('audio/' + key, AudioClip, (err, clip) => {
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

    private cancelInput = () => {
        this.finger = null;
        this.spread = undefined;
        this.debug?.cancel();
        this.farm?.cancel();
        this.play?.cancel();
    };

    private resize(): void {
        this.cancelInput();
        this.stage.fit(typeof tt !== 'undefined' ? tt : undefined);
        if (this.play) this.play.dirty = true;
    }

    private loadingText(text: string): void {
        this.stage.text(text, W / 2, H / 2, 30, '#fff5da');
        this.stage.finish();
    }

    private async loadArt(): Promise<void> {
        this.retry = false;
        this.loadingText('正在打开农庄…');
        try {
            await this.prepareArt('resources');
        } catch (error) {
            if (!this.isValid) return;
            console.warn(error);
            this.retry = true;
            this.loadingText('画面加载失败，轻触重试');
            return;
        }
        if (this.isValid) this.startGame();
    }

    private async prepareArt(name: ArtName): Promise<void> {
        // Creator routes loadBundle through tt.loadSubpackage on Douyin and uses local bundles in preview.
        const options = name === 'farm' && typeof tt !== 'undefined' ? {
            onFileProgress: ({progress}: {progress: number}) => {
                if (this.isValid && this.farm && Number.isFinite(progress))
                    this.farm.progress = Math.round(progress);
            },
        } : {};
        const bundle = name === 'resources' ? resources : await new Promise<AssetManager.Bundle>((resolve, reject) => {
            assetManager.loadBundle(name, options, (err, result) => err ? reject(err) : resolve(result));
        });
        if (!this.isValid) return;
        const bank = this.stage.bank;
        let index = inlineArt[name];
        let data: JsonAsset | undefined;
        if (!index) {
            data = await new Promise<JsonAsset>((resolve, reject) => {
                bundle.load('atlas', JsonAsset, (err, result) => err ? reject(err) : resolve(result));
            });
            if (!this.isValid) return;
            if (!data.json) throw new Error('分包图集索引缺失 ' + name);
            index = data.json as SkinAtlas;
        }
        const pages = texturePages(index);
        const grid: readonly Sheet[] = grids[name];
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
        if (data) this.assets.push(data.addRef());
        Object.assign(bank.index, index);
        this.assets.push(...textures.map(texture => texture.addRef()));
        grid.forEach((sheet, i) => this.stage.slice(sheet, textures[i]));
        let i = grid.length;
        for (const page of pages) bank.textures[page] = textures[i++];
        // Optional audio travels with the farm. A missing clip must not block entry.
        if (name === 'farm') for (const key of harvestKinds) if (key !== 'rice') this.loadTrack(bundle, key);
    }

    private startGame(): void {
        let saved: string | undefined;
        try {
            saved = sys.localStorage.getItem(saveKey) || undefined;
        } catch (error) {
            this.readError = true;
            console.warn(error);
        }
        this.stage.fit(typeof tt !== 'undefined' ? tt : undefined);
        const viewport = this.stage.viewport;
        this.vibrate = typeof tt !== 'undefined' ? deviceVibration(tt) : undefined;
        this.play = new Play(this, saved, viewport, true);
        if (DEBUG) {
            this.panels = {
                board: new DebugPanel(this.play, viewport),
                factory: new DebugPanel(this.play, viewport),
                farm: new DebugPanel(this.play, viewport, () => {
                    if (this.play) this.farm?.view.relocate(this.play.game.farm);
                }),
            };
        }
        this.farm = new FarmScreen(viewport, this.play, () => this.prepareArt('farm'),
            this.vibrate, () => this.prepareArt('farm-extra'));
        this.play.startFarm(() => { void this.farm?.enter(); });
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
        if (this.play.restoring) {
            this.play.continueRestore();
            if (this.play.restoring) this.loadingText('正在恢复进度…');
            return;
        }
        // The first frame on resume can still include time settled by Play.show().
        if (this.resumedAt !== undefined) {
            dt = Math.min(dt, Math.max(0, Date.now() - this.resumedAt) / 1000);
            this.resumedAt = undefined;
        }
        const paused = this.debug?.opened;
        if (paused && !this.play.dirty) return;
        if (this.farm?.active) {
            if (!paused) this.farm.tick(dt);
            this.farm.render(this.stage, this.stage.paint);
            if (this.farm.ready) this.play.drawToast(this.stage.paint, paused ? 0 : dt);
            this.debug?.render(this.stage, this.farm.ready);
            if (paused) this.play.dirty = false;
        } else {
            if (!paused) this.play.tick(dt);
            if (!this.play.dirty) return;
            this.play.dirty = false;
            this.play.render(this.stage.paint, this.pageArt.waitFor(this.play));
            this.debug?.render(this.stage, this.play.headerVisible);
        }
        this.stage.finish();
    }

    private get controls() {
        if (this.debug?.capturing) return this.debug;
        return this.farm?.active ? this.farm : this.play;
    }

    private keyDown(e: EventKeyboard): void {
        const direction = directions.get(e.keyCode);
        if (direction && !this.play?.restoring && this.farm?.active && !this.hidden && !this.debug?.capturing) this.farm.key(direction, true);
    }

    private keyUp(e: EventKeyboard): void {
        const direction = directions.get(e.keyCode);
        if (direction && this.farm?.active) this.farm.key(direction, false);
    }

    private wheel(e: EventMouse): void {
        if (this.hidden || !this.play || this.play.restoring || this.finger !== null || this.debug?.opened) return;
        const factor = Math.exp(Math.max(-240, Math.min(240, e.getScrollY() / 5)) * .00175);
        if (this.farm?.active) this.farm.magnify(factor);
        else if (this.play.inWorkshop) {
            const { x, y } = this.stage.point(e);
            if (x >= 0 && x <= W) this.play.pinch(x, H - y, factor);
        }
    }

    private pinch(e: EventTouch) {
        if (!this.play || this.play.restoring || this.hidden || this.debug?.capturing) return false;
        if (!this.farm?.active && !this.play.inWorkshop) return false;
        const touches = e.getAllTouches();
        if (touches.length !== 2) return false;
        const a = this.stage.point(touches[0]), b = this.stage.point(touches[1]);
        const x = (a.x + b.x) / 2, y = H - (a.y + b.y) / 2;
        const length = Math.hypot(a.x - b.x, (a.y - b.y) * (H + this.play.extraHeight()) / H);
        const prev = this.spread;
        this.finger = null;
        if (!prev || prev.length <= 5) this.controls?.cancel();
        else if (this.farm?.active) this.farm.magnify(length / prev.length);
        else this.play.pinch(prev.x, prev.y, length / prev.length, x, y);
        this.spread = { x, y, length };
        return true;
    }

    private press(e: EventTouch): void {
        if (this.hidden || this.play?.restoring || this.pinch(e) || this.finger !== null) return;
        if (this.retry) { void this.loadArt(); return; }
        if (!this.play) return;
        const pos = this.stage.point(e);
        if (pos.x < 0 || pos.x > W || pos.y < 0 || pos.y > H) return;
        this.finger = e.getID() ?? 0;
        if (this.debug?.down(pos.x, H - pos.y)) {
            if (this.farm?.active) this.farm.hide();
            else this.play.cancel();
            return;
        }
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
        this.debug?.close();
        if (this.farm?.active) this.farm.hide();
        this.play?.cancel();
        this.play?.hide();
    }

    private show(): void {
        if (!this.hidden) return;
        this.hidden = false;
        this.resize();
        this.resumedAt = Date.now();
        this.play?.show();
        if (this.play) this.play.dirty = true;
    }

    protected onDestroy(): void {
        view.off('canvas-resize', this.resize, this);
        input.off(Input.EventType.TOUCH_START, this.press, this);
        input.off(Input.EventType.TOUCH_MOVE, this.drag, this);
        input.off(Input.EventType.TOUCH_END, this.release, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.cancelTouch, this);
        input.off(Input.EventType.MOUSE_WHEEL, this.wheel, this);
        input.off(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.off(Input.EventType.KEY_UP, this.keyUp, this);
        if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('blur', this.cancelInput);
        game.off(Game.EVENT_HIDE, this.hide, this);
        game.off(Game.EVENT_SHOW, this.show, this);
        this.stage.destroy();
        for (const asset of this.assets) asset.decRef();
    }
}
