import {
    _decorator, assetManager, Camera, Canvas, Color, Component,
    EventKeyboard, EventMouse, EventTouch, game, Game, input, Input, JsonAsset, KeyCode,
    resources, sys, Texture2D, view,
} from 'cc';
import type { AssetManager } from 'cc';
import { saveKey } from './SaveData';
import type { Host, Sheet } from './Paint';
import type { GameCue } from './SoundDesign';
import { SoundStage } from './engine/SoundStage';
import { Play } from './Play';
import { DebugPanel } from './ui/DebugPanel';
import { FarmScreen } from './farm/FarmScreen';
import { bundleOf, grids, groupAtlas, inlineArt, PageArt, type ArtGroup, type ArtName } from './ArtBundles';
import { texturePages } from './Decor';
import type { SkinAtlas } from './Decor';
import { W, H } from './Viewport';
import { CocosStage } from './engine/CocosStage';
import type { DouyinDisplay } from './engine/CocosStage';
import { deviceVibration, type Vibrate, type VibrationDevice } from './engine/Vibration';

const { ccclass } = _decorator;
// Keep the in-game tools available in optimized Douyin builds during development.
const gameDebug = true;
const directions = new Map([
    [KeyCode.KEY_W, 'w'], [KeyCode.KEY_A, 'a'], [KeyCode.KEY_S, 's'], [KeyCode.KEY_D, 'd'],
    [KeyCode.ARROW_UP, 'up'], [KeyCode.ARROW_DOWN, 'down'], [KeyCode.ARROW_LEFT, 'left'], [KeyCode.ARROW_RIGHT, 'right'],
]);

type Douyin = VibrationDevice & DouyinDisplay & {
    onMemoryWarning?(callback: () => void): void;
    offMemoryWarning?(callback: () => void): void;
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
    private audio!: SoundStage;
    private readonly sources = new Map<ArtName, Promise<{
        bundle: AssetManager.Bundle; index: SkinAtlas; data?: JsonAsset;
    }>>();
    private readonly art = new Map<ArtGroup, {index: SkinAtlas; data?: JsonAsset; textures: Texture2D[]}>();
    private warming = false;
    private sceneRetry = 0;
    private lowMemoryUntil = 0;
    private lastPage?: string;
    private trimAfter = 0;
    private interactive = false;
    vibrate?: Vibrate;
    private finger: number | null = null;
    private spread?: { x: number; y: number; length: number };
    private hidden = false;
    private resumedAt?: number;
    private fpsStart?: number;
    private fpsFrames = 0;
    private retry = false;
    private readonly pageArt = new PageArt(name => this.prepareArt(name), () => {
        if (this.isValid && this.play) this.play.dirty = true;
    }, group => this.releaseArt(group));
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
        this.stage = new CocosStage(this.node, { showFps: gameDebug });
        this.stage.fit(typeof tt !== 'undefined' ? tt : undefined);
        view.on('canvas-resize', this.resize, this);
        this.audio = new SoundStage(this.node);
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
        if (typeof tt !== 'undefined') tt.onMemoryWarning?.(this.onMemoryWarning);
        void this.loadArt();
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

    private loadBundle(name: ArtName): Promise<AssetManager.Bundle> {
        // Creator routes loadBundle through tt.loadSubpackage on Douyin and uses local bundles in preview.
        const options = name === 'farm' && typeof tt !== 'undefined' ? {
            onFileProgress: ({progress}: {progress: number}) => {
                if (this.isValid && this.farm && Number.isFinite(progress))
                    this.farm.progress = Math.round(progress);
            },
        } : {};
        return new Promise<AssetManager.Bundle>((resolve, reject) => {
            assetManager.loadBundle(name, options, (err, result) => err ? reject(err) : resolve(result));
        });
    }

    private async loadSource(name: ArtName) {
        const bundle = name === 'resources' ? resources : await this.loadBundle(name);
        const index = inlineArt[name];
        if (index) return { bundle, index };
        const data = await new Promise<JsonAsset>((resolve, reject) => {
            bundle.load('atlas', JsonAsset, (err, result) => err ? reject(err) : resolve(result));
        });
        if (!data.json) throw new Error('分包图集索引缺失 ' + name);
        return { bundle, index: data.json as SkinAtlas, data };
    }

    private async prepareArt(group: ArtGroup): Promise<void> {
        const start = Date.now(), name = bundleOf(group);
        // Concurrent floor and equipment requests share the bundle and atlas load.
        let source = this.sources.get(name);
        if (!source) {
            source = this.loadSource(name);
            this.sources.set(name, source);
            const clear = () => this.sources.delete(name);
            source.then(clear, clear);
        }
        const { bundle, index: full, data } = await source;
        if (!this.isValid) return;
        const bank = this.stage.bank;
        const index = groupAtlas(group, full);
        const grid: readonly Sheet[] = grids[name];
        const pages = Array.from(texturePages(index, grid));
        const paths = pages.map(page => page + '/texture');
        // Install only complete batches so retries never acquire duplicate texture references.
        const textures = await new Promise<Texture2D[]>((resolve, reject) => {
            bundle.load(paths, Texture2D, (err, result) => err ? reject(err) : resolve(result));
        });
        if (!this.isValid) return;
        if (textures.length !== paths.length || textures.some(texture => !texture)) {
            throw new Error('分包贴图不完整 ' + name);
        }
        data?.addRef();
        for (const texture of textures) texture.addRef();
        this.art.set(group, {index, data, textures});
        if (gameDebug) console.log('[art]', group, Date.now() - start, 'ms', this.textureMiB(), 'MiB RGBA');
        Object.assign(bank.index, index);
        pages.forEach((page, i) => bank.textures[page] = textures[i]);
        for (const sheet of grid) {
            const region = index[sheet];
            this.stage.slice(sheet, bank.textures[region?.page ?? sheet], region?.rect);
        }
    }

    private textureMiB() {
        let bytes = 0;
        for (const {textures} of this.art.values())
            for (const t of textures) bytes += t.width * t.height * 4;
        return (bytes / 1048576).toFixed(1);
    }

    private releaseArt(group: ArtGroup) {
        const batch = this.art.get(group);
        if (!batch) return;
        this.stage.releaseArt(grids[bundleOf(group)], batch.index, batch.textures);
        this.art.delete(group);
        for (const texture of batch.textures) texture.decRef();
        batch.data?.decRef();
    }

    private onMemoryWarning = () => {
        this.lowMemoryUntil = Date.now() + 30000;
        this.trimArt();
        this.trimAfter = this.lowMemoryUntil;
    };

    private trimArt() {
        if (!this.play) return;
        this.pageArt.releaseInactive(this.play.currentPage);
        this.farm?.releaseFields();
    }

    private backgroundArt() {
        const play = this.play!, farm = this.farm!, game = play.game, now = Date.now();
        if (play.currentPage !== this.lastPage) {
            this.lastPage = play.currentPage;
            this.trimAfter = now + 90000;
            this.interactive = false;
        }
        if (now < this.lowMemoryUntil) return;
        if (now >= this.trimAfter) {
            this.trimArt();
            this.trimAfter = Infinity;
        }
        if (!this.interactive || this.warming || farm.loadingFields) return;
        let next: Promise<void> | undefined;
        if (farm.active && farm.ready) {
            if (!this.pageArt.sceneReady && now >= this.sceneRetry) {
                this.sceneRetry = now + 30000;
                next = this.pageArt.preload('farm-scene', true);
            } else if (game.farm.fields[0].line.mill) next = this.pageArt.preload('production');
        } else if (play.currentPage === 'board' && game.settling && game.factory.state.stage === 0 &&
            game.supply.stageAt(game.day + 1) > 0) {
            next = this.pageArt.preload('workshop-extra');
        }
        if (next) {
            this.warming = true;
            void next.then(() => { this.warming = false; });
        }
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
        if (gameDebug) {
            this.panels = {
                board: new DebugPanel(this.play, viewport),
                factory: new DebugPanel(this.play, viewport),
                farm: new DebugPanel(this.play, viewport, () => {
                    if (this.play) this.farm?.view.relocate(this.play.game.farm);
                }),
            };
        }
        this.farm = new FarmScreen(viewport, this.play, () => this.prepareArt('farm'),
            this.vibrate, () => this.prepareArt('farm-extra'), () => this.releaseArt('farm-extra'));
        this.play.startFarm(() => { void this.farm?.enter(); });
        if (this.hidden) this.play.hide();
    }

    save(data: string): void {
        // Don't replace a potentially valid save after a storage read error.
        // Play reports both kinds of storage failure to the player.
        if (this.readError) throw new Error('读取本机存档失败');
        sys.localStorage.setItem(saveKey, data);
    }

    sound(event: GameCue, variant = 0) { this.audio.cue(event, variant); }
    music(enabled: boolean) { this.audio.music(enabled); }
    effects(enabled: boolean) { this.audio.effects(enabled); }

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
        this.backgroundArt();
        if (this.interactive) {
            const page = this.play.currentPage;
            const focused = !!this.debug?.opened || (page === 'farm'
                ? !!this.farm?.upgradeOpen : !this.play.headerVisible);
            const running = page === 'factory' && this.play.game.factory.state.units.some(u => u.job);
            this.audio.update(dt, page, focused, running);
        }
        const paused = this.debug?.opened;
        if (paused && !this.play.dirty) return;
        if (this.farm?.active) {
            if (!paused) this.farm.tick(dt);
            this.farm.sceneReady = this.pageArt.sceneReady;
            this.farm.render(this.stage, this.stage.paint);
            this.interactive = this.farm.ready;
            if (this.farm.ready) this.play.drawToast(this.stage.paint, paused ? 0 : dt);
            this.debug?.render(this.stage, this.farm.ready);
            if (paused) this.play.dirty = false;
        } else {
            const factory = this.play.game.factory;
            const pending = this.pageArt.waitFor(this.play.workshopVisible, factory.state.stage,
                this.play.floor.previousStage(factory));
            if (!paused) this.play.tick(dt, !!pending);
            if (!this.play.dirty) return;
            this.play.dirty = false;
            this.play.render(this.stage.paint, pending);
            this.interactive = !pending;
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
        if (!this.play?.inWorkshop || this.hidden || this.play.restoring || this.finger !== null || this.debug?.opened) return;
        const { x, y } = this.stage.point(e);
        if (x < 0 || x > W) return;
        const factor = Math.exp(Math.max(-240, Math.min(240, e.getScrollY() / 5)) * .00175);
        this.play.pinch(x, H - y, factor);
    }

    private workshopPinch(e: EventTouch) {
        if (!this.play?.inWorkshop || this.play.restoring || this.hidden || this.debug?.capturing) return false;
        const touches = e.getAllTouches();
        if (touches.length !== 2) return false;
        const a = this.stage.point(touches[0]), b = this.stage.point(touches[1]);
        const x = (a.x + b.x) / 2, y = H - (a.y + b.y) / 2;
        const length = Math.hypot(a.x - b.x, (a.y - b.y) * (H + this.play.extraHeight()) / H);
        const prev = this.spread;
        this.finger = null;
        if (!prev || prev.length <= 5) this.play.cancel();
        else this.play.pinch(prev.x, prev.y, length / prev.length, x, y);
        this.spread = { x, y, length };
        return true;
    }

    private press(e: EventTouch): void {
        if (this.hidden || this.play?.restoring || this.workshopPinch(e) || this.finger !== null) return;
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
        if (this.workshopPinch(e)) return;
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
        this.audio.suspend();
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
        this.audio.resume();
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
        if (typeof tt !== 'undefined') tt.offMemoryWarning?.(this.onMemoryWarning);
        this.audio.destroy();
        this.stage.destroy();
        for (const {data, textures} of this.art.values()) {
            data?.decRef();
            for (const texture of textures) texture.decRef();
        }
        this.art.clear();
    }
}
