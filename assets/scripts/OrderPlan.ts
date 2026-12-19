import type { Game, Order } from './Game';
import { maxRank, PRODUCTS } from './Factory';
import { columns, maxGoodsLevel } from './Config';
import type { Product } from './Factory';

export type OrderPlan = {
    order: Order;
    state: '已齐货' | '可合成' | '缺少原料';
    rows: ReturnType<typeof planProduct>[];
    space: boolean;
};

type Need = Order['needs'][number];

function materials(g: Game, product: Product, upgrade: boolean, board: Game['board']) {
    const { rank, stock } = g.factory.info(product);
    const goods = Array<number>(maxGoodsLevel + 1).fill(0);
    const seals = goods.slice();
    board.forEach((item, i) => {
        if (!item || item.product !== product) return;
        if (item.kind === 'goods') goods[item.level]++;
        if (item.kind === 'seal' && g.visible(i)) seals[item.level]++;
    });
    const next = upgrade && rank < maxRank;
    const available = next ? Math.ceil(stock / 2) : stock;
    return { goods, seals, rank: next ? rank + 1 : rank, stock: available, available };
}

type Pool = ReturnType<typeof materials>;

function planProduct(pool: Pool, need: Need, cells: number[], checkSpace: boolean) {
    const { product, level, count } = need;
    const { goods: left, seals, rank, stock } = pool;
    const have = cells.length;
    if (level < rank) {
        const shots = count - have, take = Math.min(pool.available, shots);
        pool.available -= take;
        return { product, level, count, have, cells, stock, shots, steps: 0, seal: 0, missing: shots - take,
            freed: 0, peak: shots, used: shots };
    }
    const goods = Array<number>(level + 1).fill(0);
    const merges = goods.slice();
    const unlocks = goods.slice();

    // After a rank upgrade only complete sets of lower board goods are usable.
    let below = 0;
    for (let l = 1; l < rank; l++) {
        const items = below + left[l];
        below = Math.floor((items + Math.min(items, seals[l])) / 2);
    }
    // Expand requirements by level. A revealed seal supplies at most one
    // side of each merge. Only replay goods assigned to this particular row.
    let shots = 0, steps = 0, required = count - have;
    for (let l = level; l > 0 && required > 0; --l) {
        goods[l] = Math.min(left[l], required);
        left[l] -= goods[l];
        required -= goods[l];
        if (l === rank) {
            shots = Math.max(0, required - below);
            required -= shots;
        }
        steps += required;
        merges[l - 1] = required;
        unlocks[l - 1] = Math.min(required, seals[l - 1]);
        seals[l - 1] -= unlocks[l - 1];
        required = 2 * required - unlocks[l - 1];
    }
    const onHand = Math.min(shots, pool.available);
    const missing = shots - onHand;
    pool.available -= onHand;

    // Replay only planned moves. Merge available pairs before taking another
    // item, including when a full board can be relieved without a pickup.
    let used = 0, peak = 0, seal = 0;
    function settle(start: number, taken: number) {
        for (let l = start; l < level; l++) {
            while (merges[l] && goods[l] >= (unlocks[l] ? 1 : 2)) {
                if (unlocks[l]) {
                    if (!seal && taken <= onHand) seal = l;
                    unlocks[l]--;
                } else goods[l]--;
                merges[l]--;
                goods[l]--;
                goods[l + 1]++;
                used--;
            }
        }
    }
    if (checkSpace) settle(1, 0);
    const freed = -used;
    for (let i = 0; checkSpace && i < shots; i++) {
        goods[rank]++;
        peak = Math.max(peak, ++used);
        settle(rank, i + 1);
    }
    return { product, level, count, have, cells, stock, shots, steps, seal, missing, freed, peak, used };
}

function planNeeds(g: Game, needs: Need[], checkSpace: boolean, upgrade = false, board = g.board) {
    const pools = new Map<number, Pool>();
    // Keep exact matches for every requested grade before using any surplus
    // in higher merges. J1–J3 each need both a 9 and a 10 of the same product.
    const allocations = g.allocations(needs, board);
    const queue = needs.map((need, index) => {
        const { product } = need;
        let pool = pools.get(product);
        if (!pool) {
            pool = materials(g, product as Product, upgrade, board);
            pools.set(product, pool);
        }
        const cells = allocations[index];
        for (const i of cells) pool.goods[board[i]!.level]--;
        return { pool, need, cells, index };
    });
    const rows: OrderPlan['rows'] = [];
    for (const entry of queue.sort((a, b) => b.need.level - a.need.level))
        rows[entry.index] = planProduct(entry.pool, entry.need, entry.cells, checkSpace);
    return rows;
}

function hasSpace(rows: OrderPlan['rows'], free: number) {
    // Do all possible board merges first. Finish rows that release space in
    // ascending peak order, then those needing the most temporary workspace.
    const jobs = rows.map(r => {
        free += r.freed;
        return { peak: r.peak + r.freed, cost: r.used + r.freed };
    });
    jobs.sort((a, b) => {
        if (a.cost < 0 && b.cost < 0) return a.peak - b.peak;
        if (a.cost < 0 || b.cost < 0) return a.cost - b.cost;
        return (b.peak - b.cost) - (a.peak - a.cost);
    });
    for (const job of jobs) {
        if (job.peak > free) return false;
        free -= job.cost;
    }
    return true;
}

export function planOrder(g: Game, order: Order): OrderPlan {
    const rows = planNeeds(g, order.needs, true);
    const space = hasSpace(rows, g.board.filter(c => c === null).length);
    const state = rows.every(r => r.have === r.count) ? '已齐货'
        : rows.some(r => r.missing) ? '缺少原料' : '可合成';
    return { order, state, rows, space };
}

/** One shared material pool for all remaining celebration orders. */
export function celebrationPlan(g: Game) {
    const available = PRODUCTS.every(p => g.factory.info(p).open);
    const remaining = g.orderList.filter(o => o.id[0] === 'J' && !g.done.includes(o.id));
    const needs = remaining.flatMap(o => o.needs);
    let currentSlots = 0, otherSlots = 0;
    const rows = (available ? PRODUCTS : []).map(product => {
        const { rank, stock } = g.factory.info(product);
        const targets = [9, 10].map(level => ({
            product, level,
            count: needs.reduce((sum, n) => sum + (n.product === product && n.level === level ? n.count : 0), 0),
        }));
        const [low, high] = planNeeds(g, targets, false);
        const shots = low.shots + high.shots, steps = low.steps + high.steps;
        const [nextLow, nextHigh] = rank < maxRank ? planNeeds(g, targets, false, true) : [low, high];
        const sealBlocked = rank < maxRank && g.board.some(c => c?.kind === 'seal' &&
            c.product === product && c.level <= rank);
        function grade({ level, count, have }: OrderPlan['rows'][number]) {
            const first = remaining[0]?.needs.find(n => n.product === product && n.level === level);
            const here = Math.min(have, first?.count ?? 0);
            currentSlots += here;
            otherSlots += have - here;
            return { count, have, missing: count - have };
        }
        return {
            product, rank, nine: grade(low), ten: grade(high), stock, shots, steps,
            missing: low.missing + high.missing, sealBlocked,
            savedShots: shots - nextLow.shots - nextHigh.shots,
            savedSteps: steps - nextLow.steps - nextHigh.steps,
        };
    });
    return { rows, free: g.board.filter(c => c === null).length, currentSlots, otherSlots };
}

// Replan with the target's finished goods set aside. The same cell may be
// credited to both tickets despite a spare copy. Never count it as free space.
function usesTarget(g: Game, target: OrderPlan, candidate: OrderPlan) {
    const held = target.rows.flatMap(r => r.cells);
    if (!held.length || candidate.order.id === target.order.id) return false;
    const board = g.board.slice();
    for (const cell of held) board[cell] = null;
    const rows = planNeeds(g, candidate.order.needs, true, false, board);
    return rows.some((r, i) => r.have < candidate.rows[i].have || r.shots > candidate.rows[i].shots) ||
        !hasSpace(rows, g.board.filter(c => c === null).length);
}

export function alternative(g: Game, target: OrderPlan, plans: OrderPlan[]) {
    if (target.state !== '缺少原料') return;
    const available = plans.filter(plan => plan.space && plan.state !== '缺少原料' &&
        !plan.rows.some(row => target.rows.some(r => r.missing && r.product === row.product)) &&
        !usesTarget(g, target, plan));
    return available.find(plan => plan.state === '已齐货') ?? available[0];
}

// Use the open tickets, not the recipe catalogue. A future wave or a later
// course of the feast may need a different grade of the same ingredient.
export function prepItem(g: Game, target: OrderPlan, plans: OrderPlan[]) {
    const candidates = [target, ...plans.filter(p => p.order.id !== target.order.id)];
    for (const { order, rows } of candidates) {
        for (const { product, level, have, count } of rows) {
            if (have >= count || target.rows.some(r => r.product === product && r.missing)) continue;
            const part = planOrder(g, { ...order, needs: [{ product, level, count: have + 1 }] });
            if (part.space && part.state === '可合成' && !usesTarget(g, target, part)) return { order, product, level };
        }
    }
}

// Choose a destination only. Play checks both gestures against the same
// selected order before committing. A seal uses one item instead of two.
export function quickPartner(g: Game, from: number) {
    if (g.board[from]?.kind !== 'goods') return -1;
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

// During a stockout, look for a move that preserves goods already allocated to this order.
export function nextBoardMove(g: Game, plan: OrderPlan) {
    const cells = g.board;
    const room = cells.includes(null);
    const rows = plan.rows.filter(r => r.have < r.count);
    // In a mixed order the text suggests the flavour that can be finished now.
    rows.sort((a, b) => Number(!!a.missing) - Number(!!b.missing));
    for (const r of rows) {
        const keep = new Set(plan.rows.flatMap(row => row.cells));
        const pieces = cells.flatMap((item, i) => item?.kind === 'goods' && item.product === r.product &&
            item.level < r.level && !keep.has(i) ? [i] : []);
        const take = () => {
            if (!room || !r.stock) return;
            const from = cells.findIndex(c => c?.kind === 'source' && c.product === r.product);
            if (from >= 0) return { from, to: -1, action: 'take' as const, product: r.product };
        };
        for (const from of pieces) {
            const to = cells.findIndex((item, j) => item?.kind === 'seal' &&
                item.product === r.product && item.level === cells[from]!.level && g.previewDrag(from, j) === 'unseal');
            if (to >= 0) return { from, to, action: 'unseal' as const, product: r.product };
        }
        for (const from of pieces) {
            const to = pieces.find(j => g.previewDrag(from, j) === 'merge');
            if (to !== undefined) return { from, to, action: 'merge' as const, product: r.product };
        }
        const pickup = take();
        if (pickup) return pickup;
    }
}
