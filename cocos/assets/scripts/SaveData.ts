import { calendars, initialBoard, maxGoodsLevel } from './Config';
import type { Calendar, Item, Order } from './Config';
import { dayOrders, capacityOn } from './orders/OrderProgress';
import { BoardSupply, PRODUCTS } from './BoardSupply';
import type { FactorySave } from './workshop/Factory';
import { Farm } from './farm/Farm';

export const saveVersion = 15;
// This is the installed storage location. A schema change must still read it.
export const saveKey = 'popcorn-economy-v15';

export type Save = {
    v: typeof saveVersion; calendar?: number;
    cash: number; farm: ReturnType<Farm['snapshot']>; at: number; day: number; genes: number; coins: number;
    factory: FactorySave; board: (Item | null)[]; warehouse: Item[]; catalog?: number[];
    done: string[]; sound: boolean; music: boolean;
};
const unsigned = (n: number) => Number.isSafeInteger(n) && n >= 0;

function validSave(data: Save, supply: BoardSupply, orders: Order[]) {
    if (!unsigned(data.at) || !unsigned(data.day) || !data.day || !unsigned(data.coins) || !unsigned(data.cash) ||
        !unsigned(data.genes) || !supply.validFor(data.day) ||
        typeof data.music !== 'boolean' || typeof data.sound !== 'boolean') return false;
    if (!Array.isArray(data.done) || new Set(data.done).size !== data.done.length ||
        !data.done.every(id => orders.some(o => o.id === id && o.needs.every(n => supply.state.open[n.product + 2])))) return false;
    if (data.catalog !== undefined && (!Array.isArray(data.catalog) || data.catalog.length !== PRODUCTS.length ||
        !data.catalog.every((mask, p) => unsigned(mask) && mask < 2 ** maxGoodsLevel &&
            (!mask || supply.state.open[p + 2])))) return false;
    const original = initialBoard();
    if (!Array.isArray(data.board) || data.board.length !== original.length ||
        !Array.isArray(data.warehouse) || data.warehouse.length > capacityOn(data.day, supply.calendar) ||
        !data.warehouse.every(c => c?.kind === 'goods')) return false;
    const sources = [0, 0, 0, 0, 0, 0];
    let warehouses = 0;
    for (const [i, item] of data.board.concat(data.warehouse).entries()) {
        const seal = original[i];
        if (seal?.kind === 'seal' && supply.calendar.unlockDay(i) > data.day && item?.kind !== 'seal') return false;
        if (item === null) continue;
        const {kind, product, level} = item;
        if (!unsigned(product) || product >= 12 || !unsigned(level) || !level || level > maxGoodsLevel) return false;
        if (kind === 'seal') {
            if (seal?.kind !== 'seal' || seal.product !== product || seal.level !== level) return false;
        } else if (kind === 'warehouse') {
            if (product !== 0 || level !== 1) return false;
            warehouses++;
        } else {
            if (!supply.state.open[product + 2]) return false;
            if (kind === 'source' && level === 1) sources[product % 6]++;
            else if (kind !== 'goods') return false;
        }
    }
    return warehouses === 1 && sources.every((n, i) => n === Number(supply.state.open[i + 2]));
}

export function writeSave(calendar: Calendar, state: Omit<Save, 'v' | 'calendar'>) {
    // Preserve the original wire format for the first calendar.
    const id = calendar.id === calendars[0].id ? undefined : calendar.id;
    return JSON.stringify({ v: saveVersion, calendar: id, ...state });
}

export function readSave(raw: string, releases: readonly Calendar[] = calendars) {
    const data: Save = JSON.parse(raw);
    if (data?.v !== saveVersion || !data.factory || !data.farm) throw Error('经营存档版本不符');
    const calendar = data.calendar === undefined ? calendars[0] : releases.find(c => c.id === data.calendar);
    if (!calendar) throw Error('经营存档版本不符');
    const wallet = { coins: data.coins, cash: data.cash };
    const farm = Farm.load(data.farm, wallet);
    const supply = new BoardSupply(farm, data.factory, calendar);
    const orders = dayOrders(data.day, calendar);
    if (!validSave(data, supply, orders)) throw Error('经营存档无效');
    return { data, supply, wallet, farm, orders };
}
