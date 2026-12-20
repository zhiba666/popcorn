import { crops } from './Config';
import type { Game } from './Game';
import { numberText } from './Paint';

export type DebugAction =
    | { kind: 'coins'; amount: number }
    | { kind: 'supplies'; crop: number | 'all'; amount: number }
    | { kind: 'time'; seconds: number };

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
        g.advance(step.seconds);
        return '快进 ' + step.label + '，入库 ' + numberText(g.factory.totalStock - before) + ' 件';
    }

    const { amount } = action;
    if (!Number.isSafeInteger(amount) || amount < 0) return '数量无效';
    if (action.kind === 'coins') {
        if (!Number.isSafeInteger(g.coins + amount)) return '金币数量超限';
        g.coins = amount ? g.coins + amount : 0;
        return amount ? '金币 +' + numberText(amount) : '金币已清零';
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
    // Restoring a save immediately credits all in-flight farm deliveries.
    const incoming = g.farm.snapshot().incoming;
    if (load.some((n, i) => !Number.isSafeInteger(stock[i] + n + incoming[i]))) return '原料数量超限';
    g.factory.deliverSupplies(load);
    return name + (crop === 'all' ? '各 +' : ' +') + numberText(amount);
}
