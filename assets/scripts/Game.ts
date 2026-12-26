import { BoardSupply, firstDay, counterpart, geneCost, offlineLimit } from './BoardSupply';
import { center, initialBoard, maxGoodsLevel } from './Config';
import type { Item, Order } from './Config';
import { capacityOn, dayOrders, dayReward } from './orders/OrderProgress';
import { emptyNear, previewDrag, visible } from './board/BoardRules';
import type { DragAction } from './board/BoardRules';
import type { FactoryEvents, Upgrade } from './workshop/Factory';
import { Farm } from './farm/Farm';
import { startingCash, startingCoins } from './farm/FarmGrowth';

export { offlineLimit };
import { readSave } from './SaveData';
import type { Save } from './SaveData';

export type { Item, Order, DragAction };
export type Preset = 'start' | 'middle' | 'late' | 'complete';

export class Game {
    private wallet = { coins: startingCoins, cash: startingCash };
    farm = new Farm(this.wallet);
    supply = new BoardSupply(this.farm);
    get factory() { return this.supply; }
    get supplies() { return this.factory.state.supplies; }
    get elapsed() { return this.farm.clock; }
    get coins() { return this.wallet.coins; }
    set coins(value: number) { this.wallet.coins = value; }
    get cash() { return this.wallet.cash; }
    set cash(value: number) { this.wallet.cash = value; }
    speed: 1 | 4 | 16 = 1;
    board = initialBoard();
    warehouse: Item[] = [];
    genes = 0;
    day = 1;
    done: string[] = [];
    sound = true;
    music = true;
    offline = 0;
    loadFailed = false;
    private today = dayOrders(1);
    private accountedAt = 0;

    constructor(saved?: string, defer?: (task: Generator<void>) => void) {
        if (!saved) return;
        try {
            const { data, supply, farm, wallet } = readSave(saved);
            this.flushSupplies(farm, supply);
            this.wallet = wallet;
            this.farm = farm;
            this.supply = supply;
            this.day = data.day;
            this.today = dayOrders(this.day);
            this.board = data.board;
            this.warehouse = data.warehouse;
            this.genes = data.genes;
            this.done = data.done;
            this.sound = data.sound;
            this.music = data.music;
            this.accountedAt = Math.max(data.at, Date.now());
            const seconds = Math.min(offlineLimit, (this.accountedAt - data.at) / 1000);
            const work = this.restoreProduction(seconds);
            if (defer && seconds >= 60) defer(work);
            else for (const _ of work) { /* synchronous host */ }
        } catch {
            this.loadFailed = true;
        }
    }

    save() {
        this.accountedAt = Math.max(this.accountedAt, Date.now());
        const data: Save = {
            v: 10, farm: this.farm.snapshot(), cash: this.cash,
            warehouse: this.warehouse, day: this.day, genes: this.genes,
            at: this.accountedAt, factory: this.supply.state, board: this.board,
            coins: this.coins, done: this.done, sound: this.sound, music: this.music,
        };
        return JSON.stringify(data);
    }

    private flushSupplies(farm = this.farm, factory = this.supply) {
        if (!farm.incoming.some(Boolean)) return;
        factory.deliverSupplies(farm.incoming);
        farm.incoming.fill(0);
    }

    // A queued batch has already reserved all ingredients. Farm deliveries
    // cannot start a job on their own, so each clock can advance exactly once.
    private *restoreProduction(seconds: number) {
        const before = this.supply.totalStock;
        this.supply.advance(seconds);
        yield* this.farm.offline(seconds);
        this.flushSupplies();
        this.offline = this.supply.totalStock - before;
    }

    advance(dt: number, active = false, events?: FactoryEvents) {
        this.advanceTime(dt * this.speed, active, this.speed, events);
    }

    advanceTime(seconds: number, active = false, rate = 1, events?: FactoryEvents) {
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        this.supply.advance(seconds, events);
        for (let rest = seconds; rest > 1e-8;) rest -= this.farm.elapse(rest, active, rate);
        this.flushSupplies();
    }

    static preset(mode: Preset) {
        const g = new Game();
        if (mode === 'start') return g;
        g.day = mode === 'middle' ? 8 : mode === 'late' ? 68 : 100;
        g.today = dayOrders(g.day);
        g.coins = mode === 'middle' ? 1500 : 50000;
        g.genes = mode === 'middle' ? 60 : 150000;
        g.farm.applyPreset(mode === 'middle' ? 1 : mode === 'late' ? 2 : 3);
        g.cash = mode === 'middle' ? 50000 : 600000;
        const s = g.supply;
        s.state.supplies.fill(1000, 0, 8);
        s.state.supplies[8] = 100;
        while (s.next !== undefined && firstDay(s.next) <= g.day) {
            s.expand(s.stageAt(g.day));
            if (!g.build(s.next)) throw Error('预设机器无法建造');
        }
        s.state.supplies[9] = 100;
        s.state.genes.forEach((_, i) => {
            if (s.canModify(i, g.day)) s.state.genes[i] = mode === 'complete' ? 6 : mode === 'late' ? 4 : 2;
        });
        s.seed(32);
        g.clearSeals();
        if (mode === 'complete')
            g.board = g.board.map(c => c?.kind === 'seal' ? null : c);
        return g;
    }

    get orderList() { return this.today; }
    current() { return this.today.filter(o => !this.done.includes(o.id)); }
    get settling() { return this.done.length === this.today.length; }
    get capacity() { return capacityOn(this.day); }
    get warehouseIndex() { return this.board.findIndex(c => c?.kind === 'warehouse'); }
    get orderGold() { return this.today.reduce((n, o) => n + o.gold, 0); }
    reward(day = this.day) {
        const r = dayReward(day);
        if (!this.supply.maxed || !r.genes) return r;
        const gold = dayOrders(day).reduce((sum, o) => sum + o.gold, 0);
        return { ...r, genes: 0, gold: Math.max(gold, r.gold) };
    }
    // The last delivery locks the board. Only this transition pays the daily bonus.
    confirmDay() {
        if (!this.settling || !Number.isSafeInteger(this.day + 1)) return false;
        const r = this.reward();
        if (!Number.isSafeInteger(this.coins + r.gold) || !Number.isSafeInteger(this.genes + r.genes)) return false;
        this.coins += r.gold;
        this.genes += r.genes;
        this.day++;
        this.done = [];
        this.today = dayOrders(this.day);
        this.supply.expand(this.supply.stageAt(this.day));
        return true;
    }

    sourceFor(p: number) {
        return this.board.findIndex(c => c?.kind === 'source' && c.product % 6 === p % 6);
    }
    get deepCount() { return this.supply.state.open.slice(2, 14).filter(Boolean).length; }
    get freeBuild() { return !this.supply.state.open[2]; }
    get blueprint() {
        const id = this.supply.next;
        return id !== undefined && firstDay(id) <= this.day ? id : undefined;
    }
    build(id: number) {
        if (this.settling || id !== this.blueprint) return false;
        const p = id - 2;
        const needsCell = p >= 0 && this.sourceFor(p) < 0;
        const slot = !needsCell ? -1 : this.board[center] ? emptyNear(this.board, center) : center;
        if (needsCell && slot < 0) return false;
        if (id >= 2 && this.deepCount === 10)
            this.supply.expand(3);
        if (!this.supply.build(id)) return false;
        if (needsCell) this.board[slot] = {kind: 'source', product: p, level: 1};
        return true;
    }
    upgrade(id: number, type: Upgrade) {
        const cost = this.supply.cost(id, type);
        if (this.settling || !Number.isSafeInteger(cost) || cost > this.coins || !this.supply.apply(id, type)) return false;
        this.coins -= cost;
        return true;
    }
    modify(flavour: number) {
        if (this.settling || !this.supply.canModify(flavour, this.day)) return false;
        const ranks = this.supply.state.genes, cost = geneCost[ranks[flavour] - 1];
        if (!cost || cost > this.genes) return false;
        this.genes -= cost;
        ranks[flavour]++;
        this.clearSeals();
        return true;
    }
    private clearSeals() {
        this.board.forEach((c, i) => {
            if (c?.kind === 'seal' && c.level < this.supply.state.genes[c.product % 6]) this.board[i] = null;
        });
    }

    takeWarehouse(slot: number): number {
        if (this.settling || !Number.isInteger(slot) || slot < 0 || slot >= this.warehouse.length) return -1;
        const origin = this.warehouseIndex;
        if (origin < 0) return -1;
        const tile = emptyNear(this.board, origin);
        if (tile < 0) return -1;
        this.board[tile] = this.warehouse.splice(slot, 1)[0];
        return tile;
    }

    visible(i: number) { return visible(this.board, i, this.day); }

    switchSource(i: number) {
        const source = this.board[i];
        if (this.settling || source?.kind !== 'source') return false;
        const other = counterpart(source.product);
        if (!this.supply.info(other).open) return false;
        source.product = other;
        return true;
    }

    fire(i: number) {
        const source = this.board[i];
        if (this.settling || source?.kind !== 'source') return -1;
        const target = emptyNear(this.board, i);
        if (target < 0) return -1;
        const level = this.supply.take(source.product);
        if (!level) return -1;
        this.board[target] = { kind: 'goods', product: source.product, level };
        return target;
    }

    previewDrag(from: number, to: number): DragAction {
        return this.settling ? '' : previewDrag(this.board, from, to, this.warehouse.length, this.day, this.capacity);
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
            this.board[to] = { ...a, level: a.level + 1 };
        } else {
            this.board[from] = this.board[to];
            this.board[to] = a;
        }
        return action;
    }

    discard(i: number) {
        if (this.settling || this.board[i]?.kind !== 'goods') return false;
        this.board[i] = null;
        return true;
    }
    canSupply(order: Order) { return order.needs.every(n => this.supply.state.open[n.product + 2]); }

    // Reserve exact matches first. A higher grade can replace a single lower one,
    // starting with the smallest usable surplus and never looking in storage.
    allocations(needs: Order['needs']) {
        const used = new Set<number>(), rows = needs.map(() => [] as number[]);
        const fill = (i: number, level: number) => {
            const n = needs[i];
            for (let j = 0; j < this.board.length && rows[i].length < n.count; ++j) {
                const c = this.board[j];
                if (c?.kind !== 'goods' || c.product !== n.product || c.level !== level || used.has(j)) continue;
                used.add(j);
                rows[i].push(j);
            }
        };
        needs.forEach((n, i) => fill(i, n.level));
        needs.forEach((n, i) => {
            for (let level = n.level + 1; level <= maxGoodsLevel && rows[i].length < n.count; level++)
                fill(i, level);
        });
        return rows;
    }

    private match(id: string) {
        const order = this.current().find(o => o.id === id);
        if (!order || !this.canSupply(order)) return;
        const rows = this.allocations(order.needs);
        if (rows.every((row, i) => row.length === order.needs[i].count)) return { order, cells: rows.flat() };
    }
    ready(o: Order) { return !!this.match(o.id); }

    deliver(o: Order) {
        const match = this.match(o.id);
        if (!match || !Number.isSafeInteger(this.coins + match.order.gold)) return false;
        for (const i of match.cells) this.board[i] = null;
        this.done.push(match.order.id);
        this.coins += match.order.gold;
        return true;
    }

    // Debug only. Preserve every unrelated tile, even when space runs out.
    prepareTicket(order: Order) {
        const current = this.current().find(o => o.id === order.id);
        if (!current || !this.canSupply(current)) return false;
        const rows = this.allocations(current.needs);
        const missing = current.needs.filter((_, i) => !rows[i].length);
        if (!missing.length || missing.length > this.board.filter(c => !c).length) return false;
        for (const {product, level} of missing)
            this.board[emptyNear(this.board, center)] = { kind: 'goods', product, level };
        return true;
    }
}
