import type { Game, Order } from '../Game';
import { columns, maxGoodsLevel } from '../Config';
import type { Product } from '../workshop/Factory';

export type OrderPlan = {
    order: Order;
    state: '已齐货' | '可合成' | '库存不足';
    rows: ReturnType<typeof planProduct>[];
};

type Need = Order['needs'][number];

function materials(g: Game, product: Product) {
    const { rank, stock } = g.factory.info(product);
    const goods = Array<number>(maxGoodsLevel + 1).fill(0);
    const seals = goods.slice();
    g.board.forEach((item, i) => {
        if (!item || item.product !== product) return;
        if (item.kind === 'goods') goods[item.level]++;
        if (item.kind === 'seal' && g.visible(i)) seals[item.level]++;
    });
    return { goods, seals, rank, available: stock };
}

type Pool = ReturnType<typeof materials>;

function planProduct(pool: Pool, need: Need, cells: number[], planned: number) {
    const { product, level, count } = need;
    const { goods, seals, rank } = pool;
    const have = cells.length;
    // Each visible seal can supply one side of a pair. At dispenser rank
    // the remaining demand comes directly from the shared stock.
    let required = count - have - planned;
    for (let l = Math.max(level, rank); l >= rank && required > 0; --l) {
        const take = Math.min(required, goods[l]);
        goods[l] -= take;
        required -= take;
        if (l > rank) {
            const unlocked = Math.min(required, seals[l - 1]);
            seals[l - 1] -= unlocked;
            required = 2 * required - unlocked;
        }
    }
    const supplied = Math.min(required, pool.available);
    pool.available -= supplied;
    return { product, level, count, have, cells, missing: required - supplied };
}

function planNeeds(g: Game, needs: Need[]) {
    const pools = new Map<number, Pool>();
    // Keep exact matches for every requested grade before using any surplus
    // in higher merges for another grade of the same product.
    const allocations = g.allocations(needs);
    const queue = needs.map((need, index) => {
        const { product } = need;
        let pool = pools.get(product);
        if (!pool) {
            pool = materials(g, product as Product);
            pools.set(product, pool);
        }
        const cells = allocations[index];
        for (const i of cells) pool.goods[g.board[i]!.level]--;
        return { pool, need, cells, index, planned: 0 };
    });
    // Only complete pairs below the current rank can contribute. Count them
    // once per product, after matching finished goods for all requested grades.
    for (const pool of pools.values()) {
        const { goods, seals, rank } = pool;
        for (let l = 1; l < rank; ++l) {
            // Fixed orders keep their grade after promotion. Reserve
            // pairs that can fulfill one before merging the surplus upwards.
            for (const entry of queue) {
                if (entry.pool !== pool || entry.need.level !== l) continue;
                entry.planned = Math.min(goods[l], entry.need.count - entry.cells.length);
                goods[l] -= entry.planned;
            }
            goods[l + 1] += Math.floor((goods[l] + Math.min(goods[l], seals[l])) / 2);
        }
    }
    const rows: OrderPlan['rows'] = [];
    for (const entry of queue.sort((a, b) => b.need.level - a.need.level))
        rows[entry.index] = planProduct(entry.pool, entry.need, entry.cells, entry.planned);
    return rows;
}

export function planOrder(g: Game, order: Order): OrderPlan {
    const rows = planNeeds(g, order.needs);
    const state = rows.every(r => r.have === r.count) ? '已齐货'
        : rows.some(r => r.missing) ? '库存不足' : '可合成';
    return { order, state, rows };
}

// Prefer a seal to a merge because it uses one item instead of two.
export function quickPartner(g: Game, from: number) {
    const kind = g.board[from]?.kind;
    if (kind !== 'goods' && kind !== 'souvenir') return -1;
    let partner = -1, best = Infinity, lock = false;
    for (let i = 0; i < g.board.length; ++i) {
        const action = g.previewDrag(from, i);
        if (action !== 'merge' && action !== 'unseal') continue;
        const unseal = action === 'unseal';
        if (lock && !unseal) continue;
        const dx = i % columns - from % columns, dy = Math.floor(i / columns) - Math.floor(from / columns);
        const distance = dx * dx + dy * dy;
        if (unseal !== lock || distance < best) {
            partner = i;
            best = distance;
            lock = unseal;
        }
    }
    return partner;
}
