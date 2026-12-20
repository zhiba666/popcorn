import { Farm, plans } from './farm/Farm';
import { numberText } from './Paint';
import { Factory, PRODUCTS, regularRank } from './workshop/Factory';
import type { PackedItem, Product, Upgrade } from './workshop/Factory';
import {
    center, fireGold, initialBoard, materials, maxGoodsLevel, mergeGold, orders, productNames,
    regularCount, starReward,
} from './Config';
import type { Item, Order } from './Config';
import { Collections, finalUnits } from './collections/Collections';
import { planOrder } from './orders/OrderPlan';
import * as orderProgress from './orders/OrderProgress';
import type { Progress } from './orders/OrderProgress';
import { emptyNear, previewDrag, rememberGoods, visible } from './board/BoardRules';
import type { DragAction } from './board/BoardRules';
import { readSave, restoredDiscoveries, restoredProgress, restoreFarm } from './SaveData';
import type { Save } from './SaveData';

export { orders };
export type { Item, Order, DragAction };
export type RestockUpgrade = 'rank' | 'speed' | 'merge' | 'feed' | 'pack';

export type UpgradeBlock = {
    code: 'locked' | 'collected' | 'materialsReady' | 'alreadyOpen' | 'previousLine' | 'orders'
        | 'boardFull' | 'repair' | 'max' | 'celebration' | 'seal' | 'coins';
    message: string;
};

export class Game {
    private collection = new Collections();
    private discoveries = new Set<string>();
    private progress: Progress = { orderBook: 3 };
    factory = new Factory();
    board = initialBoard();
    private readonly wallet = { coins: 0 };
    get coins() { return this.wallet.coins; }
    set coins(value: number) { this.wallet.coins = value; }
    farm = new Farm(this.wallet);
    depot = materials.map(row=>row.map(()=>0));
    importedFarm = false;
    done: string[] = [];
    sound = true;
    music = true;
    offline = 0;
    lastProductionReward: { seconds: number; added: number } | null = null;
    loadFailed = false;

    constructor(saved?: string, demo?:string | null) {
        if (!saved) {
            if (demo) this.loadFarm(undefined, demo);
            return;
        }
        try {
            const { data, factory, collection } = readSave(saved);
            // Resume the same conveyors online and offline. Retired trays have already settled.
            this.factory = factory;
            this.board = data.board;
            this.collection = collection;
            const before = factory.totalStock;
            this.coins = data.coins + factory.lineRefund;
            this.loadFarm(data, demo);
            this.flushSupplies();
            this.advance(Math.max(0, Date.now() - data.at) / 1000);
            this.offline = factory.totalStock - before;
            this.done = data.done;
            this.openFarmFields();
            this.sound = data.sound;
            this.music = data.music;
            this.progress = restoredProgress(data, this.nextProduct);
            this.issueOrders(true);
            this.discoveries = restoredDiscoveries(data, this.orderList);
        } catch {
            this.loadFailed = true;
        }
    }

    save(): string {
        const data: Save = {
            v: 7, progress: this.progress, farm:this.farm.snapshot(), depot:this.depot,
            collection: this.collection.state,
            // Creator lowers array spread to concat, which doesn't iterate a Set.
            discoveries: Array.from(this.discoveries),
            at: Date.now(), factory: this.factory.state, board: this.board,
            coins: this.coins, done: this.done,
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

    private loadFarm(data: Save | undefined, demo?: string | null) {
        const restored = restoreFarm(data, demo, this.wallet, this.depot);
        this.farm = restored.farm;
        this.depot = restored.depot;
        this.importedFarm = restored.importedFarm;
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
        return orderProgress.orderList(this.progress);
    }

    get nextProduct(): Product | undefined {
        return PRODUCTS.find(p => !this.factory.state.products[p].open);
    }

    repairRequirements(p: Product) { return orderProgress.requirements(p, this.done); }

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
                Number(id.slice(1)) - orderProgress.customerCount(this.done, id[0]))), 0);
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
        const reason=!f.open?'地块未开放':tier>materials[material].length?'缺少'+label:
            cost>this.coins?'还差 '+numberText(cost-this.coins)+' 金币':'';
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
        this.coins-=cost;
        f.level++;
        this.farm.celebration={area:i,start:this.farm.clock};
        this.farm.say(f.plot.house+' · '+f.level+' 级，新增 1 个岗位');
        return true;
    }

    // Prefer the lowest eligible rank. During the celebration, prioritize
    // ingredients missing from the current recipe.
    get suggestedRank(): Product | undefined {
        const open = PRODUCTS.filter(p => this.factory.state.products[p].open && !this.upgradeBlock(p, 'rank'));
        if (!open.length) return;
        open.sort((a, b) => this.factory.state.products[a].rank - this.factory.state.products[b].rank);
        const focus = this.regularDone === regularCount ? this.current()[0] : undefined;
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
        if (!this.upgradeBlock(p, motor)) return motor;
        if (!this.upgradeBlock(p, 'rank')) return 'rank';
    }

    get regularDone(): number {
        return orderProgress.regularDone(this.done);
    }

    unlocked(p: Product, k: Upgrade): boolean {
        if (!PRODUCTS.includes(p)) return false;
        if (k === 'capacity' || k === 'merge' || k === 'speed' || k === 'rank')
            return this.factory.state.products[p].open;
        if (k === 'chance') return this.factory.info(p).rank >= 3;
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
        this.coins += fireGold[level];
        // Goods always take the first tile. A bonus needs a separate tile,
        // but no extra stock, coins or pickup credit.
        if (level >= 3) {
            const extra = emptyNear(this.board, i);
            if (extra >= 0) {
                const bonus = this.collection.roll(this.factory, this.board, product);
                if (bonus) {
                    const item: Item = { kind: 'souvenir', product, level: bonus };
                    this.board[extra] = item;
                    onBonus?.(item, extra);
                }
            }
        }
        rememberGoods(this.discoveries, this.board[target]!);
        return target;
    }

    previewDrag(from: number, to: number): DragAction {
        return previewDrag(this.board, from, to);
    }

    hasCreated(product: number, level: number) {
        return this.discoveries.has(product + ':' + level);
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
                rememberGoods(this.discoveries, this.board[to]!);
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
        return orderProgress.wave(this.progress, this.done, stage);
    }

    get activeWave() {
        return orderProgress.activeWave(this.progress, this.done, this.nextProduct);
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

    productionBonusSeconds(o: Order): number {
        if (!this.current().some(order => order.id === o.id)) return 0;
        return orderProgress.firstDeliveryBonus(this.done, o);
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

    // The first failed requirement determines the action a player can take.
    // Keep this order consistent for the panel, shortcuts and final purchase.
    upgradeBlock(p: Product, k: Upgrade): UpgradeBlock | undefined {
        if (!this.unlocked(p, k)) return { code: 'locked', message: '尚未解锁' };
        if (k === 'chance' && this.souvenirUnits(p) === finalUnits)
            return this.factory.stars(p) === 3 ? { code: 'collected', message: '已集齐' }
                : { code: 'materialsReady', message: '材料已备齐' };
        const info = this.factory.info(p);
        if (k === 'repair') {
            if (info.open) return { code: 'alreadyOpen', message: '已投产' };
            if (p !== this.nextProduct)
                return { code: 'previousLine', message: '请先修复' + productNames[this.nextProduct!] + '机' };
            const todo = this.repairRequirements(p).filter(r => !r.met);
            if (todo.length) return {
                code: 'orders',
                message: p === 1 ? '先完成一张订单' : '先完成 ' + todo.map(r => r.name).join(' 和 '),
            };
            if (!this.board.includes(null)) return { code: 'boardFull', message: '请为发射器留出一格' };
        } else if (!info.open && k !== 'feed' && k !== 'pack') return { code: 'repair', message: '请先修复设备' };
        const quote = this.quote(p, k);
        if (quote.max) return { code: 'max', message: '已满级' };
        if (k === 'rank') {
            if (info.rank === regularRank && this.regularDone < regularCount)
                return { code: 'celebration', message: '庆典开席后可升阶' };
            const seal = this.rankSeal(p);
            if (seal >= 0) return {
                code: 'seal',
                message: this.visible(seal) ? '请先解封' + productNames[p] + this.board[seal]!.level + '级'
                    : '请先探索并解封棋盘',
            };
        }
        if (this.coins < quote.cost) return { code: 'coins', message: '金币不足' };
    }

    blocked(p: Product, k: Upgrade): string {
        return this.upgradeBlock(p, k)?.message ?? '';
    }

    buy(p: Product, k: Upgrade): boolean {
        if (this.upgradeBlock(p, k)) return false;
        const quote = this.quote(p, k);
        const slot = k === 'repair' ? emptyNear(this.board, center) : -1;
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
