import type { Product } from './Factory';

// Read-only compatibility for the original 2/6-product tray factories.
// Validate the old reservation ledger before settling it, including the
// distinction between a partly paid original parts track and a newer one.
const PRODUCTS: Product[] = [0, 1, 2, 3, 4, 5];
const BATCH = 4;
const maxRank = 7;
const OPENING_RATE = [20, 30, 36, 42, 50, 60, 70, 80, 92, 104, 120, 144];
const PROCESS_RATE = [18, 23, 28, 34, 40, 46, 54, 62, 72, 84, 96, 110];
// Shared stations are rated in first-rank equivalents of *work*, not food.
const WORK = [0, 10, 12, 15, 19, 24, 30, 34];
const FEED = [96, 108, 120, 136, 156, 180, 200, 224, 260, 304, 408, 552, 800];
const PACK = [40, 72, 80, 90, 102, 118, 136, 160, 202, 264, 352, 432, 504, 640];
const OLD_SECONDS = [13, 10, 9, 8, 7, 6, 5, 4.5, 3.5, 2.8, 2.2, 12, 3, 8 / 3, 7 / 3, 2, 5 / 3];
const OLD_OPENING = [0, 3, 7, 8, 9, 10, 11];
const OLD_OTHER = [0, 2, 4, 6, 8, 10, 11];
const OLD_FEED = [2, 6, 7, 9, 10, 11, 12];
const OLD_PACK = [0, 2, 7, 9, 10, 12, 13];
const CAPACITY = [64, 128, 256, 512, 1024];

interface Warehouse {
    stock: number;
    rank: number;
    speed: number;
    capacityLevel: number;
    chanceLevel?: number;
    // A partially paid old rank track must still add up to exactly 120.
    originalParts?: boolean;
    // Per line, completed old batches waiting for that line's last old batch.
    // Values are stored in level-one equivalents, including across repeated rank-ups.
    held: number[];
}

interface Job {
    product: Product;
    line: number;
    rank: number;
    processSeconds: number;
    phase: 'queue' | 'feed' | 'process' | 'blocked' | 'buffer' | 'pack';
    left: number;
    duration: number;
}


export interface LegacyFactory {
    version?: 2 | 3 | 4; // v4 uses the finer motor and shared-station tiers.
    products: Warehouse[];
    jobs: Job[];
    feed: number;
    pack: number;
    nextFeed: Product;
    nextPack: Product;
    // Highest discovered stage per product, independent of pieces still on the board.
    souvenirs?: number[];
}


function ratings(p: Product) {
    return p < 2 ? OPENING_RATE : PROCESS_RATE;
}

function units(rank: number): number {
    return 2 ** (rank - 1);
}

function active(job: Job): boolean {
    return job.phase === 'feed' || job.phase === 'process' || job.phase === 'pack';
}

function inMachine(job: Job): boolean {
    return job.phase !== 'buffer' && job.phase !== 'pack';
}

function integer(n: number, min: number, max: number): boolean {
    return Number.isInteger(n) && n >= min && n <= max;
}


function reserved(s: LegacyFactory, p: Product) {
    const w = s.products[p], totals = w.held.slice();
    for (const j of s.jobs) if (j.product === p) totals[j.line] += BATCH * units(j.rank);
    return totals.reduce((n, amount) => n + Math.ceil(amount / units(w.rank)), 0);
}

function valid(s: LegacyFactory): boolean {
    if (!s) return false;
    if (s.version !== undefined && s.version !== 2 && s.version !== 3 && s.version !== 4) return false;
    const ids = s.version === 3 || s.version === 4 ? PRODUCTS : PRODUCTS.slice(0, 2);
    const legacy = s.version !== 4;
    const trial = s.version === 2;
    if (!Array.isArray(s.products) || s.products.length !== ids.length ||
        (s.souvenirs !== undefined && (ids.length !== PRODUCTS.length || !Array.isArray(s.souvenirs)
            || s.souvenirs.length !== PRODUCTS.length)) ||
        !Array.isArray(s.jobs) || s.jobs.length > 2 * ids.length * 3 + 1 ||
        !integer(s.feed, 0, trial ? 1 : legacy ? 6 : FEED.length - 1) ||
        !integer(s.pack, 0, trial ? 2 : legacy ? 6 : PACK.length - 1) ||
        !ids.includes(s.nextFeed) || !ids.includes(s.nextPack)) return false;
    for (const p of ids) {
        const w = s.products[p];
        if (!w || !Array.isArray(w.held) || !integer(w.held.length, p === 0 ? 1 : 0, 3) ||
            !integer(w.rank, 1, maxRank) || !integer(w.speed, 0, trial ? 2 : legacy ? 6 : PROCESS_RATE.length - 1) ||
            (w.originalParts !== undefined && (legacy || w.originalParts !== true || p < 2 || w.rank < 3)) ||
            (w.chanceLevel !== undefined && !integer(w.chanceLevel, 0, w.rank >= 3 ? 3 : 0)) ||
            (s.souvenirs && !integer(s.souvenirs[p], 0, w.rank >= 3 ? 3 : 0)) ||
            !integer(w.capacityLevel, 0, CAPACITY.length - 1) ||
            !integer(w.stock, 0, CAPACITY[w.capacityLevel])) return false;
        if (!w.held.length && (w.stock || w.speed || w.capacityLevel || w.rank !== 1)) return false;
        if (p > 0 && w.held.length && !s.products[p - 1].held.length) return false;
    }
    const occupied = new Set<string>();
    for (const job of s.jobs) {
        if (!job || !ids.includes(job.product)) return false;
        const w = s.products[job.product];
        if (!integer(job.line, 0, w.held.length - 1) || !integer(job.rank, 1, w.rank) ||
            // A previous six-product save may still have baseline batches on either opening machine.
            // An active batch may have started before one or more collection upgrades.
            ![0, 5, 10, 20].some((bonus, stars) => stars <= (s.souvenirs?.[4] ?? 0) &&
                (ratings(job.product).some((_, speed) => 60 * BATCH / ratings(job.product)[speed] / (1 + bonus / 100) === job.processSeconds)
                    || OLD_SECONDS.some(seconds => seconds / (1 + bonus / 100) === job.processSeconds))) ||
            !['queue', 'feed', 'process', 'blocked', 'buffer', 'pack'].includes(job.phase) ||
            !Number.isFinite(job.left) || !Number.isFinite(job.duration) ||
            job.left < 0 || job.left > job.duration ||
            job.duration > Math.max(60 * BATCH / PROCESS_RATE[0], 60 * BATCH * WORK[job.rank] / WORK[1] / PACK[0]) ||
            active(job) !== (job.left > 0)) return false;
        const key = job.product + '/' + job.line + '/' + (inMachine(job) ? 'machine' : job.phase);
        if (occupied.has(key)) return false;
        occupied.add(key);
        if (job.phase === 'feed' || job.phase === 'pack') {
            if (occupied.has(job.phase)) return false;
            occupied.add(job.phase);
        }
    }
    for (const job of s.jobs) {
        if (job.phase === 'queue' && !occupied.has('feed')) return false;
        if (job.phase === 'buffer' && !occupied.has('pack')) return false;
        if (job.phase === 'blocked' && !occupied.has(job.product + '/' + job.line + '/buffer')) return false;
    }
    for (const p of ids) {
        const w = s.products[p];
        const capacity = CAPACITY[w.capacityLevel];
        const free = capacity - w.stock - reserved(s, p);
        if (free < 0) return false;
        for (let line = 0; line < w.held.length; ++line) {
            const amount = w.held[line];
            if (!integer(amount, 0, capacity * units(w.rank)) || amount % BATCH !== 0) return false;
            if (amount && !s.jobs.some(j => j.product === p && j.line === line && j.rank < w.rank)) return false;
            if (free >= BATCH && !occupied.has(p + '/' + line + '/machine')) return false;
        }
    }
    return true;
}

// Retired lines are refunded at the prices actually charged. Honour each
// reserved tray once, with the old per-line rounding, without minting pickup
// coins, order credit, or rolls on the new single-piece stream.
export function migrateFactory(s: LegacyFactory) {
    if (!valid(s)) throw new Error('工厂存档无效');
    const fine = s.version === 4;
    const products = s.products.map((w, i) => ({
        open: !!w.held.length,
        stock: w.stock + reserved(s, i as Product),
        speed: fine ? w.speed : (i < 2 ? OLD_OPENING : OLD_OTHER)[w.speed],
        rank: w.rank, capacityLevel: w.capacityLevel,
        ...(w.chanceLevel !== undefined ? { chanceLevel: w.chanceLevel } : {}),
        ...(w.originalParts || (!fine && i >= 2 && w.rank >= 3 && w.rank < 6) ? { originalParts: true } : {}),
    }));
    const refund = s.products.reduce((n, w) => n + [0, 0, 16000, 81000][w.held.length], 0);
    return {
        products, refund,
        feed: fine ? s.feed : OLD_FEED[s.feed],
        pack: fine ? s.pack : OLD_PACK[s.pack],
    };
}
