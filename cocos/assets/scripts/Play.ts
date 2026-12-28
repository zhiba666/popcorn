import { Game } from './Game';
import type { Item, Order, Preset } from './Game';
import { attracted, BoardMotion, cellAt, cx, cy, flightTime, HeldMotion, locateDuration, mergeContact, pose } from './board/BoardMotion';
import type { Pose } from './board/BoardMotion';
import { BoardFeedback } from './board/BoardFeedback';
import { drawNotice, drawSelection, selectionY } from './board/BoardHints';
import { drawBoard, village } from './board/BoardView';
import { FactoryRoom } from './workshop/FactoryRoom';
import { factoryPaint } from './Decor';
import { PackingFeedback } from './workshop/PackingFeedback';
import { goodsArt } from './Paint';
import { counterpart, machineTitles } from './BoardSupply';
import type { Paint, Host, OrderFood } from './Paint';
import type { GameCue } from './SoundDesign';
import { holdDelay, holdInterval, productTitles, unlockDay } from './Config';
import type { OrderPlan } from './orders/OrderPlan';
import { drawOrderTickets, orderBottom, orderRailY, ticketPlans } from './orders/OrderTickets';
import { OrderStrip } from './orders/OrderStrip';
import { cream, dismissPage, dismissSeconds, enamel, panelLift, pressedPaint, type Hit } from './Ui';
import { DockMotion, dockRoom, tabCenter, headerLayout, drawGold, drawBoardHeader, drawHeader, drawLoading, drawTabs, type MainPage } from './ui/Navigation';
import type { Dialog } from './ui/Dialog';
import { confirmRestart, drawSettings } from './ui/SettingsDialog';
import { headerY, type Viewport } from './Viewport';

import { drawCalendar, drawDemand, drawProductChain, drawSettlement } from './ui/BoardDialogs';
import { drawWarehouse } from './ui/WarehouseDialog';

type Modal = 'calendar' | 'demand' | 'chain' | 'settlement' | 'warehouse' | 'config' | 'restart' | '';
type Rect = { x: number; y: number; w: number; h: number };
type Area = Rect & { control?: 'close'; machine?: number } & ({ run: () => void } | { slide: (x: number) => void });
type Touch = {
    x: number;
    y: number;
    startX: number;
    startY: number;
    next: number;
    from: number;
    drag?: HeldMotion;
    toggle?: number;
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
    get boardInset() { return Math.round(this.extraHeight() * (this.menuRow ? .55 : .66)); }
    private get statusTop() { return orderBottom(this.boardInset, !!this.menuRow); }
    get dockRoom() { return dockRoom(this.extraHeight(), this.menuRow); }
    private get lower() { return this.extraHeight() - this.boardInset - this.dockRoom; }
    private boardY(y: number) { return y * (1334 + this.extraHeight()) / 1334 - this.boardInset; }
    readonly packing = new PackingFeedback();
    private lastStock: number[] = [];
    private g: Game;
    private host: Host;
    private p!: Paint;
    private areas: Area[] = [];
    private page: MainPage = 'board';
    private loading = false;
    private modal: Modal = '';
    private dismissing?: { modal: Modal; at: number };
    private chainProduct = 0;
    readonly floor = new FactoryRoom();
    private hitOffset = 0;
    get currentPage() { return this.page; }
    private strip = new OrderStrip();
    private plans: OrderPlan[] = [];
    private located?: { cell: number; start: number };
    private selected = -1;
    private touch?: Touch;
    private pressAt = -1;
    private selectedAt = -1;
    private time = 0;
    private readonly dock = new DockMotion();
    private openedAt = -1;
    private toggledAt = { music: -1, sound: -1 };
    private redraw = 0;
    private untilSave = 10;
    private background = '';
    private recovery?: { raw: string; task: Generator<void> };
    private toastUntil = 0;
    private toastStart = 0;
    private toast = '';
    private motion = new BoardMotion();
    private feedback = new BoardFeedback();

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
        // A pending settlement takes precedence over the default farm on reload.
        if (this.g.settling) {
            this.page = 'board';
            this.open('settlement');
            return;
        }
        this.page = 'farm';
        this.recoveryNotices();
        enter();
    }

    private resume() {
        if (this.g.settling) this.open('settlement');
        this.host.music(this.g.music);
        this.host.effects?.(this.g.sound);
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
        this.floor.enter(this.floorBottom,this.g);
        this.lastStock = [];
        this.located = undefined;
        this.strip = new OrderStrip();
        this.plans = [];
        this.selected = -1;
        this.motion.clear();
        this.feedback = new BoardFeedback();
        this.packing.clear();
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
        this.strip.clearDelivery();
        this.located = undefined;
        this.feedback = new BoardFeedback();
        this.packing.clear();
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
            const previous = this.g;
            this.g = this.restore(this.background);
            this.g.resumeSession(previous);
        }
        this.background = '';
        this.dismissing = undefined;
        this.floor.clearDismissal();
        this.resume();
    }
    cue(event: GameCue, variant = 0) {
        if (this.g.sound) this.host.sound(event, variant);
    }
    private notify(s: string, seconds = 2.1) {
        this.toast = s;
        this.toastStart = this.time;
        this.toastUntil = this.time + seconds;
        this.dirty = true;
    }
    private get toastY() {
        return this.modal ? 1262 + this.extraHeight() : this.boardInset + selectionY(this.statusTop);
    }
    private open(m: Modal) {
        this.dismissing = undefined;
        this.areas = [];
        if (m && m !== 'settlement') this.strip.clearDelivery();
        if (m && m !== 'settlement' && m !== this.modal) this.cue('open');
        if (m !== this.modal && m) this.openedAt = this.time;
        this.modal = m;
        this.toastUntil = 0;
        this.dirty = true;
    }

    tick(dt: number, pendingArt = this.loading) {
        if (this.background || this.restoring || !isFinite(dt) || dt <= 0) return;
        const f = this.g.factory, before = f.totalStock;
        if (this.workshopVisible && !pendingArt) this.floor.advance(f, dt, this.g.speed);
        this.g.advance(dt, false, this.workshopVisible ? this.packing.events(this.time + dt) : undefined);
        if (this.inWorkshop && f.totalStock > before) this.cue('packed');
        if (this.located && (this.loading || pendingArt)) this.located.start += dt;
        this.time += dt;
        if (this.located && this.time - this.located.start >= locateDuration) this.located = undefined;
        if (this.dismissing && this.time - this.dismissing.at >= dismissSeconds) {
            this.dismissing = undefined;
            this.dirty = true;
        }
        if (this.page === 'board' && f.totalStock > before) {
            for (const source of this.g.board) {
                if (source?.kind !== 'source') continue;
                const p = source.product, stock = f.info(p).stock;
                if (stock !== this.lastStock[p]) this.feedback.restock(p, this.time, !this.lastStock[p]);
            }
            this.dirty = true;
        }
        this.untilSave -= dt;
        if (this.untilSave <= 0) this.save();
        const t = this.touch;
        const frameEnd = this.time + 1e-9; // Allow for rounding when summing frame times.
        if (t?.hit?.machine !== undefined) {
            if (!this.inWorkshop || pendingArt) this.cancel();
            else if (!t.scrolled && frameEnd >= t.next) {
                // Consume the entire hold, including the release above the new panel.
                this.touch = undefined;
                if (f.canFill(t.hit.machine) && 'run' in t.hit) {
                    this.areas = [];
                    t.hit.run();
                    this.host.vibrate?.('short');
                }
                this.dirty = true;
            }
        } else if (t && !t.drag && frameEnd >= t.next && this.g.board[t.from]?.kind === 'source') {
            t.repeat = true;
            // Carry small frame delays forward, but skip missed shots after a stall.
            if (!this.fire(t.from, t)) t.next = Infinity;
            else if (frameEnd >= t.next + holdInterval) t.next = this.time + holdInterval;
            else t.next += holdInterval;
        }
        if (!pendingArt && this.inWorkshop && f.totalStock > before) this.dock.shipped(this.time);
        this.redraw -= dt;
        if (this.strip.tick(dt)) this.dirty = true;
        // Invalidate the last frame as well, so a short motion leaves no residual offset.
        const lifting = t && (t.drag || (Number.isFinite(t.next) && this.g.board[t.from]?.kind === 'source'));
        const reacting = this.feedback.advance(this.time, this.g.board);
        // Follow the engine clock directly so a slightly short frame doesn't skip an animation update.
        const notice = this.toastUntil > this.time - dt &&
            (this.time - this.toastStart < .13 + dt || this.toastUntil - this.time < .16);
        const selecting = this.selected >= 0 && this.time - this.selectedAt < .32 + dt;
        const toggling = this.modal === 'config' &&
            this.time - Math.max(this.toggledAt.music, this.toggledAt.sound) < .18 + dt;
        const pressing = !!t?.hit && this.time - this.pressAt < .09 + dt;
        const sheet = this.modal === 'chain' || this.modal === 'warehouse' ||
            this.modal === 'calendar' || this.modal === 'demand';
        const everyFrame = pendingArt || !!this.dismissing || pressing || toggling || this.dock.moving(this.time, dt) ||
            this.time - this.openedAt < (sheet ? .43 : .24) + dt || (!this.modal && (this.workshopVisible || !!this.located || selecting)) || notice;
        if (everyFrame || this.redraw <= 0 || this.motion.playing || lifting || reacting) {
            this.dirty = true;
            // Idle portraits blink for 140 ms. Give each at least two frames
            // while keeping idle shop rendering below the full gesture rate.
            this.redraw = everyFrame ? 0 : this.modal ? .35 : 1 / 20;
        }
        this.motion.advance(this.time);
    }
    private cell(x: number, y: number) {
        return cellAt(x, this.boardY(y));
    }
    private get browsingOrders() {
        return !this.modal && this.page === 'board' && !!this.plans.length;
    }
    get workshopVisible() { return this.page === 'factory'; }
    get headerVisible() { return !this.loading && !this.modal && !this.floor.panel; }
    get inWorkshop() { return !this.loading && !this.background && !this.modal && !this.floor.panel && this.workshopVisible; }
    private get floorBottom() { return 1211 + this.extraHeight() - this.dockRoom; }
    private sceneY(y: number) { return y * (1334 + this.extraHeight()) / 1334; }
    pinch(x: number, y: number, factor: number, toX = x, toY = y) {
        if (!this.inWorkshop || this.sceneY(y) <= 94 || this.sceneY(y) >= this.floorBottom) return;
        this.cancel();
        this.floor.panel = undefined;
        this.floor.camera.zoomAt(this.floorBottom, factor, [x, this.sceneY(y)], [toX, this.sceneY(toY)]);
        this.dirty = true;
    }

    down(x: number, y: number) {
        if (this.restoring || this.touch || this.background) return;
        if (this.dismissing || this.floor.dismissing) {
            this.dismissing = undefined;
            this.floor.clearDismissal();
            this.dirty = true;
        }
        // A board notice replaces the selection controls for its duration.
        if (this.page === 'board' && this.toastUntil > this.time && Math.abs(this.sceneY(y) - this.toastY) < 26) return;
        const hit = this.areas
            .slice()
            .reverse()
            .find((a) => inside(a, x, y));
        if ((this.loading || this.modal) && !hit) return;
        this.located = undefined;
        const from = !hit && !this.modal && this.page === 'board' ? this.cell(x, y) : -1;
        const item = this.g.board[from];
        if (item?.kind === 'source' && this.g.supply.state.open[counterpart(item.product) + 2]) {
            const sx = cx(from) + 29, sy = cy(from) - 28;
            if (Math.hypot(x - sx, this.boardY(y) - sy) < 23) {
                this.motion.stop(item);
                const toggle = { ...this.hitRect(sx - 25, sy + this.boardInset - 25, 50, 50), run: () => {
                    if (this.g.switchSource(from)) {
                        this.cue('switch');
                        this.motion.respond(item, from, this.time, 'turn');
                        this.selected = -1;
                        this.persist();
                    }
                }};
                this.touch = { x, y, startX:x, startY:y, next: Infinity, from:-1, toggle:from,
                    hover:-1, hoverStart:0, repeat:false, shots:0, hit:toggle };
                this.dirty = true;
                return;
            }
        }

        if (item) {
            this.motion.stop(item);
            this.feedback.interrupt(from);
        }
        if (hit) this.pressAt = this.time;
        this.touch = { x, y, startX: x, startY: y,
            onFloor: this.inWorkshop && this.sceneY(y) > 94 && this.sceneY(y) < this.floorBottom,
            next: this.time + holdDelay, from,
            hover: -1, hoverStart: 0, repeat: false, shots: 0, hit };
        if (hit && 'slide' in hit) hit.slide(x);
        if (this.loading) return;
        if (this.browsingOrders) this.touch.stripStart = this.strip.start(this.boardY(y));
        this.dirty = true;
    }
    move(x: number, y: number) {
        const t = this.touch;
        if (!t) return;
        if (t.hit && 'slide' in t.hit) {
            t.hit.slide(x);
            this.dirty = true;
            return;
        }
        if (t.onFloor && this.inWorkshop) {
            const dx = x - t.x, dy = this.sceneY(y - t.y);
            // Leaving the housing cancels both actions, even if the finger
            // returns before moving far enough to pan.
            if (t.hit?.machine !== undefined && !inside(t.hit, x, y)) t.hit = undefined;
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
        if (t.hit && inside(t.hit, t.x, t.y) !== inside(t.hit, x, y)) this.dirty = true;
        t.x = x;
        t.y = y;
        if (t.hit?.control === 'close') {
            this.dirty = true;
            return;
        }
        if (t.toggle !== undefined && t.hit) {
            t.toggle = inside(t.hit, x, y) ? this.cell(t.startX, t.startY) : -1;
            this.dirty = true;
            return;
        }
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
            t.drag = new HeldMotion(this.time);
            this.feedback.exposeTargets();
        }
        if (t.drag) {
            const hover = this.cell(x, y);
            if (hover !== t.hover) {
                t.hover = hover;
                t.hoverStart = this.time;
                const accepting = this.g.board[hover]?.kind === 'warehouse' &&
                    this.g.previewDrag(t.from, hover) === 'store';
                t.drag.hover(x, this.boardY(y), accepting ? hover : -1, this.time);
            }
            this.dirty = true;
        }
    }
    cancel() {
        const t = this.touch;

        if (t?.stripStart !== undefined) this.strip.snap();
        if (t?.drag) {
            const item = this.g.board[t.from];
            if (item) this.motion.land(item, t.drag.sample(t.x, this.boardY(t.y), this.time), t.from, this.time, 'return');
        }
        this.touch = undefined;
        this.dirty = true;
    }
    up(x: number, y: number) {
        const t = this.touch;
        if (!t) return;
        this.move(x, y);
        if (t.stripStart !== undefined) this.strip.snap();
        this.touch = undefined;
        this.dirty = true;
        if (t.repeat || t.scrolled || (t.hit?.machine !== undefined && !this.inWorkshop)) return;
        if (t.hit?.machine !== undefined) {
            if (inside(t.hit, x, y)) this.boostMachine(t.hit.machine);
            return;
        }
        if (t.hit) {
            if ('run' in t.hit && inside(t.hit, x, y)) {
                this.areas = [];
                t.hit.run();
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
            this.drop(t, j, t.drag.sample(x, this.boardY(y), this.time));
        } else if (j === i) {
            // A different piece ends undo, even if its product and grade are identical.
            this.g.forgetDiscard();
            if (item.kind === 'source') this.fire(i);
            else if (item.kind === 'warehouse') {
                this.selected = -1;
                this.open('warehouse');
            } else if (item.kind === 'goods') {
                this.toastUntil = 0;
                this.selected = this.selected === i ? -1 : i;
                this.selectedAt = this.time;
                this.cue('select');
            } else {
                this.selected = -1;
                if (this.g.day < unlockDay(i)) this.notify('第 ' + unlockDay(i) + ' 天开放');
                else if (this.g.visible(i)) this.notify(productTitles[item.product] + '  ·  ' + item.level + ' 级封印');
            }
        }
    }
    private drop(t: Touch, j: number, start: Pose) {
        const i = t.from;
        const item = this.g.board[i]!;
        const target = this.g.board[j];
        const hidden = target?.kind === 'seal'
            ? this.g.board.flatMap((_, cell) => !this.g.visible(cell) ? [cell] : []) : [];
        const action = this.g.drag(i, j);
        if (!action) {
            this.motion.land(item, start, i, this.time, 'return');
            if (j === i || !target) return;
            if (target.kind === 'warehouse' && item.kind === 'goods') {
                this.motion.respond(target, j, this.time, 'blocked');
                this.cue('denied');
                this.notify('仓库已满');
            }
            this.selected = -1;
            return;
        }
        this.selected = -1;
        if (target) this.feedback.interrupt(j);
        if (action === 'store') {
            this.motion.stop(item);
            this.motion.store(target!, item, start, j, this.time);
            this.cue('store');
        } else if (action === 'merge' || action === 'unseal') {
            this.host.vibrate?.('short');
            const at = this.motion.sample(target!, this.time) ??
                attracted(j, t.x, this.boardY(t.y), this.time - t.hoverStart);
            this.motion.stop(target!);
            const result = this.g.board[j]!;
            const credited = this.feedback.pickup(this.g, j, this.time + mergeContact);
            const unlock = action === 'unseal';
            const tier = this.feedback.merge(this.time, j, result, unlock, credited);
            this.motion.merge(result, j, this.time, credited || unlock ? Math.max(tier, 3) : tier, start, item, at);
            this.cue(unlock ? 'seal' : 'combine', tier);
            if (credited && !unlock) this.cue('ready');
            if (unlock)
                this.feedback.reveal(hidden.filter(cell => this.g.visible(cell)), this.time, j);
        } else {
            if (target) {
                const other = this.motion.sample(target, this.time) ?? pose(cx(j), cy(j));
                this.motion.land(target, other, i, this.time, 'swap');
            }
            this.motion.land(item, start, j, this.time, 'drop');
            this.cue('place');
        }
        this.save();
    }
    private fire(i: number, hold?: Touch) {
        const j = this.g.fire(i);
        this.selected = -1;
        if (j < 0) {
            const source = this.g.board[i];
            if (!this.g.board.includes(null)) { this.cue('denied'); this.notify('棋盘已满'); }
            else this.notify('库存不足');
            if (source && this.page === 'board' && !this.modal) this.motion.respond(source, i, this.time, 'blocked');
            this.dirty = true;
            return false;
        }
        this.host.vibrate?.();
        const beat = hold ? hold.shots++ % 4 : 0;
        this.motion.fire(this.g.board[i]!, i, this.g.board[j]!, j, this.time, beat, !!hold);
        if (this.feedback.pickup(this.g, j, this.time + flightTime)) this.cue('ready');
        this.cue('dispense');
        this.save();
        return true;
    }

    private hitRect(x: number, y: number, w: number, h: number): Rect {
        const scale = 1334 / (1334 + this.extraHeight());
        return { x, y: (y + this.hitOffset) * scale, w, h: h * scale };
    }

    private pressed(p: Paint) {
        const t = this.touch, hit = t?.hit;
        if (!p.image || !t || !hit || t.scrolled || hit.control || hit.machine !== undefined ||
            !('run' in hit) || !inside(hit, t.x, t.y)) return p;
        const u = Math.min(1, Math.max(0, (this.time - this.pressAt) / .09));
        const depth = 1 - .82 * (1 - u) ** 3;
        return pressedPaint(p, (x, y, w, h) => {
            // Match in input space, including the panel's current slide.
            // A warehouse tray and its button share a single tall target.
            if (hit.w > w + 60 || hit.w < w * .56) return 0;
            const rect = this.hitRect(x, y, w, h);
            return inside(hit, rect.x + rect.w / 2, rect.y + rect.h / 2) ? depth : 0;
        });
    }

    private get closePressed() {
        const t = this.touch;
        return t?.hit?.control === 'close' && inside(t.hit, t.x, t.y);
    }

    private readonly hit: Hit = (x, y, w, h, run, control) => {
        this.areas.push({ ...this.hitRect(x, y, w, h), run, control });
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
        if (this.loading && !pageLoad && this.page === 'board') this.strip.welcome();
        this.loading = !!pageLoad;
        const controls = this.pressed(p);
        if (!this.modal) p = controls;
        this.p = this.page === 'factory' ? factoryPaint(p) : p;
        this.areas = [];
        if (pageLoad) {
            const height = 1334 + this.extraHeight(), y = height / 2;
            const label = this.page === 'board' ? '合成' : '工厂';
            drawLoading(p, this.page, height, this.menuRow?.bleed ?? 0,
                pageLoad.failed ? label + '画面加载失败' : '正在准备' + label + '…', pageLoad.failed, this.time);
            if (pageLoad.failed) this.hit(245, y + 46, 260, 82, pageLoad.retry);
            drawGold(p, this.g, this.menuRow);
            if (!this.g.settling) this.drawNavigation(p);
            if (this.page === 'factory') this.drawToast(p);
            return;
        }
        if (this.g.settling && this.modal !== 'settlement') this.open('settlement');
        if (this.page === 'board') this.lastStock = this.g.supply.products.map(line => line.stock);
        // Never move a ticket out from under a held finger.
        if (this.page === 'board' && this.touch?.stripStart === undefined) {
            const plans = ticketPlans(this.g);
            const newlyReady = plans.findIndex(p => p.state === '已齐货' &&
                !this.plans.some(old => old.order.id === p.order.id && old.state === '已齐货'));
            if (newlyReady >= 0) this.strip.reveal(newlyReady, plans.length);
            this.plans = plans;
        }
        const bleed = this.menuRow?.bleed ?? 0;
        p.box(0, -bleed, 750, 1334 + this.extraHeight() + bleed, 0, '#794326');
        const layout = headerLayout(this.menuRow);
        if (this.page === 'board') {
            // Keep the village horizon aligned with the receipt rail on tall screens.
            const horizon = this.boardInset + orderRailY(this.boardInset, !!this.menuRow) + 9;
            village(p, horizon, bleed, this.time);
            this.translated(this.boardInset, () => this.board(layout.coinX));
        } else this.factory();
        const header = {
            notify: (message: string) => this.notify(message),
            settings: () => this.open('config'),
            calendar: () => this.open('calendar'),
            demand: () => this.open('demand'),
        };
        const headerHit = this.floor.panel ? () => {} : this.hit;
        if (this.page === 'board') drawBoardHeader(this.p, this.g, this.menuRow, headerHit, header, layout);
        else drawHeader(this.p, this.g, this.page, this.menuRow, headerHit, header, p);
        this.drawNavigation(p);
        if (this.modal) this.areas = [];
        this.p = controls;
        if (this.modal || this.dismissing) {
            const display = (modal: Modal, dy = 0) => {
                const sale = modal === 'settlement', age = this.time - this.openedAt;
                const progress = sale ? this.strip.settlementProgress : .68 + .32 * Math.min(1, age / .14);
                const opacity = Math.round(158 * progress).toString(16).padStart(2, '0');
                const offset = sale ? (1 - progress) * (1160 + this.extraHeight() / 2) : panelLift(age);
                p.box(0, -bleed, 750, 1334 + this.extraHeight() + bleed, 0, '#281609' + opacity);
                this.translated(this.extraHeight() / 2 + offset + dy, () => this.dialog(modal));
            };
            const old = this.dismissing;
            if (old) dismissPage(p, this.time - old.at, dy => display(old.modal, dy));
            else display(this.modal);
        }
        if (this.page === 'board') this.strip.drawDelivery(p, this.boardInset, layout.coinX);
        this.drawToast(p);
    }

    private drawNavigation(p: Paint) {
        drawTabs(p, { page: this.page, extra: this.extraHeight(), row: this.menuRow,
            hasFarm: !!this.openFarm, buildReady: this.g.buildReady, time: this.time, ...this.dock.frame(this.time, this.loading),
            select: page => this.selectPage(page) }, this.floor.panel && !this.loading ? undefined : this.hit);
    }

    drawToast(p: Paint, farmElapsed = 0) {
        if (this.toastUntil > this.time) {
            if (this.page === 'board')
                return drawNotice(p, this.toast, this.toastY, this.time - this.toastStart, this.toastUntil - this.time);
            const w = Math.min(700, 105 + this.toast.length * 26);
            const age = this.time - this.toastStart, left = this.toastUntil - this.time;
            const fade = Math.min(1, left / .16);
            const y = (this.page === 'farm' ? 198 :
                this.floorBottom - (this.floor.panel || this.g.blueprint === undefined ? 45 : 183))
                + 11 * (1 - Math.min(1, age/.13)) ** 2 - 7 * (1 - fade);
            if (p.image) {
                enamel(p, 'cocoa', 375, y, w, 70, fade);
                p.image(this.page === 'farm' ? 'uiLeaf' : 'uiGear', 419 - w/2, y, 42, 42,
                    fade, -.5 * (1 - Math.min(1, age/.24)));
            } else p.box((750 - w) / 2, y - 35, w, 70, 32, '#422313ed');
            const ink = cream + Math.round(fade * 255).toString(16).padStart(2, '0');
            p.text(this.toast, 396, y, 25, ink, true, 'center', w - 87);
            // Play's animation clock is paused while FarmScreen advances the game.
            this.toastUntil -= farmElapsed;
            this.toastStart -= farmElapsed;
        }
    }

    selectPage(page: MainPage) {
        if (this.g.settling || this.restoring) return;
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
        this.strip.clearDelivery();
        if (this.page !== 'factory') this.dock.enter(this.time);
        this.page = 'factory';
        this.selected = -1;
        this.floor.enter(this.floorBottom,this.g);
        this.open('');
    }
    private machine(id: number) {
        this.workshop();
        this.floor.focus(this.g, id, this.floorBottom);
    }
    toBoard(cell = -1) {
        if (this.page !== 'board') {
            this.dock.enter(this.time);
            this.strip.welcome();
        }
        this.page = 'board';
        this.floor.panel = undefined;
        this.selected = -1;
        this.open('');
        this.located = cell >= 0 && this.g.visible(cell) ? { cell, start: this.time } : undefined;
    }
    private visitFarm() {
        if (!this.openFarm) return;
        // The farm advances production while this page is inactive. Discard
        // old stock forecasts and animation references before handing over.
        this.floor.panel = undefined;
        this.packing.clear();
        this.strip.clearDelivery();
        this.page = 'farm';
        this.open('');
        this.persist();
        this.openFarm();
    }
    private boostMachine(id: number) {
        const f = this.g.factory, before = f.totalStock;
        if (!this.packing.boost(f, id, this.time)) {
            this.cue('denied');
            return;
        }
        this.floor.motion.tap(id);
        this.cue('boost');
        if (f.totalStock > before) {
            this.cue('packed');
            this.dock.shipped(this.time);
        }
        this.persist();
    }

    private factory() {
        const g = this.g;
        const touch = this.touch, id = touch?.hit?.machine;
        this.floor.draw(this.p, g, this.time, this.floorBottom, this.packing, {
            hit: this.hit,
            holding: touch && !touch.scrolled && id !== undefined && g.factory.canFill(id)
                ? { id, progress: 1 - (touch.next - this.time) / holdDelay } : undefined,
            machine: (machine, x, y, w, h, run) => this.areas.push({ ...this.hitRect(x, y, w, h), run, machine }),
            closePressed: this.closePressed,
            slide: (x, y, w, h, slide) => this.areas.push({ ...this.hitRect(x, y, w, h), slide }),
            cue: (event, variant) => this.cue(event, variant),
            feedback: message => {
                if (message) this.notify(message);
                this.persist();
            },
            construct: id => {
                if (!g.build(id)) {
                    this.cue('denied');
                    if (g.missingField) return this.notify('先开放' + g.missingField);
                    const full = id >= 2 && g.sourceFor(id - 2) < 0 && !g.board.includes(null);
                    return this.notify(full ? '请为发射器腾出一格' : '暂时无法建造');
                }
                this.cue('construct');
                this.host.vibrate?.('long');
                this.notify(machineTitles[id] + '机已建成');
                this.persist();
            },
            visitFarm: this.openFarm ? () => this.visitFarm() : undefined,
            locate: product => {
                const i = g.sourceFor(product), source = g.board[i];
                if (source?.kind !== 'source') return;
                if (source.product !== product && g.switchSource(i)) this.persist();
                this.toBoard(i);
            },
        });
    }

    private board(balanceX: number) {
        const g = this.g, p = this.p, t = this.touch, statusTop = this.statusTop;
        const details = (product: number) => {
            this.chainProduct = product;
            this.open('chain');
        };
        drawBoard(p, g, {
            lower: this.lower, statusTop, time: this.time, touch: t, touchY: t ? this.boardY(t.y) : 0,
            heldPiece: t?.drag?.sample(t.x, this.boardY(t.y), this.time),
            selected: this.selected, selectionAge: this.time - this.selectedAt, plans: this.plans, located: this.located,
            feedback: this.feedback, motion: this.motion,
        }, locatedProduct => {
            if (this.modal || this.toastUntil <= this.time) {
                const discarded = g.discardedItem, item = discarded ?? g.board[this.selected];
                drawSelection(p, this.hit, item, statusTop, details, !!discarded, () => {
                    if (discarded) this.undoDiscard(discarded);
                    else if (item) this.discard(item);
                }, locatedProduct);
            }
            drawOrderTickets(p, this.hit, {
                plans: this.plans, strip: this.strip, feedback: this.feedback, balanceX,
                food: this.orderFood, time: this.time, boardInset: this.boardInset, menuRow: !!this.menuRow,
                details, deliver: order => this.completeDelivery(order),
            });
        });
    }

    private discard(item: Item) {
        const cell = this.selected;
        if (this.g.board[cell] !== item || !this.g.discard(cell)) return;
        this.motion.discard(item, cell, this.time, selectionY(this.statusTop));
        this.feedback.interrupt(cell);
        this.selected = -1;
        this.cue('discard');
        this.persist();
    }

    private undoDiscard(item: Item) {
        if (this.g.discardedItem !== item) return;
        const cell = this.g.undoDiscard();
        if (cell < 0) return;
        this.motion.discard(item, cell, this.time, selectionY(this.statusTop), true);
        this.selected = cell;
        this.selectedAt = this.time;
        this.cue('retrieve');
        this.persist();
    }

    private completeDelivery(order: Order) {
        // Capture the shipped pieces before delivery clears their tiles.
        const shipment = this.g.allocations(order.needs).map(row =>
            row.map(cell => ({ cell, level: this.g.board[cell]!.level })));
        if (!this.g.deliver(order)) return;
        this.feedback.finishOrder(this.g.board, this.time);
        this.strip.delivered(order, shipment);
        this.selected = -1;
        this.areas = [];
        this.persist();
        this.cue(this.g.settling ? 'complete' : 'sale');
        this.host.vibrate?.();
        if (this.g.settling) this.open('settlement');
    }

    private dialogControls(back: Modal = ''): Dialog {
        if (this.dismissing) return { p: this.p, hit() {}, close() {} };
        return { p: this.p, hit: this.hit, closePressed: this.closePressed, close: () => {
            const modal = this.modal;
            if (!back) this.cue('close');
            this.open(back);
            if (!back && modal && modal !== 'settlement') this.dismissing = { modal, at: this.time };
        } };
    }

    private dialog(modal: Modal) {
        const g = this.g;
        switch (modal) {
            case 'settlement': {
                const offset = this.hitOffset;
                return drawSettlement(this.dialogControls(), g, rows => {
                    if (!g.confirmDay()) return;
                    this.cue('morning');
                    this.plans = [];
                    this.strip = new OrderStrip();
                    this.strip.claim(rows, offset, kind => {
                        switch (kind) {
                            case 'gold': return { x: headerLayout(this.menuRow).coinX, y: headerY };
                            case 'storage': {
                                const cell = g.warehouseIndex;
                                return cell < 0 ? undefined : { x: cx(cell), y: cy(cell) + this.boardInset };
                            }
                            case 'genes': return this.openFarm ? tabCenter('farm', true, this.extraHeight(), this.menuRow) : undefined;
                            case 'blueprint': return tabCenter('factory', !!this.openFarm, this.extraHeight(), this.menuRow);
                        }
                    });
                    this.motion.clear();
                    this.feedback = new BoardFeedback();
                    const opening = g.board.flatMap((item, i) =>
                        item?.kind === 'seal' && unlockDay(i) === g.day ? [i] : []);
                    if (opening.length) this.feedback.reveal(opening, this.time);
                    this.open('');
                    this.persist();
                }, this.strip.celebrationAge);
            }
            case 'calendar':
                return drawCalendar(this.dialogControls(), g, () => this.open('demand'), this.time - this.openedAt);
            case 'demand':
                return drawDemand(this.dialogControls(), g, id => this.machine(id), this.time - this.openedAt);
            case 'chain':
                return drawProductChain(this.dialogControls(), g, this.chainProduct, this.time - this.openedAt);
            case 'warehouse':
                return drawWarehouse(this.dialogControls(), g.warehouse, g.board.includes(null), slot => {
                    const index = g.takeWarehouse(slot);
                    if (index < 0) return;
                    this.cue('retrieve');
                    const origin = g.warehouseIndex;
                    const item = g.board[index]!;
                    this.motion.fire(g.board[origin]!, origin, item, index, this.time);
                    this.feedback.pickup(g, index, this.time + flightTime);
                    this.persist();
                    this.toBoard();
                }, g.capacity, this.time - this.openedAt);
            case 'config':
                return drawSettings(this.dialogControls(), g, name => {
                    this.toggledAt[name] = this.time;
                    g[name] = !g[name];
                    if (name === 'music') this.host.music(g.music);
                    else this.host.effects?.(g.sound);
                    this.cue('touch');
                    this.save();
                }, () => this.open('restart'), name => this.time - this.toggledAt[name]);
            case 'restart':
                return confirmRestart(this.dialogControls('config'), g.done.length, g.orderList.length, () => this.restart());
        }
    }
}
