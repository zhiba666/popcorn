import type { Farm } from './farm/Farm';
import {
    initialBoard, materials, maxGoodsLevel, processingLevel, processingSize, warehouseCapacity,
} from './Config';
import type { Item, Processing } from './Config';
import { canStore } from './board/BoardRules';
import { Collections } from './collections/Collections';
import type { CollectionSave } from './collections/Collections';
import { validOrderProgress } from './orders/OrderProgress';
import { Factory, PRODUCTS } from './workshop/Factory';
import type { FactorySave } from './workshop/Factory';

export type Save = {
    collection?: CollectionSave;
    at: number;
    factory: FactorySave;
    board: (Item | null)[];
    coins: number;
    cash: number;
    done: string[];
    sound: boolean;
    music: boolean;
    v: 9;
    farm: ReturnType<Farm['snapshot']>;
    warehouse: Item[];
    processing: Processing;
    depot: number[][];
};

function unsigned(value: number): boolean {
    return Number.isSafeInteger(value) && value >= 0;
}

// A customer supplies the entire batch, even for products whose dispenser is still locked.
function validProcessing(batch: Processing): boolean {
    if (!batch || !unsigned(batch.product) || batch.product >= PRODUCTS.length || !Array.isArray(batch.cells))
        return false;
    if (batch.cells.length === 0) return true;
    if (batch.cells.length !== processingSize ** 2) return false;
    let units = 0;
    for (const item of batch.cells) {
        if (item === null) continue;
        if (item.kind !== 'goods' || item.product !== batch.product ||
            !unsigned(item.level) || item.level < 1 || item.level > processingLevel) return false;
        units += 2 ** (item.level - 1);
    }
    return units === processingSize ** 2;
}

function validSave(data: Save, factory: Factory): boolean {
    if (data.factory?.version !== 6 || !data.factory.supplies || !validProcessing(data.processing)
        || !unsigned(data.at) || !unsigned(data.coins) || !unsigned(data.cash)
        || typeof data.music !== 'boolean' || typeof data.sound !== 'boolean'
        || !Array.isArray(data.depot) || data.depot.length !== materials.length
        || !data.depot.every((row, i) => Array.isArray(row) && row.length === materials[i].length && row.every(unsigned))) return false;

    const original = initialBoard();
    if (!Array.isArray(data.board) || data.board.length !== original.length) return false;
    if (!Array.isArray(data.warehouse) || data.warehouse.length > warehouseCapacity ||
        !data.warehouse.every(item => item && canStore(item))) return false;
    const products = PRODUCTS.map(p => factory.info(p));
    const sources = PRODUCTS.map(() => 0);
    const pieces = data.board.concat(data.warehouse);
    let warehouses = 0, processors = 0;
    for (let i = 0; i < pieces.length; i++) {
        const item = pieces[i];
        if (item === null) continue;
        if (item.kind === 'warehouse' || item.kind === 'processor') {
            if (item.product !== 0 || item.level !== 1) return false;
            if (item.kind === 'warehouse') warehouses++;
            else processors++;
        } else if (item.kind === 'building') {
            if (!unsigned(item.product) || !unsigned(item.level) || !materials[item.product]?.[item.level-1]) return false;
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
    if (warehouses !== 1 || processors !== 1) return false;
    if (PRODUCTS.some(p => sources[p] !== Number(products[p].open)
        || (products[p].open && p > 0 && !products[p - 1].open))) return false;
    return validOrderProgress(data.done, PRODUCTS.find(p => !products[p].open));
}

export function readSave(raw: string) {
    const data: Save = JSON.parse(raw);
    if (data?.v !== 9) throw new Error('游戏存档版本不匹配');
    const factory = new Factory(data.factory);
    const collection = new Collections(data.collection);
    if (!validSave(data, factory) || data.collection === null ||
        !collection.restore(factory, data.board.concat(data.warehouse))) {
        throw new Error('游戏存档无效');
    }
    return { data, factory, collection };
}
