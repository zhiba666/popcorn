import { Farm, upgradePrices, upgradeValue, type UpgradeKey } from './farm/Farm';
import { numberText } from './Paint';
import { Factory, PRODUCTS, regularRank, maxRank } from './workshop/Factory';
import type { PackedItem, Product, Upgrade } from './workshop/Factory';
import {
    center, initialBoard, materials, maxGoodsLevel, orders, productNames,
    processingLevel, processingReward, processingSize,
} from './Config';
import type { Item, Order, Processing } from './Config';
import { Collections } from './collections/Collections';
import * as orderProgress from './orders/OrderProgress';
import type { Progress } from './orders/OrderProgress';
import { emptyNear, previewDrag, visible } from './board/BoardRules';
import type { DragAction } from './board/BoardRules';
import { readSave } from './SaveData';
import type { Save } from './SaveData';

export { orders };
export type { Item, Order, DragAction };

export const offlineLimit = 8 * 3600;
export type Preset = 'start' | 'middle' | 'late' | 'party';
export type UpgradeBlock = {
    code: 'locked' | 'alreadyOpen' | 'previousLine'
        | 'boardFull' | 'repair' | 'max' | 'seal' | 'cash';
    message: string;
};

export class Game {
    private collection = new Collections();
    private progress: Progress = {};
    factory = new Factory();
    board = initialBoard();
    warehouse: Item[] = [];
    processing: Processing = { product: 0, cells: [] };
    private readonly wallet = { coins: 0, cash: 0 };
    get coins() { return this.wallet.coins; }
    set coins(value: number) { this.wallet.coins = value; }
    get cash() { return this.wallet.cash; }
    set cash(value: number) { this.wallet.cash = value; }
    farm = new Farm(this.wallet);
    get supplies() { return this.factory.state.supplies; }
    get elapsed() { return this.farm.clock; }
    speed: 1 | 4 | 16 = 1;
    private lastSaved = 0;
    depot = materials.map(row=>row.map(()=>0));
    done: string[] = [];
    sound = true;
    music = true;
    offline = 0;
    loadFailed = false;

    constructor(saved?: string, defer?: (task: Generator<void>) => void) {
        if (!saved) {
            this.issueOrders();
            return;
        }
        try {
            const { data, factory, collection } = readSave(saved);
            const farm = Farm.load(data.farm, this.wallet);
            this.factory = factory;
            this.board = data.board;
            this.warehouse = data.warehouse;
            this.processing = data.processing;
            this.collection = collection;
            this.coins = data.coins;
            this.cash = data.cash;
            this.depot = data.depot;
            this.farm = farm;
            this.done = data.done;
            this.sound = data.sound;
            this.music = data.music;
            this.progress = data.progress;
            this.issueOrders(true);
            this.lastSaved = Math.max(Date.now(), data.at);
            this.flushSupplies();
            const seconds = Math.min(offlineLimit, (this.lastSaved - data.at) / 1000);
            const work = this.restoreProduction(seconds);
            if (defer && seconds >= 60) defer(work);
            else for (const _ of work) { /* synchronous host */ }
        } catch {
            this.loadFailed = true;
        }
    }

    private *restoreProduction(seconds: number) {
        const before = this.factory.totalStock;
        yield* this.simulate(seconds);
        this.offline = this.factory.totalStock - before;
    }

    save(): string {
        // Never bank elapsed time beyond the cap or replay a backwards clock change.
        this.lastSaved = Math.max(this.lastSaved, Date.now());
        const data: Save = {
            v: 8, at: this.lastSaved, progress: this.progress, farm: this.farm.snapshot(),
            depot: this.depot, collection: this.collection.state, factory: this.factory.state,
            warehouse: this.warehouse, processing: this.processing, board: this.board,
            coins: this.coins, cash: this.cash, done: this.done, sound: this.sound, music: this.music,
        };
        return JSON.stringify(data);
    }

    // Presets start clean. They never migrate a save from another game.
    static preset(mode: Preset) {
        const g = new Game();
        if (mode === 'start') return g;
        const unlocked = mode === 'middle' ? 3 : PRODUCTS.length;
        const rank = mode === 'middle' ? 3 : mode === 'late' ? regularRank : maxRank;
        const stage = mode === 'middle' ? 1 : mode === 'late' ? 2 : 3;
        const completed = orders.filter(o => o.stage < (mode === 'party' ? unlocked : unlocked - 1));
        g.done = completed.map(o => o.id);
        g.coins = mode === 'middle' ? 50000 : 600000;
        g.cash = mode === 'middle' ? 50000 : 600000;
        for (const o of completed) g.depot[o.material][0] += o.amount;
        g.board = g.board.map(c => c?.kind === 'warehouse' || c?.kind === 'processor' ||
            (c?.kind === 'seal' && c.product >= unlocked) ? c : null);
        const slots = [center, center + 6, center + 7, center - 7, center - 8, center - 6];
        const f = g.factory;
        // Use the same purchase transitions as live play before supplying a line.
        for (let i = 0; i < stage * 3; i++) {
            f.apply(0, 'feed');
            f.apply(0, 'pack');
        }
        for (const p of PRODUCTS.slice(0, unlocked)) {
            if (p) f.apply(p, 'repair');
            for (let n = 1; n < rank; n++) f.apply(p, 'rank');
            for (let n = 0; n < stage * 3; n++) f.apply(p, 'speed');
            for (let n = 0; n < stage; n++) f.apply(p, 'merge');
            for (let n = 1; n < stage; n++) f.apply(p, 'capacity');
            f.state.products[p].stock = 64;
            g.board[slots[p]] = { kind: 'source', product: p, level: rank };
        }
        g.farm.applyPreset(stage);
        g.factory.deliverSupplies(g.supplies.map(() => 1000));
        g.progress = {};
        g.issueOrders();
        return g;
    }

    // Prepare only missing pieces. A full board must never lose existing items.
    prepareTicket(order: Order): boolean {
        const current = this.current().find(o => o.id === order.id);
        if (!current) return false;
        const rows = this.allocations(current.needs);
        const missing: Item[] = [];
        current.needs.forEach(({product, level, count}, i) => {
            for (let n = rows[i].length; n < count; n++) missing.push({ kind: 'goods', product, level });
        });
        if (missing.length > this.board.filter(c => !c).length) return false;
        for (const item of missing) this.board[emptyNear(this.board, center)] = item;
        return true;
    }

    get collected() { return PRODUCTS.reduce<number>((n, p) => n + this.factory.stars(p), 0); }
    pendingCount(p: Product) { return this.collection.state.waiting?.filter(d => d.product === p).length ?? 0; }
    // Stored souvenirs count toward the drop cap even while unavailable for merging.
    private get collectionPieces() { return this.warehouse.length ? this.board.concat(this.warehouse) : this.board; }
    nextDropLevel(p: Product) { return this.collection.nextLevel(this.factory, this.collectionPieces, p); }
    souvenirUnits(p: Product) { return this.collection.total(this.factory, this.collectionPieces, p); }

    get orderList(): Order[] {
        return orders;
    }

    get nextProduct(): Product | undefined {
        return PRODUCTS.find(p => !this.factory.state.products[p].open);
    }

    quote(p: Product, k: Upgrade) {
        return this.factory.quote(p, k);
    }

    flushSupplies() {
        const load = this.farm.incoming;
        if (!load.some(Boolean)) return;
        this.factory.deliverSupplies(load);
        for (let i = 0; i < load.length; i++) this.cash += load[i] * (1 + this.farm.fields[i].quality);
        load.fill(0);
    }

    // Only real-time frames use the test multiplier. Offline catch-up and
    // explicit time skips always advance the requested number of seconds.
    advance(dt: number, packed?: PackedItem[], active = false) {
        this.advanceTime(dt * this.speed, packed, active, this.speed);
    }

    advanceTime(seconds: number, packed?: PackedItem[], active = false, rate = 1) {
        for (const _ of this.simulate(seconds, packed, active, rate)) { /* finish the requested step */ }
    }

    private *simulate(seconds: number, packed?: PackedItem[], active = false, rate = 1) {
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        this.flushSupplies();
        // Workers normally step on quarter-second beats. Without workers elapse()
        // can cover the entire absence in one call, so bound factory time too.
        const slice = 32;
        let remaining = slice;
        while (seconds > 1e-8) {
            if (remaining <= 1e-8) {
                yield;
                remaining = slice;
            }
            // Once no line can use any further deliveries, the independent
            // farm cycle simulation can skip repeated worker routes safely.
            if (!active && seconds >= 60 && !this.farm.shipments.length && this.factory.idle &&
                !this.canResumeProduction()) {
                yield* this.farm.offline(seconds);
                this.flushSupplies();
                break;
            }
            const dt = this.farm.elapse(Math.min(seconds, remaining), active, rate);
            remaining -= dt;
            const start = packed?.length ?? 0;
            this.factory.advance(dt, packed);
            seconds -= dt;
            if (packed) for (let j = start; j < packed.length; j++)
                packed[j].secondsAgo = (packed[j].secondsAgo + seconds) / rate;
            this.flushSupplies();
        }
    }

    private canResumeProduction() {
        const stocked = (i: number) => this.supplies[i] > 0 ||
            this.farm.fields[i].workers.some(w => w.job === 1);
        return stocked(0) && PRODUCTS.some(p => this.factory.state.products[p].open &&
            !this.factory.info(p).full && stocked(p + 1));
    }

    upgradeInfo(area: number, key: UpgradeKey) {
        const f = this.farm.fields[area];
        const level = key === 'house' ? f.level : f[key];
        const prices = upgradePrices[key], max = prices.length;
        return {
            level, max, cost: prices[level] ?? 0,
            current: upgradeValue(area, key, level),
            next: upgradeValue(area, key, Math.min(level + 1, max)),
        };
    }

    upgrade(area: number, key: UpgradeKey) {
        return this.farm.upgrade(area, key);
    }

    get storedMaterials() { return this.depot.reduce((total,row)=>total+row.reduce((a,b)=>a+b,0),0); }

    get warehouseIndex() { return this.board.findIndex(c => c?.kind === 'warehouse'); }

    takeWarehouse(slot: number): number {
        if (!Number.isInteger(slot) || slot < 0 || slot >= this.warehouse.length) return -1;
        const origin = this.warehouseIndex;
        if (origin < 0) return -1;
        const tile = emptyNear(this.board, origin);
        if (tile < 0) return -1;
        this.board[tile] = this.warehouse.splice(slot, 1)[0];
        return tile;
    }

    get processorIndex() { return this.board.findIndex(c => c?.kind === 'processor'); }

    get processingProgress() {
        // Each successful merge frees exactly one slot. There are no other exits.
        return this.processing.cells.reduce((count, item) => count + Number(!item), 0);
    }

    acceptProcessing(): boolean {
        const { product, cells } = this.processing;
        if (cells.length) return false;
        this.processing.cells = Array.from({ length: processingSize ** 2 },
            (): Item => ({ kind: 'goods', product, level: 1 }));
        return true;
    }

    private nextProcessing() {
        this.processing = { product: (this.processing.product + 1) % PRODUCTS.length, cells: [] };
    }

    abandonProcessing(): boolean {
        this.nextProcessing();
        return true;
    }

    deliverProcessing(): boolean {
        const { product, cells } = this.processing;
        if (this.processingProgress !== processingSize ** 2 - 1 ||
            !cells.some(c => c?.kind === 'goods' && c.product === product && c.level === processingLevel) ||
            !Number.isSafeInteger(this.coins + processingReward)) return false;
        this.coins += processingReward;
        this.nextProcessing();
        return true;
    }

    dragProcessing(from: number, to: number): 'move' | 'swap' | 'merge' | '' {
        const { cells } = this.processing;
        const action = previewDrag(cells, from, to);
        if (action === 'merge') {
            cells[to] = { ...cells[from]!, level: cells[from]!.level + 1 };
            cells[from] = null;
        } else if (action === 'move' || action === 'swap') {
            const item = cells[from];
            cells[from] = cells[to];
            cells[to] = item;
        } else return '';
        return action;
    }

    processingPartner(from: number): number {
        const { cells } = this.processing;
        let partner = -1, best = Infinity;
        for (let i = 0; i < cells.length; i++) {
            if (previewDrag(cells, from, i) !== 'merge') continue;
            const dx = i % processingSize - from % processingSize;
            const dy = Math.floor(i / processingSize) - Math.floor(from / processingSize);
            const distance = dx * dx + dy * dy;
            if (distance < best) {
                partner = i;
                best = distance;
            }
        }
        return partner;
    }

    withdraw(product:number,level:number) {
        const row=this.depot[product], index=emptyNear(this.board, center);
        if(index<0 || !row?.[level-1])return -1;
        row[level-1]--;
        this.board[index]={kind:'building',product,level};
        return index;
    }

    stow(i:number) {
        const a=this.board[i];
        if(a?.kind!=='building')return false;
        this.depot[a.product][a.level-1]++;
        this.board[i] = null;
        return true;
    }

    get regularDone(): number {
        return orderProgress.regularDone(this.done);
    }

    unlocked(p: Product, k: Upgrade): boolean {
        if (!PRODUCTS.includes(p)) return false;
        if (k === 'capacity' || k === 'merge' || k === 'speed' || k === 'rank')
            return this.factory.state.products[p].open;
        return true;
    }

    visible(i: number): boolean {
        return visible(this.board, i);
    }

    fire(i: number, onBonus?: (item: Item, index: number) => void): number {
        const source = this.board[i];
        if (source?.kind !== 'source') return -1;
        const target = emptyNear(this.board, i);
        const product = source.product as Product;
        if (target < 0 || !this.factory.take(product)) return -1;
        const { rank: level } = this.factory.info(product);
        this.board[target] = { kind: 'goods', product, level };
        // Goods always take the first tile. A bonus needs a separate tile,
        // but no extra stock or pickup credit.
        if (level >= 3) {
            const extra = emptyNear(this.board, i);
            if (extra >= 0) {
                const bonus = this.collection.roll(this.factory, this.collectionPieces, product);
                if (bonus) {
                    const item: Item = { kind: 'souvenir', product, level: bonus };
                    this.board[extra] = item;
                    onBonus?.(item, extra);
                }
            }
        }
        return target;
    }

    previewDrag(from: number, to: number): DragAction {
        return previewDrag(this.board, from, to, this.warehouse.length);
    }

    drag(from: number, to: number): DragAction {
        const action = this.previewDrag(from, to);
        if (!action) return '';
        const a = this.board[from]!;
        if (action === 'store') {
            this.warehouse.push(a);
            this.board[from] = null;
        } else if (action === 'merge' || action === 'unseal') {
            this.board[from] = null;
            const level = a.level + 1;
            if(a.kind==='building')this.board[to]={...a,level};
            else if (a.kind === 'souvenir') {
                const product = a.product as Product;
                this.board[to] = level === 7 ? null : { kind: 'souvenir', product, level };
                if (level >= 5) this.factory.collect(product, level - 4);
            } else {
                this.board[to] = { kind: 'goods', product: a.product, level };
            }
        } else {
            this.board[from] = this.board[to];
            this.board[to] = a;
        }
        return action;
    }

    discard(i: number): boolean {
        if (this.board[i]?.kind !== 'goods') return false;
        this.board[i] = null;
        return true;
    }

    wave(stage: number) {
        return orderProgress.wave(this.done, stage);
    }

    get activeWave() {
        return orderProgress.activeWave(this.done, this.nextProduct);
    }

    waveLocked(order: Order) {
        return orderProgress.waveLocked(order, this.activeWave);
    }

    private issueOrders(restoring = false) {
        orderProgress.issueOrders(this.progress, this.done, this.nextProduct,
            restoring ? undefined : p => this.factory.state.products[p].rank);
    }

    current(): Order[] {
        return orderProgress.currentOrders(this.progress, this.done, this.nextProduct);
    }

    count(product: number, level: number): number {
        let total = 0;
        for (const cell of this.board) {
            if (cell?.kind === 'goods' && cell.product === product && cell.level === level) total++;
        }
        return total;
    }

    stars(customer: string): number {
        return orderProgress.stars(this.done, customer);
    }

    // Resolve against live board state every time. A customer never reserves goods.
    private match(id: string): { order: Order; cells: number[] } | null {
        const order = this.current().find(o => o.id === id);
        if (!order) return null;
        const rows = this.allocations(order.needs);
        return rows.every((row, i) => row.length === order.needs[i].count) ? { order, cells: rows.flat() } : null;
    }

    // First reserve each exact grade, including the simultaneous 9 + 10
    // requests at the feast. Only a grade the line has outgrown accepts a
    // substitute. One whole bag covers one request, never multiple pieces.
    allocations(needs: Order['needs']) {
        const board = this.board;
        const used = new Set<number>(), rows = needs.map(() => [] as number[]);
        const fill = (i: number, level: number) => {
            const n = needs[i];
            for (let j = 0; j < board.length && rows[i].length < n.count; ++j) {
                const c = board[j];
                if (c?.kind !== 'goods' || c.product !== n.product || c.level !== level || used.has(j)) continue;
                used.add(j);
                rows[i].push(j);
            }
        };
        needs.forEach((n, i) => fill(i, n.level));
        const old = needs.map((_, i) => i).filter(i => needs[i].level < this.factory.state.products[needs[i].product].rank);
        // Keep legacy substitutions within the original order book. A low-grade
        // ticket must never silently consume a player's level 11 or 12 goods.
        const maxSubstituteLevel = 10;
        for (const i of old.sort((a, b) => needs[b].level - needs[a].level))
            for (let l = needs[i].level + 1; l <= maxSubstituteLevel && rows[i].length < needs[i].count; ++l) fill(i, l);
        return rows;
    }

    ready(o: Order): boolean {
        return this.match(o.id) !== null;
    }

    deliver(o: Order): boolean {
        const match = this.match(o.id);
        if (!match) return false;
        const { order, cells } = match;
        for (const i of cells) this.board[i] = null;
        this.done.push(order.id);
        this.coins += order.gold;
        this.depot[order.material][0]+=order.amount;
        this.issueOrders();
        return true;
    }

    rankSeal(p: Product) {
        const rank = this.factory.state.products[p].rank;
        let hidden = -1;
        for (let i = 0; i < this.board.length; ++i) {
            const c = this.board[i];
            if (c?.kind !== 'seal' || c.product !== p || c.level > rank) continue;
            if (this.visible(i)) return i;
            hidden = i;
        }
        return hidden;
    }

    // The first failed requirement determines the action a player can take.
    // The panel and the final purchase must agree.
    upgradeBlock(p: Product, k: Upgrade): UpgradeBlock | undefined {
        if (!this.unlocked(p, k)) return { code: 'locked', message: '尚未解锁' };
        const info = this.factory.info(p);
        if (k === 'repair') {
            if (info.open) return { code: 'alreadyOpen', message: '已投产' };
            if (p !== this.nextProduct)
                return { code: 'previousLine', message: '请先修复' + productNames[this.nextProduct!] + '机' };
            if (!this.board.includes(null)) return { code: 'boardFull', message: '请为发射器留出一格' };
        } else if (!info.open && k !== 'feed' && k !== 'pack') return { code: 'repair', message: '请先修复设备' };
        const quote = this.quote(p, k);
        if (quote.max) return { code: 'max', message: '已满级' };
        if (k === 'rank') {
            const seal = this.rankSeal(p);
            if (seal >= 0) return {
                code: 'seal',
                message: this.visible(seal) ? '请先解封' + productNames[p] + this.board[seal]!.level + '级'
                    : '请先探索并解封棋盘',
            };
        }
        if (this.cash < quote.cost) return { code: 'cash', message: '还差 ' + numberText(quote.cost - this.cash) + ' 钞票' };
    }

    blocked(p: Product, k: Upgrade): string {
        return this.upgradeBlock(p, k)?.message ?? '';
    }

    buy(p: Product, k: Upgrade): boolean {
        if (this.upgradeBlock(p, k)) return false;
        const quote = this.quote(p, k);
        const slot = k === 'repair' ? emptyNear(this.board, center) : -1;
        if (!this.factory.apply(p, k)) return false;
        this.cash -= quote.cost;

        if (k === 'repair') {
            this.board[slot] = { kind: 'source', product: p, level: 1 };
            this.issueOrders();
        } else if (k === 'rank') {
            const source = this.board.find(c => c?.kind === 'source' && c.product === p);
            if (source) source.level = this.factory.info(p).rank;
        }
        return true;
    }

}
