import { Game, orders } from './Game';
import type { DragAction, Item, Order, RestockUpgrade } from './Game';
import { BoardMotion, cx, cy, flightTime, held, pose } from './BoardMotion';
import type { Pose } from './BoardMotion';
import { BoardFeedback, breakLock, checkMark, customerMarks, customerPin, holdMeter, mergeSparkles } from './BoardFeedback';
import { maxRank, PRODUCTS, regularRank } from './Factory';
import { FactoryRoom } from './FactoryRoom';
import type { Panel, PanelAction } from './FactoryPanel';
import { PackingFeedback } from './PackingFeedback';
import { goodsArt, goodsBadge, machineArt, numberText, portrait, productInk, productTint } from './Paint';
import type { PackedItem, Product, Upgrade } from './Factory';
import type { Paint, Host, Effect, OrderFood } from './Paint';
import { materials, customerCodes, customerNames, maxGoodsLevel, orderWave, productNames as names, regularCount, starReward, thresholdsFor } from './Config';
import { alternative, celebrationPlan, nextBoardMove, planOrder, prepItem, quickPartner } from './OrderPlan';
import type { OrderPlan } from './OrderPlan';
import { choiceReward, competingOrders, deliveryLosses, machineGoal } from './OrderChoice';
import { OrderStrip } from './OrderStrip';
import { drawOverview, machineProgress } from './OrderOverview';
import { drawAlbum } from './Album';
import { souvenirArt } from './SouvenirArt';
import { bonusName, souvenirName } from './Souvenirs';
import { action as drawAction, closeButton, divider, finish, heading, meter, orderPaper, paper } from './Ui';
import { coinX, headerY } from './Viewport';
import type { Viewport } from './Viewport';

const ink = '#64361e',
    honey = '#ffcb56',
    cream = '#fff6d7',
    green = '#187765';
const people = customerNames, codes = customerCodes;
const orderStyles = {
    已齐货: { label: '可交付', fill: '#e5f3ce', edge: '#69b783', badge: '#187765' },
    可合成: { label: '可合成', fill: '#fff0bc', edge: '#efb343', badge: '#a15b0d' },
    缺少原料: { label: '缺少原料', fill: '#ffe5c7', edge: '#f0a66b', badge: '#ad5124' },
};
const thankYou = [
    '带着这份香味，去送下一封信啦！',
    '这回散步，有零食和你作伴了。',
    '忙了一早上，正好歇口气！',
    '这一路，数你家的焦糖最香。',
    '等我收好针线，咱们一起吃！',
    '小朋友们的分享会有点心啦！',
    '送你一束小雏菊，谢谢你的心意。',
    '下一班船开前，正好能歇一会儿。',
    '我把这份甜带回果园去。',
    '这下，读书会的茶点有着落了。',
    '新烧好的盘子，正好装下这些！',
    '灯光暗下来，电影就要开场啦！',
    '街坊们的心意，都在这里了。',
];
const titles = {
    chance: '材料掉落概率',
    repair: '修复设备',
    speed: '加工提速',
    rank: '合成升阶',
    merge: '合成提速',
    capacity: '仓库扩容',
    feed: '原料转运',
    pack: '公共包装',
};
const replies: Record<string, string> = {
    R2: '今晚两个人都有份了，辛苦啦！',
    F1: '这股焦糖香，一路都忘不了。',
    B2: '看老照片！长桌上还有咱厂的草莓爆米花球呢。',
    Q1: '六种点心凑齐啦，咱们再摆一次长桌吧！',
};
const dropStyle: Record<DragAction, [string, string]> = {
    move: ['#16867d', '移动'],
    swap: ['#3873be', '交换'],
    merge: ['#218442', '合成'],
    unseal: ['#b8640c', '解封'],
    '': ['#be4937', '退回'],
};
type OrderList = 'overview' | 'conflict' | 'chain';
type Modal = OrderList | 'album' |
    'book' | 'receipt' | 'depot' | 'config' | 'restart' | 'reward' | 'trash' | 'ending' | 'supplies' | 'protect' | '';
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
    get dockRoom() { return Math.round(this.extraHeight() * (this.menuRow ? .20 : .12)); }
    private get ticketLift() { return Math.min(138, Math.round(this.boardInset * (this.menuRow ? .92 : .64))); }
    private boardY(y: number) { return y * (1334 + this.extraHeight()) / 1334 - this.boardInset; }
    readonly packing = new PackingFeedback();
    private packed: PackedItem[] = [];
    private g: Game;
    private host: Host;
    private p!: Paint;
    private areas: Area[] = [];
    private page: 'board' | 'factory' = 'board';
    private modal: Modal = '';
    readonly floor = new FactoryRoom();
    private hitOffset = 0;
    private pickupFocus?: { product: Product; start: number };
    private albumProduct?: Product;
    private albumLevel = 5;
    private albumDetails = false;
    private dockCue?: { label: string; product: Product; upgrade: Upgrade };
    private debut?: { product: Product; level: number; start: number };
    private customer = 0;
    private strip = new OrderStrip();
    private orderView?: { area: Rect; max: number; scale: number };
    private expandedReceipt = false;
    private supplyDetails = false;
    private receiptBack?: { list: OrderList; offset: number };
    private orderOffset?: number;
    private order = orders[0];
    private target?: Order;
    // Temporary work while the pinned order restocks. It never replaces the pin.
    private sideOrder?: Order;
    private assisting = false;
    private plans: OrderPlan[] = [];
    private gift = 0;
    private productionGift: Game['lastProductionReward'] = null;
    private delivery?: { start: number; items: { item: Item; cell: number }[] };
    private arrivalMessage = '';
    private selected = -1;
    private lastTap?: { item: Item; time: number };
    private touch?: Touch;
    private pendingMerge?: { from: number; to: number };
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

    private resume() {
        // Reconnect open order cards to the restored order table, including legacy rewards.
        this.order = this.g.orderList.find(o => o.id === this.order.id) ?? this.g.orderList[0];
        this.target = this.g.orderList.find(o => o.id === this.g.tracked);
        this.sideOrder = this.g.current().find(o => o.id === this.sideOrder?.id);
        this.revealTarget();
        this.lastTap = undefined;
        this.host.music(this.g.music);
        if (this.g.offline) this.notify('欢迎回来，工厂已补货 ' + this.g.offline + ' 件', 3);
        if(this.g.factory.lineRefund)this.notify('扩线返还 '+numberText(this.g.factory.lineRefund)+' 金币',5);
        if(this.g.importedFarm)this.notify('已接续农庄币和原有农舍进度');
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
        this.page = 'board';
        this.floor.leave();
        this.floor.camera.reset(1);
        this.pickupFocus = undefined;
        this.customer = 0;
        this.strip = new OrderStrip();
        this.order = orders[0];
        this.target = undefined;
        this.sideOrder = undefined;
        this.lastTap = undefined;
        this.assisting = false;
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
        if (this.modal === 'supplies' && this.supplyDetails && m === 'book') {
            this.supplyDetails = false;
            m = 'supplies';
        }
        if (m !== 'supplies') this.supplyDetails = false;
        if (m !== 'reward') this.delivery = undefined;
        if (m !== 'protect') this.pendingMerge = undefined;
        this.debut = undefined;
        this.areas = [];
        this.orderView = undefined;
        if (m === 'receipt' && this.modal !== 'receipt') {
            this.receiptBack = this.modal === 'overview' || this.modal === 'conflict' || this.modal === 'chain'
                ? { list: this.modal, offset: this.orderOffset ?? 0 } : undefined;
        }
        this.orderOffset = this.modal === 'receipt' && this.receiptBack?.list === m ? this.receiptBack.offset : undefined;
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
    get inWorkshop() { return !this.background && !this.modal && this.workshopVisible; }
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
        if (!this.modal) this.delivery = undefined;
        this.pickupFocus = undefined;
        this.feedback.interrupt();
        this.reveal = undefined;
        const hit = this.areas
            .slice()
            .reverse()
            .find((a) => inside(a, x, y));
        const from = !hit && !this.modal && this.page === 'board' ? this.cell(x, y) : -1;
        const item = this.g.board[from];
        if (!item || item !== this.lastTap?.item) this.lastTap = undefined;
        if (item) this.motion.stop(item);
        this.touch = { x, y, startX: x, startY: y,
            onFloor: this.inWorkshop && this.sceneY(y) > 173 && this.sceneY(y) < this.floorBottom,
            next: this.time + 0.36, from, drag: false,
            dragStart: 0, hover: -1, hoverStart: 0, repeat: false, shots: 0, hit };
        if (this.orderView && inside(this.orderView.area, x, y)) {
            this.touch.listStart = this.orderOffset;
        } else if (this.browsingOrders && x < 630) this.touch.stripStart = this.strip.start(this.boardY(y));
        this.dirty = true;
    }
    private setOrderOffset(offset: number) {
        if (!this.orderView) return;
        const clamped = Math.max(0, Math.min(this.orderView.max, offset));
        if (clamped === this.orderOffset) return;
        this.orderOffset = clamped;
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
            this.requestDrop(i, j, held(x, this.boardY(y), this.time - t.dragStart));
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
                        this.requestDrop(from, lock ? partner : i, pose(cx(from), cy(from)));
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
    private requestDrop(from: number, to: number, start: Pose) {
        if (!this.g.orderLoss(from, to, this.target)) return this.drop(from, to, start);
        this.motion.land(this.g.board[from]!, start, from, this.time, 'return');
        this.selected = -1;
        this.pendingMerge = { from, to };
        this.open('protect');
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
            this.motion.stop(target!);
            if(item.kind==='building') {
                this.motion.merge(this.g.board[j]!,j,this.time,2);
                this.sound('merge',2);
                this.hint('合成'+materials[product][item.level]+' · 可直接用于农庄');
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
                this.hint(() => this.arrivalHint(product));
            }
            else if (this.g.factory.totalStock) {
                const product = this.g.board[i]!.product as Product;
                const active = this.sideOrder ?? this.target ?? (this.plans.length === 1 ? this.plans[0].order : undefined);
                if (active?.needs.some(n => n.product === product)) this.messageEnd = 0;
                else this.hint(() => this.g.factory.info(product).stock ? names[product] + '已入库，可以取货了' : this.arrivalHint(product));
            }
            this.dirty = true;
            return false;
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

    private hit(x: number, y: number, w: number, h: number, run: () => void) {
        const scale = 1334 / (1334 + this.extraHeight());
        this.areas.push({ x, y: (y + this.hitOffset) * scale, w, h: h * scale, run });
    }
    private translated(dy: number, draw: () => void) {
        if (!dy || !this.p.translated) return draw();
        this.hitOffset = dy;
        try { this.p.translated(dy, draw); } finally { this.hitOffset = 0; }
    }
    private panel(x: number, y: number, w: number, h: number, r = 24, fill = cream, edge = ink) {
        this.p.box(x - 3, y - 3, w + 6, h + 11, r + 3, edge);
        this.p.box(x, y, w, h + 5, r, '#d89552');
        this.p.box(x, y, w, h, r, fill);
    }
    private button(
        label: string,
        x: number,
        y: number,
        w: number,
        h: number,
        run: () => void,
        enabled = true,
        size = 26,
        style?: 'danger',
    ) {
        const p = this.p;
        drawAction(p, label, x, y, w, h, !enabled ? 'disabled' : style === 'danger' ? 'berry' : 'mint', size);
        this.hit(x, y, w, h + 5, run);
    }
    private icon(i: number, x: number, y: number, w: number, opacity = 1) {
        this.p.art('icons', i, x, y, w, w, opacity);
    }
    private food(product: number, level: number, x: number, y: number, w: number, opacity = 1, h = w, p = this.p) {
        goodsArt(p, product, level, x, y, w, opacity, h);
    }
    private orderFood: OrderFood = (product, level, x, y, size, opacity, p) =>
        this.food(product, level, x, y, size, opacity, size, p);
    private tag(label: string, x: number, y: number, w: number, fill = ink, size = 21) {
        if (this.p.shop) {
            this.p.box(x - w / 2 - 2, y - 16, w + 4, 34, 16, '#5926078c');
            this.p.box(x - w / 2 - 1, y - 16, w + 2, 32, 15, '#fff3be');
        }
        this.p.box(x - w / 2, y - 15, w, 30, 14, fill);
        this.p.text(label, x, y + 1, size, '#fff9e3');
    }
    render(p: Paint) {
        this.p = this.page === 'factory' && p.factorySurface ? { ...p, surface: p.factorySurface } : p;
        this.areas = [];
        if (this.page === 'board' || this.modal === 'chain' || this.modal === 'receipt' ||
            this.modal === 'overview' || this.modal === 'conflict') {
            this.plans = this.ticketOrders().map(o => planOrder(this.g, o));
        }
        const bleed = this.menuRow?.bleed ?? 0;
        p.box(0, -bleed, 750, 1334 + this.extraHeight() + bleed, 0, '#794326');
        this.dockCue = this.factoryCue();
        const sky = Math.max(500, bleed + 276 + this.boardInset);
        p.art('shop', 0, 375, sky / 2 - bleed, sky * 1.5, sky);
        if (this.page === 'board') this.translated(this.boardInset, () => this.board());
        else this.factory();
        this.header();
        this.translated(this.extraHeight(), () => this.tabs());
        if(this.menuRow && this.page==='board' && !this.modal)this.translated(this.boardInset,()=>{
            finish(p,'mint',2,422,49,161,16);
            p.art('harvest',79,26,450,46);
            p.text('建',26,491,24,cream);p.text('材',26,524,24,cream);
            p.text(String(this.g.storedMaterials),26,557,21,cream,true,'center',46);
            this.hit(0,417,52,174,()=>this.open('depot'));
        });
        this.p = p;
        if (this.modal) {
            this.areas = [];
            p.box(0, -bleed, 750, 1334 + this.extraHeight() + bleed, 0, '#2816099e');
            this.translated(this.extraHeight() / 2, () => this.dialog());
        }
        if (this.toastUntil > this.time) {
            const w = Math.min(700, 56 + this.toast.length * 26);
            const y = 1123 + this.extraHeight();
            p.box((750 - w) / 2, y - 35, w, 70, 32, '#422313ed');
            p.text(this.toast, 375, y, 25, cream, true, 'center', w - 38);
        }
    }
    private header() {
        const p = this.p, g = this.g, row = this.menuRow;
        const bleed = row?.bleed ?? 0, y = headerY;
        if (this.page === 'factory') finish(p, 'rail', 0, -10 - bleed, 750, 104 + bleed, 0);
        const balance = numberText(g.coins);
        const explainGold = () => this.notify('取货、合成和交付都能赚金币');
        if (row) {
            const {settingsX, radius, hitTop} = row;
            const w = Math.min(settingsX - 99, Math.max(194, 66 + balance.length * 17));
            const h = Math.min(52, 2 * radius - 6);
            finish(p, 'ledger', 37, y - h / 2, w, h, h / 2);
            this.icon(0, coinX, y, radius * 2);
            p.text(balance, 37 + w / 2 + 19, y, 29, ink, true, 'center', w - 59);
            this.hit(20, hitTop, w + 23, 86 - hitTop, explainGold);
            finish(p, 'ledger', settingsX - radius, y - radius, 2 * radius, 2 * radius, radius);
            this.icon(3, settingsX, y, radius * 1.72);
            this.hit(settingsX - 42, hitTop, 84, 86 - hitTop, () => this.open('config'));
            return;
        }
        const album = g.canCollect;
        const pill = (x: number, w: number, i: number, s: string, run: () => void) => {
            finish(p, 'ledger', x, y - 26, w, 52, 26);
            this.icon(i, x + 18, y - 2, album ? 63 : 71);
            p.text(s, x + w / 2 + 19, y, 29, ink, true, 'center', w - 59);
            this.hit(x - 15, 2, w + 21, 84, run);
        };
        pill(37, album ? 171 : 209, 0, balance, explainGold);
        const bx=album?232:285;
        finish(p,'ledger',bx,y-26,album?96:121,52,26);
        p.art('harvest',79,bx+17,y,53);
        p.text(String(g.storedMaterials),bx+(album?65:78),y,26,ink,true,'center',55);
        this.hit(bx-10,2,album?111:139,84,()=>this.open('depot'));
        pill(album ? 351 : 448, album ? 138 : 170, 2, g.done.length + (album ? '/' : ' / ') + g.orderList.length,
            () => this.open('book'));
        if (album) {
            finish(p, 'ledger', 510, y - 26, 113, 52, 26);
            if (p.shop) p.shop('chest', 501, y - 25, 60, 49);
            else souvenirArt(p, 0, 7, 532, y, 55);
            p.text('珍藏', 584, y, 24, '#77415b');
            this.hit(497, 3, 136, 82, () => this.browseAlbum());
        }
        finish(p, 'ledger', 654, y - 32, 64, 64, 32);
        this.icon(3, 686, y - 1, 55);
        this.hit(637, 1, 102, 85, () => this.open('config'));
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
    showOrderRewards() {
        this.page = 'board';
        this.selected = -1;
        this.open(this.g.current().length ? 'overview' : 'book');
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
    private factoryCue() {
        const g = this.g, f = g.factory;
        if (this.page === 'factory') return;
        const cue = (label: string, product: Product, upgrade: Upgrade) => ({ label, product, upgrade });
        const next = g.nextProduct;
        if (next !== undefined && !g.blocked(next, 'repair')) return cue(names[next] + '可修复', next, 'repair');
        const flow = this.floor.notice(f, this.time);
        if (flow?.device === 'feed' && f.shortage(flow.product)) return cue(flow.title,flow.product,'feed');
        if (flow?.device === 'pack' || flow?.device === 'feed') return cue(flow.title, 0, flow.device);
        if (flow?.device === 'merger') return cue(flow.title, flow.product, 'merge');
        const promote = g.suggestedRank;
        if (promote !== undefined) return cue(names[promote] + '可升阶', promote, 'rank');
        if (flow?.device === 'machine' && (!f.info(flow.product).stock || this.plans.some(plan =>
            plan.order === this.target && plan.space && plan.rows.some(r => r.product === flow.product && r.missing))))
            return cue(names[flow.product] + '补货中', flow.product, 'speed');
    }
    private tabs() {
        const p = this.p, room = this.dockRoom, cue = this.dockCue;
        const top = 1211 - room, mid = 1273 - room / 2;
        finish(p, 'rail', 0, top, 750, 123 + room, 0);
        const tabs=this.openFarm?['合成','工厂','农庄']:['合成','工厂'];
        const width=tabs.length===3?226:342;
        tabs.forEach((label,i)=>{
            const x=21+i*(tabs.length===3?241:366), cx=x+width/2;
            const active=i===0?this.page==='board':i===1 && this.page==='factory';
            finish(p,active?'gold':'slot',x,top+17,width,88+room,28);
            if(i===2)p.art('harvest',79,cx-50,mid,68);
            else this.icon(12+i,cx-49,mid,70+room*.35);
            p.text(label[0]+' '+label[1],cx+37,mid,30,active?ink:cream);
            this.hit(x,top,width,123+room,()=>{
                this.selected=-1;this.messageEnd=0;
                if(i===2){this.persist();this.openFarm?.()}
                else if(i===1){if(!active)this.workshop()}
                else if(!active)this.toBoard();
            });
        });
        if (cue) {
            const w = Math.max(148, Math.min(206, 32 + cue.label.length * 22));
            finish(p, 'gold', 742 - w, 1170 - room, w, 48, 21);
            p.text(cue.label, 742 - w / 2, 1194 - room, 22, ink, true, 'center', w - 14);
            this.hit(742 - w, 1162 - room, w + 6, 57, () => {
                if(cue.upgrade==='feed' && this.g.factory.shortage(cue.product)&&this.openFarm)return this.openFarm();
                this.workshop();
                this.floor.request(this.g, cue.product, cue.upgrade);
            });
        }
    }
    afterPurchase(product: Product, k: Upgrade) {
        this.selected = -1;
        this.messageEnd = 0;
        this.save();
        this.sound('buy');
        if (k === 'pack') this.packing.begin(this.g.factory);
        if (k === 'merge') this.packing.beginMerge(this.g.factory, product);
        if (k === 'repair' && product >= 2) this.revealTarget(product);
        if (k === 'rank') this.hint(names[product] + '已升阶，取货直出 ' + this.g.factory.info(product).rank + ' 级');
    }
    private piece(item: Item, { x, y, sx, sy, lift }: Pose, opacity = 1) {
        if (lift > 0) {
            const width = 60 - 0.42 * lift;
            this.p.box(x - width / 2, y + lift + 17, width, 13, 7, '#54280c44');
        }
        if (item.kind === 'source') {
            const p = this.p, id = item.product;
            if (p.shop) {
                if (lift > 0) p.art('tiles', 6, x, y, 88 * sx, 88 * sy);
                finish(p, 'shadow', x - 44 * sx, y + 9 * sy, 88 * sx, 26 * sy, 12);
            } else {
                p.box(x - 43 * sx, y - 43 * sy, 86 * sx, 86 * sy, 13, productInk[id]);
                p.box(x - 40 * sx, y - 40 * sy, 80 * sx, 77 * sy, 11, productTint[id]);
            }
            // These fittings move with the dispenser, even while it is lifted off its cell.
            const { rank, stock } = this.g.factory.state.products[id];
            const scale = (sx + sy) / 2;
            machineArt(p, id, x, y - 12 * sy, 65 * sx, 65 * sy);
            this.icon(9, x - 31 * scale, y - 30 * scale, 25 * scale, stock ? 1 : .48);
            goodsBadge(p, id, rank, x + 29 * scale, y - 30 * scale, 33 * scale);
            this.feedback.stockPlate(p, id, stock, this.time, x, y + 29 * sy, scale, sy);
        } else if(item.kind==='building') {
            this.p.art('harvest',60+item.product*4+item.level-1,x,y-4,79*sx,79*sy,opacity);
        } else if (item.kind === 'souvenir') {
            const size = Math.min(sx, sy) * 79;
            this.p.box(x - size / 2, y - size / 2, size, size, 16, item.level >= 5 ? '#ffe38ea8' : '#e9cdffad');
            souvenirArt(this.p, item.product, item.level, x, y - 4, size);
        } else {
            const sealed = item.kind === 'seal', size = sealed ? 66 : 78;
            if (!sealed && !lift) finish(this.p, 'shadow', x - 44 * sx, y + 13 * sy, 88 * sx, 32 * sy, 12);
            this.food(item.product, item.level, x, y - 6, size * sx, (sealed ? .69 : 1) * opacity, size * sy);
        }
    }
    private badge(item: Item, x: number, y: number, order?: string, unlock = false) {
        if (item.kind === 'source') return;
        if(item.kind==='building') {
            this.tag(String(item.level),x+25,y+25,34,green,22);
        } else if (item.kind === 'souvenir') {
            this.tag(String(item.level), x + 25, y + 25, 34, '#713e80', 22);
            this.icon(10, x - 27, y - 27, item.level >= 5 ? 33 : 23);
        } else {
            if (item.kind === 'seal') this.icon(8, x - 27, y + 24 - (unlock ? 7 * Math.abs(Math.sin(this.time * 6)) : 0), unlock ? 42 : 31);
            if (order) customerPin(this.p, x - 26, y - 25, codes.indexOf(order[0]));
            goodsBadge(this.p, item.product, item.level, x + 24, y + 23, item.level >= 10 ? 44 : 40);
        }
    }
    private board() {
        const g = this.g,
            p = this.p;
        // Timber frame around the full 7 × 9 board.
        const lower = this.extraHeight() - this.boardInset - this.dockRoom;
        finish(p, 'counter', 0, 260, 750, 970 + lower, 0);
        finish(p, 'frame', 27, 275, 696, 875, 34);
        if (!p.shop) {
            p.box(41, 288, 668, 850, 25, '#925023');
            p.box(46, 293, 658, 840, 22, '#265f59');
        }
        const rail = 1182 + lower * .48;
        const t = this.touch,
            drag = t?.drag ? g.board[t.from] : null;
        const index = t?.drag && t.hover !== t.from ? t.hover : -1;
        const action = t && index >= 0 ? g.previewDrag(t.from, index) : '';
        const [edge, label] = dropStyle[action];
        const marks = customerMarks(g.board, this.plans, this.target);
        const previews = drag && t ? g.board.map((_, i) => g.previewDrag(t.from, i)) : [];
        const risk = t && (action === 'merge' || action === 'unseal') &&
            !!g.orderLoss(t.from, index, this.target);
        const pulse = 0.5 + 0.5 * Math.cos(this.time * 5);
        const reveal = this.reveal;
        const revealAge = reveal ? this.time - reveal.start : 0;
        const hover = t && index >= 0 ? Math.min(1, (this.time - t.hoverStart) / 0.09) : 0;
        const visible = g.board.map((_, i) => g.visible(i));
        const ready = this.plans.find(q => q.state === '已齐货')?.order;
        const conflict = ready && competingOrders(g, this.plans).length > 1;
        const goal = this.plans.find(q => q.order === this.target);
        const side = this.plans.find(q => q.order === this.sideOrder);
        const active = side ?? goal ?? (this.plans.length === 1 ? this.plans[0] : undefined);
        const short = !ready && active?.space ? active.rows.find(r => r.missing && !r.stock) : undefined;
        const move = short && active ? nextBoardMove(g, active) : undefined;
        const highlight = move && !this.motion.playing && !this.modal && !t &&
            this.selected < 0 && this.time >= this.messageEnd;
        for (let i = 0; i < 63; i++) {
            const item = g.board[i];
            const preview = previews[i];
            const tile = preview === 'merge' || preview === 'unseal'
                ? 7
                : i === this.selected || item?.kind === 'source'
                  ? 6
                  : !visible[i]
                    ? 2 + (i % 2)
                    : item?.kind === 'seal'
                      ? 4 + (i % 2)
                      : i % 2;
            if (preview === 'merge' || preview === 'unseal') {
                const locked = preview === 'unseal', focused = i === index;
                const rim = locked ? '#b3650d' : '#10764b';
                const fill = locked ? '#ffcf3e' : '#79eca2';
                const size = (focused ? 68 : locked ? 71 : 76) + 3 * pulse;
                p.box(cx(i) - 45, cy(i) - 45, 90, 90, 15, risk && focused ? '#b63e1b' : rim);
                p.box(cx(i) - 42, cy(i) - 42, 84, 84, 12, focused ? cream : fill);
                p.art('tiles', locked && p.shop ? 6 : tile, cx(i), cy(i), size);
                if (locked) this.icon(10, cx(i) + 28, cy(i) - 29, 20 + pulse * 9);
            } else if ((i === this.sealTarget && this.time < this.messageEnd && item?.kind === 'seal') ||
                (highlight && (move.from === i || move.to === i)) ||
                (reveal && (reveal.cell === i || reveal.opened.includes(i)))) {
                const size = 77 + 3 * Math.cos(this.time * 6);
                p.box(cx(i) - 45, cy(i) - 45, 90, 90, 14, '#ffb326');
                p.box(cx(i) - 42, cy(i) - 42, 84, 84, 12, '#fffbc1');
                p.art('tiles', tile, cx(i), cy(i), size);
            } else if (p.shop && i === this.selected && index !== i) {
                p.box(cx(i) - 46, cy(i) - 46, 92, 92, 18, '#ffb122');
                p.box(cx(i) - 43, cy(i) - 43, 86, 86, 15, '#fffac7');
                p.art('tiles', tile, cx(i), cy(i), 81);
            } else if (index === i) {
                p.box(cx(i) - 45, cy(i) - 45, 90, 90, 14, edge);
                p.box(cx(i) - 40, cy(i) - 40, 80, 80, 10, cream);
                p.art('tiles', tile, cx(i), cy(i), 78);
            } else p.art('tiles', tile, cx(i), cy(i), p.shop ? 91 : 93);
        }
        if (!p.shop) for (const i of [0, 6, 56, 62]) this.icon(14, i % 7 === 0 ? 38 : 711, i < 7 ? 310 : 1125, 78);
        this.feedback.highlight(p, this.time, g.board);
        const stationary: number[] = [];
        const moving: { item: Item; at: Pose }[] = [];
        for (let i = 0; i < 63; i++) {
            const item = g.board[i];
            if (!item || !visible[i] || (drag && t?.from === i)) continue;
            if (this.feedback.focus === item) continue;
            const animated = this.motion.sample(item, this.time);
            if (animated) {
                if (item.kind === 'source') moving.unshift({ item, at: animated });
                else moving.push({ item, at: animated });
                continue;
            }
            const pressed = t?.from === i && !t.repeat && item.kind !== 'seal';
            const matches = previews[i] === 'merge' || previews[i] === 'unseal';
            const slot = reveal?.opened.indexOf(i) ?? -1;
            const show = slot < 0 || drag ? 1 : Math.max(0, Math.min(1, (revealAge - .22 - slot * .045) / .22));
            if (show > 0.35) stationary.push(i);
            const scale = pressed ? 0.94 : matches ? 1 + pulse * 0.06 : 0.55 + show * 0.45;
            const at = pose(cx(i), cy(i) + (pressed ? 3 : 0), scale);
            if (matches && i === index && t) {
                // Visual attraction only. Drop tests always use the original tile.
                at.x += (t.x - at.x) * 0.16 * hover;
                at.y += (this.boardY(t.y) - at.y - 18) * 0.16 * hover;
                at.sx = at.sy = 1 + 0.14 * hover;
            }
            this.piece(item, at, drag?.kind === 'goods' && !matches ? 0.65 : show);
        }
        // Stationary badges stay legible. Travelling pieces and their own badges draw above them.
        for (const i of stationary) {
            const item = g.board[i]!;
            this.badge(item, cx(i), cy(i), marks.get(item), previews[i] === 'unseal');
        }
        for (const { item, at } of moving) {
            this.piece(item, at);
            if (at.lift < 6) this.badge(item, at.x, at.y, marks.get(item));
        }
        if (t && !t.drag && g.board[t.from]?.kind === 'source' && (t.shots || Number.isFinite(t.next)))
            holdMeter(p, t.from, t.shots, t.next - this.time);
        if (this.pickupFocus && !t) {
            const cell = g.board.findIndex(item => item?.kind === 'source' && item.product === this.pickupFocus?.product);
            if (cell >= 0) {
                const pulse = 6 * Math.cos((this.time - this.pickupFocus.start) * 8);
                for (const dx of [-1, 1]) this.icon(10, cx(cell) + dx * (39 + pulse), cy(cell), 35);
            }
        }
        const debut = this.feedback.feature(p, this.time);
        if (debut) {
            const { at, item } = debut;
            this.piece(item, at);
            this.badge(item, at.x, at.y, marks.get(item));
        }
        if (reveal) breakLock(p, reveal.cell, reveal.opened, revealAge);
        this.tickets();
        for (const b of this.bursts) {
            const age = (this.time - b.start) / 0.72;
            if (age < 0) continue;
            const x = cx(b.i),
                y = cy(b.i);
            if (b.tier >= 0 && age < 0.7) mergeSparkles(p, x, y, age / 0.7, b.tier);
            if (b.souvenir) continue;
            const k = age * age;
            this.icon(0, x + (coinX - x) * k, y + (headerY - this.boardInset - y) * k - (35 + 130 * age) * (1 - age), 34);
        }
        if (debut?.title) {
            const { x, y } = debut.title, name = names[debut.item.product];
            p.box(x - 96, y - 21, 192, 43, 20, '#783618');
            p.box(x - 94, y - 19, 188, 38, 19, '#ffdb65');
            p.text('首次合成 · ' + name + debut.item.level + '级', x, y, name.length > 2 ? 16 : 20, '#68320e');
        }
        if (drag && t) {
            const at = held(t.x, this.boardY(t.y), this.time - t.dragStart);
            this.piece(drag, at);
            // Lift the number clear of the destination's lower-right badge.
            if (drag.kind === 'goods') goodsBadge(p, drag.product, drag.level, at.x + 33, at.y + 2, 42);
            if (index >= 0) {
                let labelY = cy(index) - 66;
                if (drag.kind === 'source') {
                    // Clear the lifted grade badge and avoid the order tickets on the top row.
                    const gap = 46 * at.sy + 22;
                    labelY = at.y - gap < 300 ? at.y + gap : at.y - gap;
                }
                this.tag(risk ? '会减少备货' : label, cx(index), labelY,
                    risk ? 124 : 62, risk ? '#af3814' : edge, 20);
            }
        }
        let hint = '';
        const picked = g.board[this.selected];
        const other = short && !move && !side && goal ? alternative(g, goal, this.plans) : undefined;
        const missing = short && active
            ? active.rows.reduce((n, r) => n + (r.product === short.product ? r.missing : 0), 0) : 0;
        const offer = short && !move && !other ? g.restockOffer(short.product as Product, missing) : undefined;
        if (conflict) hint = '选择交付对象  ›';
        else if (ready) hint = !this.strip.visible(ready, this.plans)
            ? people[codes.indexOf(ready.id[0])] + '可交付  ›' : '';
        else if (g.done.length === g.orderList.length) hint = '街坊的订单都送到啦';
        else if (short && move) {
            const prep = move.action === 'take' ? '先取' + names[move.product]
                : move.action === 'unseal' ? '先解封亮起的锁格' : '先合成亮起的两份商品';
            hint = names[short.product] + '还缺 ' + missing + ' 件 · ' + prep;
        } else if (side && goal) {
            hint = '先做「' + side.order.title + '」 · 点目标可切回原单';
        } else if (goal) {
            const shots = goal.rows.reduce((n, r) => n + r.shots, 0);
            const steps = goal.rows.reduce((n, r) => n + r.steps, 0);
            hint = goal.rows.some(r => r.missing) || !goal.space ? this.planHint(goal)
                : (shots ? '还需取 ' + shots + ' 件  ·  ' : '') + '合成 ' + steps + ' 次';
        }
        if (!g.factory.totalStock && !ready && this.plans.length && !move) hint = this.restockHint();
        if (!g.board.includes(null) && !ready && !move) hint = '棋盘已满，可合成、解封或选中商品丢弃';
        const transientHint = this.time < this.messageEnd;
        if (transientHint) hint = typeof this.message === 'string' ? this.message : this.message();
        if (t?.shots && Number.isFinite(t.next) && g.board.includes(null)) {
            const product = g.board[t.from]!.product;
            const order = side && !side.rows.some(r => r.product === product) ? goal : active;
            const rows = order?.rows.filter(r => r.product === product);
            if (rows?.length) {
                const remaining = rows.reduce((n, r) => n + r.shots, 0);
                hint = '已取 ' + t.shots + ' 件 · ' +
                    (remaining ? '预计还需 ' + remaining + ' 件' : '这单的' + names[product] + '已够');
            }
        }
        const hasCue = !!this.dockCue;
        const available = hasCue ? 510 : 705;
        const center = hasCue ? 281 : 375;
        if (this.delivery && !this.modal) {
            this.deliveryBanner(rail, center);
        } else if (this.debut && !this.modal && !t && !picked) {
            this.collectibleBanner(rail, center);
        } else if (picked?.kind === 'goods') {
            this.food(picked.product, picked.level, 71, rail, 52);
            p.text(names[picked.product] + '  ·  ' + picked.level + ' 级', 223, rail, 26, cream);
            this.button('丢弃', 367, rail - 22, 145, 42, () => this.open('trash'), true, 23, 'danger');
        } else if (short && (other || offer) && !t && !transientHint && g.board.includes(null)) {
            const product = short.product as Product;
            const seconds = g.factory.nextArrival(product);
            const restock = seconds === null ? '缺' + (g.factory.shortage(product) || '原料') :
                names[short.product] + '约 ' + Math.ceil(seconds) + ' 秒到货';
            p.text(restock, 146, rail, 23, cream, true, 'center', 239);
            if (other) this.button('先做「' + other.order.title + '」  ›', 273, rail - 22, available - 266, 44,
                () => this.showOrder(other.order, true), true, 23);
            else if (offer) this.button('查看' + titles[offer] + '效果  ›', 273, rail - 22, available - 266, 44,
                () => this.reviewRestock(product, offer), true, 23);
        } else {
            const chain = this.feedback.streak(this.time);
            if (chain && !ready && !t && !transientHint && g.board.includes(null) && g.factory.totalStock) {
                this.icon(0, 55, rail, 44);
                p.text(chain.count + ' 连合  +' + numberText(chain.gold), 88, rail, 25, '#ffdf6b', true, 'left', 189);
                if (active) p.text(hint, available - 5, rail, 23, cream, true, 'right', available - 286);
            } else if (hint) {
                const targeted = !!(goal && !transientHint && !ready && !t);
                const x = center + (targeted ? 27 : 0);
                if (targeted) portrait(p, codes.indexOf(goal!.order.id[0]), x - Math.min(available - 74, hint.length * 25) / 2 - 30, rail, 52);
                p.text(hint, x, rail, 26, ready ? '#ffeb93' : '#fff7dc', true, 'center', available - 70);
                if (ready && !transientHint)
                    this.hit(23, rail - 26, available, 55, () => conflict ? this.open('conflict') : this.showOrder(ready));
                else if (targeted) this.hit(23, rail - 26, available, 55, () => this.showOrder(goal!.order));
            } else {
                for (const dx of [-1, 1]) p.box(center + dx * 74 - 46, rail, 92, 3, 1.5, '#efb56194');
                this.icon(14, center, rail, 44, .9);
            }
        }
    }

    // A discovery temporarily uses the hint rail, leaving every order tappable.
    private collectibleBanner(y: number, x: number) {
        const p = this.p, { level, product, start } = this.debut!;
        const age = this.time - start, final = level === 7;
        const pulse = Math.sin(Math.min(1, age / .54) * Math.PI);
        p.box(x - 257, y - 26, 514, 53, 22, final ? '#673665' : '#fff3d7');
        souvenirArt(p, product, level, x - 228, y, 56 + pulse * 10);
        p.text(final ? '全套集齐' : '首次入册', x - 153, y, 21, final ? honey : green);
        p.text(souvenirName(product, level), x - 97, y, 22, final ? '#fff4ba' : ink, true, 'left', 160);
        p.text(bonusName(product) + ' +' + this.g.factory.bonus(product) + '%',
            x + 222, y, 21, final ? honey : green, true, 'right', 155);
        p.text('›', x + 237, y - 2, 32, final ? cream : green);
        this.hit(x - 257, y - 26, 514, 53, () => this.browseAlbum(product, level));
    }

    private arrivalHint(product: Product) {
        const seconds = this.g.factory.nextArrival(product);
        if (seconds===null) return '工厂缺'+(this.g.factory.shortage(product)||'原料')+' · 去农庄采收并卸货';
        return names[product] + '正在补货' + (seconds === null ? '' : '，约 ' + Math.ceil(seconds) + ' 秒入库');
    }
    private restockHint() {
        const f = this.g.factory, seconds = f.nextArrival();
        if(seconds===null){
            const p=PRODUCTS.find(id=>f.shortage(id));
            if(p!==undefined)return '工厂缺'+f.shortage(p)+' · 去农庄采收并卸货';
        }
        const waiting = f.sharedStatus('pack').waiting;
        const phase = waiting ? '正在补货 · ' + waiting + ' 件待包装'
            : f.info(1).open ? '正在补货' : '正在补货 · ' + f.info(0).phase;
        return seconds === null ? phase : phase + ' · 下一件约 ' + Math.ceil(seconds) + ' 秒入库';
    }
    private planHint(plan: OrderPlan, suggestPrep = false) {
        if (!plan.space) return '请先整理棋盘，腾出制作空间';
        const seal = plan.rows.find(r => r.seal && (r.stock || this.g.count(r.product, r.seal)));
        if (seal) return '用' + names[seal.product] + ' ' + seal.seal + ' 级商品解封同级锁格';
        const short = plan.rows.find(r => r.missing);
        if (short && suggestPrep) {
            const prep = prepItem(this.g, plan, this.plans);
            if (prep) return '可先为「' + prep.order.title + '」备一份' + names[prep.product] + prep.level + '级';
            if (!short.stock) return this.arrivalHint(short.product as Product);
        }
        if (short) {
            if (!short.stock && this.g.factory.shortage(short.product as Product)) return this.arrivalHint(short.product as Product);
            const missing = plan.rows.reduce((n, r) => n + (r.product === short.product ? r.missing : 0), 0);
            const seconds = !short.stock && plan.order === this.target
                ? this.g.factory.nextArrival(short.product as Product) : null;
            return names[short.product] + '还缺 ' + missing + ' 件' +
                (seconds === null ? '' : ' · 下一件约 ' + Math.ceil(seconds) + ' 秒入库');
        }
        return plan.state === '已齐货' ? '交付会扣除棋盘上的对应商品' : '原料充足，按需求合成即可';
    }
    private ticketOrders() {
        // Waves change availability, never the relative order of returning customers.
        return this.g.current().sort((a, b) => codes.indexOf(a.id[0]) - codes.indexOf(b.id[0]));
    }
    private revealTarget(debut?: Product) {
        const list = this.ticketOrders();
        // Bring the newcomers into view once. Never pin one or replace a player choice.
        const target = this.sideOrder ?? this.target ?? (debut !== undefined && list.slice().reverse().find(o =>
            o.stage === debut && o.id.endsWith('1') && o.needs.some(n => n.product === debut)));
        if (!target) return;
        this.strip.reveal(list.indexOf(target), list.length);
    }
    private track(order?: Order) {
        this.sideOrder = undefined;
        if (this.target === order) return;
        this.target = order;
        this.g.tracked = order?.id;
        this.save();
    }
    private showOrder(order: Order, assisting = false) {
        this.order = order;
        this.expandedReceipt = false;
        this.assisting = assisting;
        this.open('receipt');
    }
    private quickDelivery(order: Order) {
        const g = this.g;
        if (!g.ready(order)) return;
        if (deliveryLosses(g, order, this.target).length) {
            this.showOrder(order);
            return;
        }
        this.completeDelivery(order);
    }
    private completeDelivery(o: Order) {
        const g = this.g;
        this.order = o;
        const before = g.coins, board = g.board.slice();
        const previousWave = g.activeWave;
        const next = g.nextProduct;
        const gated = next !== undefined && g.repairRequirements(next).some(r => !r.met);
        if (!g.deliver(o)) return;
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
        if (this.sideOrder === o) {
            this.sideOrder = undefined;
            this.revealTarget();
        }
        if (this.target === o) this.target = this.sideOrder = undefined;
        if (this.arrivalMessage && this.target) this.revealTarget();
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
    }

    private overviewButton(count: number) {
        const p = this.p, mid = 187 - Math.round(this.menuRow ? this.ticketLift * .5 : Math.min(53, this.boardInset * .25));
        finish(p, 'slot', 635, mid - 69, 103, 138, 22);
        if (p.shop) {
            p.shop('ticket', 649, mid - 48, 66, 71);
            p.shop('clip', 659, mid - 60, 37, 21);
        } else p.box(657, mid - 45, 55, 62, 8, '#ffefbf');
        for (let i = 0; i < 3; ++i) p.box(666, mid - 26 + 12 * i, 35 - 5 * i, 5, 2, '#ba7140');
        p.box(684, mid - 59, 45, 45, 22, '#116549');
        p.text(String(count), 706, mid - 36, 25, cream);
        p.text('订单总览', 686, mid + 40, 20, cream, true, 'center', 78);
        this.hit(630, mid - 76, 120, 152, () => this.open('overview'));
    }

    private tickets() {
        const p = this.p,
            list = this.plans;
        if (!list.length || list[0].order.stage === PRODUCTS.length) {
            const goal = machineGoal(this.g), lift = this.menuRow ? this.ticketLift : Math.min(126, Math.round(this.boardInset * .57));
            const mid = 182 - lift / 2, top = 103 - lift;
            orderPaper(p, 18, top, 714, 152 + lift);
            if (!list.length) {
                if (goal) {
                    machineArt(p, goal.product, 110, mid, 124 + lift * .16);
                    p.text('下一台 · ' + names[goal.product] + '机', 204, mid - 31, 27, ink, true, 'left', 328);
                    p.text(machineProgress(goal), 204, mid + 28, 23, green, true, 'left', 328);
                    this.button('去工厂', 550, mid - 35, 154, 70, () => this.workshop());
                } else {
                    portrait(p, codes.indexOf('J'), 135, mid, 147 + lift * .26);
                    p.text('全街同庆', 252, mid - 30, 32, ink, true, 'left');
                    p.text('订单全部送达', 252, mid + 28, 25, green, true, 'left');
                    this.button('回顾庆典', 508, mid - 36, 184, 72, () => this.open('ending'));
                }
                return;
            }
            const { order, state, rows } = list[0];
            const d = Math.min(100, 522 / rows.length);
            const first = 454 - d * (rows.length - 1) / 2, dish = 207 - lift * .22;
            const cheer = this.feedback.react(p, list[0], this.time, first, d, dish, this.target);
            portrait(p, codes.indexOf('J'), 110, mid - 10 * cheer, 131 + 8 * cheer + lift * .2);
            const head = top + 39 + lift * .18;
            p.text(order.title, 207, head, 29, ink, true, 'left', 335);
            this.hit(18, top, 714, 153 + lift, () => this.showOrder(order));
            if (state === '已齐货') {
                this.button('交付', 562, head - 27, 142, 54, () => this.quickDelivery(order), true, 26);
            } else {
                p.text('详情  ›', 633, head, 25, green);
            }
            rows.forEach((r, i) => {
                const x = first + i * d;
                this.food(r.product, r.level, x, dish, Math.min(d - 4, 66 + .19 * lift), r.have ? 1 : .82);
                goodsBadge(p, r.product, r.level, x + 21, dish + 23, 42);
                if (r.have) checkMark(p, x - 23, dish + 24);
            });
            return;
        }
        if (p.shop) {
            const counterY = 156 - Math.min(38, this.boardInset * .18);
            finish(p, 'rail', 0, counterY, 750, 262 - counterY, 0);
        }
        this.overviewButton(list.length);
        const hits = this.strip.draw(p, list, this.target, this.time,
            this.feedback, this.orderFood, this.ticketLift);
        for (const h of hits)
            this.hit(h.x, h.y, h.w, h.h, () => h.serve ? this.quickDelivery(h.order) : this.showOrder(h.order));
    }

    private orderOverview(conflict: boolean) {
        const offset = this.orderOffset ?? 0;
        const { hits, area, max, close, factory } = drawOverview(this.p, this.g, this.plans,
            this.target, offset, this.orderFood, conflict);
        if (factory) this.hit(factory.x, factory.y, factory.w, factory.h, () => this.workshop());
        this.orderOffset = Math.min(max, offset);
        this.hit(area.x, area.y, area.w, area.h, () => {});
        const viewport = this.areas.pop()!;
        this.orderView = { area: viewport, max, scale: area.h / viewport.h };
        this.hit(close.x, close.y, close.w, close.h, () => this.open(''));
        for (const h of hits) this.hit(h.x, h.y, h.w, h.h, () => this.showOrder(h.order));
    }

    private factory() {
        this.floor.draw(this.p, this.g, this.time, this.floorBottom, this.packing, {
            hit: this.hit.bind(this), act: (panel, what) => this.invest(panel, what),
        });
    }
    private invest(panel: Panel, what: PanelAction) {
        const product = panel.product, g = this.g;
        this.areas = [];
        this.dirty = true;
        if(what==='farm') { this.floor.leave(); this.toBoard(); this.openFarm?.();return; }
        if (what === 'pickup') return this.toBoard(product);
        if (what === 'board') return this.toBoard();
        if (what === 'seal') { this.floor.leave(); return this.showRankSeal(product); }
        if (what === 'orders') { this.floor.leave(); return this.showOrderRewards(); }
        if (what === 'dismiss' || what === 'back') return;
        const kind = what === 'confirm' ? 'rank' : what;
        const error = g.blocked(product, kind);
        if (error) return this.notify(error === '金币不足' ?
            '还差 ' + numberText(g.quote(product, kind).cost - g.coins) + ' 金币' : error);
        if (what === 'rank') return this.floor.confirm(panel, this.time);
        if (what === 'confirm' && !panel.confirm) return;
        const detail = g.quote(product, kind).detail;
        if (!g.buy(product, kind)) return this.notify('暂时无法升级');
        this.afterPurchase(product, kind);
        this.floor.purchased({ ...panel, upgrade: kind, start: this.time, detail,
            stock: g.factory.state.products[product].stock });
    }
    private frame(title: string, height: number, back: Modal = '') {
        const p = this.p,
            y = Math.round((1334 - height) / 2);
        const book = this.modal === 'book' || this.modal === 'chain';
        if (book && p.shop) p.shop('journal', 51, y, 648, height);
        else paper(p, 51, y, 648, height);
        heading(p, title, y + 62, 37);
        closeButton(p, 642, y + 63);
        this.hit(598, y + 21, 90, 90, () => this.open(back));
        return y;
    }
    private materialsPanel() {
        const p=this.p,g=this.g, y=this.frame('建材库',925);
        p.text('订单奖励存到这里 · 点选一份放到棋盘',375,y+133,25,green);
        materials.forEach((row,i)=>{
            const top=y+170+i*193;
            row.forEach((title,k)=>{
                const x=151+k*149, n=g.depot[i][k];
                p.box(x-67,top,134,175,18,n?'#ffe29c':'#ecdfc5');
                p.art('harvest',60+i*4+k,x,top+51,94,94,n?1:.55);
                p.text(title,x,top+108,23,ink);
                p.text(n?'取出 ×'+n:'暂无',x,top+145,22,n?green:'#927861');
                if(n)this.hit(x-67,top,134,175,()=>{
                    const at=g.withdraw(i,k+1);
                    if(at<0)return this.notify('棋盘已满，建材已保留');
                    this.page='board';this.floor.leave();
                    this.selected=-1;
                    this.persist();
                    if(!g.storedMaterials||!g.board.includes(null))this.open('');
                });
            });
        });
        p.text('同级拖合 · 轻点收回 · 建筑可直接用棋盘上的建材',375,y+762,22,ink,true,'center',574);
        this.button('回棋盘合成',106,y+801,248,73,()=>this.toBoard());
        this.button('收回全部建材',376,y+801,265,73,()=>{
            g.board.forEach((_,i)=>g.stow(i));this.persist();
        },g.board.some(a=>a?.kind==='building'),24);
    }

    private customerBook() {
        const g = this.g, p = this.p, next = g.nextProduct;
        const chain = (j: number) => {
            this.customer = j;
            this.open('chain');
        };
        const active = g.current();
        const party = codes.indexOf('J'), cols = 2, pitch = 132;
        const rows = Math.ceil(party / cols);
        const y = this.frame('街坊图鉴', 411 + pitch * rows);
        const regular = g.regularDone, all = regular === regularCount;
        p.text('常规订单  ' + regular + ' / ' + regularCount, 92, y + 136, 25, green, true, 'left');
        p.text(all ? '庆典已开启' : '再送 ' + (regularCount - regular) + ' 单开启庆典', 656, y + 136, 24, ink, true, 'right');
        meter(p, 92, y + 164, 566, regular / regularCount, 13);
        people.slice(0, party).forEach((name, j) => {
            const x = 84 + (j % cols) * 296, top = y + 208 + Math.floor(j / cols) * pitch;
            const w = 285, h = pitch - 12;
            const code = codes[j], list = g.orderList.filter(o => o.id[0] === code);
            const n = list.filter(o => g.done.includes(o.id)).length;
            const order = active.find(o => o.id[0] === code), complete = n === list.length;
            const ready = order && g.ready(order), known = !!n || !!order;
            p.box(x - 2, top - 2, w + 4, h + 6, 23, ready ? '#609867' : '#dba866');
            p.box(x, top, w, h, 21, ready ? '#e2f7dc' : known ? '#fffaf0' : '#f1e3c6');
            const size = 108;
            if (p.shop) p.shop('cameo', x + 10, top + 2, size - 10, h - 4);
            const face = p.shop ? size * .74 : size;
            portrait(p, j, x + size / 2 + 6, top + h / 2 - (p.shop ? 4 : 0), face, known ? 1 : .42);
            const left = x + size + 6;
            p.text(name, left, top + h * .31, 25, known ? ink : '#866247', true, 'left', 162);
            const stars = g.stars(code);
            if (stars) for (let i = 0; i < 5; ++i)
                this.icon(10, left + 15 + i * 32, top + h * .68, 34, i < stars ? 1 : .22);
            else p.text(order ? '新朋友' : '待结识', left, top + h * .68, 22, order ? green : '#886444', true, 'left');
            if (ready) this.tag('可交付', x + 56, top + h - 18, 100, green, 21);
            else if (complete) checkMark(p, x + size - 10, top + h - 22);
            this.hit(x, top, w, h, () => chain(j));
        });
        const footer = y + 208 + rows * pitch + 4;
        p.box(84, footer, 581, 163, 24, '#fbe3ac');
        const goal = machineGoal(g);
        if (goal && next !== undefined) {
            const route = goal.routes.find(r => r.left);
            machineArt(p, next, 151, footer + 54, 98);
            p.text('下一台  ·  ' + names[next] + '机', 216, footer + 54, 28, ink, true, 'left', 263);
            p.text(machineProgress(goal), 375, footer + 122, 24, green, true, 'center', 539);
            this.button(route ? '看订单' : '去工厂', 494, footer + 21, 152, 62, () => {
                if (!route) this.workshop();
                else if (route.code) chain(codes.indexOf(route.code));
                else this.showOrderRewards();
            }, true, 24);
        } else {
            const n = g.done.length - regular;
            portrait(p, party, 131, footer + 42, 86);
            p.text(people[party], 189, footer + 42, 25, ink, true, 'left');
            p.text('庆典  ' + n + ' / ' + (g.orderList.length - regularCount), 574, footer + 42, 24, green);
            this.button('庆典订单', 103, footer + 83, 260, 59, () => chain(party), true, 25);
            this.button(n === g.orderList.length - regularCount ? '回顾庆典' : '备货清单', 385, footer + 83, 260, 59,
                () => this.open(g.done.length === g.orderList.length ? 'ending' : 'supplies'), true, 25);
        }
    }

    private supplies() {
        const p = this.p, g = this.g, plan = celebrationPlan(g);
        const detail = this.supplyDetails;
        const y = this.frame('庆典备货清单', detail ? 1228 : 966, 'book');
        if (!detail) {
            p.text('按剩余订单合计，每份现货只算一次', 375, y + 130, 24, green);
            plan.rows.forEach((r, i) => {
                const top = y + 176 + i * 107;
                p.box(88, top, 574, 95, 23, '#fffdf3');
                machineArt(p, r.product, 141, top + 48, 85);
                p.text(names[r.product], 198, top + 48, 26, ink, true, 'left', 112);
                [r.nine, r.ten].forEach((part, j) => {
                    const x = 387 + j * 169;
                    this.food(r.product, 9 + j, x - 34, top + 46, 72, part.count ? 1 : .38);
                    goodsBadge(p, r.product, 9 + j, x + 31, top + 25, 43);
                    p.text(part.count ? part.have + '/' + part.count : '—', x + 31, top + 68, 24,
                        part.missing ? '#994522' : green);
                });
            });
            this.button('查看制作明细', 147, y + 838, 456, 79, () => {
                this.supplyDetails = true;
                this.areas = [];
            });
            return;
        }
        p.text('已备成品占格  ·  下一单 ' + plan.currentSlots + '  ·  其余 ' + plan.otherSlots +
            '  ·  空格 ' + plan.free, 375, y + 129, 23, green);
        p.text('按剩余庆典订单合计，现货只计一次，不锁定商品', 375, y + 170, 21, ink);
        plan.rows.forEach((r, i) => {
            const top = y + 200 + i * 165;
            p.box(88, top, 574, 155, 21, i % 2 ? '#fcecc9' : '#ffe5a9');
            machineArt(p, r.product, 143, top + 60, 92);
            p.text(names[r.product] + '  ·  ' + r.rank + '级出厂', 198, top + 26, 23, ink, true, 'left');
            p.text('可取 ' + r.stock + '   缺 ' + r.missing, 642, top + 27, 21, green, true, 'right');
            [r.nine, r.ten].forEach((part, j) => {
                p.text((9 + j) + '级 ' + part.have + '/' + part.count + '  缺 ' + part.missing,
                    198 + j * 224, top + 63, 22, ink, true, 'left');
            });
            p.text('预计取货 ' + r.shots + ' 件，合成 ' + r.steps + ' 次', 198, top + 97, 21, ink, true, 'left');
            const savings = r.rank === maxRank ? '出厂已满阶' : (r.sealBlocked ? '先解封再升阶' :
                r.rank === regularRank ? '庆典升阶' : '升一阶') +
                '  ·  少取 ' + r.savedShots + ' 件，少合成 ' + r.savedSteps + ' 次';
            p.text(savings, 375, top + 131, 21, r.sealBlocked ? '#a34227' : green);
        });
    }

    private customerHeader(y: number, count: number, total: number) {
        const p = this.p, stars = this.g.stars(codes[this.customer]);
        const complete = count === total;
        const thresholds = thresholdsFor(codes[this.customer]);
        const next = thresholds[stars];
        const hint = complete ? '订单已全部完成'
            : !count && next === 1 ? '交付首单升至 1 星'
            : next ? '再交付 ' + (next - count) + ' 单升至 ' + (stars + 1) + ' 星'
            : '还剩 ' + (total - count) + ' 单';

        if (p.shop) p.shop('cameo', 284, y + 98, 182, 204);
        else {
            p.box(277, y + 96, 196, 196, 98, '#fff0bc');
            p.box(288, y + 107, 174, 174, 87, '#ffe4a2');
        }
        p.text('✦', 254, y + 167, 37, '#f3b43d');
        p.text('✦', 276, y + 226, 21, '#ed9c31');
        p.text('✦', 481, y + 137, 27, '#f3b43d');
        portrait(p, this.customer, 375, y + 194, p.shop ? 149 : 186);
        if (complete) {
            // A double-ring postmark sits beside the portrait, clear of the face.
            const stamp = 486, top = y + 236;
            p.box(stamp - 50, top - 50, 100, 100, 50, green);
            p.box(stamp - 46, top - 46, 92, 92, 46, '#ecf6d7');
            p.box(stamp - 41, top - 41, 82, 82, 41, green);
            p.box(stamp - 39, top - 39, 78, 78, 39, '#ecf6d7');
            p.text('全部', stamp, top - 13, 23, green);
            p.text('送达', stamp, top + 13, 23, green);
        }
        for (let i = 0; i < 5; i++)
            this.icon(10, 279 + 48 * i, y + 316, 46, i < stars ? 1 : 0.24);
        p.box(506, y + 300, 32, 32, 16, '#f6dfa9');
        p.text('?', 522, y + 317, 23, '#8d562e');
        this.hit(238, y + 286, 329, 64, () =>
            this.notify('交付第 ' + thresholds.join('、') + ' 单时升星', 3));
        const latest = this.g.orderList.filter(o => o.id[0] === codes[this.customer] && this.g.done.includes(o.id)).pop();
        const memory = latest ? replies[latest.id] ?? thankYou[this.customer] : '尚未结识';
        p.text(memory, 375, y + 359, 25, '#915427', true, 'center', 544);

        p.text('交付进度', 98, y + 408, 24, ink, true, 'left');
        p.text(count + ' / ' + total, 212, y + 408, 24, green, true, 'left');
        p.text(hint, 652, y + 408, 23, complete ? green : '#985622', true, 'right');
        const gap = 5, width = (554 - gap * (total - 1)) / total;
        for (let i = 0; i < total; i++) {
            const x = 98 + i * (width + gap);
            p.box(x, y + 433, width, 17, 8, i < count ? '#239677' : '#efdbab');
            if (i < count) p.box(x + 6, y + 435, width - 12, 4, 2, '#67c9a0');
        }
        p.box(98, y + 484, 193, 2, 1, '#eacb8e');
        p.box(459, y + 484, 193, 2, 1, '#eacb8e');
        p.text(complete ? '交付记录' : '街坊订单', 375, y + 485, 25, ink);
    }
    private customerCard(p: Paint, order: Order, top: number, height: number, active?: OrderPlan) {
        const done = this.g.done.includes(order.id);
        const style = active && orderStyles[active.state];
        const middle = top + height / 2;
        if (style) p.box(95, top, 560, height, 22, style.edge);
        const edge = style ? 3 : 0;
        p.box(95 + edge, top + edge, 560 - 2 * edge, height - 2 * edge, 21,
            style ? style.fill : done ? '#faebcb' : '#f0e4cc');
        const single = order.needs.length === 1;
        p.text(order.title, 209, top + 34, Math.min(26, Math.floor(275 / order.title.length)),
            active ? ink : done ? '#75442b' : '#866344', true, 'left');
        order.needs.forEach((n, i) => {
            const y = top + 76 + i * 56;
            const size = single ? 78 : 52, cy = single ? middle : y - 3;
            const radius = single ? 42 : 26;
            p.box(151 - radius, cy - radius, radius * 2, radius * 2, radius, '#fff8e5');
            this.food(n.product, n.level, 151, cy, size, active || done ? 1 : 0.76, size, p);
            p.text(names[n.product] + ' ' + n.level + '级' + (n.count > 1 ? ' ×' + n.count : ''), 209, y, 23, '#815334', false, 'left');
        });
        if (order.stage === PRODUCTS.length) {
            p.text('奖励 ' + numberText((active ? choiceReward(this.g, order).gold : this.g.orderGold(order))) + ' 金币', 638, top + 35, 18, green, true, 'right');
        }
        if (style) {
            p.box(504, middle - 24, 134, 48, 24, style.badge);
            p.text(style.label, 560, middle, 22, '#fffaf0');
            p.text('›', 619, middle - 1, 32, '#fffaf0');
        } else if (done) {
            p.box(578, middle - 22, 44, 44, 22, '#228469');
            p.text('✓', 600, middle, 29, '#ffffff');
        } else {
            const repair = order.stage < PRODUCTS.length && !this.g.factory.info(order.stage as Product).open;
            p.art('icons', 8, 540, middle, 38, 38, 0.8);
            const condition = this.g.waveLocked(order) ? '第' + (orderWave(order.id) + 1) + '批' : '未开启';
            p.text(repair ? '待修复' : condition, 599, middle, 22, '#805c3d');
        }
    }
    private customerDetail() {
        const code = codes[this.customer];
        let content = 0;
        const rows = this.g.orderList.filter(o => o.id[0] === code).map(order => {
            const height = 112 + 56 * (order.needs.length - 1);
            if (content) content += 14;
            const top = content;
            content += height;
            return { order, top, height, active: this.plans.find(q => q.order === order) };
        });
        const count = rows.filter(r => this.g.done.includes(r.order.id)).length;
        const height = Math.min(content, 490), max = content - height;
        const y = this.frame(people[this.customer], 518 + height + 40, 'book');
        this.customerHeader(y, count, rows.length);
        const top = y + 518, bottom = top + height;
        if (this.orderOffset === undefined) {
            // Orders are sequential. Keep one previous card above the first outstanding one.
            this.orderOffset = count < rows.length ? Math.min(max, rows[count].height + (rows[count - 1]?.height ?? 0) + 14 > height ? rows[count].top : rows[count - 1]?.top ?? 0) : 0;
        }
        const offset = this.orderOffset;
        // Use the host's hit transform for the viewport as well as the individual cards.
        // Tall factory canvases translate and scale input relative to the board.
        this.hit(85, top, 580, height, () => {});
        const area = this.areas.pop()!;
        this.orderView = { area, max, scale: height / area.h };
        const draw = (p: Paint) => {
            for (const row of rows) {
                const start = top + row.top - offset;
                const first = Math.max(start, top), last = Math.min(start + row.height, bottom);
                if (first >= last) continue;
                this.customerCard(p, row.order, start, row.height, row.active);
                if (row.active) this.hit(95, first, 560, last - first, () => this.showOrder(row.order));
            }
        };
        if (max > 0) {
            this.p.clip(95, top, 560, height, draw);
            const thumb = height * height / content;
            this.p.box(663, top, 6, height, 3, '#efdbab');
            this.p.box(663, top + (height - thumb) * offset / max, 6, thumb, 3, '#b88650');
        } else draw(this.p);
    }
    private receiptCustomer(y: number) {
        const p = this.p, order = this.order, code = order.id[0], id = codes.indexOf(code);
        const stars = this.g.stars(code);
        finish(p, 'sun', 96, y + 104, 121, 121, 60);
        portrait(p, id, 157, y + 164, 132);
        p.text(people[id], 248, y + 129, 28, ink, true, 'left', 222);
        if (stars) for (let i = 0; i < thresholdsFor(code).length; ++i)
            this.icon(10, 497 + i * 33, y + 129, 35, i < stars ? 1 : .24);
        p.text(order.request, 248, y + 184, 25, '#855027', false, 'left', 412);
    }

    private receiptProduct(r: OrderPlan['rows'][number], top: number, height: number) {
        const p = this.p, ready = r.have === r.count;
        const y = top + height / 2, expanded = this.expandedReceipt;
        const compact = height < 99;
        const mid = expanded ? y - 19 : y;
        this.food(r.product, r.level, 147, y, Math.min(113, height - 6));
        p.text(names[r.product] + '  ' + r.level + ' 级', 221, mid, compact ? 26 : 30, ink, true, 'left', 251);
        if (ready) checkMark(p, 626, mid);
        p.text(r.have + ' / ' + r.count, ready ? 595 : 633, mid, 28, ready ? green : '#8c5522', true, 'right');
        if (expanded) {
            const shared = this.order.needs.some(n => n.product === r.product && n.level !== r.level);
            const note = (shared ? '共享库存 ' : '库存 ') + r.stock +
                (ready ? '' : '    需取 ' + r.shots + '    合成 ' + r.steps + ' 次');
            p.text(note, 221, y + 22, 22, '#83522c', false, 'left', r.missing ? 323 : 414);
            if (r.missing) p.text('缺 ' + r.missing + ' 件', 633, y + 22, 22, '#a34120', true, 'right', 96);
        }
    }

    // One total everywhere, including on orders that raise friendship.
    private payout(o: Order, gold: number, y: number, large: boolean) {
        const p = this.p, x = o.amount ? 163 : 294;
        this.icon(0, x, y, large ? 78 : 63);
        p.text('+' + numberText(gold), x + 43, y, large ? 44 : 35, '#8b4615', true, 'left', 200);
        if (!o.amount) return;
        p.art('harvest',60+o.material*4,464,y,large?72:58);
        p.text(materials[o.material][0]+' ×'+o.amount, 509, y, large ? 32 : 27, ink, true, 'left', 145);
    }

    // A preview of this customer's next recipe only. Nothing here is counted
    // as a current requirement or a reservation against the live board.
    private nextRecipe(order: Order, y: number) {
        const p = this.p, n = order.needs.length;
        const locked = order.stage < PRODUCTS.length && !this.g.factory.info(order.stage as Product).open;
        const dense = n > 4;
        const gap = dense ? 74 : Math.min(207, 411 / n);
        p.box(90, y, 570, 50, 17, '#f7ebcb');
        p.text('下次需要', 149, y + 25, 22, '#815334');
        if (locked) this.icon(8, 213, y + 24, 31);
        order.needs.forEach(({ product, level, count }, i) => {
            const x = (locked ? 253 : dense ? 221 : 239) + gap * i;
            this.food(product, level, x, y + 25, dense ? 32 : 43);
            const label = (n < 4 ? names[product] + ' ' : '') + level + '级' + (count > 1 ? '×' + count : '');
            const size = n >= 3 ? 18 : n === 2 && label.length > 8 ? 19 : 22;
            p.text(label, x + (dense ? 16 : 23), y + 26, size, ink, false, 'left');
        });
    }

    private receiptDetails(plan: OrderPlan) {
        const g = this.g, p = this.p, o = plan.order;
        const expanded = this.expandedReceipt;
        const ready = g.ready(o), { star, gold } = choiceReward(g, o);
        const pinned = this.target === o;
        const canSuggest = !ready && (!this.target || pinned);
        const alt = canSuggest && alternative(g, plan, this.plans);
        const losses = ready ? deliveryLosses(g, o, this.target) : [];
        const shared = ready && competingOrders(g, this.plans).includes(o);
        const bonus = g.productionBonusSeconds(o);
        const next = g.orderList.find(n => n.id === o.id[0] + (Number(o.id.slice(1)) + 1));
        const work = ready ? '' : plan.space && !g.factory.totalStock && plan.state === '缺少原料'
            ? this.restockHint() : !plan.space || plan.state === '缺少原料' || plan.rows.some(r => r.seal)
            ? this.planHint(plan, canSuggest && !alt) : '';
        const n = plan.rows.length, row = n === 1 ? 126 : n < 4 ? (expanded ? 108 : 98) : (expanded ? 94 : 82);
        const details = expanded ? (star ? 51 : 0) + (next ? 64 : 0) + losses.length * 47 : 0;
        const height = 245 + n * row + 92 + details + (work ? 53 : 0) + (alt ? 76 : 0) +
            (losses.length || shared ? 83 : 0) + 145;
        const y = this.frame(o.title, height, this.receiptBack?.list);
        this.receiptCustomer(y);
        let top = y + 245;
        p.box(91, top, 568, row * n, 28, '#fffdf3');
        plan.rows.forEach((r, i) => {
            if (i) divider(p, 115, top, 520);
            this.receiptProduct(r, top, row);
            top += row;
        });
        if (work) {
            p.text(work, 375, top + 31, 24, !plan.space ? '#a64d21' : green, true, 'center', 548);
            top += 53;
        }
        this.payout(o, gold, top + 47, false);
        top += 92;
        if (expanded && star) {
            this.icon(10, 124, top + 21, 45);
            const starGold = starReward(o.id[0], star);
            p.text(star + ' 星奖励含在总额内  +' + numberText(starGold), 156, top + 21, 23, '#974514', true, 'left', 292);
            if (bonus) p.text('全厂生产 +' + bonus + ' 秒', 644, top + 21, 22, green, true, 'right', 187);
            top += 51;
        }
        if (expanded && next) {
            this.nextRecipe(next, top);
            top += 64;
        }
        if (alt) {
            p.box(96, top, 558, 61, 25, '#d7efd7');
            p.text('可先做「' + alt.order.title + '」  ›', 375, top + 31, 25, green, true, 'center', 507);
            this.hit(96, top, 558, 61, () => {
                if (!this.assisting) this.track(o);
                this.showOrder(alt.order, true);
            });
            top += 76;
        }
        if (shared || losses.length) {
            const item = losses[0];
            const who = this.target && people[codes.indexOf(this.target.id[0])];
            const note = !item ? '其他顾客也需要这份商品' : '目标单 · ' + who + (losses.length > 1
                ? '会少 ' + losses.length + ' 种备货' : '会少 ' + item.lost + ' 份' + names[item.product] + item.level + '级');
            p.box(87, top, 576, 67, 19, item ? '#ffdfac' : '#e6f4db');
            p.text(note, 108, top + 34, 24, item ? '#923a14' : green, true, 'left', shared ? 406 : 523);
            if (shared) {
                p.text('比较  ›', 594, top + 34, 26, item ? '#823510' : green);
                this.hit(87, top, 576, 67, () => this.open('conflict'));
            }
            top += 83;
            if (expanded) for (const { product, level, lost } of losses) {
                this.food(product, level, 116, top + 20, 46);
                p.text(names[product] + level + '级', 148, top + 20, 22, ink, true, 'left', 204);
                p.text('−' + lost, 624, top + 20, 24, '#9d3b1c', true, 'right');
                top += 47;
            }
        }
        drawAction(p, expanded ? '收起明细' : '查看明细', 98, top + 18, pinned ? 156 : 189, 72, 'gold', 26);
        this.hit(93, top + 9, pinned ? 168 : 201, 95, () => {
            this.expandedReceipt = !expanded;
            this.areas = [];
            this.dirty = true;
        });
        if (pinned) {
            p.box(270, top + 18, 158, 74, 24, '#ebd1a1');
            p.box(273, top + 21, 152, 68, 22, '#fff4dc');
            p.text('取消目标', 349, top + 55, 25, ink);
            this.hit(264, top + 9, 170, 95, () => {
                this.track();
                this.open('');
                this.hint('已取消备货目标');
            });
        }
        return { top: top + 13, left: pinned ? 444 : 309, warning: losses.length > 0 };
    }

    // Small deliveries use the existing hint rail. No overlay or input region
    // sits over the board. A customer without another visible ticket appears here.
    private deliveryBanner(y: number, center: number) {
        const p = this.p, o = this.order, age = this.time - this.delivery!.start;
        const stars = this.gift ? this.g.stars(o.id[0]) : 0;
        const w = o.amount ? 490 : 370, left = center - w / 2;
        const lift = Math.sin(Math.PI * Math.min(1, age / .55));
        p.box(left, y - 26, w, 53, 26, '#643617');
        p.box(left + 2, y - 26, w - 4, 50, 25, '#155b50');
        const cameo = { x: left + 32, y: y - 5 - lift * 5 };
        portrait(p, codes.indexOf(o.id[0]), cameo.x, cameo.y, 64 + 5 * lift);
        p.glints?.(cameo.x, cameo.y, 36, age / .64);
        p.text(stars ? '升至 ' + stars + ' 星' : '订单送达', left + 125, y, 25, cream);
        const coin = left + 213, gear = left + 378;
        this.icon(0, coin, y, 48);
        p.text('+' + numberText(this.g.orderGold(o) + this.gift), coin + 23, y, 26, '#ffe285', true, 'left', 116);
        if (o.amount) {
            p.art('harvest',60+o.material*4,gear,y,44);
            p.text(materials[o.material][0]+' ×'+o.amount, gear + 22, y, 22, cream, true, 'left', 84);
        }
        const face = (this.browsingOrders && this.strip.deliveryFace) || cameo;
        if (stars && age > .3) {
            const pop = Math.sin(Math.PI * Math.min(1, (age - .3) / .5));
            const top = face.y - (face === cameo ? 31 : 38 + Math.min(24, this.boardInset * .16));
            for (let i = 0; i < stars; ++i) {
                const rise = i === stars - 1 ? pop : 0;
                const size = 30 + 10 * rise;
                const starY = Math.max(top - 8 * rise, 80 + size / 2 - this.boardInset);
                this.icon(10, face.x + (i - (stars - 1) / 2) * 26, starY, size);
            }
        }
        this.deliveryEffect(face, { coin, gear, y }, this.boardInset);
    }

    private deliveryEffect(face: { x: number; y: number }, payout: { coin: number; gear: number; y: number }, offset: number) {
        const { start, items } = this.delivery!;
        const age = this.time - start;
        items.forEach(({ item, cell }, i) => {
            const t = Math.max(0, (age - 0.058 * i) / 0.43);
            if (t >= 1) return;
            const from = cy(cell) + this.boardInset - offset;
            const x = cx(cell) + (face.x - cx(cell)) * t;
            const y = from + (face.y - from) * t - 80 * Math.sin(Math.PI * t);
            this.food(item.product, item.level, x, y, 87 - 38 * t, Math.min(1, (1 - t) * 4));
        });
        // On a compact layout, show the building reward on the
        // reward itself, both on the board and in the milestone dialog.
        if (this.menuRow && this.order.amount) {
            this.p.glints?.(payout.gear, payout.y, 38, (age - .38) / .68);
        }
        const flyMaterial = !this.menuRow && !!this.order.amount;
        for (let i = 0; i < (flyMaterial ? 6 : 5); i++) {
            const t = (age - .38 - i * .055) / .5;
            if (t < 0 || t >= 1) continue;
            const gear = i === 5, dx = gear ? payout.gear : payout.coin;
            const to = gear ? this.g.canCollect ? 250 : 303 : coinX;
            // Rise clear of the reward label before curving towards the wallet.
            const across = t * t * (3 - 2 * t);
            this.p.art(gear?'harvest':'icons',gear?60+this.order.material*4:0, dx + (to - dx) * across + (gear ? 110 : -88) * Math.sin(Math.PI * across),
                payout.y + (headerY - offset - payout.y) * t * (.7 + .3 * t), 54 - t * 10,54 - t * 10, Math.min(1, (1 - t) * 6));
        }
    }

    private reward(o: Order, face: number) {
        const g = this.g, p = this.p;
        const reward = this.productionGift, final = g.done.length === g.orderList.length;
        const age = this.delivery ? this.time - this.delivery.start : 2;
        const extra = this.arrivalMessage ? 50 : 0;
        const y = this.frame('订单完成', (reward ? 596 : 532) + extra, final ? 'ending' : '');
        const lift = Math.sin(Math.PI * Math.min(1, age / .62));
        finish(p, 'sun', 283, y + 102, 184, 175, 84);
        portrait(p, face, 375, y + 195 - 8 * lift, 164 + 8 * lift);
        p.glints?.(375, y + 194, 98, age / .82);
        for (const side of [-1, 1]) {
            const x = 375 + side * (132 + lift * 13);
            p.text('✦', x, y + 174 - lift * 10, 41, '#eda425');
            p.text('✦', x + side * 26, y + 214, 23, '#efc16a');
        }
        if (this.gift) {
            const stars = g.stars(o.id[0]);
            const width = 46 * stars + 24;
            p.box(375 - width / 2, y + 231, width, 51, 25, '#853f1c');
            for (let i = 0; i < stars; ++i) {
                const pop = i === stars - 1 ? Math.sin(Math.PI * Math.min(1, Math.max(0, (age - .38) / .55))) : 0;
                this.icon(10, 375 + (i - (stars - 1) / 2) * 46, y + 256 - pop * 9, 47 + pop * 22);
            }
        }
        const reply = o.id[0] === 'J' ? '「' + o.title + '」筹备完成！' : replies[o.id] ?? thankYou[face];
        p.text(reply, 375, y + 313, 26, ink, true, 'center', 552);
        this.payout(o, g.orderGold(o) + this.gift, y + 380, true);
        if (reward) {
            const added = Math.round(reward.added * Math.min(1, Math.max(0, (age - .38) / .59)));
            const line = reward.added ? '全厂生产 +' + reward.seconds + ' 秒    入库 ' + added + ' 件'
                : '全厂生产 +' + reward.seconds + ' 秒    暂无新增入库';
            p.text(line, 375, y + 448, 24, green);
        }
        if (extra) p.text(this.arrivalMessage, 375, y + (reward ? 504 : 440), 23, green);
        this.button(final ? '看看成果' : '继续', 188, y + (reward ? 491 : 427) + extra, 374, 68, () =>
            this.open(final ? 'ending' : ''));
        if (this.delivery) this.deliveryEffect({ x: 375, y: y + 151 },
            { coin: o.amount ? 163 : 294, gear: 464, y: y + (this.menuRow ? 380 : 342) }, this.extraHeight() / 2);
    }

    private dialog() {
        const g = this.g,
            p = this.p;
        const o = this.order,
            id = codes.indexOf(o.id[0]);
        switch (this.modal) {
            case 'album':
                drawAlbum(p, g, this.albumProduct, this.albumLevel, this.hit.bind(this),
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
            case 'overview':
            case 'conflict':
                this.orderOverview(this.modal === 'conflict');
                break;
            case 'receipt': {
                const plan = this.plans.find(v => v.order === o);
                if (!plan) {
                    this.open('');
                    return;
                }
                const ready = g.ready(o);
                const { top, left, warning } = this.receiptDetails(plan);
                const label = ready ? '交付订单' : this.assisting ? '先做这单' : this.target === o ? '继续备货' : '按此单备货';
                this.button(label, left, top, 652 - left, 82, () => {
                    this.messageEnd = 0;
                    if (!ready) {
                        if (!this.assisting) this.track(o);
                        if (this.assisting) this.sideOrder = o;
                        // A redraw between press and release recreates the plans.
                        const index = this.plans.findIndex(q => q.order.id === o.id);
                        this.strip.reveal(index, this.plans.length);
                        this.page = 'board';
                        this.open('');
                        return;
                    }
                    this.completeDelivery(o);
                }, true, 30, warning ? 'danger' : undefined);
                break;
            }
            case 'reward':
                this.reward(o, id);
                break;
            case 'ending': {
                const y = this.frame('街坊们的爆米花派对', 892);
                for (let j = 0; j < people.length - 1; j++) {
                    const x = 137 + (j % 6) * 95;
                    portrait(p, j, x, y + 176 + Math.floor(j / 6) * 111 - (j % 2) * 12, 106);
                }
                portrait(p, people.length - 1, 375, y + 413, 172);
                for (const k of PRODUCTS) this.food(k, maxGoodsLevel, 142 + k * 93, y + 553, 89);
                p.text('六种点心，' + people.length + ' 位老朋友', 375, y + 642, 31, ink);
                p.text(g.orderList.length + ' 张订单全部送达！', 375, y + 694, 26, green);
                const max = g.factory.state.products.filter(w => w.rank === maxRank).length;
                p.text('出厂满阶  ' + max + ' / ' + PRODUCTS.length + (max === PRODUCTS.length ? '  ·  全部培养完成' : '  ·  还可以继续经营'), 375, y + 739, 24, ink);
                this.button('回到工厂', 180, y + 782, 390, 70, () => this.workshop());
                break;
            }
            case 'book': {
                this.customerBook();
                break;
            }
            case 'supplies': {
                this.supplies();
                break;
            }
            case 'chain': {
                this.customerDetail();
                break;
            }
            case 'depot': this.materialsPanel(); break;
            case 'protect': {
                const pending = this.pendingMerge;
                const loss = pending && g.orderLoss(pending.from, pending.to, this.target);
                if (!pending || !loss) {
                    this.open('');
                    break;
                }
                const { need, before, after, action, order } = loss;
                const verb = dropStyle[action][1];
                const y = this.frame('这份要留给顾客吗？', 510);
                this.food(need.product, need.level, 375, y + 176, 132);
                p.text('「' + order.title + '」需要 ' + need.count + ' 份 ' + need.level + ' 级' + names[need.product],
                    375, y + 269, 27, ink);
                p.text(verb + '后，已备好的数量会从 ' + before + ' 份变成 ' + after + ' 份', 375, y + 323, 25, '#a34227');
                this.button('保留商品', 106, y + 386, 252, 76, () => this.open(''));
                this.button('仍要' + verb, 392, y + 386, 252, 76, () => {
                    const { from, to } = pending;
                    this.open('');
                    if (g.orderLoss(from, to, this.target)) this.drop(from, to, pose(cx(from), cy(from)));
                }, true, 26, 'danger');
                break;
            }
            case 'trash': {
                const item = g.board[this.selected];
                if (!item) {
                    this.open('');
                    break;
                }
                const y = this.frame('丢弃商品', 472);
                this.food(item.product, item.level, 375, y + 193, 136);
                p.text(names[item.product] + ' ' + item.level + ' 级，丢弃后无法找回', 375, y + 303, 27, ink);
                this.button('保留', 116, y + 356, 236, 69, () => this.open(''));
                this.button('确认丢弃', 392, y + 356, 236, 69, () => {
                    if (g.discard(this.selected)) this.save();
                    this.selected = -1;
                    this.open('');
                });
                break;
            }
            case 'config': {
                const y = this.frame('设置', 636);
                const toggle = (name: 'music' | 'sound', dy: number) => {
                    p.text(name === 'music' ? '背景音乐' : '游戏音效', 238, y + dy, 29, ink);
                    this.button(
                        g[name] ? '开启' : '关闭',
                        420,
                        y + dy - 33,
                        171,
                        64,
                        () => {
                            g[name] = !g[name];
                            if (name === 'music') this.host.music(g.music);
                            else this.sound('pop');
                            this.save();
                        },
                        g[name],
                    );
                };
                toggle('music', 188);
                toggle('sound', 295);
                p.text('进度自动保存在本机', 375, y + 402, 25, green);
                p.text('离线时工人照常送货，缺料或满仓时暂停生产', 375, y + 447, 23, ink);
                p.box(144, y + 498, 462, 75, 22, '#ffdfc7');
                p.text('删档重开', 375, y + 536, 26, '#a0392c');
                this.hit(144, y + 498, 462, 75, () => this.open('restart'));
                break;
            }
            case 'restart': {
                const y = this.frame('确认删档重开？', 500, 'config');
                p.text('已完成 ' + g.done.length + ' / ' + g.orderList.length + ' 单', 375, y + 157, 28, green);
                p.text('将清空棋盘、订单、工厂、农庄进度和全部资源', 375, y + 223, 24, ink);
                p.text('删除后无法恢复，音乐和音效设置会保留', 375, y + 277, 25, '#a0392c');
                this.button('取消', 116, y + 360, 236, 74, () => this.open('config'));
                this.button('确认重开', 392, y + 360, 236, 74, () => this.restart(), true, 26, 'danger');
                break;
            }
        }
    }
}
