import { coinsPerUnit, recipes } from './orders/OrderRecipes';

export type Item = {
    kind: 'source' | 'goods' | 'seal' | 'souvenir' | 'building' | 'warehouse' | 'processor';
    product: number;
    level: number;
};

export type Processing = {
    product: number;
    cells: (Item | null)[]; // Empty until accepted, then a dedicated board for this batch.
};

export type Order = {
    id: string;
    needs: { product: number; level: number; count: number }[];
    gold: number;
    stage: number;
};

export const productNames = ['黄油', '焦糖', '草莓球', '坚果棒', '华夫脆筒', '巧克力方'];
export const productTitles = ['黄油爆米花', '焦糖爆米花', '草莓爆米花球', '坚果爆米花棒', '华夫爆米花脆筒', '巧克力爆米花方'];
export const crops = ['玉米', '鲜奶', '甘蔗', '草莓', '坚果', '小麦', '可可'];
export const materials = [
    ['木片', '木板', '木梁', '木构件'],
    ['碎石', '石砖', '石柱', '石构件'],
    ['铁片', '铁条', '铁架', '铁构件'],
];
export const columns = 7;
export const center = 31;
export const warehouseCapacity = 5;
export const processingSize = 4;
export const processingLevel = 5;
export const processingReward = 200;
export const holdDelay = 0.25;
export const holdInterval = 0.08;

// Product indices follow the dispenser unlock order. A dot is an open cell.
const layout = [
    '原6 原6 原7 焦3 球3 焦6 焦6',
    '焦5 焦3 焦1 焦2 球3 球2 球5',
    '原5 原1 .  .  .  球1 焦7',
    '夹6 原2 .  .  .  棒1 棒5',
    '夹6 原3 台 发 仓 棒2 球6',
    '夹7 原3 .  .  .  棒3 球6',
    '薄6 夹1 .  .  .  棒3 球7',
    '夹5 夹2 夹3 薄2 薄1 薄3 薄5',
    '薄7 薄6 夹3 薄3 棒6 棒6 棒7',
];

export function initialBoard(): (Item | null)[] {
    return layout.join(' ').split(/\s+/).map((cell): Item | null => {
        if (cell === '.') return null;
        if (cell === '发') return { kind: 'source', product: 0, level: 1 };
        if (cell === '仓') return { kind: 'warehouse', product: 0, level: 1 };
        if (cell === '台') return { kind: 'processor', product: 0, level: 1 };
        return { kind: 'seal', product: '原焦球棒薄夹'.indexOf(cell[0]), level: Number(cell[1]) };
    });
}

export const maxGoodsLevel = 12;

// Each customer code identifies a portrait in row-major atlas order.
export const customerCodes = 'RBDFLANHCTGEUVIQKJ';
export const customersPerLine = 3;
export const ordersPerCustomer = 10;

export const orders: Order[] = recipes.flatMap((chain, customer) =>
    chain.map((goods, visit) => ({
        id: customerCodes[customer] + (visit + 1),
        stage: Math.floor(customer / customersPerLine),
        needs: goods.map(([product, level]) => ({ product, level, count: 1 })),
        gold: coinsPerUnit * goods.reduce((total, [, level]) => total + 2 ** (level - 6), 0),
    })));
export const regularCount = orders.length;
