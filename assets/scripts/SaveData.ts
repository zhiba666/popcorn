import type { Farm } from './farm/Farm';
import {
    initialBoard, maxGoodsLevel, processingLevel, processingSize, warehouseCapacity,
} from './Config';
import type { Item, Processing } from './Config';
import { canStore } from './board/BoardRules';
import { validOrderProgress } from './orders/OrderProgress';
import { Factory, PRODUCTS } from './workshop/Factory';
import type { FactorySave } from './workshop/Factory';

export type Save = {
    at: number;
    factory: FactorySave;
    board: (Item | null)[];
    coins: number;
    cash: number;
    done: string[];
    sound: boolean;
    music: boolean;
    v: 9;
    farm: Parameters<typeof Farm.load>[0];
    warehouse: Item[];
    processing: Processing;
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
        || typeof data.music !== 'boolean' || typeof data.sound !== 'boolean') return false;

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
        } else if (item.kind === 'seal') {
            const seal = original[i];
            if (seal?.kind !== 'seal' || item.product !== seal.product || item.level !== seal.level) return false;
        } else {
            if (!unsigned(item.product) || !products[item.product]?.open
                || !unsigned(item.level) || item.level < 1 || item.level > maxGoodsLevel) return false;
            if (item.kind === 'source') {
                if (item.level !== products[item.product].rank) return false;
                sources[item.product]++;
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
    // Keep board positions and warehouse order when discarding retired pieces from older saves.
    if (data && typeof data === 'object' && 'depot' in data) {
        const retired = (item: { kind: string } | null) => item?.kind === 'building' || item?.kind === 'souvenir';
        if (Array.isArray(data.board)) data.board = data.board.map(item => retired(item) ? null : item);
        if (Array.isArray(data.warehouse)) data.warehouse = data.warehouse.filter(item => !retired(item));
    }
    if (data?.v !== 9) throw new Error('游戏存档版本不匹配');
    const factory = new Factory(data.factory);
    if (!validSave(data, factory)) throw new Error('游戏存档无效');
    return { data, factory };
}
