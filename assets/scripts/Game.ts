import { Farm, plans } from './Farm';
import { Factory, maxRank, PRODUCTS, regularRank } from './Factory';
import type { FactorySave, PackedItem, Product, Upgrade } from './Factory';
import {
    center, columns, fireGold, initialBoard, materials, maxGoodsLevel, mergeGold, orders, productNames,
    arrivals, orderWave, priorOrders, productionReward, regularCount, secondOrders, starReward, thresholdsFor,
} from './Config';
import type { Item, Order } from './Config';
import { Collections, finalUnits } from './Collections';
import { planOrder } from './OrderPlan';
import type { CollectionSave } from './Collections';

export { orders };
export type { Item, Order };
export type DragAction = 'move' | 'swap' | 'merge' | 'unseal' | '';
export type RestockUpgrade = 'rank' | 'speed' | 'merge' | 'feed' | 'pack';

interface Progress {
    // Only grades that could ever need substituting must be pinned.
    issued?: Record<string, number[]>;
    orderBook?: 2 | 3;
    // Existing shops keep access to every wave they already had open.
    openThrough?: number;
}

const repairGates: string[][][] = [
    [], [], [['R4'], ['F3']], [['N4', 'H4']], [['T6', 'G6']], [['U4'], ['V3']],
];

function requirements(p: Product, done: string[]): { ids: readonly string[]; name: string; met: boolean }[] {
    if (p === 1) return [{ ids: [], name: '完成首次交付', met: !!done.length }];
    return repairGates[p].map(ids => ({ ids, name: ids.join(' 或 '), met: ids.some(id => done.includes(id)) }));
}

type Save = {
    collection?: CollectionSave;
    discoveries?: string[];
    tracked?: string;
    at: number;
    factory: FactorySave;
    board: (Item | null)[];
    coins: number;
    parts?: number[]; // Only pre-v6 saves have this field.
    done: string[];
    sound: boolean;
    music: boolean;
} & (
    | { v: 6; progress: Progress; farm: ReturnType<Farm['snapshot']>; depot: number[][] }
    | { v: 1 }
    | { v: 2 | 5; progress: Progress & { lateParts?: boolean; feastGranted?: boolean } }
    | { v: 3; progress: { trialParts?: boolean } }
    | { v: 4; progress: Progress & { graduated?: boolean; lateParts?: boolean; feastGranted?: boolean } }
);

function unsigned(value: number): boolean {
    return Number.isSafeInteger(value) && value >= 0;
}

function followsChain(id: string, done: string[]): boolean {
    const step = Number(id.slice(1));
    return step === 1 || done.includes(id[0] + (step - 1));
}

function validProgress(data: Save, factory: Factory): boolean {
    if (data.v === 1) return true;
    if (!data.progress || typeof data.progress !== 'object' || Array.isArray(data.progress)) return false;
    const optionalFlag = (v?: boolean) => v === undefined || typeof v === 'boolean';
    if (data.v === 3) return optionalFlag(data.progress.trialParts);
    const p = data.progress;
    if (p.issued !== undefined && (!p.issued || typeof p.issued !== 'object' || Array.isArray(p.issued) ||
        !Object.entries(p.issued).every(([id, levels]) => {
            const order = orders.find(o => o.id === id);
            return order && Array.isArray(levels) && levels.length === order.needs.length &&
                levels.every((l, i) => unsigned(l) && l >= order.needs[i].level &&
                    l <= Math.max(order.needs[i].level, factory.state.products[order.needs[i].product].rank));
        }))) return false;
    return (p.orderBook === undefined || p.orderBook === 2 || p.orderBook === 3)
        && (p.openThrough === undefined || (unsigned(p.openThrough) && p.openThrough < PRODUCTS.length));
}

function restoredProgress(data: Save): Progress {
    if (data.v === 1) return {};
    if (data.v === 3) {
        const { feed, pack, products } = data.factory;
        const invested = feed || pack || products.some((w, p) =>
            w.speed || w.capacityLevel || w.rank > 1 || ('held' in w ? w.held.length > (p === 0 ? 1 : 0) : w.mergeSpeed || (w.open && p !== 0)));
        if (!data.done.length && !invested) return { orderBook: 3 };
        return {};
    }
    // Copy only order state. Old saves may contain unrelated, retired flags.
    const { issued, openThrough, orderBook } = data.progress;
    const progress: Progress = { issued, openThrough, orderBook };
    if (data.v === 4 && !data.progress.lateParts && (data.progress.graduated === false || orderBook === 2)
        && data.done.every(id => orders.some(o => o.id === id && o.stage < 2)))
        progress.orderBook = 3;
    return progress;
}

function validSave(data: Save, factory: Factory): boolean {
    if (![1, 2, 3, 4, 5, 6].includes(data.v) || !validProgress(data, factory)
        || !data.factory || !unsigned(data.at) || !unsigned(data.coins) || !unsigned(data.coins + factory.lineRefund)
        || typeof data.music !== 'boolean' || typeof data.sound !== 'boolean'
        || (data.v!==6 && (!Array.isArray(data.parts) || data.parts.length!==5 || !data.parts.every(unsigned)))
        || (data.v===6 && (!('supplies' in data.factory) || !Array.isArray(data.depot) ||
            data.depot.length!==materials.length || !data.depot.every((r,i)=>Array.isArray(r) &&
                r.length===materials[i].length && r.every(unsigned))))
        || !Array.isArray(data.done) || data.done.length > orders.length) return false;

    const original = initialBoard();
    if (!Array.isArray(data.board) || data.board.length !== original.length) return false;
    const products = PRODUCTS.map(p => factory.info(p));
    if (data.done.length < regularCount && products.some(w => w.rank > regularRank)) return false;
    const sources = PRODUCTS.map(() => 0);
    for (let i = 0; i < data.board.length; i++) {
        const item = data.board[i];
        if (item === null) continue;
        if (item.kind === 'building') {
            if (data.v!==6 || !unsigned(item.product) || !unsigned(item.level) || !materials[item.product]?.[item.level-1]) return false;
        } else if (item.kind === 'seal') {
            const seal = original[i];
            if (seal?.kind !== 'seal' || item.product !== seal.product || item.level !== seal.level) return false;
        } else {
            if (!unsigned(item.product) || !products[item.product]?.open
                || !unsigned(item.level) || item.level < 1 || item.level > maxGoodsLevel) return false;
            if (item.kind === 'source') {
                if (item.level !== products[item.product].rank) return false;
                sources[item.product]++;
            } else if (item.kind === 'souvenir') {
                if (products[item.product].rank < 3 || item.level > 6) return false;
            } else if (item.kind !== 'goods') return false;
        }
    }
    if (PRODUCTS.some(p => sources[p] !== Number(products[p].open)
        || (products[p].open && requirements(p, data.done).some(r => !r.met)))) return false;
    return data.done.every((id, i) => {
        const order = orders.find(o => o.id === id);
        return order && (order.stage === PRODUCTS.length ? i >= regularCount : products[order.stage].open)
            && order.needs.every(n => products[n.product].open)
            && data.done.indexOf(id) === i && followsChain(id, data.done.slice(0, i));
    });
}

export class Game {
    private collection = new Collections();
    private discoveries = new Set<string>();
    private progress: Progress = { orderBook: 3 };
    factory = new Factory();
    board = initialBoard();
    coins = 0;
    farm = new Farm();
    depot = materials.map(row=>row.map(()=>0));
    importedFarm = false;
    done: string[] = [];
    tracked?: string;
    sound = true;
    music = true;
    offline = 0;
    lastProductionReward: { seconds: number; added: number } | null = null;
    loadFailed = false;

    constructor(saved?: string, demo?:string | null) {
        if (!saved) {
            if(demo)this.importFarm(demo);
            return;
        }
        try {
            const data: Save = JSON.parse(saved);
            const factory = new Factory(data.factory);
            const collection = new Collections(data.collection);
            if (!validSave(data, factory) || data.collection === null || !collection.restore(factory, data.board)) {
                this.loadFailed = true;
                return;
            }
            // Resume the same conveyors online and offline. Retired trays have already settled.
            this.factory = factory;
            this.board = data.board;
            this.collection = collection;
            const before = factory.totalStock;
            if(data.v===6) {
                this.farm=Farm.load(data.farm);
                this.depot=data.depot;
            } else {
                if(demo)this.importFarm(demo);
                // Backfill deliveries once. Existing machine ranks and gold are untouched.
                for(const o of orders) if(data.done.includes(o.id)) this.depot[o.material][0]+=o.amount;
            }
            this.flushSupplies();
            this.advance(Math.max(0, Date.now() - data.at) / 1000);
            this.offline = factory.totalStock - before;
            this.coins = data.coins + factory.lineRefund;
            this.done = data.done;
            this.openFarmFields();
            this.sound = data.sound;
            this.music = data.music;
            this.progress = restoredProgress(data);
            // Check the saved book before migration so previously visible customers stay available.
            const beforeWaves = (data.v !== 4 && data.v !== 5 && data.v !== 6) || data.progress.orderBook !== 3;
            if (beforeWaves && this.progress.openThrough === undefined)
                this.progress.openThrough = Math.max(0, (this.nextProduct ?? PRODUCTS.length) - 1);
            this.issueOrders(true);
            if (this.current().some(o => o.id === data.tracked)) this.tracked = data.tracked;
            if (Array.isArray(data.discoveries)) {
                for (const key of data.discoveries) {
                    if (typeof key !== 'string' || !/^[0-5]:[1-9]\d*$/.test(key)) continue;
                    const level = Number(key.slice(2));
                    if (level >= 6 && level <= maxGoodsLevel) this.discoveries.add(key);
                }
            }
            // Some Creator builds saved a Set as [{}]. Recover only what the
            // board and completed orders can establish, as for pre-discovery saves.
            if (!Array.isArray(data.discoveries) || (data.discoveries.length > 0 && !this.discoveries.size)) {
                for (const c of this.board) if (c?.kind === 'goods') this.remember(c);
                for (const o of this.orderList) if (this.done.includes(o.id))
                    for (const n of o.needs) this.remember(n);
            }
        } catch {
            this.loadFailed = true;
        }
    }

    save(): string {
        const data: Save = {
            v: 6, progress: this.progress, farm:this.farm.snapshot(), depot:this.depot,
            collection: this.collection.state,
            // Creator lowers array spread to concat, which doesn't iterate a Set.
            discoveries: Array.from(this.discoveries),
            at: Date.now(), factory: this.factory.state, board: this.board,
            coins: this.coins, done: this.done, tracked: this.tracked,
            sound: this.sound, music: this.music,
        };
        return JSON.stringify(data);
    }

    get canCollect() { return this.factory.state.products.some(w => w.rank >= 3); }
    get collected() { return PRODUCTS.reduce<number>((n, p) => n + this.factory.stars(p), 0); }
    guaranteedDrops(p: Product) { return this.collection.state.guaranteed[p]; }
    pendingCount(p: Product) { return this.collection.state.waiting?.filter(d => d.product === p).length ?? 0; }
    nextDropLevel(p: Product) { return this.collection.nextLevel(this.factory, this.board, p); }
    souvenirUnits(p: Product) { return this.collection.total(this.factory, this.board, p); }

    orderGold(order: Order) {
        return Math.round(order.gold * (100 + this.factory.bonus(0)) / 100);
    }

    mergeReward(level: number) {
        return Math.round(mergeGold[level] * (100 + this.factory.bonus(level >= 9 ? 5 : 2)) / 100);
    }

    private importFarm(raw:string) {
        try { this.farm=Farm.fromDemo(raw);this.importedFarm=true; }
        catch { this.farm.say('旧农庄未能读取，原存档仍保留'); }
    }

    flushSupplies() {
        if (!this.farm.incoming.some(Boolean)) return;
        this.factory.deliverSupplies(this.farm.incoming);
        this.farm.incoming.fill(0);
    }

    advance(seconds:number, packed?:PackedItem[], active=false):void {
        if(!Number.isFinite(seconds) || seconds<=0)return;
        this.flushSupplies();
        // Skip dormant time in one step, but interleave all actual worker shipments.
        while(seconds>1e-8) {
            const dt=this.farm.elapse(seconds,this.factory.state.supplies,active,seconds>60 && this.factory.idle);
            const start=packed?.length ?? 0;
            this.factory.advance(dt,packed);
            seconds-=dt;
            if(packed)for(let j=start;j<packed.length;j++)packed[j].secondsAgo+=seconds;
            this.flushSupplies();
        }
    }

    get orderList(): Order[] {
        if (this.progress.orderBook === 3) return orders;
        return this.progress.orderBook === 2 ? secondOrders : priorOrders;
    }

    get nextProduct(): Product | undefined {
        return PRODUCTS.find(p => !this.factory.state.products[p].open);
    }

    repairRequirements(p: Product) { return requirements(p, this.done); }

    // A line's order milestones open its crop even before the player buys the repair.
    openFarmFields() {
        const next=this.nextProduct;
        for(const p of PRODUCTS) {
            if(p===0)continue;
            if(this.factory.state.products[p].open || (p===next && this.repairRequirements(p).every(r=>r.met)))
                this.farm.fields[p+1].open=true;
        }
    }

    // Front-load the neighbourhood subsidy on meeting the recipe requirements.
    // Keep the old catch-up discount when it is larger, including a free repair.
    quote(p: Product, k: Upgrade) {
        const quote = this.factory.quote(p, k);
        let funded = 0, budget = quote.cost;
        if (k === 'repair' && p >= 2 && p === this.nextProduct) {
            const left = this.orderList.filter(o => o.stage < p && !this.done.includes(o.id)).length;
            const remaining = this.repairRequirements(p).filter(r => !r.met);
            const required = remaining.reduce((sum, route) => sum + Math.min(...route.ids.map(id =>
                Number(id.slice(1)) - this.done.filter(done => done[0] === id[0]).length)), 0);
            // The first new flavour has the smallest cash reserve at its gate.
            const quarters = p === 2 ? 3 : 2;
            funded = quote.cost * Math.max(remaining.length ? 0 : quarters, 4 - left) / 4;
            // Finishing the shortest qualifying route can itself earn a larger
            // grant. Show the maximum payable then, without crediting it now.
            budget = quote.cost * Math.max(0, Math.min(4 - quarters, left - required)) / 4;
        }
        return { ...quote, cost: quote.cost - funded, funded, budget };
    }

    get storedMaterials() { return this.depot.reduce((total,row)=>total+row.reduce((a,b)=>a+b,0),0); }

    withdraw(product:number,level:number) {
        const row=this.depot[product], index=this.emptyNear(center);
        if(index<0 || !row?.[level-1])return -1;
        row[level-1]--;
        this.board[index]={kind:'building',product,level};
        return index;
    }

    stow(i:number) {
        const a=this.board[i];
        if(a?.kind!=='building')return false;
        this.depot[a.product][a.level-1]++;
        this.board[i]=null;
        return true;
    }

    // A higher tier can pay with change. Over-merging must not strand finite order rewards.
    construction(i:number) {
        const f=this.farm.fields[i], cost=f.plot.cost[f.level]||0, plan=plans[f.level];
        if(!plan)return {cost,reason:'建筑已满级',label:'已满级',tier:0};
        const {level,material}=plan;
        let tier=level;
        while(tier<=materials[material].length && !this.depot[material][tier-1] &&
            !this.board.some(a=>a?.kind==='building' && a.product===material && a.level===tier))tier++;
        const label=materials[material][level-1];
        const reason=f.brush.length?'先清理门前的灌木':tier>materials[material].length?'还需合成'+label:
            cost>this.farm.coins?'还差 '+(cost-this.farm.coins)+' 农庄币':'';
        return {cost,reason,label,tier};
    }

    buildFarm(i:number) {
        const station=this.farm.station;
        if(station?.area!==i||station.action!=='build')return false;
        const {cost,reason,tier}=this.construction(i);
        if(reason)return false;
        const f=this.farm.fields[i], {level,material}=plans[f.level];
        const row=this.depot[material];
        const cell=this.board.findIndex(a=>a?.kind==='building' && a.product===material && a.level===tier);
        if(cell>=0)this.board[cell]=null;
        else row[tier-1]--;
        for(let j=tier-2;j>=level-1;j--)row[j]++;
        this.farm.coins-=cost;
        f.level++;
        this.farm.celebration={area:i,start:this.farm.clock};
        this.farm.say(f.plot.house+' · '+f.level+' 级，新增 1 个岗位');
        return true;
    }

    // Keep the player's recipe and the lowest eligible rank first. For tied
    // machines, prefer the ingredient that cannot be made from current stock.
    get suggestedRank(): Product | undefined {
        const open = PRODUCTS.filter(p => this.factory.state.products[p].open && !this.blocked(p, 'rank'));
        if (!open.length) return;
        open.sort((a, b) => this.factory.state.products[a].rank - this.factory.state.products[b].rank);
        const focus = this.tracked ? this.orderList.find(o => o.id === this.tracked)
            : this.regularDone === regularCount ? this.current()[0] : undefined;
        if (!focus) return open[0];
        const wanted = open.filter(p => focus.needs.some(n => n.product === p && n.count > this.count(p, n.level)));
        if (wanted.length < 2) return wanted[0] ?? open[0];
        const rank = this.factory.state.products[wanted[0]].rank;
        const rows = planOrder(this, focus).rows;
        return wanted.find(p => this.factory.state.products[p].rank === rank &&
            rows.some(r => r.product === p && r.missing)) ?? wanted[0];
    }

    rankBenefit(p: Product) {
        const rank = this.factory.info(p).rank;
        const level = Math.min(maxGoodsLevel, Math.max(6, rank + 4));
        const shots = 2 ** (level - rank);
        return '从零做 1 份 ' + level + ' 级，合成 ' + (shots - 1) + ' → ' + (shots / 2 - 1) + ' 次';
    }

    // Brief pauses in a single chamber are part of its ordinary cycle.
    // For multiple missing bags compare sustained supply, cooking and merging.
    restockOffer(p: Product, missing: number): RestockUpgrade | undefined {
        if (missing <= 1) return;
        const motor = this.factory.restockMotor(p);
        if (!motor) return;
        if (!this.blocked(p, motor)) return motor;
        if (!this.blocked(p, 'rank')) return 'rank';
    }

    get regularDone(): number {
        return this.done.filter(id => id[0] !== 'J').length;
    }

    unlocked(p: Product, k: Upgrade): boolean {
        if (!PRODUCTS.includes(p)) return false;
        if (k === 'capacity' || k === 'merge' || k === 'speed' || k === 'rank')
            return this.factory.state.products[p].open;
        if (k === 'chance') return this.factory.info(p).rank >= 3;
        return true;
    }

    visible(i: number): boolean {
        const b = this.board;
        if (b[i] === undefined) return false;
        if (b[i]?.kind !== 'seal') return true;
        return (i >= columns && b[i - columns]?.kind !== 'seal')
            || (i + columns < b.length && b[i + columns]?.kind !== 'seal')
            || (i % columns !== 0 && b[i - 1]?.kind !== 'seal')
            || (i % columns !== columns - 1 && b[i + 1]?.kind !== 'seal');
    }

    // Prefer the closest empty tile, breaking ties from top left to bottom right.
    private emptyNear(origin: number): number {
        let nearest = -1;
        let distance = Infinity;
        for (let i = 0; i < this.board.length; i++) {
            if (this.board[i] !== null) continue;
            const dx = i % columns - origin % columns;
            const dy = Math.floor(i / columns) - Math.floor(origin / columns);
            const d = dx * dx + dy * dy;
            if (d < distance) {
                nearest = i;
                distance = d;
            }
        }
        return nearest;
    }

    fire(i: number, onBonus?: (item: Item, index: number) => void): number {
        const source = this.board[i];
        if (source?.kind !== 'source') return -1;
        const target = this.emptyNear(i);
        const product = source.product as Product;
        if (target < 0 || !this.factory.take(product)) return -1;
        const { rank: level } = this.factory.info(product);
        this.board[target] = { kind: 'goods', product, level };
        this.coins += fireGold[level];
        // Goods always take the first tile. A bonus needs a separate tile,
        // but no extra stock, coins or pickup credit.
        if (level >= 3) {
            const extra = this.emptyNear(i);
            if (extra >= 0) {
                const bonus = this.collection.roll(this.factory, this.board, product);
                if (bonus) {
                    const item: Item = { kind: 'souvenir', product, level: bonus };
                    this.board[extra] = item;
                    onBonus?.(item, extra);
                }
            }
        }
        this.remember(this.board[target]!);
        return target;
    }

    previewDrag(from: number, to: number): DragAction {
        const a = this.board[from];
        const b = this.board[to];
        if (!a || a.kind === 'seal' || from === to || b === undefined) return '';
        if (b?.kind === 'seal' && !this.visible(to)) return '';
        if(a.kind==='building' && b?.kind==='building' && a.product===b.product &&
            a.level===b.level && a.level<materials[a.product].length)return 'merge';
        if (a.kind === 'souvenir' && b?.kind === 'souvenir' && a.product === b.product &&
            a.level === b.level) return 'merge';
        if (a.kind === 'goods' && (b?.kind === 'goods' || b?.kind === 'seal')
            && a.product === b.product && a.level === b.level) {
            if (a.level >= maxGoodsLevel) return '';
            return b.kind === 'seal' ? 'unseal' : 'merge';
        }
        if (b?.kind === 'seal') return '';
        return b ? 'swap' : 'move';
    }

    // Warn only when a move would lower the amount credited to a live order.
    // A visible seal consumes one movable item, an ordinary merge consumes two.
    orderLoss(from: number, to: number, order?: Order) {
        if (!order || this.board[from]?.kind !== 'goods') return;
        const action = this.previewDrag(from, to);
        if (action !== 'merge' && action !== 'unseal') return;
        const { product, level } = this.board[from]!;
        if (!order.needs.some(n => n.product === product && n.level <= level)) return;
        const next = this.board.slice();
        next[from] = null;
        next[to] = { kind: 'goods', product, level: level + 1 };
        const before = this.allocations(order.needs), after = this.allocations(order.needs, next);
        const row = before.findIndex((cells, i) => cells.length > after[i].length);
        if (row >= 0) return { order, need: order.needs[row], before: before[row].length, after: after[row].length, action };
    }

    hasCreated(product: number, level: number) {
        return this.discoveries.has(product + ':' + level);
    }

    private remember(item: { product: number; level: number }) {
        if (item.level >= 6) this.discoveries.add(item.product + ':' + item.level);
    }

    drag(from: number, to: number): DragAction {
        const action = this.previewDrag(from, to);
        if (!action) return '';
        const a = this.board[from]!;
        if (action === 'merge' || action === 'unseal') {
            this.board[from] = null;
            const level = a.level + 1;
            if(a.kind==='building')this.board[to]={...a,level};
            else if (a.kind === 'souvenir') {
                const product = a.product as Product;
                this.board[to] = level === 7 ? null : { kind: 'souvenir', product, level };
                if (level >= 5) this.factory.collect(product, level - 4);
            } else {
                this.board[to] = { kind: 'goods', product: a.product, level };
                this.remember(this.board[to]!);
                this.coins += this.mergeReward(level);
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
        const waves = arrivals.filter(a => a.stage === stage);
        const pending = stage <= (this.progress.openThrough ?? 0) ? -1 :
            waves.findIndex(a => !a.after.some(id => this.done.includes(id)));
        return { index: pending < 0 ? waves.length : pending, total: waves.length + 1, after: waves[pending]?.after };
    }

    get activeWave() {
        const stage = (this.nextProduct ?? PRODUCTS.length) - 1;
        return { stage, ...this.wave(stage) };
    }

    waveLocked(order: Order) {
        const { stage, index } = this.activeWave;
        return order.stage === stage && orderWave(order.id) > index;
    }

    // Adjust a newly opened ticket once. A promotion may never rewrite an
    // existing ticket, even after reloading. Current high-tier recipes need
    // no overrides because they already exceed their stage's maximum output.
    private issueOrders(restoring = false) {
        const issued = this.progress.issued ?? {};
        for (const id of Object.keys(issued)) if (this.done.includes(id)) delete issued[id];
        for (const o of this.availableOrders()) {
            if (issued[o.id] || o.needs.every(n => n.level >= (o.stage === PRODUCTS.length ? maxRank : regularRank))) continue;
            issued[o.id] = o.needs.map(n => restoring ? n.level : this.issueLevel(n.product, n.level));
        }
        if (Object.keys(issued).length) this.progress.issued = issued;
        else delete this.progress.issued;
    }

    private issueLevel(product: number, level: number) {
        return Math.max(level, this.factory.state.products[product].rank);
    }

    current(): Order[] {
        const list = this.availableOrders(), issued = this.progress.issued;
        if (!issued) return list;
        return list.map(order => {
            const levels = issued[order.id];
            if (!levels || order.needs.every((n, i) => n.level === levels[i])) return order;
            return { ...order, needs: order.needs.map((n, i) => ({ ...n, level: levels[i] })) };
        });
    }

    private availableOrders(): Order[] {
        const { stage: active, index: wave } = this.activeWave;
        const celebration = this.regularDone === regularCount;
        // Reaching the next repair gate always opens all preceding waves.
        return this.orderList.filter(o => (o.stage === PRODUCTS.length ? celebration : o.stage <= active)
            && (o.stage !== active || orderWave(o.id) <= wave)
            && !this.done.includes(o.id) && followsChain(o.id, this.done));
    }

    count(product: number, level: number): number {
        let total = 0;
        for (const cell of this.board) {
            if (cell?.kind === 'goods' && cell.product === product && cell.level === level) total++;
        }
        return total;
    }

    stars(customer: string): number {
        const completed = this.done.filter(id => id[0] === customer).length;
        return thresholdsFor(customer).filter(threshold => completed >= threshold).length;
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
    allocations(needs: Order['needs'], board = this.board) {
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

    productionBonusSeconds(o: Order): number {
        if (!this.current().some(order => order.id === o.id)) return 0;
        // Existing saves already record first deliveries in chronological order.
        const customers = new Set(this.done.map(id => id[0]));
        if (customers.has(o.id[0]) || customers.size >= productionReward.customers) return 0;
        return productionReward.seconds;
    }

    deliver(o: Order): boolean {
        const match = this.match(o.id);
        if (!match) return false;
        const { order, cells } = match;
        const customer = order.id[0];
        const before = this.stars(customer);
        const seconds = this.productionBonusSeconds(order);
        for (const i of cells) this.board[i] = null;
        this.done.push(order.id);
        this.openFarmFields();
        if (this.tracked === order.id) this.tracked = undefined;
        const after = this.stars(customer);
        this.coins += this.orderGold(order) + (after > before ? starReward(customer, after) : 0);
        this.depot[order.material][0]+=order.amount;
        this.issueOrders();
        this.lastProductionReward = null;
        if (seconds) {
            const stock = this.factory.totalStock;
            this.factory.advance(seconds);
            this.lastProductionReward = { seconds, added: this.factory.totalStock - stock };
        }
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

    blocked(p: Product, k: Upgrade): string {
        if (!this.unlocked(p, k)) return '尚未解锁';
        if (k === 'chance' && this.souvenirUnits(p) === finalUnits)
            return this.factory.stars(p) === 3 ? '已集齐' : '材料已备齐';
        const info = this.factory.info(p);
        if (k === 'repair') {
            if (info.open) return '已投产';
            if (p !== this.nextProduct) return '请先修复' + productNames[this.nextProduct!] + '机';
            const todo = this.repairRequirements(p).filter(r => !r.met);
            if (todo.length) return p === 1 ? '先完成一张订单' : '先完成 ' + todo.map(r => r.name).join(' 和 ');
            if (!this.board.includes(null)) return '请为发射器留出一格';
        } else if (!info.open && k !== 'feed' && k !== 'pack') return '请先修复设备';
        const quote = this.quote(p, k);
        if (quote.max) return '已满级';
        if (k === 'rank') {
            if (info.rank === regularRank && this.regularDone < regularCount) return '庆典开席后可升阶';
            const seal = this.rankSeal(p);
            if (seal >= 0) return this.visible(seal)
                ? '请先解封' + productNames[p] + this.board[seal]!.level + '级'
                : '请先探索并解封棋盘';

        }
        return this.coins < quote.cost ? '金币不足' : '';
    }

    buy(p: Product, k: Upgrade): boolean {
        if (this.blocked(p, k)) return false;
        const quote = this.quote(p, k);
        const slot = k === 'repair' ? this.emptyNear(center) : -1;
        if (!this.factory.apply(p, k)) return false;
        this.coins -= quote.cost;

        if (k === 'repair') {
            this.board[slot] = { kind: 'source', product: p, level: 1 };
            this.openFarmFields();
            this.issueOrders();
        } else if (k === 'rank') {
            const source = this.board.find(c => c?.kind === 'source' && c.product === p);
            if (source) source.level = this.factory.info(p).rank;
        }
        return true;
    }

}
