import {
    _decorator, assetManager, Camera, Canvas, Color, Component,
    EventKeyboard, EventMouse, EventTouch, game, Game, input, Input, JsonAsset, KeyCode,
    resources, sys, Texture2D, TTFFont, view,
} from 'cc';
import type { AssetManager } from 'cc';
import { DEBUG } from 'cc/env';
import { saveKey } from './SaveData';
import type { Host, Sheet } from './Paint';
import type { GameCue } from './SoundDesign';
import { SoundStage } from './engine/SoundStage';
import { BundleQueue, cancelled, type PackageName } from './engine/BundleQueue';
import { Play } from './Play';
import { drawLoading, morningValley, type MainPage } from './ui/Navigation';
import { DebugPanel } from './ui/DebugPanel';
import { FarmScreen } from './farm/FarmScreen';
import {
    ArtTask, decodeMiB, factoryBundles, grids, hallBundles, inlineArt, PageArt, type ArtName,
} from './ArtBundles';
import { texturePages } from './Decor';
import type { SkinAtlas } from './Decor';
import { W, H } from './Viewport';
import { CocosStage } from './engine/CocosStage';
import type { DouyinDisplay } from './engine/CocosStage';
import { deviceVibration, type Vibrate, type VibrationDevice } from './engine/Vibration';

const { ccclass, property } = _decorator;
// Keep in-game tools available in this minified Douyin build as well as in the editor.
const releaseGameDebug = true;
const gameDebug = DEBUG || releaseGameDebug;

function forPage(name: PackageName, page: MainPage) {
    if (name === 'production' || name === 'board-rice') return page !== 'farm';
    if (page === 'farm') return name.startsWith('farm');
    if (page === 'factory') return name.startsWith('workshop');
    return name === 'board' || name === 'collection';
}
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
    // The scene can paint its first frame even when the main atlas is
    // still loading or a retry is required. This is the same texture asset.
    @property(Texture2D)
    private dawn: Texture2D | null = null;
    @property(TTFFont)
    private uiFont: TTFFont | null = null;
    private recoveryAge = 0;
    private stage!: CocosStage;
    private play: Play | null = null;
    private farm?: FarmScreen;
    private panels?: Record<'board' | 'factory' | 'farm', DebugPanel>;
    private get debug() { return this.play && this.panels?.[this.play.currentPage]; }
    private audio!: SoundStage;
    private readonly art = new Map<ArtName, {index: SkinAtlas; data?: JsonAsset; textures: Texture2D[]}>();
    private readonly packages = new BundleQueue<AssetManager.Bundle>(name => this.loadBundle(name));
    private readonly inactive = new Map<MainPage, number>();
    private settlementHallDay?: number;
    private lastPage?: MainPage;
    private lowMemory = false;
    private warming = false;
    private decoding = 0;
    private checkTextures = false;
    private interactive = false;
    vibrate?: Vibrate;
    private finger: number | null = null;
    private spread?: { x: number; y: number; length: number };
    private hidden = false;
    private resumedAt?: number;
    private fps = 'FPS --';
    private fpsStart?: number;
    private fpsFrames = 0;
    private retry = false;
    private readonly pageArt = new PageArt((...args) => this.prepareArt(...args), () => {
        if (this.isValid && this.play) this.play.dirty = true;
    }, group => this.releaseArt(group));

    protected onLoad(): void {
        game.frameRate = 60;
        // Cocos skips the platform call when the target already matches its 60 FPS default.
        if (typeof tt !== 'undefined') {
            try { tt.setPreferredFramesPerSecond?.(game.frameRate); }
            catch (error) { console.warn('无法设置抖音目标帧率', error); }
        }
        const camera = this.node.getComponent(Canvas)?.cameraComponent || this.node.getComponentInChildren(Camera);
        if (camera) camera.clearColor = new Color().fromHEX('#352324');
        this.stage = new CocosStage(this.node, { font: this.uiFont });
        if (this.dawn) {
            const { bank } = this.stage;
            bank.textures.sunrise = this.dawn;
            bank.index.sunrise = { page: 'sunrise', rect: [0, 0, 750, 1334] };
            bank.index.backdrop = { page: 'sunrise', rect: [0, 1344, 750, 500] };
        }
        this.stage.fit(typeof tt !== 'undefined' ? tt : undefined);
        view.on('canvas-resize', this.resize, this);
        this.audio = new SoundStage(this.node, name => this.packages.prefetch(name));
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
        else this.loadingText(this.retry ? '画面加载失败，轻触重试' : '正在打开农庄…');
    }

    private loadingText(text: string): void {
        const { viewport, paint } = this.stage;
        const height = H + viewport.extra, bleed = viewport.menuRow?.bleed ?? 0;
        if (this.art.has('resources')) {
            drawLoading(paint, this.play?.currentPage ?? 'farm', height, bleed, text, false, this.recoveryAge);
        } else {
            if (this.dawn) morningValley(paint, height, bleed);
            this.stage.text(text, W / 2, height / 2 - 50, 30, this.dawn ? '#154942' : '#fff5da');
        }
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

    private loadBundle(name: PackageName): Promise<AssetManager.Bundle> {
        // Creator routes loadBundle through tt.loadSubpackage on Douyin and uses local bundles in preview.
        const options = name === 'farm' && typeof tt !== 'undefined' ? {
            maxRetryCount: 0,
            onFileProgress: ({progress}: {progress: number}) => {
                if (this.isValid && this.farm && Number.isFinite(progress))
                    this.farm.progress = Math.round(progress);
            },
        } : { maxRetryCount: 0 };
        return new Promise<AssetManager.Bundle>((resolve, reject) => {
            assetManager.loadBundle(name, options, (err, result) => err ? reject(err) : resolve(result));
        });
    }

    private async loadSource(name: ArtName, background: boolean) {
        const bundle = name === 'resources' ? resources : await this.packages.request(name, background);
        const index = inlineArt[name];
        if (index) return { bundle, index };
        const data = await new Promise<JsonAsset>((resolve, reject) => {
            bundle.load('atlas', JsonAsset, (err, result) => err ? reject(err) : resolve(result));
        });
        if (!data.json) throw new Error('分包图集索引缺失 ' + name);
        return { bundle, index: data.json as SkinAtlas, data };
    }

    private async prepareArt(name: ArtName, background = false, wanted = () => true): Promise<void> {
        const originalPage = this.play?.currentPage;
        const obsolete = () => !this.isValid || !wanted() ||
            (name !== 'resources' && this.play && this.play.currentPage !== originalPage &&
                !forPage(name, this.play.currentPage));
        const { bundle, index, data } = await this.loadSource(name, background);
        data?.addRef();
        let installed = false;
        try {
            if (obsolete()) throw cancelled;
            const bank = this.stage.bank;
            const grid: readonly Sheet[] = grids[name];
            const pages = Array.from(texturePages(index, grid));
            const paths = pages.map(page => page + '/texture');
            // Two loads may finish in the same frame. Reserve both before
            // decoding, while the previous page's textures can still be freed.
            let textures: Texture2D[];
            this.decoding += decodeMiB[name];
            try {
                if (this.play) this.syncPage(this.play.currentPage, Date.now());
                this.enforceBudget();
                if (obsolete()) throw cancelled;
                textures = await new Promise<Texture2D[]>((resolve, reject) => {
                    bundle.load(paths, Texture2D, (err, result) => err ? reject(err) : resolve(result));
                });
            } finally {
                this.decoding -= decodeMiB[name];
            }
            for (const texture of textures) texture?.addRef();
            try {
                if (obsolete()) throw cancelled;
                if (textures.length !== paths.length || textures.some(texture => !texture))
                    throw new Error('分包贴图不完整 ' + name);
                Object.assign(bank.index, index);
                pages.forEach((page, i) => bank.textures[page] = textures[i]);
                try {
                    for (const sheet of grid) {
                        const region = index[sheet];
                        this.stage.slice(sheet, bank.textures[region?.page ?? sheet], region?.rect);
                    }
                } catch (error) {
                    this.stage.releaseArt(grid, index, textures);
                    throw error;
                }
                this.art.set(name, {index, data, textures});
                installed = true;
                this.checkTextures = true;
            } finally {
                if (!installed) for (const texture of textures) texture?.decRef();
            }
        } finally {
            if (!installed) data?.decRef();
        }
    }

    private textureMiB() {
        let bytes = 0;
        for (const {textures} of this.art.values())
            for (const t of textures) {
                // Some devices cannot generate mipmaps for an irregular atlas.
                // Include just the levels that the engine actually allocated.
                let w = t.width, h = t.height;
                for (let level = 0; level < (t.mipmapLevel || 1); level++) {
                    bytes += w * h * 4;
                    w = Math.max(1, w >> 1);
                    h = Math.max(1, h >> 1);
                }
            }
        return bytes / 1048576;
    }

    private releaseArt(group: ArtName) {
        const batch = this.art.get(group);
        if (!batch) return;
        this.stage.releaseArt(grids[group], batch.index, batch.textures);
        this.art.delete(group);
        for (const texture of batch.textures) texture.decRef();
        batch.data?.decRef();
    }

    private onMemoryWarning = () => {
        this.lowMemory = true;
        this.packages.memoryWarning();
        this.trimArt();
        // The base farm has a complete lower-resolution version of the scenery.
        if (this.play?.currentPage === 'farm') {
            this.pageArt.releasePage('farm');
            this.farm?.trimOptional();
        }
    };

    private trimArt() {
        if (!this.play) return;
        const page = this.play.currentPage;
        this.pageArt.releaseInactive(page, this.play.game.day >= this.play.game.calendar.riceDay);
        if (page === 'farm') this.pageArt.releaseProduction();
        this.farm?.releaseInactive();
        this.inactive.clear();
        this.play.dirty = true;
    }

    private evict(page: MainPage) {
        this.pageArt.releasePage(page);
        if (page === 'farm') this.farm?.releaseInactive();
        this.inactive.delete(page);
        if (this.play?.currentPage === 'farm' && !this.inactive.size) this.pageArt.releaseProduction();
    }

    private syncPage(page: MainPage, now: number) {
        if (page !== this.lastPage) {
            if (this.lastPage) this.inactive.set(this.lastPage, now);
            this.inactive.delete(page);
            this.lastPage = page;
            this.settlementHallDay = undefined;
            this.packages.discardWaiting(name => forPage(name, page));
            this.interactive = false;
            this.checkTextures = true;
        }
    }

    private enforceBudget() {
        const budget = this.lowMemory || this.stage.limitedDevice ? 96 : 120;
        for (const name of this.inactive.keys()) {
            if (this.textureMiB() + this.decoding <= budget) break;
            this.evict(name);
        }
    }

    private backgroundArt() {
        const farm = this.farm!, now = Date.now();
        this.syncPage(this.play!.currentPage, now);
        // Age each page separately. Bouncing between two tabs must not keep
        // the third one alive forever.
        const limited = this.lowMemory || this.stage.limitedDevice;
        const ttl = limited ? 15000 : 60000;
        for (const [name, left] of this.inactive) {
            if (now - left >= ttl) this.evict(name);
        }
        if (this.checkTextures) {
            this.checkTextures = false;
            this.enforceBudget();
        }
        // After the first playable frame, sharpen the map before speculative
        // work art. Required gate and research loads still use the foreground slot.
        if (this.interactive && farm.active && farm.ready && !farm.loadingFields && this.canWarm)
            this.trackWarm(this.pageArt.preload('farm-scene') ?? farm.warmWork());
    }

    private get canWarm() {
        return !this.warming && this.packages.canWarm;
    }

    private trackWarm(job?: Promise<void>) {
        if (!job) return;
        this.warming = true;
        void job.then(() => { this.warming = false; });
    }

    // A bundle fetch transfers the subpackage without decoding its textures.
    // Only install art for the current view and immediately upcoming transitions.
    private warmAhead() {
        if (!this.canWarm) return;
        const play = this.play!, farm = this.farm!, g = play.game;
        const stage = g.factory.state.stage;
        const riceDay = g.calendar.riceDay;
        if (farm.active) {
            if (!farm.ready || farm.loadingFields) return;
            if (g.farm.fields[0].line.mill) this.packages.prefetch('production');
            if (g.farm.shipped.some(Boolean)) {
                for (const name of factoryBundles[stage]) this.packages.prefetch(name);
                if (g.day >= riceDay) this.packages.prefetch('board-rice');
            }
        } else if (play.currentPage === 'factory') {
            if (stage === 2 && g.deepCount === 10 && g.buildReady) {
                const next = this.pageArt.preload(hallBundles[3]);
                if (next) return this.trackWarm(next);
            }
            if (g.factory.totalStock) {
                this.packages.prefetch('board');
                this.packages.prefetch('collection');
            }
        } else if (g.settling) {
            const next = g.supply.stageAt(g.day + 1);
            const retained = this.inactive.has('factory');
            // A cold settlement can warm a hall before the first factory visit.
            // Allow retries until eviction, then leave the next load to a real visit.
            if (next > stage && (next === 1 || next === 2) && (retained || this.settlementHallDay !== g.day)) {
                this.packages.prefetch(next === 1 ? 'workshop-extra' : 'workshop-late');
                if (!this.canWarm) return;
                const floor = this.pageArt.preload(hallBundles[next]);
                if (floor) {
                    this.settlementHallDay = g.day;
                    if (!retained) this.inactive.set('factory', Date.now());
                    return this.trackWarm(floor);
                }
            }
        }
        if (g.day === riceDay - 1) {
            if (play.currentPage === 'board') this.trackWarm(this.pageArt.preload('board-rice'));
            else this.packages.prefetch('board-rice');
        }
    }

    private waitForPage() {
        const play = this.play!, g = play.game;
        return this.pageArt.waitFor(play.workshopVisible, g.factory.state.stage,
            play.floor.previousStage(g.factory), g.day >= g.calendar.riceDay || play.workshopVisible && play.floor.showingStock);
    }

    private startGame(): void {
        let saved: string | null | undefined;
        try {
            saved = sys.localStorage.getItem(saveKey) || undefined;
        } catch (error) {
            saved = null;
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
        const prepare = (name: ArtName) =>
            (bg: boolean, wanted: () => boolean) => this.prepareArt(name, bg, wanted);
        const task = (name: ArtName) => new ArtTask(prepare(name), undefined, () => this.releaseArt(name));
        this.farm = new FarmScreen(viewport, this.play, prepare('farm'), this.vibrate, {
            work: task('farm-work'), extra: task('farm-extra'), releaseBase: () => this.releaseArt('farm'),
            canWarm: () => this.canWarm,
        });
        this.play.startFarm(() => { void this.farm?.enter(); });
        this.lastPage = this.play.currentPage;
        // A pending settlement bypasses farm entirely, even during a long offline catch-up.
        if (!this.farm.active) this.waitForPage();
        if (this.hidden) this.play.hide();
    }

    save(data: string): void {
        sys.localStorage.setItem(saveKey, data);
    }

    sound(event: GameCue, variant = 0) { this.audio.cue(event, variant); }
    music(enabled: boolean) { this.audio.music(enabled); }
    effects(enabled: boolean) { this.audio.effects(enabled); }

    protected update(dt: number): void {
        if (this.hidden) return;
        if (gameDebug) {
            const now = game.frameStartTime;
            if (this.fpsStart === undefined) this.fpsStart = now;
            else ++this.fpsFrames;
            const elapsed = now - this.fpsStart;
            if (elapsed >= 500) {
                const label = 'FPS ' + Math.round(this.fpsFrames * 1000 / elapsed);
                if (label !== this.fps) {
                    this.fps = label;
                    if (this.play) this.play.dirty = true;
                }
                this.fpsStart = now;
                this.fpsFrames = 0;
            }
        }
        if (!this.play) return;
        if (this.play.restoring) {
            this.recoveryAge += dt;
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
            this.warmAhead();
        }
        const paused = this.debug?.opened;
        if (paused && !this.play.dirty) return;
        if (this.farm?.active) {
            if (!paused) this.farm.tick(dt);
            this.farm.sceneReady = this.pageArt.sceneReady;
            this.farm.render(this.stage, this.stage.paint);
            this.interactive = this.farm.ready;
            if (this.farm.ready) this.play.drawToast(this.stage.paint, paused ? 0 : dt);
            this.debug?.render(this.stage, this.farm.ready, this.fps);
            if (paused) this.play.dirty = false;
        } else {
            const pending = this.waitForPage();
            if (!paused) this.play.tick(dt, !!pending);
            if (!this.play.dirty) return;
            this.play.dirty = false;
            const shop = !pending && this.play.currentPage === 'board';
            this.play.render(shop ? this.stage.counter : this.stage.paint, pending);
            this.interactive = !pending;
            this.debug?.render(this.stage, this.play.headerVisible, this.fps);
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
        this.packages.suspend();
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
        this.packages.resume();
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
        this.packages.destroy();
        this.audio.destroy();
        this.stage.destroy();
        for (const {data, textures} of this.art.values()) {
            data?.decRef();
            for (const texture of textures) texture.decRef();
        }
        this.art.clear();
    }
}
