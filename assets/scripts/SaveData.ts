import { initialBoard, materials, maxGoodsLevel, orders, regularCount } from './Config';
import type { Item, Order } from './Config';
import { rememberGoods } from './board/BoardRules';
import { Collections } from './collections/Collections';
import type { CollectionSave } from './collections/Collections';
import { Farm } from './farm/Farm';
import type { LegacyFarmSave, Wallet } from './farm/Farm';
import { followsChain, requirements } from './orders/OrderProgress';
import type { Progress } from './orders/OrderProgress';
import { Factory, PRODUCTS, regularRank } from './workshop/Factory';
import type { FactorySave, Product } from './workshop/Factory';

export type Save = {
    collection?: CollectionSave;
    discoveries?: string[];
    at: number;
    factory: FactorySave;
    board: (Item | null)[];
    coins: number;
    parts?: number[]; // Only pre-v6 saves have this field.
    done: string[];
    sound: boolean;
    music: boolean;
} & (
    | { v: 7; progress: Progress; farm: ReturnType<Farm['snapshot']>; depot: number[][] }
    | { v: 6; progress: Progress; farm: LegacyFarmSave; depot: number[][] }
    | { v: 1 }
    | { v: 2 | 5; progress: Progress & { lateParts?: boolean; feastGranted?: boolean } }
    | { v: 3; progress: { trialParts?: boolean } }
    | { v: 4; progress: Progress & { graduated?: boolean; lateParts?: boolean; feastGranted?: boolean } }
);

function unsigned(value: number): boolean {
    return Number.isSafeInteger(value) && value >= 0;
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

function migrateOrderBook(data: Save): Progress {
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
    const hasFarm = data.v === 6 || data.v === 7;
    if (![1, 2, 3, 4, 5, 6, 7].includes(data.v) || !validProgress(data, factory)
        || !data.factory || !unsigned(data.at) || !unsigned(data.coins) || !unsigned(data.coins + factory.lineRefund)
        || typeof data.music !== 'boolean' || typeof data.sound !== 'boolean'
        || (!hasFarm && (!Array.isArray(data.parts) || data.parts.length!==5 || !data.parts.every(unsigned)))
        || (hasFarm && (!('supplies' in data.factory) || !Array.isArray(data.depot) ||
            !data.farm || (data.v === 7) !== (data.farm.v === 6) ||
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
            if (!hasFarm || !unsigned(item.product) || !unsigned(item.level) || !materials[item.product]?.[item.level-1]) return false;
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

export function readSave(raw: string) {
    const data: Save = JSON.parse(raw);
    const factory = new Factory(data.factory);
    const collection = new Collections(data.collection);
    if (!validSave(data, factory) || data.collection === null || !collection.restore(factory, data.board)) {
        throw new Error('游戏存档无效');
    }
    return { data, factory, collection };
}

export function restoredProgress(data: Save, nextProduct?: Product): Progress {
    const progress = migrateOrderBook(data);
    // Check the saved book before migration so previously visible customers stay available.
    const beforeWaves = data.v === 1 || data.v === 2 || data.v === 3 || data.progress.orderBook !== 3;
    if (beforeWaves && progress.openThrough === undefined)
        progress.openThrough = Math.max(0, (nextProduct ?? PRODUCTS.length) - 1);
    return progress;
}

export function restoreFarm(data: Save | undefined, demo: string | null | undefined, wallet: Wallet, depot: number[][]) {
    if (data?.v === 6 || data?.v === 7)
        return { farm: Farm.load(data.farm, wallet), depot: data.depot, importedFarm: false };
    let farm = new Farm(wallet);
    let importedFarm = false;
    if (demo) {
        try {
            farm = Farm.fromDemo(demo, wallet);
            importedFarm = true;
        } catch {
            farm.say('旧农庄未能读取，原存档仍保留');
        }
    }
    // Pre-v6 saves have deliveries but no depot. Backfill once, without paying for orders again.
    if (data) for (const o of orders) if (data.done.includes(o.id)) depot[o.material][0] += o.amount;
    return { farm, depot, importedFarm };
}

export function restoredDiscoveries(data: Save, orderList: readonly Order[]) {
    const discoveries = new Set<string>();
    if (Array.isArray(data.discoveries)) {
        for (const key of data.discoveries) {
            if (typeof key !== 'string' || !/^[0-5]:[1-9]\d*$/.test(key)) continue;
            const level = Number(key.slice(2));
            if (level >= 6 && level <= maxGoodsLevel) discoveries.add(key);
        }
    }
    // Some Creator builds saved a Set as [{}]. Recover only what the
    // board and completed orders can establish, as for pre-discovery saves.
    if (!Array.isArray(data.discoveries) || (data.discoveries.length > 0 && !discoveries.size)) {
        for (const c of data.board) if (c?.kind === 'goods') rememberGoods(discoveries, c);
        for (const o of orderList) if (data.done.includes(o.id))
            for (const n of o.needs) rememberGoods(discoveries, n);
    }
    return discoveries;
}
