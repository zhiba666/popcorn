import { GameSession } from './GameSession';
import type { Item, Order, Preset } from './Game';
import { attracted, BoardMotion, cellAt, cx, cy, flightTime, HeldMotion, locateDuration, mergeContact, pose } from './board/BoardMotion';
import type { Pose } from './board/BoardMotion';
import { BoardFeedback } from './board/BoardFeedback';
import { drawSelection, selectionY } from './board/BoardHints';
import { drawBoard, village } from './board/BoardView';
import { FactoryRoom } from './workshop/FactoryRoom';
import { factoryPaint } from './Decor';
import { PackingFeedback } from './workshop/PackingFeedback';
import { goodsArt } from './Paint';
import { counterpart, machineTitles } from './BoardSupply';
import type { Paint, Host, OrderFood } from './Paint';
import type { GameCue } from './SoundDesign';
import { holdDelay, holdInterval, productTitles } from './Config';
import type { OrderPlan } from './orders/OrderPlan';
import { drawOrderTickets, orderBottom, orderRailY, ticketPlans } from './orders/OrderTickets';
import { OrderStrip } from './orders/OrderStrip';
import { PlayOverlays, type Modal } from './ui/PlayOverlays';
import { DockMotion, dockRoom, tabCenter, headerLayout, drawGold, drawBoardHeader, drawHeader, drawLoading, drawTabs, type MainPage } from './ui/Navigation';
import { PlayInput, inside, type Touch } from './ui/PlayInput';
import { PageRouter } from './ui/PageRouter';
import type { Dialog } from './ui/Dialog';
import { confirmRestart, drawSettings } from './ui/SettingsDialog';
import { headerY, type Viewport } from './Viewport';

import { drawCalendar, drawDemand, drawProductChain, drawSettlement } from './ui/BoardDialogs';
import { drawWarehouse } from './ui/WarehouseDialog';

export class Play {
    dirty = true;
    private readonly session: GameSession;
    get game() { return this.session.game; }
    persist() { this.session.save(); this.dirty = true; }
    openFarm?: () => void;
    extraHeight = () => this.viewport?.extra ?? 0;
    private get menuRow() { return this.viewport?.menuRow; }
    // Grow the tickets upward from the counter to keep them close to the menu row.
    get boardInset() { return Math.round(this.extraHeight() * (this.menuRow ? .55 : .66)); }
    private get statusTop() { return orderBottom(this.boardInset, !!this.menuRow); }
    get dockRoom() { return dockRoom(this.extraHeight(), this.menuRow); }
    private get lower() { return this.extraHeight() - this.boardInset - this.dockRoom; }
    private boardY(y: number) { return this.input.sceneY(y) - this.boardInset; }
    readonly packing = new PackingFeedback();
    private lastStock: number[] = [];
    private p!: Paint;
    private readonly input = new PlayInput(() => this.extraHeight());
    readonly pages = new PageRouter();
    private loading = false;
    private awaitingResumeFrame = false;
    private pendingSaveWarning = false;
    private readonly overlays = new PlayOverlays();
    private get modal() { return this.overlays.modal; }
    private chainProduct = 0;
    readonly floor = new FactoryRoom();
    get currentPage() { return this.pages.current; }
    private strip = new OrderStrip();
    private plans: OrderPlan[] = [];
    private located?: { cell: number; start: number };
    private selected = -1;
    private selectedAt = -1;
    private time = 0;
    private readonly dock = new DockMotion();
    private redraw = 0;
    private motion = new BoardMotion();
    private feedback = new BoardFeedback();

    constructor(private readonly host: Host, saved?: string | null, private readonly viewport?: Viewport, deferOffline = false) {
        this.session = new GameSession(saved, deferOffline, data => host.save(data), () => {
            this.pendingSaveWarning = true;
            this.dirty = true;
        });
        this.resume();
    }

    get restoring() { return this.session.restoring; }

    continueRestore(budgetMs = 9) {
        if (!this.restoring) return;
        this.session.continueRestore(budgetMs);
        if (!this.restoring) {
            this.recoveryNotices();
            this.dirty = true;
        }
    }

    // Attach the farm after both screens share the restored Game. Unlike a tab
    // change, startup must neither save immediately nor clear recovery notices.
    startFarm(enter: () => void) {
        this.openFarm = enter;
        // A pending settlement takes precedence over the default farm on reload.
        if (this.game.settling) {
            this.pages.show('board');
            this.open('settlement');
            return;
        }
        this.pages.show('farm');
        this.recoveryNotices();
        enter();
    }

    private resume() {
        if (this.game.settling) this.open('settlement');
        this.host.music(this.game.music);
        this.host.effects?.(this.game.sound);
        this.recoveryNotices();
        this.dirty = true;
    }
    private recoveryNotices() {
        if (this.game.loadFailed) this.notify('存档异常，本次进度暂不写入', 6);
    }
    restart(mode: Preset = 'start') {
        if (!this.session.restart(mode)) {
            this.notify('无法保存新进度，原进度已保留');
            return;
        }
        this.pendingSaveWarning = false;
        this.floor.enter(this.floorBottom, this.game);
        this.lastStock = [];
        this.located = undefined;
        this.strip = new OrderStrip();
        this.plans = [];
        this.selected = -1;
        this.motion.clear();
        this.feedback = new BoardFeedback();
        this.packing.clear();
        this.open('');
        if (this.openFarm) {
            this.startFarm(this.openFarm);
            if (mode === 'start') this.notify('已重新开局');
        } else this.pages.show('board');
    }
    hide() {
        if (this.session.suspended) return;
        this.cancel();
        this.motion.clear();
        this.strip.clearDelivery();
        this.located = undefined;
        this.feedback = new BoardFeedback();
        this.packing.clear();
        this.session.hide();
        this.host.music(false);
    }
    show() {
        if (!this.session.show()) return;
        // Buttons capture the pre-resume Game. Ignore presses until the new frame owns the hit regions.
        this.input.clear();
        this.awaitingResumeFrame = true;
        this.overlays.clearDismissal();
        this.floor.clearDismissal();
        this.resume();
    }
    cue(event: GameCue, variant = 0) {
        if (this.game.sound) this.host.sound(event, variant);
    }
    private notify(s: string, seconds = 2.1) {
        this.overlays.notify(s, this.time, seconds);
        this.dirty = true;
    }
    private get toastY() {
        return this.modal ? 1262 + this.extraHeight() : this.boardInset + selectionY(this.statusTop);
    }
    private open(m: Modal, dismiss = false) {
        this.input.clear();
        if (m && m !== 'settlement') this.strip.clearDelivery();
        if (m && m !== 'settlement' && m !== this.modal) this.cue('open');
        this.overlays.open(m, this.time, dismiss);
        this.dirty = true;
    }

    tick(dt: number, pendingArt = this.loading) {
        if (this.session.suspended || this.restoring || !isFinite(dt) || dt <= 0) return;
        const f = this.game.factory, before = f.totalStock;
        if (this.workshopVisible && !pendingArt) this.floor.advance(f, dt, this.game.speed);
        this.game.advance(dt, false, this.workshopVisible ? this.packing.events(this.time + dt) : undefined);
        if (this.inWorkshop && f.totalStock > before) this.cue('packed');
        if (this.located && (this.loading || pendingArt)) this.located.start += dt;
        this.time += dt;
        if (this.located && this.time - this.located.start >= locateDuration) this.located = undefined;
        const closing = this.overlays.dismissing;
        const animating = this.overlays.advance(this.time, dt);
        if (closing && !this.overlays.dismissing) this.dirty = true;
        if (this.currentPage === 'board' && f.totalStock > before) {
            for (const source of this.game.board) {
                if (source?.kind !== 'source') continue;
                const p = source.product, stock = f.info(p).stock;
                if (stock !== this.lastStock[p]) this.feedback.restock(p, this.time, !this.lastStock[p]);
            }
            this.dirty = true;
        }
        this.session.tick(dt);
        const t = this.input.touch;
        const frameEnd = this.time + 1e-9; // Allow for rounding when summing frame times.
        if (t?.hit?.machine !== undefined) {
            if (!this.inWorkshop || pendingArt) this.cancel();
            else if (!t.scrolled && frameEnd >= t.next) {
                // Consume the entire hold, including the release above the new panel.
                this.input.touch = undefined;
                if (f.canFill(t.hit.machine) && 'run' in t.hit) {
                    this.input.clear();
                    t.hit.run();
                    this.host.vibrate?.('short');
                }
                this.dirty = true;
            }
        } else if (t && !t.drag && frameEnd >= t.next && this.game.board[t.from]?.kind === 'source') {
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
        const lifting = t && (t.drag || (Number.isFinite(t.next) && this.game.board[t.from]?.kind === 'source'));
        const reacting = this.feedback.advance(this.time, this.game.board);
        // Follow the engine clock directly so a slightly short frame doesn't skip an animation update.
        const selecting = this.selected >= 0 && this.time - this.selectedAt < .32 + dt;
        const everyFrame = pendingArt || animating || this.input.pressing(this.time, dt) ||
            this.dock.moving(this.time, dt) || (!this.modal && (this.workshopVisible || !!this.located || selecting));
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
        return !this.modal && this.currentPage === 'board' && !!this.plans.length;
    }
    get workshopVisible() { return this.currentPage === 'factory'; }
    get headerVisible() { return !this.loading && !this.modal && !this.floor.panel; }
    get inWorkshop() { return !this.loading && !this.session.suspended && !this.modal && !this.floor.panel && this.workshopVisible; }
    private get floorBottom() { return 1211 + this.extraHeight() - this.dockRoom; }
    pinch(x: number, y: number, factor: number, toX = x, toY = y) {
        if (!this.inWorkshop || this.input.sceneY(y) <= 94 || this.input.sceneY(y) >= this.floorBottom) return;
        this.cancel();
        this.floor.panel = undefined;
        this.floor.camera.zoomAt(this.floorBottom, factor, [x, this.input.sceneY(y)], [toX, this.input.sceneY(toY)]);
        this.dirty = true;
    }

    down(x: number, y: number) {
        if (this.awaitingResumeFrame || this.restoring || this.input.touch || this.session.suspended) return;
        if (this.overlays.dismissing || this.floor.dismissing) {
            this.overlays.clearDismissal();
            this.floor.clearDismissal();
            this.dirty = true;
        }
        // A board notice replaces the selection controls for its duration.
        if (this.currentPage === 'board' && this.overlays.hasToast(this.time) && Math.abs(this.input.sceneY(y) - this.toastY) < 26) return;
        const hit = this.input.at(x, y);
        if ((this.loading || this.modal) && !hit) return;
        this.located = undefined;
        const from = !hit && !this.modal && this.currentPage === 'board' ? this.cell(x, y) : -1;
        const item = this.game.board[from];
        if (item?.kind === 'source' && this.game.supply.state.open[counterpart(item.product) + 2]) {
            const sx = cx(from) + 29, sy = cy(from) - 28;
            if (Math.hypot(x - sx, this.boardY(y) - sy) < 23) {
                this.motion.stop(item);
                const toggle = { ...this.input.hitRect(sx - 25, sy + this.boardInset - 25, 50, 50), run: () => {
                    if (this.game.switchSource(from)) {
                        this.cue('switch');
                        this.motion.respond(item, from, this.time, 'turn');
                        this.selected = -1;
                        this.persist();
                    }
                }};
                this.input.beginToggle(x, y, from, toggle);
                this.dirty = true;
                return;
            }
        }

        if (item) {
            this.motion.stop(item);
            this.feedback.interrupt(from);
        }
        const onFloor = this.inWorkshop && this.input.sceneY(y) > 94 && this.input.sceneY(y) < this.floorBottom;
        const touch = this.input.begin(x, y, from, this.time, hit, onFloor);
        if (this.loading) return;
        if (this.browsingOrders) touch.stripStart = this.strip.start(this.boardY(y));
        this.dirty = true;
    }
    move(x: number, y: number) {
        const t = this.input.touch;
        if (!t) return;
        const action = this.input.move(x, y, this.inWorkshop);
        if (!action) return;
        if (action !== 'board') {
            if (action !== 'control') {
                if ('scroll' in action) this.strip.drag(action.scroll);
                else {
                    this.floor.panel = undefined;
                    this.floor.camera.pan(action.panX, action.panY, this.floorBottom);
                }
            }
            this.dirty = true;
            return;
        }
        const item = this.game.board[t.from];
        if (!t.drag && !t.repeat && item && item.kind !== 'seal' && Math.hypot(x - t.startX, y - t.startY) > 12) {
            t.drag = new HeldMotion(this.time);
            this.feedback.exposeTargets();
        }
        if (t.drag) {
            const hover = this.cell(x, y);
            if (hover !== t.hover) {
                t.hover = hover;
                t.hoverStart = this.time;
                const accepting = this.game.board[hover]?.kind === 'warehouse' &&
                    this.game.previewDrag(t.from, hover) === 'store';
                t.drag.hover(x, this.boardY(y), accepting ? hover : -1, this.time);
            }
            this.dirty = true;
        }
    }
    cancel() {
        const t = this.input.touch;

        if (t?.stripStart !== undefined) this.strip.snap();
        if (t?.drag) {
            const item = this.game.board[t.from];
            if (item) this.motion.land(item, t.drag.sample(t.x, this.boardY(t.y), this.time), t.from, this.time, 'return');
        }
        this.input.touch = undefined;
        this.dirty = true;
    }
    up(x: number, y: number) {
        const t = this.input.touch;
        if (!t) return;
        this.move(x, y);
        if (t.stripStart !== undefined) this.strip.snap();
        this.input.touch = undefined;
        this.dirty = true;
        if (t.repeat || t.scrolled || (t.hit?.machine !== undefined && !this.inWorkshop)) return;
        if (t.hit?.machine !== undefined) {
            if (inside(t.hit, x, y)) this.boostMachine(t.hit.machine);
            return;
        }
        if (t.hit) {
            if ('run' in t.hit && inside(t.hit, x, y)) {
                this.input.clear();
                t.hit.run();
            }
            return;
        }
        const i = t.from,
            j = this.cell(x, y),
            item = this.game.board[i];
        if (!item) {
            this.selected = -1;
            return;
        }
        if (t.drag) {
            this.drop(t, j, t.drag.sample(x, this.boardY(y), this.time));
        } else if (j === i) {
            // A different piece ends undo, even if its product and grade are identical.
            this.game.forgetDiscard();
            if (item.kind === 'source') this.fire(i);
            else if (item.kind === 'warehouse') {
                this.selected = -1;
                this.open('warehouse');
            } else if (item.kind === 'goods') {
                this.overlays.clearToast();
                this.selected = this.selected === i ? -1 : i;
                this.selectedAt = this.time;
                this.cue('select');
            } else {
                this.selected = -1;
                const day = this.game.calendar.unlockDay(i);
                if (this.game.day < day) this.notify('第 ' + day + ' 天开放');
                else if (this.game.visible(i)) this.notify(productTitles[item.product] + '  ·  ' + item.level + ' 级封印');
            }
        }
    }
    private drop(t: Touch, j: number, start: Pose) {
        const i = t.from;
        const item = this.game.board[i]!;
        const target = this.game.board[j];
        const hidden = target?.kind === 'seal'
            ? this.game.board.flatMap((_, cell) => !this.game.visible(cell) ? [cell] : []) : [];
        const action = this.game.drag(i, j);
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
            const result = this.game.board[j]!;
            const credited = this.feedback.pickup(this.game, j, this.time + mergeContact);
            const unlock = action === 'unseal';
            const tier = this.feedback.merge(this.time, j, result, unlock, credited);
            this.motion.merge(result, j, this.time, credited || unlock ? Math.max(tier, 3) : tier, start, item, at);
            this.cue(unlock ? 'seal' : 'combine', tier);
            if (credited && !unlock) this.cue('ready');
            if (unlock)
                this.feedback.reveal(hidden.filter(cell => this.game.visible(cell)), this.time, j);
        } else {
            if (target) {
                const other = this.motion.sample(target, this.time) ?? pose(cx(j), cy(j));
                this.motion.land(target, other, i, this.time, 'swap');
            }
            this.motion.land(item, start, j, this.time, 'drop');
            this.cue('place');
        }
        this.session.save();
    }
    private fire(i: number, hold?: Touch) {
        const j = this.game.fire(i);
        this.selected = -1;
        if (j < 0) {
            const source = this.game.board[i];
            if (!this.game.board.includes(null)) { this.cue('denied'); this.notify('棋盘已满'); }
            else this.notify('库存不足');
            if (source && this.currentPage === 'board' && !this.modal) this.motion.respond(source, i, this.time, 'blocked');
            this.dirty = true;
            return false;
        }
        this.host.vibrate?.();
        const beat = hold ? hold.shots++ % 4 : 0;
        this.motion.fire(this.game.board[i]!, i, this.game.board[j]!, j, this.time, beat, !!hold);
        if (this.feedback.pickup(this.game, j, this.time + flightTime)) this.cue('ready');
        this.cue('dispense');
        this.session.save();
        return true;
    }

    private readonly orderFood: OrderFood = (product, level, x, y, size, opacity, p) =>
        goodsArt(p, product, level, x, y, size, opacity);

    render(p: Paint, pageLoad?: { failed: boolean; retry: () => void }) {
        if (this.currentPage === 'farm') return;
        this.awaitingResumeFrame = false;
        if (this.loading && !pageLoad && this.currentPage === 'board') this.strip.welcome();
        this.loading = !!pageLoad;
        const controls = this.input.pressed(p, this.time);
        if (!this.modal) p = controls;
        this.p = this.currentPage === 'factory' ? factoryPaint(p) : p;
        this.input.clear();
        if (pageLoad) {
            const height = 1334 + this.extraHeight(), y = height / 2;
            const label = this.currentPage === 'board' ? '合成' : '工厂';
            drawLoading(p, this.currentPage, height, this.menuRow?.bleed ?? 0,
                pageLoad.failed ? label + '画面加载失败' : '正在准备' + label + '…', pageLoad.failed, this.time);
            if (pageLoad.failed) this.input.hit(245, y + 46, 260, 82, pageLoad.retry);
            drawGold(p, this.game, this.menuRow);
            if (!this.game.settling) this.drawNavigation(p);
            if (this.currentPage === 'factory') this.drawToast(p);
            return;
        }
        if (this.game.settling && this.modal !== 'settlement') this.open('settlement');
        if (this.currentPage === 'board') this.lastStock = this.game.supply.products.map(line => line.stock);
        // Never move a ticket out from under a held finger.
        if (this.currentPage === 'board' && this.input.touch?.stripStart === undefined) {
            const plans = ticketPlans(this.game);
            const newlyReady = plans.findIndex(p => p.state === '已齐货' &&
                !this.plans.some(old => old.order.id === p.order.id && old.state === '已齐货'));
            if (newlyReady >= 0) this.strip.reveal(newlyReady, plans.length);
            this.plans = plans;
        }
        const bleed = this.menuRow?.bleed ?? 0;
        p.box(0, -bleed, 750, 1334 + this.extraHeight() + bleed, 0, '#794326');
        const layout = headerLayout(this.menuRow);
        if (this.currentPage === 'board') {
            // Keep the village horizon aligned with the receipt rail on tall screens.
            const horizon = this.boardInset + orderRailY(this.boardInset, !!this.menuRow) + 9;
            village(p, horizon, bleed, this.time);
            this.input.translated(this.p, this.boardInset, () => this.board(layout.coinX));
        } else this.factory();
        const header = {
            notify: (message: string) => this.notify(message),
            settings: () => this.open('config'),
            calendar: () => this.open('calendar'),
            demand: () => this.open('demand'),
        };
        const headerHit = this.floor.panel ? () => {} : this.input.hit;
        if (this.currentPage === 'board') drawBoardHeader(this.p, this.game, this.menuRow, headerHit, header, layout);
        else drawHeader(this.p, this.game, this.currentPage, this.menuRow, headerHit, header, p);
        this.drawNavigation(p);
        if (this.modal) this.input.clear();
        this.p = controls;
        if (this.modal || this.overlays.dismissing) {
            this.overlays.drawDialog(p, this.time, this.extraHeight(), bleed, this.strip.settlementProgress,
                (modal, shift) => this.input.translated(this.p, shift, () => this.dialog(modal)));
        }
        if (this.currentPage === 'board') this.strip.drawDelivery(p, this.boardInset, layout.coinX);
        this.drawToast(p);
    }

    private drawNavigation(p: Paint) {
        drawTabs(p, { page: this.currentPage, extra: this.extraHeight(), row: this.menuRow,
            hasFarm: !!this.openFarm, buildReady: this.game.buildReady, time: this.time, ...this.dock.frame(this.time, this.loading),
            select: page => this.selectPage(page) }, this.floor.panel && !this.loading ? undefined : this.input.hit);
    }

    drawToast(p: Paint, farmElapsed = 0) {
        // A save can fail while switching pages or opening settlement. Start
        // the notice on the first frame that can draw it, after any loading screen.
        if (this.pendingSaveWarning) {
            this.pendingSaveWarning = false;
            this.notify('存档未成功，请检查本地储存空间');
        }
        if (!this.overlays.hasToast(this.time)) return;
        const page = this.currentPage;
        const anchor = page === 'board' ? this.toastY : page === 'farm' ? 198 :
            this.floorBottom - (this.floor.panel || this.game.blueprint === undefined ? 45 : 183);
        this.overlays.drawToast(p, this.time, page, anchor, farmElapsed);
    }

    selectPage(page: MainPage) {
        if (this.game.settling || this.restoring) return;
        this.selected = -1;
        if (page === this.currentPage) {
            if (this.loading && this.modal) this.open('');
            return;
        }
        if (page === 'farm') this.visitFarm();
        else if (page === 'factory') this.workshop();
        else this.toBoard();
    }
    private workshop() {
        this.strip.clearDelivery();
        if (this.currentPage !== 'factory') this.dock.enter(this.time);
        this.pages.show('factory');
        this.selected = -1;
        this.floor.enter(this.floorBottom,this.game);
        this.open('');
    }
    private machine(id: number) {
        this.workshop();
        this.floor.focus(this.game, id, this.floorBottom);
    }
    toBoard(cell = -1) {
        if (this.currentPage !== 'board') {
            this.dock.enter(this.time);
            this.strip.welcome();
        }
        this.pages.show('board');
        this.floor.panel = undefined;
        this.selected = -1;
        this.open('');
        this.located = cell >= 0 && this.game.visible(cell) ? { cell, start: this.time } : undefined;
    }
    private visitFarm() {
        if (!this.openFarm) return;
        // The farm advances production while this page is inactive. Discard
        // old stock forecasts and animation references before handing over.
        this.floor.panel = undefined;
        this.packing.clear();
        this.strip.clearDelivery();
        this.pages.show('farm');
        this.open('');
        this.persist();
        this.openFarm();
    }
    private boostMachine(id: number) {
        const f = this.game.factory, before = f.totalStock;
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
        const g = this.game;
        const touch = this.input.touch, id = touch?.hit?.machine;
        this.floor.draw(this.p, g, this.time, this.floorBottom, this.packing, {
            hit: this.input.hit,
            holding: touch && !touch.scrolled && id !== undefined && g.factory.canFill(id)
                ? { id, progress: 1 - (touch.next - this.time) / holdDelay } : undefined,
            machine: this.input.machine,
            closePressed: this.input.closePressed,
            slide: this.input.slide,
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
        const g = this.game, p = this.p, t = this.input.touch, statusTop = this.statusTop;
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
            if (this.modal || (!this.pendingSaveWarning && !this.overlays.hasToast(this.time))) {
                const discarded = g.discardedItem, item = discarded ?? g.board[this.selected];
                drawSelection(p, this.input.hit, item, statusTop, details, !!discarded, () => {
                    if (discarded) this.undoDiscard(discarded);
                    else if (item) this.discard(item);
                }, locatedProduct);
            }
            drawOrderTickets(p, this.input.hit, {
                plans: this.plans, strip: this.strip, feedback: this.feedback, balanceX,
                food: this.orderFood, time: this.time, boardInset: this.boardInset, menuRow: !!this.menuRow,
                details, deliver: order => this.completeDelivery(order),
            });
        });
    }

    private discard(item: Item) {
        const cell = this.selected;
        if (this.game.board[cell] !== item || !this.game.discard(cell)) return;
        this.motion.discard(item, cell, this.time, selectionY(this.statusTop));
        this.feedback.interrupt(cell);
        this.selected = -1;
        this.cue('discard');
        this.persist();
    }

    private undoDiscard(item: Item) {
        if (this.game.discardedItem !== item) return;
        const cell = this.game.undoDiscard();
        if (cell < 0) return;
        this.motion.discard(item, cell, this.time, selectionY(this.statusTop), true);
        this.selected = cell;
        this.selectedAt = this.time;
        this.cue('retrieve');
        this.persist();
    }

    private completeDelivery(order: Order) {
        // Capture the shipped pieces before delivery clears their tiles.
        const shipment = this.game.allocations(order.needs).map(row =>
            row.map(cell => ({ cell, level: this.game.board[cell]!.level })));
        if (!this.game.deliver(order)) return;
        this.feedback.finishOrder(this.game.board, this.time);
        this.strip.delivered(order, shipment);
        this.selected = -1;
        this.input.clear();
        this.persist();
        this.cue(this.game.settling ? 'complete' : 'sale');
        this.host.vibrate?.();
        if (this.game.settling) this.open('settlement');
    }

    private dialogControls(back: Modal = ''): Dialog {
        if (this.overlays.dismissing) return { p: this.p, hit() {}, close() {} };
        return { p: this.p, hit: this.input.hit, closePressed: this.input.closePressed, close: () => {
            if (!back) this.cue('close');
            this.open(back, !back);
        } };
    }

    private dialog(modal: Modal) {
        const g = this.game;
        switch (modal) {
            case 'settlement': {
                const offset = this.input.offset;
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
                        item?.kind === 'seal' && g.calendar.unlockDay(i) === g.day ? [i] : []);
                    if (opening.length) this.feedback.reveal(opening, this.time);
                    this.open('');
                    this.persist();
                }, this.strip.celebrationAge);
            }
            case 'calendar':
                return drawCalendar(this.dialogControls(), g, () => this.open('demand'), this.overlays.age(this.time));
            case 'demand':
                return drawDemand(this.dialogControls(), g, id => this.machine(id), this.overlays.age(this.time));
            case 'chain':
                return drawProductChain(this.dialogControls(), g, this.chainProduct, this.overlays.age(this.time));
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
                }, g.capacity, this.overlays.age(this.time));
            case 'config':
                return drawSettings(this.dialogControls(), g, name => {
                    this.overlays.toggledAt[name] = this.time;
                    g[name] = !g[name];
                    if (name === 'music') this.host.music(g.music);
                    else this.host.effects?.(g.sound);
                    this.cue('touch');
                    this.session.save();
                }, () => this.open('restart'), name => this.time - this.overlays.toggledAt[name]);
            case 'restart':
                return confirmRestart(this.dialogControls('config'), g.done.length, g.orderList.length, () => this.restart());
        }
    }
}
