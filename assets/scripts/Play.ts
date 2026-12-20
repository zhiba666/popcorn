import { Game, orders } from './Game';
import type { Item, Order, RestockUpgrade } from './Game';
import { BoardMotion, cx, cy, flightTime, held, pose } from './board/BoardMotion';
import type { Pose } from './board/BoardMotion';
import { BoardFeedback } from './board/BoardFeedback';
import { boardGuide, drawBoardHint, drawDiscovery, type Discovery } from './board/BoardHints';
import { drawBoard } from './board/BoardView';
import { PRODUCTS } from './workshop/Factory';
import { FactoryRoom } from './workshop/FactoryRoom';
import type { Panel, PanelAction } from './workshop/FactoryPanel';
import { PackingFeedback } from './workshop/PackingFeedback';
import { goodsArt, numberText } from './Paint';
import type { PackedItem, Product, Upgrade } from './workshop/Factory';
import type { Paint, Host, Effect, OrderFood } from './Paint';
import { materials, customerCodes as codes, maxGoodsLevel, productNames as names,
    regularCount, thresholdsFor } from './Config';
import { planOrder, quickPartner } from './orders/OrderPlan';
import type { OrderPlan } from './orders/OrderPlan';
import { arrivalHint } from './orders/OrderHints';
import { advancesGoal, machineGoal } from './orders/OrderChoice';
import { drawOrderTickets } from './orders/OrderTickets';
import { drawReceipt } from './orders/OrderReceipt';
import { drawDeliveryBanner, drawReward } from './orders/DeliveryFeedback';
import type { Delivery } from './orders/DeliveryFeedback';
import { drawCustomerBook } from './customers/CustomerBook';
import { drawCustomerDetail } from './customers/CustomerDetail';
import { OrderStrip } from './orders/OrderStrip';
import { drawAlbum } from './collections/Album';
import { cream } from './Ui';
import { dockRoom, drawGold, drawHeader, drawTabs, drawDepotShortcut, goldBounds, goldHint, type MainPage } from './ui/Navigation';
import { confirmDiscard } from './ui/Dialog';
import type { Dialog } from './ui/Dialog';
import { confirmRestart, drawSettings } from './ui/SettingsDialog';
import { drawMaterials } from './ui/MaterialsDialog';
import { drawSupplies, drawCelebration } from './ui/CelebrationDialog';
import type { Viewport } from './Viewport';

type Modal = 'chain' | 'album' |
    'book' | 'receipt' | 'depot' | 'config' | 'restart' | 'reward' | 'trash' | 'ending' | 'supplies' | '';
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
    nextPulse?: number;
    hit?: Area;
    listStart?: number;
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
    // Share the recovered height with the hint line and dock. Grow the
    // tickets upward from the counter to keep them close to the menu row.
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
    private pickupFocus?: { product: Product; start: number };
    private albumProduct?: Product;
    private albumLevel = 5;
    private albumDetails = false;
    private debut?: Discovery;
    private customer = 0;
    private strip = new OrderStrip();
    private orderView?: { area: Rect; max: number; scale: number };
    private chainOffset?: number;
    private order = orders[0];
    private plans: OrderPlan[] = [];
    private gift = 0;
    private productionGift: Game['lastProductionReward'] = null;
    private delivery?: Delivery;
    private arrivalMessage = '';
    private selected = -1;
    private lastTap?: { item: Item; time: number };
    private touch?: Touch;
    private reveal?: { cell: number; opened: number[]; start: number };
    private time = 0;
    private redraw = 0;
    private untilSave = 10;
    private background = '';
    private message: string | (() => string) = '';
    private messageEnd = 0;
    private sealTarget = -1;
    private toastUntil = 0;
    private toast = '';
    private motion = new BoardMotion();
    private feedback = new BoardFeedback();
    private bursts: { i: number; start: number; tier: number; souvenir?: boolean }[] = [];

    constructor(host: Host, saved?: string, private readonly viewport?: Viewport, demo?:string|null) {
        this.g = new Game(saved,demo);
        this.host = host;
        this.resume();
    }

    // Attach the farm after both screens share the restored Game. Unlike a tab
    // change, startup must neither save immediately nor clear recovery notices.
    startFarm(enter: () => void) {
        this.openFarm = enter;
        this.page = 'farm';
        enter();
    }

    private resume() {
        // Reconnect open order cards to the restored order table, including legacy rewards.
        this.order = this.g.orderList.find(o => o.id === this.order.id) ?? this.g.orderList[0];
        this.lastTap = undefined;
        this.host.music(this.g.music);
        if (this.g.offline) this.notify('欢迎回来，工厂已补货 ' + this.g.offline + ' 件', 3);
        if(this.g.factory.lineRefund)this.notify('扩线返还 '+numberText(this.g.factory.lineRefund)+' 金币',5);
        if(this.g.importedFarm)this.notify('已合并金币并接续农舍进度');
        if (this.g.loadFailed) this.notify('存档异常，本次进度暂不写入', 6);
        this.dirty = true;
    }
    private save() {
        if (this.g.loadFailed) return;
        try {
            this.host.save(this.g.save());
        } catch {
            this.notify('存档未成功，请检查本地储存空间');
        }
        this.untilSave = 10;
    }
    private restart() {
        const next = new Game();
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
        this.debut = this.albumProduct = undefined;
        this.floor.leave();
        this.floor.camera.reset();
        this.pickupFocus = undefined;
        this.customer = 0;
        this.strip = new OrderStrip();
        this.order = orders[0];
        this.lastTap = undefined;
        this.plans = [];
        this.gift = 0;
        this.productionGift = null;
        this.selected = -1;
        this.messageEnd = 0;
        this.motion.clear();
        this.bursts.length = 0;
        this.feedback = new BoardFeedback();
        this.packing.clear();
        this.reveal = undefined;
        this.untilSave = 10;
        this.open('');
        this.notify('已重新开局');
        if (this.openFarm) this.startFarm(this.openFarm);
        else this.page = 'board';
    }
    hide() {
        if (this.background) return;
        this.cancel();
        this.motion.clear();
        this.delivery = undefined;
        this.debut = undefined;
        this.bursts.length = 0;
        this.feedback = new BoardFeedback();
        this.packing.clear();
        this.reveal = undefined;
        this.save();
        this.background = this.g.save();
        this.host.music(false);
    }
    show() {
        if (!this.background) return;
        if (!this.g.loadFailed) this.g = new Game(this.background);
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
    private hint(s: string | (() => string), seal = -1) {
        this.sealTarget = seal;
        this.message = s;
        this.messageEnd = this.time + 2.6;
    }
    private open(m: Modal) {
        if (m !== 'reward') this.delivery = undefined;
        this.debut = undefined;
        this.areas = [];
        this.orderView = undefined;
        // Keep the customer's scroll position while viewing one of their orders.
        if (m !== 'chain' && m !== 'receipt') this.chainOffset = undefined;
        if (this.modal === 'reward' && !m) this.strip.delivered(this.order.id[0]);
        this.modal = m;
        this.toastUntil = 0;
        this.dirty = true;
    }

    private browseAlbum(product?: Product, level = 5) {
        this.selected = -1;
        if (this.modal !== 'album' || this.albumProduct !== product) this.albumDetails = false;
        this.albumProduct = product;
        this.albumLevel = level;
        this.open('album');
    }
    tick(dt: number) {
        if (this.background || !isFinite(dt) || dt <= 0) return;
        this.g.advance(dt, this.packed);
        // A direct jump from the workshop can be the first download of the board.
        // Preserve the existing pickup/lock feedback until the board is visible.
        if (this.loading && this.page === 'board') {
            if (this.pickupFocus) this.pickupFocus.start += dt;
            if (this.messageEnd > this.time) this.messageEnd += dt;
        }
        this.time += dt;
        if (this.debut) {
            if (this.time - this.debut.start >= 2.9) this.debut = undefined;
            this.dirty = true;
        }
        this.packing.advance(this.time, this.workshopVisible ? this.packed : undefined);
        if (this.page === 'board') for (const { job, added, secondsAgo } of this.packed) {
            if (added) this.feedback.restock(job.product, this.time - secondsAgo,
                this.g.factory.state.products[job.product].stock === added);
        }
        this.packed.length = 0;
        const changed = this.floor.changed;
        if (changed && this.time - changed.start >= 1.6 && !this.modal) this.floor.changed = undefined;
        if (this.pickupFocus && this.time - this.pickupFocus.start >= 2.6) this.pickupFocus = undefined;
        this.untilSave -= dt;
        if (this.untilSave <= 0) this.save();
        const t = this.touch;
        if (t && !t.drag && this.time >= t.next && this.g.board[t.from]?.kind === 'source') {
            t.repeat = true;
            // Limit long presses to one pickup per frame, even after a stall.
            t.next = this.fire(t.from, t) ? this.time + .16 : Infinity;
        }
        this.redraw -= dt;
        if (this.strip.tick(dt)) this.dirty = true;
        // Invalidate the last frame as well, so a short motion leaves no residual offset.
        const lifting = t && (t.drag || (Number.isFinite(t.next) && this.g.board[t.from]?.kind === 'source'));
        const reacting = this.feedback.advance(this.time, this.g.board);
        if (this.delivery && this.time - this.delivery.start >= (this.modal ? 1.2 : 1.95)) {
            this.delivery = undefined;
            this.dirty = true;
        }
        // Follow the engine clock directly so a slightly short frame doesn't skip an animation update.
        const everyFrame = !this.modal && (this.workshopVisible || !!this.pickupFocus);
        if (everyFrame || this.redraw <= 0 || this.delivery || this.bursts.length || this.motion.playing || lifting || reacting ||
            this.reveal) {
            this.dirty = true;
            this.redraw = everyFrame ? 0 : this.modal ? .35 : .3;
        }
        this.motion.advance(this.time);
        if (this.reveal && this.time - this.reveal.start >= 0.72) this.reveal = undefined;
        if (this.bursts.length) this.bursts = this.bursts.filter((b) => this.time - b.start < 0.72);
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

    down(x: number, y: number) {
        if (this.touch || this.background) return;
        const hit = this.areas
            .slice()
            .reverse()
            .find((a) => inside(a, x, y));
        if (this.loading && !hit) return;
        if (!this.modal) this.delivery = undefined;
        if (!this.loading) this.pickupFocus = undefined;
        this.feedback.interrupt();
        this.reveal = undefined;
        const from = !hit && !this.modal && this.page === 'board' ? this.cell(x, y) : -1;
        const item = this.g.board[from];
        if (!item || item !== this.lastTap?.item) this.lastTap = undefined;
        if (item) this.motion.stop(item);
        this.touch = { x, y, startX: x, startY: y,
            onFloor: this.inWorkshop && this.sceneY(y) > 173 && this.sceneY(y) < this.floorBottom,
            next: this.time + 0.36, from, drag: false,
            dragStart: 0, hover: -1, hoverStart: 0, repeat: false, shots: 0, hit };
        if (this.loading) return;
        if (this.orderView && inside(this.orderView.area, x, y)) {
            this.touch.listStart = this.chainOffset;
        } else if (this.browsingOrders) this.touch.stripStart = this.strip.start(this.boardY(y));
        this.dirty = true;
    }
    private setOrderOffset(offset: number) {
        if (!this.orderView) return;
        const clamped = Math.max(0, Math.min(this.orderView.max, offset));
        if (clamped === this.chainOffset) return;
        this.chainOffset = clamped;
        this.dirty = true;
    }
    move(x: number, y: number) {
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
        if (t.listStart !== undefined && this.orderView) {
            const dy = (y - t.startY) * this.orderView.scale;
            if (t.scrolled || Math.hypot(x - t.startX, dy) > 12) {
                t.scrolled = true;
                this.setOrderOffset(t.listStart - dy);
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
            this.lastTap = undefined;
            this.drop(i, j, held(x, this.boardY(y), this.time - t.dragStart));
        } else if (j === i) {
            this.messageEnd = 0;
            if (item.kind === 'source') this.fire(i);
            else if(item.kind==='building') {
                this.g.stow(i);
                this.motion.stop(item);
                this.hint(materials[item.product][item.level-1]+'已收回建材库');
                this.persist();
            }
            else if (item.kind === 'souvenir') this.browseAlbum(item.product as Product, item.level);
            else if (item.kind === 'goods') {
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
                    this.hint(item.level === maxGoodsLevel ? '商品已经满级，无法继续合成' : '还没有能配对的同级商品');
                } else this.lastTap = { item, time: this.time };
                this.selected = this.selected === i ? -1 : i;
                this.sound('click');
            } else {
                this.selected = -1;
                if (!this.g.visible(i)) this.hint('先解封旁边的格子，看看里面藏着什么');
                else {
                    const name = names[item.product] + item.level + '级';
                    this.hint(
                        !this.g.factory.info(item.product as Product).open
                              ? name + ' · 先在工厂修复' + names[item.product] + '机'
                              : '拖入一份' + name + '，合成并解封',
                    );
                }
            }
        }
    }
    private drop(i: number, j: number, start: Pose) {
        const item = this.g.board[i]!;
        const target = this.g.board[j];
        const hidden = target?.kind === 'seal'
            ? this.g.board.flatMap((_, cell) => !this.g.visible(cell) ? [cell] : []) : [];
        const product = item.product as Product;
        const first = item.kind === 'souvenir'
            ? item.level >= 4 && item.level - 3 > this.g.factory.stars(product)
            : item.level >= 5 && !this.g.hasCreated(product, item.level + 1);
        const before = this.g.coins;
        const action = this.g.drag(i, j);
        if (!action) {
            this.motion.land(item, start, i, this.time, 'return');
            if (j === i || !target) return;
            this.selected = -1;
            if (!this.g.visible(j)) this.hint('先解封旁边的格子，看看里面藏着什么');
            else if (item.kind === 'source') this.hint('机器只能移到已开放的格子');
            else if (target.kind === 'seal') this.hint('需要' + names[target.product] + ' ' + target.level + ' 级商品才能解封');
            else this.hint('商品已经满级，无法继续合成');
            return;
        }
        this.selected = -1;
        this.messageEnd = 0;
        // A quick second action can remove a piece before its pickup coin has launched.
        this.bursts = this.bursts.filter(b => b.start < this.time || (b.i !== i && b.i !== j));
        if (action === 'merge' || action === 'unseal') {
            const collected = item.kind === 'souvenir' && this.g.factory.stars(product) === 3;
            this.host.vibrate?.(collected ? 'long' : 'short');
            this.motion.stop(target!);
            if(item.kind==='building') {
                this.motion.merge(this.g.board[j]!,j,this.time,2);
                this.sound('merge',2);
                this.hint('合成'+materials[product][item.level]);
                this.save();
                return;
            }
            if (item.kind === 'souvenir') {
                const level = item.level + 1;
                const tier = first ? 4 : Math.min(3, level - 1);
                if (level < 7) this.motion.merge(this.g.board[j]!, j, this.time, tier);
                if (first) this.debut = { product, level, start: this.time };
                this.bursts.push({ i: j, start: this.time, tier, souvenir: true });
                this.sound(first ? 'debut' : 'merge', tier);
                this.save();
                return;
            }
            const result = this.g.board[j]!;
            const tier = this.feedback.merge(result, j, this.time, first, this.g.coins - before);
            const credited = this.feedback.pickup(this.g, j, this.time);
            const unlock = action === 'unseal';
            this.motion.merge(result, j, this.time, credited || unlock ? Math.max(tier, 3) : tier);
            if (unlock) this.sound('unlock', tier);
            else if (!first) this.sound('merge', tier);
            if (first) this.sound('debut');
            // Let the title clear before the decorative coin crosses it. Game.drag paid immediately.
            if (first) this.burst(j, -1, 0.71);
            else if (credited || unlock) this.burst(j, -1, credited ? .42 : .25);
            else this.burst(j, tier);
            if (unlock)
                this.reveal = { cell: j, opened: hidden.filter(cell => this.g.visible(cell)), start: this.time };
            if (unlock) this.hint('新格子已打开');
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
    private burst(i: number, tier = -1, delay = tier < 0 ? flightTime : 0) {
        this.bursts.push({ i, start: this.time + delay, tier });
        this.dirty = true;
    }
    private fire(i: number, hold?: Touch) {
        const j = this.g.fire(i, (bonus, cell) => {
            this.motion.fire(this.g.board[i]!, i, bonus, cell, this.time);
        });
        this.selected = -1;
        if (j < 0) {
            if (!this.g.board.includes(null)) this.hint('棋盘已满，试试合成、交付或丢弃');
            else if (this.g.factory.nextArrival(this.g.board[i]!.product as Product) === null) {
                const product = this.g.board[i]!.product as Product;
                this.hint(() => arrivalHint(this.g, product));
            }
            else if (this.g.factory.totalStock) {
                const product = this.g.board[i]!.product as Product;
                const active = this.plans.length === 1 ? this.plans[0].order : undefined;
                if (active?.needs.some(n => n.product === product)) this.messageEnd = 0;
                else this.hint(() => this.g.factory.info(product).stock ? names[product] + '已入库，可以取货了' : arrivalHint(this.g, product));
            }
            this.dirty = true;
            return false;
        }
        // A fresh tap always responds. Limit only repeats within this hold.
        if (!hold || this.time >= (hold.nextPulse ?? 0)) {
            this.host.vibrate?.();
            if (hold) hold.nextPulse = this.time + .3;
        }
        const beat = hold ? hold.shots++ % 4 : 0;
        this.motion.fire(this.g.board[i]!, i, this.g.board[j]!, j, this.time, beat);
        const credited = this.feedback.pickup(this.g, j, this.time);
        // Each pickup is already paid. Group only the decorative coin trails.
        if (!beat) this.burst(j, -1, credited ? .42 : flightTime);
        if (!hold || hold.shots === 1) this.messageEnd = 0;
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

    private setOrderView(rect: Rect, max: number, offset: number) {
        const area = this.hitRect(rect.x, rect.y, rect.w, rect.h);
        this.chainOffset = Math.min(max, offset);
        this.orderView = { area, max, scale: rect.h / area.h };
    }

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
            const label = this.page === 'board' ? '合成' : this.needsCollection ? '图鉴' : '工厂';
            p.box(0, 0, 750, height, 0, '#352324');
            p.art('harvest', 79, 375, y - 130, 175);
            p.text(pageLoad.failed ? label + '画面加载失败' : '正在准备' + label + '…', 375, y, 30, '#fff5da');
            if (pageLoad.failed) {
                p.surface?.('mint', 245, y + 46, 260, 82, 22);
                p.text('重新加载', 375, y + 87, 30, '#ffffff');
                this.hit(245, y + 46, 260, 82, pageLoad.retry);
            }
            drawGold(p, this.g, this.menuRow);
            const gold = goldBounds(this.g, this.menuRow);
            this.hit(gold.x, gold.y, gold.w, gold.h, () => this.notify(goldHint));
            this.drawNavigation(p);
            this.drawToast(p);
            return;
        }
        if (this.page === 'board' || this.modal === 'chain' || this.modal === 'receipt') {
            this.plans = this.ticketOrders().map(o => planOrder(this.g, o));
        }
        const bleed = this.menuRow?.bleed ?? 0;
        p.box(0, -bleed, 750, 1334 + this.extraHeight() + bleed, 0, '#794326');
        const cue = this.factoryCue();
        const sky = Math.max(500, bleed + 276 + this.boardInset);
        p.art('shop', 0, 375, sky / 2 - bleed, sky * 1.5, sky);
        if (this.page === 'board') this.translated(this.boardInset, () => this.board(!!cue));
        else this.factory();
        drawHeader(this.p, this.g, this.page, this.menuRow, this.hit, {
            explainGold: () => this.notify(goldHint),
            settings: () => this.open('config'), depot: () => this.open('depot'),
            book: () => this.open('book'), album: () => this.browseAlbum(),
        }, p);
        this.drawNavigation(p, cue);
        if (this.menuRow && this.page === 'board' && !this.modal) {
            this.translated(this.boardInset, () => drawDepotShortcut(p, this.hit, this.g.storedMaterials, () => this.open('depot')));
        }
        this.p = p;
        if (this.modal) {
            this.areas = [];
            p.box(0, -bleed, 750, 1334 + this.extraHeight() + bleed, 0, '#2816099e');
            this.translated(this.extraHeight() / 2, () => this.dialog());
        }
        this.drawToast(p);
    }

    private drawNavigation(p: Paint, cue?: { label: string; run: () => void }) {
        drawTabs(p, { page: this.page, extra: this.extraHeight(), row: this.menuRow,
            hasFarm: !!this.openFarm, cue, select: page => this.selectPage(page) }, this.hit);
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
        this.messageEnd = 0;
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
        this.messageEnd = 0;
        this.floor.enter(this.g, this.floorBottom);
        this.open('');
    }
    reviewRestock(p: Product, k: RestockUpgrade) {
        this.workshop();
        this.floor.request(this.g, p, k);
    }
    toBoard(product?: Product) {
        this.page = 'board';
        this.floor.leave();
        this.selected = -1;
        this.open('');
        if (product !== undefined) {
            this.pickupFocus = { product, start: this.time };
            this.hint('点击高亮的' + names[product] + '发射器取货');
        }
    }
    private showOrders() {
        this.toBoard();
        const orders = this.ticketOrders();
        if (!orders.length) return this.open('book');
        const goal = machineGoal(this.g);
        const index = orders.findIndex(order => advancesGoal(goal, order));
        if (index >= 0) this.strip.reveal(index, orders.length);
    }
    showRankSeal(product: Product) {
        this.page = 'board';
        this.selected = -1;
        this.open('');
        const i = this.g.rankSeal(product);
        if (i < 0) return;
        if (!this.g.visible(i)) return this.hint('先解封相邻的格子，找到' + names[product] + '锁格');
        this.hint('升阶前，拖一份 ' + this.g.board[i]!.level + ' 级' + names[product] + '到亮起的锁格', i);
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
    private factoryCue() {
        const g = this.g, f = g.factory;
        if (this.page === 'factory') return;
        const cue = (label: string, product: Product, upgrade: Upgrade) => ({
            label,
            run: () => {
                this.workshop();
                this.floor.request(this.g, product, upgrade);
            },
        });
        const next = g.nextProduct;
        if (next !== undefined && !g.upgradeBlock(next, 'repair')) return cue(names[next] + '可修复', next, 'repair');
        const flow = this.floor.notice(f, this.time);
        if (flow?.device === 'feed' && f.shortage(flow.product)) return;
        if (flow?.device === 'pack' || flow?.device === 'feed') return cue(flow.title, 0, flow.device);
        if (flow?.device === 'merger') return cue(flow.title, flow.product, 'merge');
        const promote = g.suggestedRank;
        if (promote !== undefined) return cue(names[promote] + '可升阶', promote, 'rank');
        if (flow?.device === 'machine' && !f.info(flow.product).stock)
            return cue(names[flow.product] + '补货中', flow.product, 'speed');
    }
    afterPurchase(product: Product, k: Upgrade) {
        this.selected = -1;
        this.messageEnd = 0;
        this.save();
        this.sound('buy');
        if (k === 'repair' || k === 'rank') this.host.vibrate?.(k === 'repair' ? 'long' : 'short');
        if (k === 'pack') this.packing.begin(this.g.factory);
        if (k === 'merge') this.packing.beginMerge(this.g.factory, product);
        if (k === 'repair' && product >= 2) this.revealNewCustomers(product);
        if (k === 'rank') this.hint(names[product] + '已升阶，取货直出 ' + this.g.factory.info(product).rank + ' 级');
    }

    private board(hasCue: boolean) {
        const g = this.g, p = this.p, t = this.touch;
        const lower = this.extraHeight() - this.boardInset - this.dockRoom;
        const rail = 1182 + lower * .48;
        const guide = boardGuide(g, this.plans);
        const { move } = guide;
        const highlight = move && !this.motion.playing && !this.modal && !t &&
            this.selected < 0 && this.time >= this.messageEnd;
        drawBoard(p, g, {
            lower, boardInset: this.boardInset, time: this.time, touch: t, touchY: t ? this.boardY(t.y) : 0,
            selected: this.selected, plans: this.plans, highlight: highlight ? move : undefined,
            sealTarget: this.time < this.messageEnd ? this.sealTarget : -1, pickupFocus: this.pickupFocus,
            reveal: this.reveal, bursts: this.bursts, feedback: this.feedback, motion: this.motion,
        }, () => drawOrderTickets(p, g, this.hit, {
            plans: this.plans, strip: this.strip, feedback: this.feedback,
            food: this.orderFood, time: this.time, boardInset: this.boardInset, menuRow: !!this.menuRow,
            workshop: () => this.workshop(), ending: () => this.open('ending'),
            show: order => this.showOrder(order), deliver: order => this.completeDelivery(order),
        }));

        const center = hasCue ? 281 : 375;
        if (this.delivery && !this.modal) {
            drawDeliveryBanner(p, g, this.deliveryView(), rail, center,
                this.browsingOrders ? this.strip.deliveryFace : undefined);
        } else if (this.debut && !this.modal && !t && !g.board[this.selected]) {
            drawDiscovery(p, g, this.hit, rail, center, this.time, this.debut,
                (product, level) => this.browseAlbum(product, level));
        } else {
            const message = this.time >= this.messageEnd ? undefined :
                typeof this.message === 'string' ? this.message : this.message();
            drawBoardHint(p, g, this.hit, rail, center, hasCue ? 510 : 705, guide, {
                touch: t, selected: this.selected, message, strip: this.strip, chain: this.feedback.streak(this.time),
                discard: () => this.open('trash'),
                showOrder: order => this.showOrder(order),
                reviewRestock: (product, upgrade) => this.reviewRestock(product, upgrade),
            });
        }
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
    private showOrder(order: Order) {
        this.order = order;
        this.open('receipt');
    }
    private completeDelivery(o: Order) {
        const g = this.g;
        const before = g.coins, board = g.board.slice();
        const previousWave = g.activeWave;
        const next = g.nextProduct;
        const gated = next !== undefined && g.repairRequirements(next).some(r => !r.met);
        if (!g.deliver(o)) return;
        this.order = o;
        const wave = g.activeWave;
        this.arrivalMessage = wave.index > previousWave.index && wave.stage === previousWave.stage
            ? names[wave.stage] + '第 ' + (wave.index + 1) + ' 批订单已到，旧订单仍可交付' : '';
        if (gated && next !== undefined && g.repairRequirements(next).every(r => r.met))
            this.arrivalMessage = '已完成修复' + names[next] + '机所需的订单';
        if (g.regularDone===regularCount && o.stage<PRODUCTS.length) this.arrivalMessage='庆典开席 · 合成机可升至 7 级';
        this.feedback.finishOrder();
        this.gift = g.coins - before - g.orderGold(o);
        this.page = 'board';
        this.productionGift = g.lastProductionReward;
        const code = o.id[0];
        const milestone = code === 'J' || this.productionGift || this.arrivalMessage ||
            g.stars(code) === thresholdsFor(code).length;
        this.selected = -1;
        this.messageEnd = 0;
        this.open(milestone ? 'reward' : '');
        if (!milestone) this.strip.delivered(code);
        this.delivery = {
            start: this.time,
            items: board.flatMap((item, cell) => item?.kind === 'goods' && item !== g.board[cell] ? [{ item, cell }] : []),
        };
        this.save();
        this.sound('order');
        this.host.vibrate?.();
    }

    private factory() {
        this.floor.draw(this.p, this.g, this.time, this.floorBottom, this.packing, {
            hit: this.hit, act: (panel, what) => this.invest(panel, what),
        });
    }
    private invest(panel: Panel, what: PanelAction) {
        const product = panel.product, g = this.g;
        this.areas = [];
        this.dirty = true;
        if (what === 'farm') return this.visitFarm();
        if (what === 'pickup') return this.toBoard(product);
        if (what === 'board') return this.toBoard();
        if (what === 'seal') { this.floor.leave(); return this.showRankSeal(product); }
        if (what === 'orders') return this.showOrders();
        if (what === 'dismiss' || what === 'back') return;
        const kind = what === 'confirm' ? 'rank' : what;
        const block = g.upgradeBlock(product, kind);
        if (block) return this.notify(block.code === 'coins' ?
            '还差 ' + numberText(g.quote(product, kind).cost - g.coins) + ' 金币' : block.message);
        if (what === 'rank') return this.floor.confirm(panel, this.time);
        if (what === 'confirm' && !panel.confirm) return;
        const detail = g.quote(product, kind).detail;
        if (!g.buy(product, kind)) return this.notify('暂时无法升级');
        this.afterPurchase(product, kind);
        this.floor.purchased({ ...panel, upgrade: kind, start: this.time, detail,
            stock: g.factory.state.products[product].stock });
    }
    private deliveryView() {
        return {
            order: this.order, gift: this.gift, delivery: this.delivery, time: this.time,
            boardInset: this.boardInset, menuRow: !!this.menuRow,
        };
    }

    private dialogControls(back: Modal = ''): Dialog {
        return { p: this.p, hit: this.hit, close: () => this.open(back) };
    }

    private receipt() {
        const order = this.order, plan = this.plans.find(v => v.order === order);
        if (!plan) return this.open('');
        const dialog = this.dialogControls(this.chainOffset === undefined ? '' : 'chain');
        drawReceipt(dialog, this.g, plan, () => this.completeDelivery(order));
    }

    private withdraw(row: number, level: number) {
        const g = this.g;
        if (g.withdraw(row, level) < 0) return this.notify('棋盘已满，建材已保留');
        this.page = 'board';
        this.floor.leave();
        this.selected = -1;
        this.persist();
        if (!g.storedMaterials || !g.board.includes(null)) this.open('');
    }

    private dialog() {
        const g = this.g, p = this.p;
        switch (this.modal) {
            case 'album':
                drawAlbum(p, g, this.albumProduct, this.albumLevel, this.hit,
                    (product, level) => this.browseAlbum(product, level),
                    product => {
                        if (!g.buy(product, 'chance')) return this.notify(g.blocked(product, 'chance'));
                        this.areas = [];
                        this.afterPurchase(product, 'chance');
                        this.notify(names[product] + '掉落概率提升至 ' + g.factory.info(product).chance + '%');
                    }, () => this.open(''), this.albumDetails, () => {
                        this.albumDetails = !this.albumDetails;
                        this.areas = [];
                        this.dirty = true;
                    });
                break;
            case 'receipt':
                return this.receipt();
            case 'reward':
                return drawReward(this.dialogControls(g.done.length === g.orderList.length ? 'ending' : ''),
                    g, this.deliveryView(), this.productionGift, this.arrivalMessage, this.extraHeight() / 2);
            case 'ending':
                return drawCelebration(this.dialogControls(), g, () => this.workshop());
            case 'book':
                return drawCustomerBook(this.dialogControls(), g, {
                    customer: index => { this.customer = index; this.open('chain'); },
                    workshop: () => this.workshop(),
                    orders: () => this.showOrders(),
                    celebration: () => this.open(g.done.length === g.orderList.length ? 'ending' : 'supplies'),
                });
            case 'supplies':
                return drawSupplies(this.dialogControls('book'), g);
            case 'chain': {
                const { area, max, offset } = drawCustomerDetail(this.dialogControls('book'), g, this.customer,
                    this.plans, this.chainOffset, order => this.showOrder(order), (s, seconds) => this.notify(s, seconds));
                this.setOrderView(area, max, offset);
                return;
            }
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
