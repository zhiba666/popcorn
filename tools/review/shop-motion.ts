import { center, customerCodes, regions } from '../../cocos/assets/scripts/Config';
import { Game } from '../../cocos/assets/scripts/Game';
import { cx, cy } from '../../cocos/assets/scripts/board/BoardMotion';
import { dayOrders } from '../../cocos/assets/scripts/orders/OrderProgress';
import { hall } from './scenes';
import type { Sequences } from './motion';

export function shopMotion({ play, paint, sequence, clear, tap, labels }: Sequences) {
    for (const market of [true, false]) {
        const p = play(Game.preset('middle'));
        if (market) p['open']('config');
        else {
            p.selectPage('factory');
            p.floor.panel = { id: 2 };
        }
        p.tick(.71);
        clear();
        p.render(paint);
        const [x, y] = labels.get('uiClose')!;
        sequence(market ? 'dismiss' : 'dismiss-machine', 3, 2,
            market ? [20, 372, 710, 609] : [20, 174, 710, 960], i => {
                if (i === 0) p.down(x, y);
                if (i === 1) p.up(x, y);
                p.tick(i === 0 ? .13 : i === 1 ? .01 : .04);
                p.render(paint);
                if ((i < 5) !== labels.has('uiClose')) throw Error('Unexpected close frame ' + i);
            });
    }
    {
        // Compatibility with older saves. A broken-up date plate must
        // leave every formerly unlocked product and all adjacent cells visible.
        const p = play(hall(2)), g = p.game;
        const area = regions.find(r => r.day === 3)!.cells;
        const original = g.board.slice();
        const frames = sequence('remnants', 4, 4, [cx(area[0]) - 55, cy(area[0]) - 55, 210, 210], mask => {
            area.forEach((cell, i) => {
                const item = original[cell]!;
                g.board[cell] = mask & (1 << i) ? { ...item, kind: 'goods' } : item;
            });
            p.render(paint);
        });
        for (const id of ['velvet', 'velvetFoot', 'velvetCap']) {
            if (!frames.has(id)) throw Error('Missing partial cover ' + id);
        }
    }
    for (const [product, level] of [[6, 1], [0, 9], [11, 11]]) {
        const p = play(Game.preset('complete')), g = p.game;
        const from = 16, to = 17;
        for (const i of [from, to]) g.board[i] = { kind: 'goods', product, level };
        p.tick(.75);
        clear();
        p.render(paint);
        p.down(cx(from), cy(from));
        p.move(cx(to), cy(to));
        const frames = sequence('merge-' + (level + 1), 4, 2, [cx(to) - 97, cy(to) - 86, 184, 172], i => {
            if (i === 1) p.up(cx(to), cy(to));
            p.tick([.11, .047, .063, .08, .077, .119, .225, .27][i]);
            p.render(paint);
        });
        if (g.board[from] || g.board[to]?.level !== level + 1 ||
            frames.has('diadem') !== (level === 11) || frames.has('laurel') !== (level >= 9) ||
            frames.has('cracker') !== (product >= 6)) throw Error('Incomplete merge for ' + product);
    }
    {
        const p = play(hall(1)), g = p.game;
        sequence('counter', 1, 5, [0, 73, 750, 147], i => {
            if (i === 1) {
                const order = g.current()[0];
                if (!g.prepareTicket(order)) throw Error('Missing first ticket');
                p['feedback'].pickup(g, g.allocations(order.needs)[0][0], p['time']);
            }
            p.tick([.57, .21, .25, .13, .24][i]);
            p.render(paint);
        });
        const q = play(hall(18));
        q.selectPage('factory');
        q.selectPage('board');
        sequence('welcome', 1, 6, [0, 73, 750, 147], i => {
            q.tick([.008, .093, .081, .094, .113, .235][i]);
            q.render(paint);
        });
    }

    {
        const p = play(Game.preset('complete')), g = p.game;
        const collection = (product: number) => {
            g.board.fill(null, 0, 12);
            for (const level of product ? [1, 3, 6, 8, 9, 10, 12] : [3, 5, 12]) {
                g.board[level - 1] = { kind: 'goods', product, level };
            }
            p.tick(.6);
            clear();
            p.render(paint);
            const slot = product ? 0 : 11;
            p.down(cx(slot), cy(slot));
            p.up(cx(slot), cy(slot));
            clear();
            p.render(paint);
            p.down(61, 250);
            p.up(61, 250);
        };
        collection(0);
        const velvet = sequence('catalog', 3, 2, [68, 323, 614, 608], i => {
            if (i === 3) {
                p.render(paint);
                tap(p, 'uiClose');
                collection(11);
                clear();
            }
            p.tick([.065, .13, .27][i % 3]);
            p.render(paint);
        });
        for (const key of ['caseOak', 'caseJade', 'caseSky', 'caseRuby', 'uiUnknown']) {
            if (!velvet.has(key)) throw Error('Missing collection frame ' + key);
        }
    }
    {
        const p = play(hall(43));
        p.tick(.5);
        clear();
        p.render(paint);
        tap(p, '第 43 天');
        const calendar = sequence('ledger', 3, 1, [78, 386, 594, 360], i => {
            p.tick([.032, .13, .3][i]);
            p.render(paint);
        });
        if (!calendar.has('todayLeaf') || !calendar.has('futureLeaf')) throw Error('Missing calendar');
        const [x, y] = labels.get('需求汇总')!;
        sequence('buttons', 3, 2, [437, 270, 233, 112], i => {
            if (i === 1) p.down(x, y);
            if (i === 3) p.move(x - 192, y);
            if (i === 4) p.move(x, y);
            if (i === 5) p.cancel();
            p.tick([.03, .018, .08, .02, .03, .02][i]);
            p.render(paint);
            const changed = labels.get('需求汇总')![1] > y;
            if (changed !== [1, 2, 4].includes(i)) throw Error('Calendar key travel ' + i);
        });
        tap(p, '需求汇总');
        const rows = sequence('serving', 3, 1, [78, 401, 594, 326], i => {
            p.tick([.03, .13, .31][i]);
            p.render(paint);
        });
        if (!rows.has('levelChip') || !rows.has('servicePlate')) throw Error('Missing merchant tokens');
    }

    const start = () => {
        const p = play(hall(1));
        p.game.supply.seed(49);
        p.tick(.4);
        clear();
        p.render(paint);
        return p;
    };

    {
        const p = start(), g = p.game;
        p.down(cx(center), cy(center));
        sequence('lever', 4, 2, [207, 575, 336, 325], i => {
            if (i === 5) p.up(cx(center), cy(center));
            p.tick([.09, .12, .055, .046, .09, .08, .095, .23][i]);
            p.render(paint);
        });
        if (g.supply.totalStock >= 48) throw Error('Lever did not dispense');
        const stock = g.supply.state.stock[2];
        stock[0] = 0;
        sequence('restock', 4, 1, [263, 654, 224, 190], i => {
            if (i === 1) {
                p.down(cx(center), cy(center));
                p.up(cx(center), cy(center));
            }
            if (i === 2) g.factory.state.units[14].job = { id: 2, rank: 1, progress: .99 };
            p.tick([.1, .05, .05, .32][i]);
            if (i === 2) p.tick(.088);
            p.render(paint);
        });
    }

    {
        const p = play(Game.preset('complete')), g = p.game;
        // Arrange the six paired dispensers in a line to inspect both series at equal scale.
        const items = Array.from({ length: 6 }, (_, i) => g.board[g.sourceFor(i)]!);
        for (let i = 0; i < items.length; ++i) {
            const slot = g.sourceFor(i);
            [g.board[28 + i], g.board[slot]] = [items[i], g.board[28 + i]];
        }
        p.tick(.4);
        sequence('switch', 1, 4, [29, 681, 596, 135], i => {
            if (i === 1) for (let cell = 28; cell < 34; ++cell) {
                const x = cx(cell) + 29, y = cy(cell) - 28;
                p.down(x, y);
                p.up(x, y);
            }
            p.tick([.01, .05, .09, .26][i]);
            p.render(paint);
        });
        if (items.some(item => item.product < 6)) throw Error('Missed a dispenser switch');
    }

    {
        const p = start(), g = p.game;
        const chest = g.warehouseIndex, x = cx(chest), y = cy(chest);
        for (let level = 1; level < g.capacity; level++) g.warehouse.push({ kind: 'goods', product: 0, level });
        g.board[25] = { kind: 'goods', product: 0, level: 3 };
        g.board[39] = { kind: 'goods', product: 0, level: 4 };
        sequence('storage', 4, 2, [x - 118, y - 158, 236, 299], i => {
            if (i === 1 || i === 5) {
                const origin = i === 1 ? 25 : 39;
                p.down(cx(origin), cy(origin));
                p.move(x, y);
            }
            if (i === 2 || i === 6) p.up(x, y);
            p.tick([.01, .12, .046, .061, .28, .12, .058, .14][i]);
            p.render(paint);
        });
        if (g.warehouse.length !== g.capacity || !g.board[39]) throw Error('Refused deposit was lost');
        sequence('discard', 1, 4, [0, 209, 750, 89], i => {
            if (!i) {
                p.down(cx(39), cy(39));
                p.up(cx(39), cy(39));
            } else if (i === 1 || i === 3) {
                p.render(paint);
                tap(p, i === 1 ? '丢弃' : '撤回');
                clear();
            }
            p.tick(.16);
            p.render(paint);
        });
        if (g.board[39]?.level !== 4) throw Error('Discard reversal failed');
        p.tick(.42);
        sequence('reversal', 4, 2, [362, 190, 382, 740], i => {
            if (i === 1 || i === 4) {
                p.render(paint);
                tap(p, i === 1 ? '丢弃' : '撤回');
                clear();
            }
            p.tick([.07, .05, .078, .066, .035, .10, .126, .18][i]);
            p.render(paint);
        });
        if (g.discardedItem || !g.board[39]) throw Error('Interrupted discard');
    }

    {
        const p = start(), g = p.game;
        const { product, level } = g.board[15]!;
        g.board[16] = { kind: 'goods', product, level };
        sequence('unseal', 4, 2, [27, 454, 334, 287], i => {
            if (i === 1) { p.down(cx(16), cy(16)); p.move(cx(15), cy(15)); }
            if (i === 2) p.up(cx(15), cy(15));
            p.tick([.04, .12, .04, .09, .09, .11, .11, .31][i]);
            p.render(paint);
        });
        if (g.board[15]?.kind !== 'goods') throw Error('Unopened seal');
    }

    {
        const p = play(hall(9)), g = p.game;
        for (const order of g.current()) {
            if (!g.prepareTicket(order) || (g.current().length > 1 && !g.deliver(order))) throw Error('Missing ticket');
        }
        clear();
        p.render(paint);
        tap(p, '交付');
        if (!g.settling) throw Error('No final delivery');
        sequence('banquet', 3, 3, [76, 63, 598, 306], i => {
            p.tick([.408, .097, .09, .075, .125, .12, .104, .15, .43][i]);
            p.render(paint);
        });
        const restore = play(g);
        tap(p, '领取并进入第 10 天');
        sequence('morning', 4, 2, [480, 586, 259, 346], i => {
            p.tick([.014, .066, .063, .071, .084, .096, .145, .23][i]);
            p.render(paint);
        });
        if (g.day !== 10) throw Error('Day change failed');
        clear();
        restore.render(paint);
        tap(restore, '领取并进入第 10 天');
        sequence('bonus', 3, 2, [0, 0, 750, 1334], i => {
            restore.tick([.025, .123, .143, .131, .15, .08][i]);
            restore.render(paint);
        });
        if (restore.game.coins !== g.coins || restore.game.genes !== g.genes)
            throw Error('Calendar payout mismatch');
    }

    {
        const p = play(Game.preset('complete')), g = p.game;
        const source = g.sourceFor(5), cell = 10;
        if (source < 0 || !g.switchSource(source)) throw Error('Unavailable dispenser');
        [g.board[cell], g.board[source]] = [g.board[source], g.board[cell]];
        const [above, below, left, right] = [cell - 7, cell + 7, cell - 1, cell + 1];
        const frames = sequence('pin', 3, 2, [cx(cell) - 157, cy(cell) - 161, 314, 314], i => {
            if (!i) p.toBoard(cell);
            p.tick([.03, .123, .189, .19, .18, .17][i]);
            if (i === 3) {
                g.board[above] = { kind: 'goods', product: 2, level: 3 };
                g.board[below] = { kind: 'goods', product: 5, level: 2 };
            }
            if (i === 4) g.board[left] = { kind: 'goods', product: 10, level: 9 };
            if (i === 5) g.board[right] = { kind: 'goods', product: 9, level: 6 };
            p.render(paint);
        });
        if (!frames.has('uiBeacon') || !frames.has('rimHoney')) throw Error('Missing location pin');
        sequence('pin-full', 1, 2, [0, 216, 750, 490], i => {
            p.tick(i ? 2.8 : .22);
            p.render(paint);
        });
    }
    // Look up a real ticket for each animal. Isolate its last order on the strip.
    const first = new Map<string, number>();
    for (let day = 1; day <= 90 && first.size < customerCodes.length; day++) {
        for (const order of dayOrders(day)) {
            const code = order.id[0];
            if (!first.has(code)) first.set(code, day);
        }
    }
    const visitors = Array.from(customerCodes, code => {
        const day = first.get(code);
        if (!day) throw Error('No ticket for ' + code);
        const g = hall(day);
        for (const order of g.current()) if (order.id[0] !== code) {
            if (!g.prepareTicket(order) || !g.deliver(order)) throw Error('Invalid order ' + order.id);
        }
        return play(g);
    });
    for (let group = 0; group < visitors.length / 6; ++group) {
        sequence('guests-' + group, 3, 6, [248, 72, 254, 138], i => {
            const n = group * 6 + Math.floor(i / 3), p = visitors[n], g = p.game;
            const order = g.current()[0], phase = i % 3;
            if (phase === 1) {
                const period = 4.92 + (n % 5) * .25;
                p.tick(2.67 + period - (n * 1.87) % period);
            }
            if (phase === 2) {
                if (!g.prepareTicket(order)) throw Error('Unready ticket ' + order.id);
                const cell = g.allocations(order.needs)[0][0];
                p['feedback'].pickup(g, cell, p['time']);
                p.tick(.58);
            }
            p.render(paint);
        });
    }
}

