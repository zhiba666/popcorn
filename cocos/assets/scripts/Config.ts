export type Item = {
    kind: 'source' | 'goods' | 'seal' | 'warehouse';
    product: number;
    level: number;
};

export type Order = {
    id: string;
    needs: { product: number; level: number; count: number }[];
    gold: number;
    stage: number;
};

export const ingredients = ['牛奶', '甘蔗', '草莓', '坚果', '小麦', '可可'];
export const productTitles = [
    '黄油爆米花', '焦糖爆米花', '草莓爆米花球', '坚果爆米花棒', '华夫爆米花脆筒', '巧克力爆米花方',
    '牛奶米饼', '焦糖米饼', '草莓米饼', '坚果米饼', '小麦米饼', '巧克力米饼',
];
export const productNames = ['黄油', '焦糖', '草莓球', '坚果棒', '华夫脆筒', '巧克力方', ...productTitles.slice(6)];

export const crops = ['玉米', '鲜奶', '甘蔗', '草莓', '水稻', '坚果', '小麦', '可可'];
// Public stock indices 0–7 are the farm inputs, 8–9 are the two base foods.
export const supplies = ['玉米', '水稻', '牛奶', '甘蔗', '草莓', '坚果', '小麦', '可可', '普通爆米花', '普通米饼'];
export const machineProducts = ['普通爆米花', '普通米饼', ...productTitles];
export const machineNames = [
    ...machineProducts.map(name => name + '机'),
    '爆米花包装机', '米饼包装机', '爆米花传送带', '米饼传送带', '公共库存', '成品库存',
];

// Each product's first order and its board region share the same business day.
export const productRoute = [0, 1, 2, 6, 3, 7, 8, 4, 9, 10, 5, 11];

export const columns = 7;
export const center = 31;
export const warehouseCapacity = 5;
export const holdDelay = 0.25;
export const holdInterval = 0.08;
export const maxGoodsLevel = 12;

// Each customer code identifies a portrait in row-major atlas order.
export const customerCodes = 'RBDFLANHCTGEUVIQKJ';

// One four-cell region per product. The symbol gives its product ID, the number its fixed seal level.
const symbols = '黄焦球棒筒方奶糖莓果麦巧';
const layout = [
    '方8 方6 焦3 焦4 球3 球5 球4',
    '方6 方4 焦1 焦2 球2 奶3 奶5',
    '黄2 黄1 .  .  .  奶2 奶3',
    '黄4 黄2 .  .  .  棒2 棒4',
    '麦7 麦4 .  .  仓 棒3 棒6',
    '麦6 麦5 .  .  .  糖3 糖5',
    '果6 果4 .  .  .  糖4 糖6',
    '果7 果5 筒4 莓3 莓4 巧5 巧6',
    '筒7 筒5 筒5 莓5 莓6 巧6 巧8',
].join(' ').split(/\s+/);

// One calendar supplies the board, orders, blueprints and storage for a save.
export const machineRoute = [0, ...productRoute.map(p => p + 2)];
const rice = machineRoute.indexOf(8);
machineRoute.splice(rice, 0, 1);

export function createCalendar(id: number, launchDays: number[], storageDays: number[]) {
    const regions = productRoute.map((product, index) => ({
        day: launchDays[index],
        cells: layout.flatMap((cell, i) => cell[0] === symbols[product] ? [i] : []),
    }));
    const cellDays = layout.map(() => 1);
    for (const region of regions) {
        for (const cell of region.cells) cellDays[cell] = region.day;
    }
    // The rice base opens one day before the first finished rice cake.
    const dates = [1, ...launchDays];
    const riceDay = dates[rice];
    dates.splice(rice, 0, riceDay - 1);
    return {
        id, launchDays: Object.freeze(launchDays), storageDays: Object.freeze(storageDays), regions, riceDay,
        unlockDay: (cell: number) => cellDays[cell],
        firstDay: (machine: number) => dates[machineRoute.indexOf(machine)],
    };
}
export type Calendar = ReturnType<typeof createCalendar>;

// Published calendars stay unchanged. Append a new ID for a new release.
// Existing v15 records predate calendar IDs and always use the first entry.
export const calendars = Object.freeze([
    createCalendar(1, [1, 3, 5, 8, 10, 12, 15, 18, 21, 24, 27, 30], [3, 9, 18, 31, 48]),
]);
export const currentCalendar = calendars[calendars.length - 1];
export const { launchDays, regions, unlockDay } = currentCalendar;
export const lastLaunchDay = launchDays[launchDays.length - 1];

export function initialBoard(): (Item | null)[] {
    return layout.map((cell): Item | null => {
        if (cell === '.') return null;
        if (cell === '仓') return { kind: 'warehouse', product: 0, level: 1 };
        return { kind: 'seal', product: symbols.indexOf(cell[0]), level: Number(cell.slice(1)) };
    });
}
