import { crops, productNames } from '../Config';
import { migrateFactory } from './FactoryLegacy';
import type { LegacyFactory } from './FactoryLegacy';

export type Product = 0 | 1 | 2 | 3 | 4 | 5;
export type Upgrade = 'repair' | 'speed' | 'merge' | 'feed' | 'pack' | 'rank' | 'capacity' | 'chance';
export type Motor = 'speed' | 'merge' | 'feed' | 'pack';
export type Device = 'machine' | 'merger' | 'feed' | 'pack' | 'store' | 'repair';

export const PRODUCTS: Product[] = [0, 1, 2, 3, 4, 5];
export const SOUVENIR_BONUS = [0, 5, 10, 20] as const;
export const DROP_CHANCE = [30, 45, 65, 85] as const;
export const startingStock = 8;
export const regularRank = 6;
export const maxRank = regularRank + 1;
export const RAW_SLOTS = 16;
export const OUTPUT_SLOTS = 4;
export const SPINE_SLOTS = [2, 8, 8] as const;  // near the packer first
// Each junction merges its two local outputs with the upstream collector.
// Give every active flavour a turn when all three approaches are saturated.
const ROTATION = [[0, 2, 2, 1, 2, 2], [0, 2, 1, 2], [0, 1]];
const EPS = 1e-8;
// Even if every position belonged to one flavour, the next raw piece
// cannot overbook a warehouse with more than this many remaining slots.
const MAX_OUTPUT = OUTPUT_SLOTS + SPINE_SLOTS.reduce<number>((a, b) => a + b, 0) + 2; // chamber + packer
const MAX_WIP = RAW_SLOTS + MAX_OUTPUT + 3; // feeding, fed, cooking

export function dropLevel(rank: number) { return Math.min(4, Math.max(0, rank - 2)); }
export function ingredients(rank: number) { return 2 ** (rank - 1); }
export function displaySeconds(n: number) { return Math.round(n * 100) / 100; }

// Feed and cook one base piece. A single chamber cycle consumes 2^(rank-1)
// pieces and produces one item. The packer works on one such item per turn.
// Old motor ratings are only used to recover elapsed work in version 5 saves.
const V5_RATES = {
    speed: [30, 54, 76, 105, 144, 195, 260, 340, 440, 565, 720, 900],
    merge: [34, 84, 116, 160, 220, 300, 415, 565, 760, 960],
    feed: [120, 168, 234, 324, 444, 600, 810, 1080, 1440, 1920, 2550, 3400, 4600],
    pack: [30, 90, 108, 130, 156, 190, 240, 308, 396, 510, 660, 856, 1110, 1440],
};
// Whole units per minute. A new line starts below its merger so its first speedup helps.
const RATES = {
    speed: [5, 10, 15, 20, 25, 35, 50, 65, 85, 110, 140, 180],
    merge: [6, 16, 22, 30, 40, 60, 80, 110, 150, 190],
    feed: [24, 30, 45, 60, 80, 120, 160, 210, 280, 380, 500, 660, 900],
    pack: [6, 15, 20, 25, 30, 35, 45, 60, 75, 100, 130, 170, 220, 280],
    rawBelt: 1, outputBelt: 1, spine: 1,
};
const CAPACITY = [64, 128, 256, 512, 1024];
const REPAIR = [0, 1000, 12000, 42000, 105000, 220000];
const RANK_PRICES = [1000, 3000, 8000, 16000, 32000, 64000];
const PRICES: Record<Exclude<Upgrade, 'repair' | 'rank'>, number[]> = {
    speed: [1000, 1600, 2400, 3800, 6000, 9500, 15000, 22000, 33000, 48000, 72000],
    merge: [1200, 2500, 4500, 7800, 13000, 20000, 32000, 51000, 80000],
    feed: [3000, 4800, 7200, 10500, 16000, 24000, 36000, 54000, 80000, 120000, 180000, 270000],
    pack: [3000, 3600, 5500, 8000, 12000, 18000, 27000, 40000, 60000, 90000, 135000, 200000, 300000],
    capacity: [3500, 14000, 45000, 120000],
    chance: [3500, 14000, 40000],
};

export interface Timer { left: number; duration: number }
export interface Piece extends Timer { product: Product; rank: number }
export type PackedItem = { job: Piece; added: number; secondsAgo: number };
export interface ProductionLine {
    open: boolean;
    stock: number;
    rank: number;
    speed: number;
    mergeSpeed: number;
    capacityLevel: number;
    chanceLevel?: number;
    // A single input position lets the shared feeder work in parallel.
    fed: boolean;
    cooking?: Timer;
    // Conveyor coordinates count slots remaining, front first. Downstream
    // pieces may stop at zero, those behind keep a one-slot gap.
    raw: number[];
    stored: number;
    merging?: Piece;
    output: Piece[];
    // Previously packed old grades waiting for the last old item to arrive.
    settled: number;
}
export interface FactoryState {
    version: 6;
    // On-hand supplies at the farm dock, in region order. A dispatched pair has already been paid for.
    supplies: number[];
    products: ProductionLine[];
    feed: number;
    pack: number;
    nextFeed: Product;
    spine: Piece[][];
    turns: number[];
    feeding?: Piece;
    packing?: Piece;
    souvenirs?: number[];
}
type FactoryV5 = Omit<FactoryState, 'version'> & { version: 5; freePlay?: true };
export type FactorySave = FactoryState | FactoryV5 | LegacyFactory;

function line(p: Product): ProductionLine {
    return { open: p === 0, stock: !p ? startingStock : 0, rank: 1, speed: 0,
        mergeSpeed: 0, capacityLevel: 0, fed: false, cooking: undefined, merging: undefined,
        raw: [], stored: 0, output: [], settled: 0 };
}

function integer(n: number, min: number, max: number) {
    return Number.isInteger(n) && n >= min && n <= max;
}

// Earlier saves counted unfired collection pieces against the goods warehouse.
type OldWarehouse = { materials?: number[]; legacyOverflow?: true };
function isFull(w: ProductionLine) { return w.stock >= CAPACITY[w.capacityLevel]; }

function piece(product: Product, rank: number, duration: number): Piece {
    return { product, rank, duration, left: duration };
}

// An upgrade can happen mid-cycle. The saved duration must still come from
// a motor rating and a collection bonus already reached by the player.
function cycleSetting(t: Timer, rates: number[], level: number, stars = 0, stopped = false) {
    if (!t || !Number.isFinite(t.duration) || !Number.isFinite(t.left) || t.left > t.duration + EPS ||
        (stopped ? t.left < 0 : t.left <= 0)) return;
    for (let tier = 0; tier <= level; tier++) {
        const bonus = SOUVENIR_BONUS.find((value, j) => j <= stars &&
            Math.abs(t.duration - 6000 / (rates[tier] * (100 + value))) < EPS);
        if (bonus !== undefined) return { tier, bonus };
    }
}

function conveyor(slots: number, queue: number[]) {
    return queue.length <= slots && queue.every((n, i) => Number.isFinite(n) &&
        n >= 0 && n >= i - EPS && n <= slots + EPS && (!i || n >= queue[i - 1] + 1 - EPS));
}

/** The same event clock is used for live play, offline time, delivery rewards and forecasts. */
export class Factory {
    readonly state: FactoryState;
    readonly lineRefund: number = 0;
    // Session-only FIFO counters let the view follow the original backlog
    // without tagging or persisting every individual raw ingredient.
    readonly intakes = PRODUCTS.map(() => 0);
    onPacked?: (product: Product, rank: number) => void;
    readonly legacyDrops: { product: Product; level: number }[] = [];

    constructor(saved?: FactorySave | null) {
        if (saved?.version === 5 || saved?.version === 6) {
            const { freePlay, ...state } = JSON.parse(JSON.stringify(saved));
            this.state = { ...state, version: 6,
                supplies: state.supplies === undefined ? this.openingSupplies() : state.supplies };
            for (const w of this.state.products) delete (w as {originalParts?: boolean}).originalParts;
            const retime = saved.version === 5 && freePlay === undefined;
            if ((freePlay !== undefined && freePlay !== true) || !this.isValid(retime ? V5_RATES : RATES))
                throw new Error('工厂存档无效');
            if (retime) this.restoreV5Timers();
            // Restore a stable shape for hot scheduler fields that JSON omits.
            this.state.feeding ??= undefined;
            this.state.packing ??= undefined;
            for (const p of PRODUCTS) {
                const w: ProductionLine & OldWarehouse = this.state.products[p];
                w.cooking ??= undefined;
                w.merging ??= undefined;
                for (const level of w.materials ?? []) this.legacyDrops.push({ product: p, level });
                delete w.materials;
                delete w.legacyOverflow;
            }
            // A previously full line can now resume without waiting for a sale.
            if (this.legacyDrops.length) this.feed();
            return;
        }
        this.state = {
            version: 6, supplies: this.openingSupplies(), products: PRODUCTS.map(line), feed: 0, pack: 0, nextFeed: 0, feeding: undefined, packing: undefined,
            spine: SPINE_SLOTS.map(() => []), turns: SPINE_SLOTS.map(() => 0),
        };
        if (saved != null) {
            const old = migrateFactory(saved);
            this.lineRefund = old.refund;
            this.state.feed = old.feed;
            this.state.pack = old.pack;
            this.state.nextFeed = saved.nextFeed;
            this.state.turns[Math.floor(saved.nextPack / 2)] = ROTATION[Math.floor(saved.nextPack / 2)].indexOf(saved.nextPack % 2);
            if (saved.souvenirs) this.state.souvenirs = saved.souvenirs.slice();
            old.products.forEach((w, p) => {
                Object.assign(this.state.products[p], w);
                delete (this.state.products[p] as {originalParts?: boolean}).originalParts;
            });
        }
        this.schedule();
    }

    private openingSupplies() { return [64, 64, 0, 0, 0, 0, 0]; }

    deliverSupplies(load: readonly number[]) {
        const stock = this.state.supplies;
        if (load.length !== crops.length || !crops.every((_, i) => integer(load[i], 0, Number.MAX_SAFE_INTEGER - stock[i])))
            throw Error('原料交接数量无效');
        load.forEach((n, i) => stock[i] += n);
        this.feed();
    }

    shortage(p: Product) {
        const {supplies, products} = this.state;
        if (!products[p].open || isFull(products[p])) return '';
        return [0, p+1].filter(i => !supplies[i]).map(i => crops[i]).join('、');
    }

    stars(p: Product): number { return this.state.souvenirs?.[p] ?? 0; }
    bonus(p: Product): number { return SOUVENIR_BONUS[this.stars(p)]; }

    collect(p: Product, stars: number): void {
        if (this.state.products[p].rank < 3 || !integer(stars, 1, SOUVENIR_BONUS.length - 1)
            || stars <= this.stars(p)) return;
        if (!this.state.souvenirs) this.state.souvenirs = PRODUCTS.map(() => 0);
        this.state.souvenirs[p] = stars;
    }

    // Preserve the fraction completed and the tier/bonus in effect when
    // each job started. Offline production then runs at the current rates.
    private restoreV5Timers() {
        const s = this.state;
        const retime = (job: Timer | undefined, device: Motor, level: number, stars = 0) => {
            if (!job) return;
            const setting = cycleSetting(job, V5_RATES[device], level, stars, device === 'merge');
            if (!setting) throw new Error('工厂存档无效');
            const duration = 60 / (RATES[device][setting.tier] * (100 + setting.bonus) / 100);
            job.left = Math.min(1, job.left / job.duration) * duration;
            job.duration = duration;
        };
        retime(s.feeding, 'feed', s.feed, this.stars(3));
        retime(s.packing, 'pack', s.pack, this.stars(1));
        for (const w of s.products) {
            retime(w.cooking, 'speed', w.speed, this.stars(4));
            retime(w.merging, 'merge', w.mergeSpeed);
        }
    }

    rate(p: Product, device: Motor, plus = 0) {
        const s = this.state, w = s.products[p];
        const rates = RATES;
        switch (device) {
            case 'speed': return rates.speed[w.speed + plus] * (100 + this.bonus(4)) / 100;
            case 'merge': return rates.merge[w.mergeSpeed + plus];
            case 'feed': return rates.feed[s.feed + plus] * (100 + this.bonus(3)) / 100;
            case 'pack': return rates.pack[s.pack + plus] * (100 + this.bonus(1)) / 100;
        }
    }

    // Belts are geared to their upstream motor. Changing the gearing changes
    // velocity, not position, and never adds items or queue slots.
    private rawVelocity(w: ProductionLine) {
        return Math.max(RATES.rawBelt, RATES.speed[w.speed] * (100 + this.bonus(4)) / 3000);
    }
    private outputVelocity(w: ProductionLine) {
        return Math.max(RATES.outputBelt, RATES.merge[w.mergeSpeed] / 30);
    }

    private spineVelocity() { return Math.max(RATES.spine, this.rate(0, 'pack') / 30); }

    hasOldOutput(p: Product) {
        const { products, packing } = this.state, w = products[p];
        return !!(packing?.product === p && packing.rank < w.rank ||
            this.state.spine.some(belt => belt.some(a => a.product === p && a.rank < w.rank)) ||
            w.merging && w.merging.rank < w.rank || w.output.length && w.output[0].rank < w.rank);
    }

    // Reserve one finished slot as soon as the first ingredient is fed.
    // A partial recipe can ALWAYS request its remaining ingredients, even
    // when that slot is the last one. Old output rounds together only once.
    private reserved(p: Product, extra = 0) {
        const { products, feeding, packing } = this.state, w = products[p];
        const recipe = ingredients(w.rank);
        const raw = w.raw.length + w.stored + Number(w.fed) + Number(!!w.cooking)
            + Number(feeding?.product === p) + extra;
        let made = w.settled;
        if (packing?.product === p) made += ingredients(packing.rank);
        for (const belt of this.state.spine)
            for (const item of belt) if (item.product === p) made += ingredients(item.rank);
        if (w.merging) made += ingredients(w.merging.rank);
        for (const item of w.output) made += ingredients(item.rank);
        return Math.ceil(made / recipe) + Math.ceil(raw / recipe);
    }

    private wantsFeed(p: Product, legacySlots = 0) {
        const w = this.state.products[p];
        if (!this.state.supplies[0] || !this.state.supplies[p+1] || !w.open || w.fed || this.state.feeding?.product === p || w.raw.length >= RAW_SLOTS) return false;
        const left = CAPACITY[w.capacityLevel] - w.stock - legacySlots;
        return (!w.settled && left >= MAX_WIP) || (left > 0 && this.reserved(p, 1) <= left);
    }

    private isValid(rates: Record<Motor, number[]>) {
        const s = this.state;
        if (!Array.isArray(s.supplies) || s.supplies.length !== crops.length || !crops.every((_, i) => integer(s.supplies[i], 0, Number.MAX_SAFE_INTEGER)) ||
            !Array.isArray(s.products) || s.products.length !== PRODUCTS.length ||
            !integer(s.feed, 0, rates.feed.length - 1) || !integer(s.pack, 0, rates.pack.length - 1) ||
            !PRODUCTS.includes(s.nextFeed) ||
            !Array.isArray(s.spine) || s.spine.length !== SPINE_SLOTS.length ||
            !Array.isArray(s.turns) || s.turns.length !== SPINE_SLOTS.length ||
            (s.souvenirs !== undefined && (!Array.isArray(s.souvenirs) || s.souvenirs.length !== PRODUCTS.length))) return false;
        const validShared = (job: Piece | undefined, device: 'feed' | 'pack') => job === undefined ||
            !!job && PRODUCTS.includes(job.product) && s.products[job.product]?.open &&
            integer(job.rank, 1, device === 'feed' ? 1 : s.products[job.product].rank) &&
            cycleSetting(job, rates[device], s[device], this.stars(device === 'feed' ? 3 : 1));
        if (!validShared(s.feeding, 'feed') || !validShared(s.packing, 'pack')) return false;

        for (const [i, slots] of SPINE_SLOTS.entries()) {
            const belt = s.spine[i];
            if (!Array.isArray(belt) || !conveyor(slots, belt.map(j => j?.left)) ||
                !integer(s.turns[i], 0, ROTATION[i].length - 1)) return false;
            if (i > 0 && belt[0]?.left <= EPS && this.canJoin(i - 1)) return false;
            for (const j of belt) if (!PRODUCTS.includes(j.product) || j.product < i * 2 ||
                !s.products[j.product]?.open || j.duration !== slots || !integer(j.rank, 1, s.products[j.product].rank)) return false;
        }
        if (!s.packing && s.spine[0][0]?.left <= EPS) return false;
        for (const p of PRODUCTS) {
            const w: ProductionLine & OldWarehouse = s.products[p];
            if (!w || typeof w.open !== 'boolean' || (p === 0 && !w.open) ||
                p && w.open && !s.products[p - 1].open ||
                !integer(w.rank, 1, maxRank) || !integer(w.speed, 0, rates.speed.length - 1) ||
                !integer(w.mergeSpeed, 0, rates.merge.length - 1) ||
                !integer(w.capacityLevel, 0, CAPACITY.length - 1) ||
                !integer(w.stock, 0, CAPACITY[w.capacityLevel]) ||
                (w.materials !== undefined && (!Array.isArray(w.materials) || w.materials.length > CAPACITY[w.capacityLevel] ||
                    !w.materials.every(level => integer(level, 1, dropLevel(w.rank))))) ||
                (w.legacyOverflow !== undefined && w.legacyOverflow !== true) ||
                (w.chanceLevel !== undefined && !integer(w.chanceLevel, 0, w.rank >= 3 ? DROP_CHANCE.length - 1 : 0)) ||
                (s.souvenirs && !integer(s.souvenirs[p], 0, w.rank >= 3 ? SOUVENIR_BONUS.length - 1 : 0)) ||
                typeof w.fed !== 'boolean' || w.fed && s.feeding?.product === p ||
                !Array.isArray(w.raw) || !conveyor(RAW_SLOTS, w.raw) ||
                !Array.isArray(w.output) || !conveyor(OUTPUT_SLOTS, w.output.map(a => a?.left)) ||
                !integer(w.stored, 0, ingredients(w.rank) - 1) ||
                !integer(w.settled, 0, MAX_OUTPUT * ingredients(w.rank))) return false;
            if (!w.open && (w.rank !== 1 || w.stock || w.capacityLevel || w.speed || w.mergeSpeed ||
                w.fed || w.cooking || w.merging || w.raw.length || w.output.length || w.settled)) return false;
            if (w.cooking !== undefined && (!cycleSetting(w.cooking, rates.speed, w.speed, this.stars(4)) || w.raw.length >= RAW_SLOTS)) return false;
            if (w.merging !== undefined && (!cycleSetting(w.merging, rates.merge, w.mergeSpeed, 0, true) ||
                w.merging.product !== p || !integer(w.merging.rank, 1, w.rank) || w.stored ||
                (!w.merging.left && w.output.length < OUTPUT_SLOTS))) return false;
            let rank = s.packing?.product === p ? s.packing.rank : 1;
            for (const belt of s.spine) for (const item of belt) if (item.product === p) {
                if (item.rank < rank) return false;
                rank = item.rank;
            }
            for (const item of w.output) {
                if (item.product !== p || !integer(item.rank, rank, w.rank) || item.duration !== OUTPUT_SLOTS) return false;
                rank = item.rank;
            }
            if (w.merging && w.merging.rank < rank) return false;
            const left = CAPACITY[w.capacityLevel] - w.stock - this.reserved(p);
            const old = w.materials?.length ?? 0;
            if (w.settled && !this.hasOldOutput(p) || left < 0 || (left < old) !== !!w.legacyOverflow) return false;
            if (!s.feeding && this.wantsFeed(p, old) || this.canJoin(Math.floor(p / 2)) && w.output[0]?.left <= EPS ||
                w.fed && !w.cooking && w.raw.length < RAW_SLOTS || !w.merging && w.raw[0] <= EPS) return false;
        }
        return true;
    }

    private feed() {
        const s = this.state;
        if (s.feeding) return;
        for (let n = 0; n < PRODUCTS.length; n++) {
            const p = PRODUCTS[(s.nextFeed + n) % PRODUCTS.length];
            if (!this.wantsFeed(p)) continue;
            // Reserve both inputs together. A stalled flavour cannot hold up the shared corn queue.
            s.supplies[0]--;
            s.supplies[p+1]--;
            s.feeding = piece(p, 1, 60 / this.rate(p, 'feed'));
            s.nextFeed = PRODUCTS[(p + 1) % PRODUCTS.length];
            return;
        }
    }

    private canJoin(i: number) {
        const belt = this.state.spine[i], slots = SPINE_SLOTS[i];
        return belt.length < slots && (!belt.length || belt[belt.length - 1].left <= slots - 1 + EPS);
    }

    private collectOutput() {
        const { spine, turns, products } = this.state;
        if (!this.state.packing && spine[0][0]?.left <= EPS) {
            const item = spine[0].shift()!;
            item.left = item.duration = 60 / this.rate(item.product, 'pack');
            this.state.packing = item;
        }
        for (let i = 0; i < spine.length; ++i) {
            if (!this.canJoin(i)) continue;
            const cycle = ROTATION[i];
            if (!(products[2 * i].output[0]?.left <= EPS || products[2 * i + 1].output[0]?.left <= EPS ||
                spine[i + 1]?.[0]?.left <= EPS)) continue;
            for (let n = 0; n < cycle.length; ++n) {
                const j = (turns[i] + n) % cycle.length, src = cycle[j];
                const queue = src === 2 ? spine[i + 1] : products[2 * i + src].output;
                if (!queue.length || queue[0].left > EPS) continue;
                const item = queue.shift()!;
                item.left = item.duration = SPINE_SLOTS[i];
                spine[i].push(item);
                turns[i] = (j + 1) % cycle.length;
                break;
            }
        }
    }

    // Work backwards from the outlet so a single event can release a blocked
    // merger, let it accept one ingredient and restart the cooker immediately.
    private schedule() {
        this.collectOutput();
        for (const p of PRODUCTS) {
            const w = this.state.products[p];
            if (!w.open) break;
            if (w.merging && w.merging.left <= EPS && w.output.length < OUTPUT_SLOTS) {
                const item = w.merging;
                item.duration = item.left = OUTPUT_SLOTS;
                w.output.push(item);
                w.merging = undefined;
            }
            if (!w.merging && w.raw[0] <= EPS) {
                w.raw.shift();
                ++this.intakes[p];
                if (++w.stored === ingredients(w.rank)) {
                    w.merging = piece(p, w.rank, 60 / this.rate(p, 'merge'));
                    w.stored = 0;
                }
            }
            if (w.fed && !w.cooking && w.raw.length < RAW_SLOTS) {
                w.fed = false;
                const duration = 60 / this.rate(p, 'speed');
                w.cooking = { left: duration, duration };
            }
        }
        if (!this.state.feeding) this.feed();
    }

    get idle() { return this.nextEvent() === Infinity; }

    private nextEvent() {
        const s = this.state;
        let dt = Math.min(s.feeding?.left ?? Infinity, s.packing?.left ?? Infinity);
        const velocity = this.spineVelocity();
        for (let i = 0; i < s.spine.length; ++i) {
            const belt = s.spine[i];
            if (belt[0]?.left > EPS) dt = Math.min(dt, belt[0].left / velocity);
            if (belt.length && belt.length < SPINE_SLOTS[i]) {
                const clearance = belt[belt.length - 1].left - SPINE_SLOTS[i] + 1;
                if (clearance > EPS) dt = Math.min(dt, clearance / velocity);
            }
        }
        for (const w of s.products) {
            if (!w.open) break;
            if (w.cooking) dt = Math.min(dt, w.cooking.left);
            if (w.merging) {
                if (w.merging.left) dt = Math.min(dt, w.merging.left);
            } else if (w.raw.length) dt = Math.min(dt, w.raw[0] / this.rawVelocity(w));
            if (w.output[0]?.left > EPS) dt = Math.min(dt, w.output[0].left / this.outputVelocity(w));
        }
        return dt;
    }

    private deposit(item: Piece) {
        const p = item.product, w = this.state.products[p];
        let added = 1;
        if (item.rank < w.rank) {
            w.settled += ingredients(item.rank);
            added = 0;
            if (!this.hasOldOutput(p)) {
                added = Math.ceil(w.settled / ingredients(w.rank));
                w.settled = 0;
            }
        }
        w.stock += added;
        this.onPacked?.(p, item.rank);
        return added;
    }

    advance(seconds: number, packed?: PackedItem[]): void {
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        const s = this.state;
        while (seconds > 0) {
            const next = this.nextEvent();
            if (next === Infinity) return;
            const dt = Math.min(next, seconds);
            seconds -= dt;
            const travel = dt * this.spineVelocity();
            for (const belt of s.spine) {
                for (let i = 0; i < belt.length; i++) belt[i].left = Math.max(i, belt[i].left - travel);
            }
            for (const w of s.products) {
                if (!w.open) break;
                if (w.raw.length) {
                    const distance = dt * this.rawVelocity(w);
                    for (let i = 0; i < w.raw.length; ++i) w.raw[i] = Math.max(i, w.raw[i] - distance);
                }
                if (w.output.length) {
                    const distance = dt * this.outputVelocity(w);
                    for (let i = 0; i < w.output.length; ++i)
                        w.output[i].left = Math.max(i, w.output[i].left - distance);
                }
                if (w.cooking && (w.cooking.left -= dt) <= EPS) {
                    w.raw.push(RAW_SLOTS);
                    w.cooking = undefined;
                }
                if (w.merging && (w.merging.left -= dt) <= EPS) w.merging.left = 0;
            }
            if (s.feeding && (s.feeding.left -= dt) <= EPS) {
                s.products[s.feeding.product].fed = true;
                s.feeding = undefined;
            }
            if (s.packing && (s.packing.left -= dt) <= EPS) {
                const job = s.packing;
                s.packing = undefined;
                job.left = 0;
                const added = this.deposit(job);
                packed?.push({ job, added, secondsAgo: seconds });
            }
            this.schedule();
        }
    }

    get totalStock(): number {
        return this.state.products.reduce((sum, w) => sum + w.stock, 0);
    }

    // A last pair can be in transit even though the farm bins already read zero.
    // Count the whole in-flight batch before telling the player to leave the board.
    private mayFinish(p: Product) {
        const s=this.state, w=s.products[p];
        if (!w.open || isFull(w)) return false;
        if (w.merging || w.output.length || s.packing?.product===p ||
            s.spine.some(belt=>belt.some(a=>a.product===p))) return true;
        const pieces = w.stored + w.raw.length + Number(w.fed) + Number(!!w.cooking) +
            Number(s.feeding?.product===p) + Math.min(s.supplies[0],s.supplies[p+1]);
        return pieces >= ingredients(w.rank);
    }

    nextArrival(product?: Product): number | null {
        if (product !== undefined ? !this.mayFinish(product) : !PRODUCTS.some(p=>this.mayFinish(p))) return null;
        const preview = new Factory(this.state);
        const stock = () => product === undefined ? preview.totalStock : preview.state.products[product].stock;
        const initial = stock();
        let seconds = 0;
        while (stock() === initial) {
            if (product !== undefined && !preview.mayFinish(product)) return null;
            const dt = preview.nextEvent();
            if (dt === Infinity) return null;
            preview.advance(dt);
            seconds += dt;
        }
        return seconds;
    }

    take(p: Product): boolean {
        const w = this.state.products[p];
        if (!w.stock) return false;
        --w.stock;
        this.schedule();
        return true;
    }

    // A queue remains a queue while its packed-together pieces move one
    // position forward. Ignore isolated items passing the end of a belt.
    private queued(belt: number[] | Piece[]) {
        const left = (i: number) => {
            const value = belt[i];
            return typeof value === 'number' ? value : value.left;
        };
        if (!belt.length || left(0) > 1 + EPS) return 0;
        const head = left(0);
        let n = 1;
        while (n < belt.length && left(n) <= head + n + EPS) ++n;
        return n === 1 && head > EPS ? 0 : n;
    }

    /** Actual queues, including the occupied chamber at a blocked outlet. */
    queuedForPack() {
        const waiting: Piece[] = [];
        for (const belt of this.state.spine) waiting.push(...belt.slice(0, this.queued(belt)));
        for (const w of this.state.products) {
            if (!w.open) break;
            waiting.push(...w.output.slice(0, this.queued(w.output)));
            if (w.merging?.left === 0) waiting.push(w.merging);
        }
        return waiting;
    }

    sharedStatus(device: 'feed' | 'pack') {
        const current = device === 'feed' ? this.state.feeding : this.state.packing;
        if (device === 'pack') return { current, waiting: this.queuedForPack().length };
        let waiting = 0;
        for (const p of PRODUCTS) {
            const w = this.state.products[p];
            if (!w.open) break;
            waiting += Number(!w.cooking && this.wantsFeed(p));
        }
        return { current, waiting };
    }

    // Throughput when the raw belt is continuously backed up. The first
    // ingredient can enter immediately, the rest travel one slot each.
    private lineRate(p: Product): { rate: number; motor: 'speed' | 'merge' } {
        const w = this.state.products[p], n = ingredients(w.rank);
        const speed = this.rate(p, 'speed');
        const velocity = this.rawVelocity(w);
        // Large recipes cannot all be waiting on the 16-slot belt. The tail
        // has to be cooked and travel the whole length after intake resumes.
        const refill = n <= RAW_SLOTS ? (n - 1) / velocity :
            (n - RAW_SLOTS) * 60 / speed + RAW_SLOTS / velocity;
        const merge = 60 * n / (60 / this.rate(p, 'merge') + refill);
        return { rate: Math.min(speed, merge), motor: speed <= merge ? 'speed' : 'merge' };
    }

    private mergeJam(p: Product, queued: number) {
        const w = this.state.products[p];
        if (queued < 3 || w.merging?.left === 0) return false;
        // Goods already on the belt compress while the door is closed.
        // Their count can exceed one cycle's output without starving the line.
        return queued >= RAW_SLOTS || this.lineRate(p).motor === 'merge';
    }

    // A momentary queue during a closed chamber cycle is normal. Recommend
    // an investment for sustained shortages even between consecutive pieces.
    restockMotor(p: Product): Motor | undefined {
        const s = this.state, w = s.products[p];
        if (!w.open || isFull(w) || this.shortage(p)) return;
        const waiting = this.queuedForPack();
        if (w.merging?.left === 0 || waiting.length >= 2 && waiting.some(j => j.product === p)) return 'pack';
        const { rate, motor } = this.lineRate(p);
        // A round-robin feeder serves slower lines only as often as needed.
        // To supply this line at its limit, each faster line needs as many turns.
        let demand = rate;
        for (const id of PRODUCTS) {
            const other = s.products[id];
            if (id === p || !other.open || this.shortage(id) || isFull(other) || other.merging?.left === 0) continue;
            demand += Math.min(rate, this.lineRate(id).rate);
        }
        if (demand > this.rate(p, 'feed') + EPS) return 'feed';
        return motor;
    }

    /** Use physical queues before inferring a bottleneck from motor ratings. */
    flow(only?: Product): { device: Device; product: Product; title: string; detail: string } | null {
        const s = this.state;
        const ids = only === undefined ? PRODUCTS : [only];
        const stopped = this.queuedForPack();
        let packing = 0, feeding = 0, most = 0, longest = 0;
        let pack: Product | undefined, merge: Product | undefined, feed: Product | undefined;
        let full: Product | undefined, slow: Product | undefined;
        for (const p of ids) {
            const w = s.products[p];
            if (!w.open) continue;
            if (isFull(w)) {
                full = full ?? p;
                continue;
            }
            const jam = stopped.reduce((sum, item) => sum + Number(item.product === p), 0);
            if (jam) {
                if (jam > longest || w.merging?.left === 0) { pack = p; longest = jam; }
                packing += jam;
            }
            const raw = this.queued(w.raw);
            if (raw > most && this.mergeJam(p, raw)) {
                merge = p;
                most = raw;
            }
            if (!w.cooking && this.wantsFeed(p)) {
                feeding++;
                feed = feed ?? p;
            }
            if (slow === undefined || s.products[slow].stock > w.stock) slow = p;
        }
        if (pack !== undefined && (packing >= 2 || s.products[pack].merging?.left === 0))
            return { device: 'pack', product: pack, title: '包装积压', detail: packing + ' 件待包装' };
        if (merge !== undefined && most >= 3)
            return { device: 'merger', product: merge, title: productNames[merge] + '合成积压', detail: most + ' 件待合成' };
        const starved = ids.find(p => this.shortage(p) && !s.products[p].cooking && !s.products[p].fed && s.feeding?.product !== p);
        if (starved !== undefined) return { device: 'feed', product: starved,
            title: '缺' + this.shortage(starved), detail: productNames[starved] + '待料' };
        if (feed !== undefined && (feeding >= 2 || only !== undefined))
            return { device: 'feed', product: feed, title: '供料跟不上', detail: feeding + ' 台待料' };
        if (full !== undefined && (slow === undefined || s.products[slow].stock > 0))
            return { device: 'store', product: full, title: productNames[full] + '满仓', detail: '取货或扩容' };
        if (slow === undefined) return null;
        const w = s.products[slow], name = productNames[slow];
        if (w.cooking && !w.merging && !w.output.length && !s.spine.some(q => q.some(j => j.product === slow)) && s.packing?.product !== slow)
            return { device: 'machine', product: slow, title: name + '加工中',
                detail: '已集 ' + w.stored + '/' + ingredients(w.rank) + ' 件' };
        return null;
    }

    info(p: Product) {
        const s = this.state, w = s.products[p], capacity = CAPACITY[w.capacityLevel];
        const motor = this.rate(p, 'speed'), mergeRate = this.rate(p, 'merge');
        const full = isFull(w);
        const rawBlocked = w.raw.length === RAW_SLOTS, rawWaiting = this.queued(w.raw);
        const packBlocked = w.merging?.left === 0;
        const phase = !w.open ? '待修复' : full ? '库存已满' : rawBlocked ? '前带已满' :
            w.cooking ? '加工中' : w.fed ? '已上料' : s.feeding?.product === p ? '供料中' :
            this.shortage(p) ? '缺' + this.shortage(p) : this.wantsFeed(p) ? '等待供料' : '等待入库';
        const mergePhase = !w.open ? '待修复' : full ? '库存已满' : packBlocked ? '包装堵塞' :
            w.merging ? '合成中' : '集料中';
        return {
            open: w.open, stock: w.stock, capacity, reserved: this.reserved(p), rank: w.rank,
            speed: w.speed, motor, processSeconds: 60 / motor, phase, mergePhase,
            mergeSpeed: w.mergeSpeed, mergeRate, mergeSeconds: 60 / mergeRate,
            stored: w.merging ? ingredients(w.merging.rank) : w.stored,
            required: ingredients(w.merging?.rank ?? w.rank),
            rawWaiting, mergeJam: this.mergeJam(p, rawWaiting), packWaiting: this.queued(w.output),
            rawBlocked, packBlocked, full,
            chance: w.rank >= 3 ? DROP_CHANCE[w.chanceLevel ?? 0] : 0, dropLevel: dropLevel(w.rank),
            capacityLevel: w.capacityLevel, feed: s.feed, pack: s.pack,
            feedRate: this.rate(p, 'feed'), packRate: this.rate(p, 'pack'),
        };
    }

    quote(p: Product, k: Upgrade) {
        const s = this.state, w = s.products[p];
        const levels = { repair: Number(w.open), speed: w.speed, merge: w.mergeSpeed,
            feed: s.feed, pack: s.pack, rank: w.rank - 1, capacity: w.capacityLevel, chance: w.chanceLevel ?? 0 };
        const step = levels[k];
        const curve = k === 'repair' ? undefined : k === 'rank' ? RANK_PRICES : PRICES[k];
        const max = k === 'repair' ? w.open : !curve || step >= curve.length;
        const cost = max ? 0 : k === 'repair' ? REPAIR[p] : curve![step];
        let detail = k === 'repair' ? '已投产' : '已满级';
        if (!max) {
            switch (k) {
                case 'repair': detail = '开工现货 ' + startingStock + ' 件'; break;
                case 'speed':
                case 'merge':
                case 'feed':
                case 'pack': detail = this.rate(p, k) + ' → ' + this.rate(p, k, 1) + (k === 'merge' ? ' 次/分' : ' 件/分'); break;
                case 'rank': detail = w.rank + ' → ' + (w.rank + 1) + ' 级'; break;
                case 'capacity': detail = CAPACITY[step] + ' → ' + CAPACITY[step + 1] + ' 件'; break;
                case 'chance': detail = w.rank < 3 ? '合成 3 级解锁' : DROP_CHANCE[step] + '% → ' + DROP_CHANCE[step + 1] + '%'; break;
            }
        }
        return { cost, max, detail };
    }

    /** The game checks the wallet, orders, seals and board before committing. */
    apply(p: Product, k: Upgrade): boolean {
        const w = this.state.products[p];
        if (!w || this.quote(p, k).max) return false;
        if (k === 'repair' && !this.state.products[p - 1]?.open) return false;
        if (k === 'chance' && (w.rank < 3 || this.stars(p) === 3)) return false;
        if (!w.open && k !== 'repair' && k !== 'feed' && k !== 'pack') return false;
        switch (k) {
            case 'repair':
                w.open = true;
                w.stock = startingStock;
                break;
            case 'speed': ++w.speed; break;
            case 'merge': ++w.mergeSpeed; break;
            case 'feed': ++this.state.feed; break;
            case 'pack': ++this.state.pack; break;
            case 'rank':
                // Only stock changes immediately. Loose pieces and a partial
                // chamber remain base pieces. Running cycles keep their grade.
                ++w.rank;
                w.stock = Math.ceil(w.stock / 2);
                break;
            case 'capacity': ++w.capacityLevel; break;
            case 'chance': w.chanceLevel = (w.chanceLevel ?? 0) + 1; break;
            default: return false;
        }
        this.schedule();
        return true;
    }
}
