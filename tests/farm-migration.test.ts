import { test } from 'node:test';
import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { Game } from '../assets/scripts/Game';
import { Farm } from '../assets/scripts/farm/Farm';
import type { Legacy } from '../assets/scripts/farm/FarmLegacy';
import { layout } from '../assets/scripts/farm/FarmMap';

const oldSizes = [276, 28, 144, 126, 28, 180, 28];
function previous(): Legacy {
    return {
        v: 10, clock: 120, player: { x: 2430, y: 2219 }, packArea: 0,
        skills: { speed: 1, swing: 2, reach: 3, bag: 4, pickup: 2 },
        bags: [7, 0, 0, 0, 0, 0, 0], incoming: [3, 0, 0, 0, 0, 0, 0],
        shipments: [{ area: 0, crop: 0, amount: 4, arrival: 120.2, side: 1, x: 2433, y: 2000 }],
        fields: oldSizes.map(size => ({
            open: true, level: 0, soil: 0, variety: 0, quality: 0, expansion: 0, gathered: 0,
            workers: [], training: [0, 0], ground: Array(size).fill(0),
            cycles: Array(size).fill(32), crops: Array(size).fill(0),
        })),
    };
}

function crew(job: 0 | 1, speedLevel: number, skillLevel: number, bag = 0) {
    return { job, bag, speedLevel, skillLevel, x: 2430, y: 2009, cursor: 0, right: true, actionTime: 0 };
}

test('main game v9 settles old cargo and refunds retired upgrades exactly once, without replacing the workshop', t => {
    t.mock.method(Date, 'now', () => 1234567);
    const data = JSON.parse(new Game().save());
    const old = previous(), corn = old.fields[0];
    data.coins = 31;
    data.cash = 7;
    data.factory.supplies[0] = 13;
    Object.assign(corn, { level: 4, soil: 2, variety: 1, quality: 2, gathered: 417, training: [2, 2] });
    corn.workers = [crew(0, 1, 4), crew(1, 5, 2, 19), crew(0, 3, 2), crew(1, 2, 1, 35)];
    const game = new Game(JSON.stringify({ ...data, farm: old }));
    ok(!game.loadFailed);
    deepStrictEqual(game.board, data.board);
    deepStrictEqual(game.supplies, [20, 0, 0, 0, 0, 0, 0]);
    equal(game.cash, 7 + 7 * 3);
    equal(game.coins, 31 + (48 + 182 + 490 + 735) + (30 + 65) + 90 + (60 + 100) + (90 + 210));
    deepStrictEqual(game.farm.incoming, Array(7).fill(0));
    deepStrictEqual(game.farm.bags, old.bags);
    deepStrictEqual(game.farm.player, layout.spawn);
    deepStrictEqual(game.farm.skills, { speed: 1, swing: 2, reach: 3, bag: 4 });
    ok(game.farm.fields.every(f => f.open && f.line.mill && f.line.packer));
    const field = game.farm.fields[0];
    equal(field.gathered, 417);
    equal(field.workers.length, 3);
    ok(field.workers.every(w => w.x === field.gate.x && w.y === field.gate.y && !w.bag));
    deepStrictEqual(field.training, { speed: 3, swing: 4, bag: 1, reach: 2 });
    ok(field.line.belt);
    equal(field.line.priceLevel, 2);
    equal(field.line.beltLevel, 5);
    equal(field.line.input, 54);
    game.advanceTime(2.375);
    const save = game.save();
    equal(JSON.parse(save).farm.v, 12);
    deepStrictEqual(JSON.parse(new Game(save).save()), JSON.parse(save));
});

test('legacy rows keep ground piles and remaining growth time at every expansion width', () => {
    const old = previous(), wallet = { coins: 0, cash: 0 };
    const sizes = [[1, 16, 24, 23, 4], [1, 5, 8, 7, 2], [2, 15, 19, 16, 2], [3, 17, 17, 14, 0]];
    for (const [i, [expansion, width, , rows]] of sizes.entries()) {
        const size = rows * width;
        const f = old.fields[i];
        Object.assign(f, { expansion, cycles: Array(size).fill(32), crops: Array(size).fill(0), ground: Array(size).fill(0) });
        f.ground[width - 1] = 11;
        f.ground[width] = 12;
        f.crops[size - 1] = 23;
    }
    const farm = Farm.load(old, wallet);
    equal(wallet.coins, 60 + 100 + 80 * 4 + 180 * 2 + 360);
    for (const [i, [, width, cols, rows, left]] of sizes.entries()) {
        const { plants } = farm.fields[i];
        const ground = Array(cols * rows).fill(0);
        ground[left + width - 1] = 11;
        ground[left + cols] = 12;
        deepStrictEqual(plants.map(p => p.ground), ground);
        equal(plants[(rows - 1) * cols + left + width - 1].readyAt, old.clock + 23);
    }
});

test('invalid legacy state cannot partially settle old cargo or refund upgrades', () => {
    const corrupt: ((s: Legacy) => void)[] = [
        s => { s.player.x = -1; },
        s => { s.fields[0].open = false; },
        s => { s.skills.pickup = 6; },
        s => { s.bags[0] = 1025; },
        s => { s.shipments[0].arrival += 1; },
        s => { s.shipments[0].amount = Number.MAX_SAFE_INTEGER; },
        s => { s.shipments[0].area = 1; },
        s => { s.fields[0].workers = [crew(1, 1, 0, 33)]; },
        s => { s.fields[0].workers = [crew(0, 1, 0, 1)]; },
        s => { s.fields[0].workers = [crew(1, 1, 0), crew(1, 1, 1), crew(1, 1, 2)]; },
        s => { s.fields[0].training[1] = 1; },
        s => { s.fields[6].cycles[0] = 29; },
        s => { s.fields[6].crops[0] = 35; },
        s => { s.fields[6].ground.pop(); },
        s => { s.fields[6].ground[0] = -1; },
    ];
    for (const change of corrupt) {
        const old = previous(), wallet = { coins: 102, cash: 78 };
        old.fields[0].level = 4;
        change(old);
        throws(() => Farm.load(old, wallet));
        deepStrictEqual(wallet, { coins: 102, cash: 78 });
    }
});
