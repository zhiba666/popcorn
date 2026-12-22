import { PRODUCTS } from './workshop/Factory';
import { crops } from './Config';
import type { Game } from './Game';
import { numberText } from './Paint';

export type DebugAction =
    | { kind: 'coins' | 'cash'; amount: number }
    | { kind: 'supplies'; crop: number | 'all'; amount: number }
    | { kind: 'time'; seconds: number }
    | { kind: 'speed'; rate: 1 | 4 | 16 }
    | { kind: 'refill' | 'dispatch' | 'materials' | 'consume' | 'restock' }
    | { kind: 'prepare'; id: string };

export const debugTimes = [
    { seconds: 60, label: '1 分钟' },
    { seconds: 600, label: '10 分钟' },
    { seconds: 3600, label: '1 小时' },
    { seconds: 28800, label: '8 小时' },
];

export function applyDebugAction(g: Game, action: DebugAction): string {
    if (g.loadFailed) return '存档异常，无法调试';
    if (action.kind === 'time') {
        const step = debugTimes.find(t => t.seconds === action.seconds);
        if (!step || g.farm.clock + step.seconds > 1e12) return '快进时间无效';
        const before = g.factory.totalStock;
        g.advanceTime(step.seconds);
        return '快进 ' + step.label + '，入库 ' + numberText(g.factory.totalStock - before) + ' 件';
    }

    switch (action.kind) {
        case 'speed':
            g.speed = action.rate;
            return '速度 ' + action.rate + '×';
        case 'prepare': {
            const order = g.current().find(o => o.id === action.id);
            if (!order) return '订单不可用';
            if (!g.canSupply(order)) return '产线未解锁';
            return g.prepareTicket(order) ? '已备齐 ' + order.id : '棋盘空格不足';
        }
        case 'dispatch': {
            let total = 0;
            for (const p of PRODUCTS) while (g.factory.take(p)) total++;
            return '出库 ' + total + ' 件';
        }
        case 'refill':
            for (const i of PRODUCTS) {
                const line = g.factory.state.products[i];
                if (!line.open) continue;
                const { capacity, reserved } = g.factory.info(i);
                line.stock = capacity - reserved;
            }
            return '已补满可用仓位';
        case 'materials':
            g.depot.forEach(row => row[0] += 10);
            return '基础建材各 +10';
        case 'consume':
            g.supplies.forEach((stock, i) => g.supplies[i] = Math.max(0, stock - 64));
            return '原料各扣除至多 64 份';
        case 'restock':
            g.factory.deliverSupplies(g.supplies.map(q => Math.max(0, 512 - q)));
            return '原料已补至 512';
    }
    const { amount } = action;
    if (!Number.isSafeInteger(amount) || amount < 0) return '数量无效';
    if (action.kind !== 'supplies') {
        const key = action.kind, name = key === 'coins' ? '金币' : '钞票';
        if (!Number.isSafeInteger(g[key] + amount)) return name + '数量超限';
        g[key] = amount ? g[key] + amount : 0;
        return amount ? name + ' +' + numberText(amount) : name + '已清零';
    }

    const { crop } = action;
    if (crop !== 'all' && (!Number.isInteger(crop) || !crops[crop])) return '原料无效';
    const stock = g.factory.state.supplies;
    const name = crop === 'all' ? '全部原料' : crops[crop];
    if (!amount) {
        // Paid batches and shipments in transit still arrive normally.
        if (crop === 'all') stock.fill(0);
        else stock[crop] = 0;
        return name + '已清零';
    }
    const load = crops.map((_, i) => crop === 'all' || crop === i ? amount : 0);
    const incoming = g.farm.incoming;
    if (load.some((n, i) => !Number.isSafeInteger(stock[i] + n + incoming[i]))) return '原料数量超限';
    g.factory.deliverSupplies(load);
    return name + (crop === 'all' ? '各 +' : ' +') + numberText(amount);
}
