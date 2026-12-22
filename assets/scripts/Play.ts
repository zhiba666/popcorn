import { Game } from './Game';
import type { Item, Order, Preset } from './Game';
import { BoardMotion, cx, cy, held, pose } from './board/BoardMotion';
import type { Pose } from './board/BoardMotion';
import { BoardFeedback, sparkleDuration } from './board/BoardFeedback';
import { drawSelection } from './board/BoardHints';
import { drawBoard } from './board/BoardView';
import { PRODUCTS } from './workshop/Factory';
import { FactoryRoom } from './workshop/FactoryRoom';
import type { Panel, PanelAction } from './workshop/FactoryPanel';
import { PackingFeedback } from './workshop/PackingFeedback';
import { goodsArt } from './Paint';
import type { PackedItem, Product, Upgrade } from './workshop/Factory';
import type { Paint, Host, Effect, OrderFood } from './Paint';
import { customerCodes as codes, holdDelay, holdInterval } from './Config';
import { planOrder, quickPartner } from './orders/OrderPlan';
import type { OrderPlan } from './orders/OrderPlan';
import { drawOrderTickets } from './orders/OrderTickets';
import { OrderStrip } from './orders/OrderStrip';
import { cream } from './Ui';
import { dockRoom, drawGold, drawHeader, drawTabs, drawDepotShortcut, drawDispenserShortcut, type MainPage } from './ui/Navigation';
import { confirmDiscard } from './ui/Dialog';
import type { Dialog } from './ui/Dialog';
import { confirmRestart, drawSettings } from './ui/SettingsDialog';
import { drawMaterials } from './ui/MaterialsDialog';
import { drawCelebration } from './ui/CelebrationDialog';
import type { Viewport } from './Viewport';

import { drawDispensers } from './ui/BoardDialogs';
import { drawWarehouse } from './ui/WarehouseDialog';
import { ProcessingDialog } from './ui/ProcessingDialog';

type Modal = 'dispensers' | 'warehouse' | 'processing' | 'depot' | 'config' | 'restart' | 'trash' | 'ending' | '';
type Rect = { x: number; y: number; w: number; h: number };
type Area = Rect & { run: () => void };
type Touch = {
    x: number;
    y: number;
    startX: number;
    startY: number;
    next: number;
    from: number;
    drag: boolean;
    dragStart: number;
    hover: number;
    hoverStart: number;
    repeat: boolean;
    shots: number;
    hit?: Area;
    stripStart?: number;
    scrolled?: boolean;
    onFloor?: boolean;
};
const inside = (a: Rect, x: number, y: number) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;

export class Play {
    dirty = true;
    get game() {return this.g}
    persist() { this.save(); this.dirty=true; }
    openFarm?:()=>void;
    extraHeight = () => this.viewport?.extra ?? 0;
    private get menuRow() { return this.viewport?.menuRow; }
    // Grow the tickets upward from the counter to keep them close to the menu row.
    get boardInset() { return Math.round(this.extraHeight() * (this.menuRow ? .55 : .79)); }
    get dockRoom() { return dockRoom(this.extraHeight(), this.menuRow); }
    private boardY(y: number) { return y * (1334 + this.extraHeight()) / 1334 - this.boardInset; }
    readonly packing = new PackingFeedback();
    private packed: PackedItem[] = [];
    private g: Game;
    private host: Host;
    private p!: Paint;
    private areas: Area[] = [];
    private page: MainPage = 'board';
    private loading = false;
    private modal: Modal = '';
    readonly floor = new FactoryRoom();
    private hitOffset = 0;
    private processing = new ProcessingDialog();
    get currentPage() { return this.page; }
    private strip = new OrderStrip();
    private plans: OrderPlan[] = [];
    private located?: { cell: number; start: number };
    private selected = -1;
    private lastTap?: { item: Item; time: number };
    private touch?: Touch;
    private reveal?: { cell: number; opened: number[]; start: number };
    private time = 0;
    private redraw = 0;
    private untilSave = 10;
    private background = '';
    private recovery?: { raw: string; task: Generator<void> };
    private toastUntil = 0;
    private toast = '';
    private motion = new BoardMotion();
    private feedback = new BoardFeedback();
    private bursts: { i: number; start: number; tier: number }[] = [];

    constructor(host: Host, saved?: string, private readonly viewport?: Viewport, private readonly deferOffline = false) {
        this.g = this.restore(saved);
        this.host = host;
        this.resume();
    }

    private restore(raw?: string) {
        if (!raw || !this.deferOffline) return new Game(raw);
        return new Game(raw, task => { this.recovery = { raw, task }; });
    }

    get restoring() { return !!this.recovery; }

    continueRestore(budgetMs = 9) {
        if (!this.recovery) return;
        const start = Date.now();
        try {
            do {
                if (!this.recovery.task.next().done) continue;
                this.recovery = undefined;
                this.dirty = true;
                return;
            } while (Date.now() - start < budgetMs);
        } catch {
            this.recovery = undefined;
            this.g.loadFailed = true;
            this.recoveryNotices();
        }
    }

    // Attach the farm after both screens share the restored Game. Unlike a tab
    // change, startup must neither save immediately nor clear recovery notices.
    startFarm(enter: () => void) {
        this.openFarm = enter;
        this.page = 'farm';
        this.recoveryNotices();
        enter();
    }

    private resume() {
        this.lastTap = undefined;
        this.host.music(this.g.music);
        this.recoveryNotices();
        this.dirty = true;
    }
    private recoveryNotices() {
        if (this.g.loadFailed) this.notify('存档异常，本次进度暂不写入', 6);
    }
    private save(data?: string) {
        if (this.g.loadFailed || this.restoring) return;
        try {
            this.host.save(data ?? this.g.save());
        } catch {
            this.notify('存档未成功，请检查本地储存空间');
        }
        this.untilSave = 10;
    }
    restart(mode: Preset = 'start') {
        const next = Game.preset(mode);
        next.music = this.g.music;
        next.sound = this.g.sound;
        // Replace the save in one write before discarding the live game.
        try {
            this.host.save(next.save());
        } catch {
            this.notify('无法保存新进度，原进度已保留');
            return;
        }
        this.g = next;
        this.floor.leave();
        this.floor.camera.reset();
        this.processing.reset();
        this.located = undefined;
        this.strip = new OrderStrip();
        this.lastTap = undefined;
        this.plans = [];
        this.selected = -1;
        this.motion.clear();
        this.bursts.length = 0;
        this.feedback = new BoardFeedback();
        this.packing.clear();
        this.reveal = undefined;
        this.untilSave = 10;
        this.open('');
        if (this.openFarm) {
            this.startFarm(this.openFarm);
            if (mode === 'start') this.notify('已重新开局');
        } else this.page = 'board';
    }
    hide() {
        if (this.background) return;
        this.cancel();
        this.motion.clear();
        this.bursts.length = 0;
        this.feedback = new BoardFeedback();
        this.packing.clear();
        this.reveal = undefined;
        // A partially simulated world is never saved. On interruption, replay
        // from the original timestamp so the same deliveries can't be paid twice.
        if (this.recovery) {
            this.background = this.recovery.raw;
            this.recovery = undefined;
        } else {
            this.background = this.g.save();
            this.save(this.background);
        }
        this.host.music(false);
    }
    show() {
        if (!this.background) return;
        if (!this.g.loadFailed) {
            const speed = this.g.speed;
            this.g = this.restore(this.background);
            this.g.speed = speed;
        }
        this.background = '';
        this.resume();
    }
    sound(s: Effect, variation = 0) {
        if (this.g.sound) this.host.sound(s, variation);
    }
    private notify(s: string, seconds = 2.1) {
        this.toast = s;
        this.toastUntil = this.time + seconds;
        this.dirty = true;
    }
    private open(m: Modal) {
        this.areas = [];
        if (this.modal === 'processing') this.processing.reset();
        this.modal = m;
        this.toastUntil = 0;
        this.dirty = true;
    }

    tick(dt: number) {
        if (this.background || this.restoring || !isFinite(dt) || dt <= 0) return;
        this.g.advance(dt, this.packed);
        if (this.located && this.loading) this.located.start += dt;
        this.time += dt;
        if (this.modal === 'processing' && this.processing.advance(this.time)) this.dirty = true;
        if (this.located && this.time - this.located.start >= 2.6) this.located = undefined;
        this.packing.advance(this.time, this.workshopVisible ? this.packed : undefined);
        if (this.page === 'board') for (const { job, added, secondsAgo } of this.packed) {
            if (added) this.feedback.restock(job.product, this.time - secondsAgo,
                this.g.factory.state.products[job.product].stock === added);
        }
        this.packed.length = 0;
        const changed = this.floor.changed;
        if (changed && this.time - changed.start >= 1.6 && !this.modal) this.floor.changed = undefined;
        this.untilSave -= dt;
        if (this.untilSave <= 0) this.save();
        const t = this.touch;
        const frameEnd = this.time + 1e-9; // Allow for rounding when summing frame times.
        if (t && !t.drag && frameEnd >= t.next && this.g.board[t.from]?.kind === 'source') {
            t.repeat = true;
            // Carry small frame delays forward, but skip missed shots after a stall.
            if (!this.fire(t.from, t)) t.next = Infinity;
            else if (frameEnd >= t.next + holdInterval) t.next = this.time + holdInterval;
            else t.next += holdInterval;
        }
        this.redraw -= dt;
        if (this.strip.tick(dt)) this.dirty = true;
        // Invalidate the last frame as well, so a short motion leaves no residual offset.
        const lifting = t && (t.drag || (Number.isFinite(t.next) && this.g.board[t.from]?.kind === 'source'));
        const reacting = this.feedback.advance(this.time, this.g.board);
        // Follow the engine clock directly so a slightly short frame doesn't skip an animation update.
        const everyFrame = !this.modal && (this.workshopVisible || !!this.located);
        if (everyFrame || this.redraw <= 0 || this.bursts.length || this.motion.playing || lifting || reacting ||
            this.reveal) {
            this.dirty = true;
            this.redraw = everyFrame ? 0 : this.modal ? .35 : .3;
        }
        this.motion.advance(this.time);
        if (this.reveal && this.time - this.reveal.start >= 0.72) this.reveal = undefined;
        if (this.bursts.length) this.bursts = this.bursts.filter((b) => this.time - b.start < sparkleDuration);
    }
    private cell(x: number, y: number) {
        const c = Math.floor((x - 53) / 92),
            r = Math.floor((this.boardY(y) - 299) / 92);
        return c < 0 || c >= 7 || r < 0 || r >= 9 ? -1 : r * 7 + c;
    }
    private get browsingOrders() {
        return !this.modal && this.page === 'board' &&
            !!this.plans.length && this.plans[0].order.stage !== PRODUCTS.length;
    }
    get workshopVisible() { return this.page === 'factory'; }
    get headerVisible() { return !this.loading && !this.modal; }
    get needsCollection() {
        return this.page === 'board' || (this.modal !== '' && this.modal !== 'config' &&
            this.modal !== 'restart' && this.modal !== 'depot');
    }
    get inWorkshop() { return !this.loading && !this.background && !this.modal && this.workshopVisible; }
    private get floorBottom() { return 1081 + this.extraHeight() - this.dockRoom; }
    private sceneY(y: number) { return y * (1334 + this.extraHeight()) / 1334; }
    pinch(x: number, y: number, factor: number, toX = x, toY = y) {
        if (!this.inWorkshop || this.sceneY(y) <= 94 || this.sceneY(y) >= this.floorBottom) return;
        this.cancel();
        this.floor.panel = undefined;
        this.floor.camera.zoomAt(this.floorBottom, factor, [x, this.sceneY(y)], [toX, this.sceneY(toY)]);
        this.dirty = true;
    }

    private dialogY(y: number) {
        return y * (1334 + this.extraHeight()) / 1334 - this.extraHeight() / 2;
    }
    down(x: number, y: number) {
        if (this.restoring || this.touch || this.background || this.processing.holding) return;
        const hit = this.areas
            .slice()
            .reverse()
            .find((a) => inside(a, x, y));
        if (this.loading && !hit) return;
        if (this.modal === 'processing' && !hit) {
            this.processing.down(this.g, x, this.dialogY(y));
            this.dirty = true;
            return;
        }
        this.located = undefined;
        this.reveal = undefined;
        const from = !hit && !this.modal && this.page === 'board' ? this.cell(x, y) : -1;
        const item = this.g.board[from];
        if (!item || item !== this.lastTap?.item) this.lastTap = undefined;
        if (item) this.motion.stop(item);
        this.touch = { x, y, startX: x, startY: y,
            onFloor: this.inWorkshop && this.sceneY(y) > 94 && this.sceneY(y) < this.floorBottom,
            next: this.time + holdDelay, from, drag: false,
            dragStart: 0, hover: -1, hoverStart: 0, repeat: false, shots: 0, hit };
        if (this.loading) return;
        if (this.browsingOrders) this.touch.stripStart = this.strip.start(this.boardY(y));
        this.dirty = true;
    }
    move(x: number, y: number) {
        if (this.processing.holding) {
            this.processing.move(x, this.dialogY(y), this.time);
            this.dirty = true;
            return;
        }
        const t = this.touch;
        if (!t) return;
        if (t.onFloor && this.inWorkshop) {
            const dx = x - t.x, dy = this.sceneY(y - t.y);
            if (t.scrolled || Math.hypot(dx, dy) > 10) {
                t.scrolled = true;
                t.x = x;
                t.y = y;
                this.floor.panel = undefined;
                this.floor.camera.pan(dx, dy, this.floorBottom);
                this.dirty = true;
            }
            return;
        }
        t.x = x;
        t.y = y;
        if (t.stripStart !== undefined) {
            const dx = x - t.startX;
            if (t.scrolled || Math.hypot(dx, y - t.startY) > 12) {
                t.scrolled = true;
                this.strip.drag(t.stripStart - dx);
                this.dirty = true;
            }
            return;
        }
        const item = this.g.board[t.from];
        if (!t.drag && !t.repeat && item && item.kind !== 'seal' && Math.hypot(x - t.startX, y - t.startY) > 12) {
            t.drag = true;
            t.dragStart = this.time;
        }
        if (t.drag) {
            const hover = this.cell(x, y);
            if (hover !== t.hover) {
                t.hover = hover;
                t.hoverStart = this.time;
            }
            this.dirty = true;
        }
    }
    cancel() {
        this.processing.cancel();
        const t = this.touch;
        this.lastTap = undefined;
        if (t?.stripStart !== undefined) this.strip.snap();
        if (t?.drag) {
            const item = this.g.board[t.from];
            if (item) this.motion.land(item, held(t.x, this.boardY(t.y), this.time - t.dragStart), t.from, this.time, 'return');
        }
        this.touch = undefined;
        this.dirty = true;
    }
    up(x: number, y: number) {
        if (this.processing.holding) {
            const effect = this.processing.up(this.g, x, this.dialogY(y), this.time);
            this.dirty = true;
            if (effect) {
                this.sound(effect.sound, effect.tier);
                this.save();
            }
            return;
        }
        const t = this.touch;
        if (!t) return;
        this.move(x, y);
        if (t.stripStart !== undefined) this.strip.snap();
        this.touch = undefined;
        this.dirty = true;
        if (t.repeat || t.scrolled) return;
        if (t.hit) {
            if (inside(t.hit, x, y)) {
                this.sound('click');
                if (this.inWorkshop || this.modal === 'dispensers')
                    this.floor.tap(x, this.sceneY(y), this.time, t.hit.run);
                else t.hit.run();
            }
            return;
        }
        const i = t.from,
            j = this.cell(x, y),
            item = this.g.board[i];
        if (!item) {
            this.selected = -1;
            return;
        }
        if (t.drag) {
            this.lastTap = undefined;
            this.drop(i, j, held(x, this.boardY(y), this.time - t.dragStart));
        } else if (j === i) {
            if (item.kind === 'source') this.fire(i);
            else if (item.kind === 'warehouse' || item.kind === 'processor') {
                this.selected = -1;
                this.lastTap = undefined;
                this.sound('click');
                this.open(item.kind === 'warehouse' ? 'warehouse' : 'processing');
            }
            else if(item.kind==='building') {
                this.g.stow(i);
                this.motion.stop(item);
                this.persist();
            }
            else if (item.kind === 'goods' || item.kind === 'souvenir') {
                if (this.lastTap?.item === item && this.time - this.lastTap.time <= .45) {
                    this.lastTap = undefined;
                    const partner = quickPartner(this.g, i);
                    if (partner >= 0) {
                        const lock = this.g.board[partner]?.kind === 'seal';
                        const from = lock ? i : partner;
                        this.motion.stop(this.g.board[from]!);
                        this.drop(from, lock ? partner : i, pose(cx(from), cy(from)));
                        return;
                    }
                } else this.lastTap = { item, time: this.time };
                if (item.kind === 'goods') {
                    this.selected = this.selected === i ? -1 : i;
                    this.sound('click');
                }
            } else {
                this.selected = -1;
            }
        }
    }
    private drop(i: number, j: number, start: Pose) {
        const item = this.g.board[i]!;
        const target = this.g.board[j];
        const hidden = target?.kind === 'seal'
            ? this.g.board.flatMap((_, cell) => !this.g.visible(cell) ? [cell] : []) : [];
        const product = item.product as Product;
        const first = item.kind === 'souvenir' && item.level >= 4 && item.level - 3 > this.g.factory.stars(product);
        const action = this.g.drag(i, j);
        if (!action) {
            this.motion.land(item, start, i, this.time, 'return');
            if (j === i || !target) return;
            this.selected = -1;
            return;
        }
        this.selected = -1;
        if (action === 'store') {
            this.motion.stop(item);
            this.motion.merge(target!, j, this.time);
            this.sound('click');
        } else if (action === 'merge' || action === 'unseal') {
            const collected = item.kind === 'souvenir' && this.g.factory.stars(product) === 3;
            this.host.vibrate?.(collected ? 'long' : 'short');
            this.motion.stop(target!);
            if(item.kind==='building') {
                this.motion.merge(this.g.board[j]!,j,this.time,2);
                this.sound('merge',2);
                this.save();
                return;
            }
            if (item.kind === 'souvenir') {
                const level = item.level + 1;
                const tier = first ? 4 : Math.min(3, level - 1);
                if (level < 7) this.motion.merge(this.g.board[j]!, j, this.time, tier);
                this.bursts.push({ i: j, start: this.time, tier });
                this.sound(first ? 'debut' : 'merge', tier);
                this.save();
                return;
            }
            const result = this.g.board[j]!;
            const tier = this.feedback.merge(this.time);
            const credited = this.feedback.pickup(this.g, j, this.time);
            const unlock = action === 'unseal';
            this.motion.merge(result, j, this.time, credited || unlock ? Math.max(tier, 3) : tier);
            this.sound(unlock ? 'unlock' : 'merge', tier);
            if (!credited && !unlock) this.bursts.push({ i: j, start: this.time, tier });
            if (unlock)
                this.reveal = { cell: j, opened: hidden.filter(cell => this.g.visible(cell)), start: this.time };
        } else {
            if (target) {
                const other = this.motion.sample(target, this.time) ?? pose(cx(j), cy(j));
                this.motion.land(target, other, i, this.time, 'swap');
            }
            this.motion.land(item, start, j, this.time, 'drop');
            this.sound('click');
        }
        this.save();
    }
    private fire(i: number, hold?: Touch) {
        const j = this.g.fire(i, (bonus, cell) => {
            this.motion.fire(this.g.board[i]!, i, bonus, cell, this.time);
        });
        this.selected = -1;
        if (j < 0) {
            this.dirty = true;
            return false;
        }
        this.host.vibrate?.();
        const beat = hold ? hold.shots++ % 4 : 0;
        this.motion.fire(this.g.board[i]!, i, this.g.board[j]!, j, this.time, beat);
        this.feedback.pickup(this.g, j, this.time);
        this.sound('pop', beat);
        this.save();
        return true;
    }

    private hitRect(x: number, y: number, w: number, h: number): Rect {
        const scale = 1334 / (1334 + this.extraHeight());
        return { x, y: (y + this.hitOffset) * scale, w, h: h * scale };
    }

    private readonly hit = (x: number, y: number, w: number, h: number, run: () => void) => {
        this.areas.push({ ...this.hitRect(x, y, w, h), run });
    };

    private translated(dy: number, draw: () => void) {
        if (!dy || !this.p.translated) return draw();
        this.hitOffset = dy;
        try { this.p.translated(dy, draw); } finally { this.hitOffset = 0; }
    }
    private readonly orderFood: OrderFood = (product, level, x, y, size, opacity, p) =>
        goodsArt(p, product, level, x, y, size, opacity);

    render(p: Paint, pageLoad?: { failed: boolean; retry: () => void }) {
        if (this.page === 'farm') return;
        this.loading = !!pageLoad;
        this.p = this.page === 'factory' && p.factorySurface ? { ...p, surface: p.factorySurface } : p;
        this.areas = [];
        if (pageLoad) {
            const height = 1334 + this.extraHeight(), y = height / 2;
            const label = this.page === 'board' ? '合成' : '工坊';
            p.box(0, 0, 750, height, 0, '#352324');
            p.art('harvest', 79, 375, y - 130, 175);
            p.text(pageLoad.failed ? label + '画面加载失败' : '正在准备' + label + '…', 375, y, 30, '#fff5da');
            if (pageLoad.failed) {
                p.surface?.('mint', 245, y + 46, 260, 82, 22);
                p.text('重新加载', 375, y + 87, 30, '#ffffff');
                this.hit(245, y + 46, 260, 82, pageLoad.retry);
            }
            drawGold(p, this.g, this.menuRow);
            this.drawNavigation(p);
            if (this.page === 'factory') this.drawToast(p);
            return;
        }
        if (this.page === 'board') {
            this.plans = this.ticketOrders().map(o => planOrder(this.g, o));
        }
        const bleed = this.menuRow?.bleed ?? 0;
        p.box(0, -bleed, 750, 1334 + this.extraHeight() + bleed, 0, '#794326');
        const sky = Math.max(500, bleed + 276 + this.boardInset);
        p.art('shop', 0, 375, sky / 2 - bleed, sky * 1.5, sky);
        if (this.page === 'board') this.translated(this.boardInset, () => this.board());
        else this.factory();
        drawHeader(this.p, this.g, this.page, this.menuRow, this.hit, {
            notify: message => this.notify(message),
            settings: () => this.open('config'), depot: () => this.open('depot'),
        }, p);
        // Keep the tabs usable under a dialog, but discard all other background hits.
        if (this.modal) this.areas = [];
        this.drawNavigation(p);
        if (this.page === 'board' && !this.modal) {
            this.translated(this.boardInset, () => {
                if (this.menuRow) drawDepotShortcut(p, this.hit, this.g.storedMaterials, () => this.open('depot'));
                drawDispenserShortcut(p, this.hit, () => this.open('dispensers'));
            });
        }
        this.p = p;
        if (this.modal) {
            p.box(0, -bleed, 750, 1334 + this.extraHeight() + bleed, 0, '#2816099e');
            this.translated(this.extraHeight() / 2, () => this.dialog());
        }
        this.drawToast(p);
    }

    private drawNavigation(p: Paint) {
        drawTabs(p, { page: this.page, extra: this.extraHeight(), row: this.menuRow,
            hasFarm: !!this.openFarm, select: page => this.selectPage(page) }, this.hit);
    }

    drawToast(p: Paint, farmElapsed = 0) {
        if (this.toastUntil > this.time) {
            const w = Math.min(700, 56 + this.toast.length * 26);
            const y = this.page === 'farm' ? 198 : 1123 + this.extraHeight() - this.dockRoom;
            p.box((750 - w) / 2, y - 35, w, 70, 32, '#422313ed');
            p.text(this.toast, 375, y, 25, cream, true, 'center', w - 38);
            // Play's animation clock is paused while FarmScreen advances the game.
            this.toastUntil -= farmElapsed;
        }
    }

    selectPage(page: MainPage) {
        this.selected = -1;
        if (page === this.page) {
            if (this.loading && this.modal) this.open('');
            return;
        }
        if (page === 'farm') this.visitFarm();
        else if (page === 'factory') this.workshop();
        else this.toBoard();
    }
    private workshop() {
        this.page = 'factory';
        this.selected = -1;
        this.floor.enter(this.g, this.floorBottom);
        this.open('');
    }
    toBoard(cell = -1) {
        this.page = 'board';
        this.floor.leave();
        this.selected = -1;
        this.open('');
        if (cell >= 0 && this.g.visible(cell)) this.located = { cell, start: this.time };
    }
    private visitFarm() {
        if (!this.openFarm) return;
        // The farm advances production while this page is inactive. Discard
        // old stock forecasts and animation references before handing over.
        this.floor.leave();
        this.packing.clear();
        this.page = 'farm';
        this.open('');
        this.persist();
        this.openFarm();
    }
    afterPurchase(product: Product, k: Upgrade) {
        this.selected = -1;
        this.save();
        this.sound('buy');
        if (k === 'repair' || k === 'rank') this.host.vibrate?.(k === 'repair' ? 'long' : 'short');
        if (k === 'pack') this.packing.begin(this.g.factory);
        if (k === 'merge') this.packing.beginMerge(this.g.factory, product);
        if (k === 'repair' && product >= 2) this.revealNewCustomers(product);
    }

    private board() {
        const g = this.g, p = this.p, t = this.touch;
        const lower = this.extraHeight() - this.boardInset - this.dockRoom;
        drawBoard(p, g, {
            lower, time: this.time, touch: t, touchY: t ? this.boardY(t.y) : 0,
            selected: this.selected, plans: this.plans, located: this.located,
            reveal: this.reveal, bursts: this.bursts, feedback: this.feedback, motion: this.motion,
        }, () => drawOrderTickets(p, g, this.hit, {
            plans: this.plans, strip: this.strip, feedback: this.feedback,
            food: this.orderFood, time: this.time, boardInset: this.boardInset, menuRow: !!this.menuRow,
            dispensers: () => this.open('dispensers'), ending: () => this.open('ending'),
            deliver: order => this.completeDelivery(order),
        }));

        drawSelection(p, this.hit, g.board[this.selected], 1182 + lower * .48, () => this.open('trash'));
    }

    private ticketOrders() {
        // Waves change availability, never the relative order of returning customers.
        return this.g.current().sort((a, b) => codes.indexOf(a.id[0]) - codes.indexOf(b.id[0]));
    }
    private revealNewCustomers(product: Product) {
        const list = this.ticketOrders();
        const newcomer = list.slice().reverse().find(o =>
            o.stage === product && o.id.endsWith('1') && o.needs.some(n => n.product === product));
        if (newcomer) this.strip.reveal(list.indexOf(newcomer), list.length);
    }
    private completeDelivery(order: Order) {
        if (!this.g.deliver(order)) return;
        this.feedback.finishOrder();
        this.strip.delivered(order.id[0]);
        this.selected = -1;
        this.areas = [];
        this.persist();
        this.sound('order');
        this.host.vibrate?.();
    }

    private factory() {
        this.floor.draw(this.p, this.g, this.time, this.floorBottom, this.packing, {
            hit: this.hit, act: (panel, what) => this.invest(panel, what),
        });
    }
    private invest(panel: Panel, kind: PanelAction) {
        const product = panel.product, g = this.g;
        this.areas = [];
        this.dirty = true;
        if (kind === 'dismiss') return;
        const block = g.upgradeBlock(product, kind);
        if (block) return this.notify(block.message);
        if (!g.buy(product, kind)) return this.notify('暂时无法升级');
        this.afterPurchase(product, kind);
        this.floor.purchased({ ...panel, upgrade: kind, start: this.time,
            stock: g.factory.state.products[product].stock });
    }
    private dialogControls(back: Modal = ''): Dialog {
        return { p: this.p, hit: this.hit, close: () => this.open(back) };
    }

    private withdraw(row: number, level: number) {
        const g = this.g;
        if (g.withdraw(row, level) < 0) return;
        this.page = 'board';
        this.floor.leave();
        this.selected = -1;
        this.persist();
        if (!g.storedMaterials || !g.board.includes(null)) this.open('');
    }

    private dialog() {
        const g = this.g;
        switch (this.modal) {
            case 'ending':
                return drawCelebration(this.dialogControls(), g, () => this.workshop());
            case 'dispensers':
                return drawDispensers(this.dialogControls(), g, {
                    locate: id => this.toBoard(g.board.findIndex(c => c?.kind === 'source' && c.product === id)),
                    workshop: (id, kind) => {
                        this.workshop();
                        this.floor.request(g, id, kind);
                    },
                });
            case 'processing':
                return this.processing.draw(this.dialogControls(), g, this.time, effect => {
                    this.areas = [];
                    if (effect) this.sound(effect);
                    this.persist();
                });
            case 'warehouse':
                return drawWarehouse(this.dialogControls(), g.warehouse, g.board.includes(null), slot => {
                    const index = g.takeWarehouse(slot);
                    if (index < 0) return;
                    const origin = g.warehouseIndex;
                    const item = g.board[index]!;
                    this.motion.fire(g.board[origin]!, origin, item, index, this.time);
                    if (item.kind === 'goods') this.feedback.pickup(g, index, this.time);
                    this.persist();
                    this.toBoard();
                });
            case 'depot':
                return drawMaterials(this.dialogControls(), g.depot, g.board.some(a => a?.kind === 'building'),
                    (row, level) => this.withdraw(row, level), () => this.toBoard(), () => {
                        g.board.forEach((_, i) => g.stow(i));
                        this.persist();
                    });
            case 'trash': {
                const item = g.board[this.selected];
                if (!item) return this.open('');
                return confirmDiscard(this.dialogControls(), item, () => {
                    if (g.discard(this.selected)) this.save();
                    this.selected = -1;
                    this.open('');
                });
            }
            case 'config':
                return drawSettings(this.dialogControls(), g, name => {
                    g[name] = !g[name];
                    if (name === 'music') this.host.music(g.music);
                    else this.sound('pop');
                    this.save();
                }, () => this.open('restart'));
            case 'restart':
                return confirmRestart(this.dialogControls('config'), g.done.length, g.orderList.length, () => this.restart());
        }
    }
}
