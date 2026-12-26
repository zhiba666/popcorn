import { test } from 'node:test';
import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { FarmLine, linePrices, lineValues, recipe } from '../assets/scripts/farm/FarmLine';
import { construction, spendableCash, startingCash } from '../assets/scripts/farm/FarmGrowth';

function automated() {
    const line = new FarmLine();
    line.mill = line.packer = line.belt = true;
    return line;
}

function totalRaw(line: FarmLine) {
    const products = line.output + line.beltProgress.length + line.packing + recipe.box * line.boxes;
    return line.input + recipe.raw * products;
}

test('mill waits for an entire recipe, fills only the available slots and restarts after pickup', () => {
    const line = new FarmLine();
    line.mill = true;
    line.input = recipe.raw - 1;
    line.advance(120);
    equal(line.millProgress, 0);
    ++line.input;
    const cycle = lineValues.millLevel[0];
    line.advance(cycle / 2);
    equal(line.millProgress, .5);
    equal(line.output, 0);
    line.advance(cycle / 2);
    equal(line.output, 1);
    equal(line.input, 0);
    line.input += recipe.capacity * recipe.raw;
    line.advance(3600);
    equal(line.output, recipe.capacity);
    equal(line.input, recipe.raw);
    equal(line.millProgress, 0);
    --line.output;
    line.advance(cycle);
    equal(line.output, recipe.capacity);
    equal(line.input, 0);
});

test('packing waits for ten products and completes each box once with no truck delay', () => {
    const line = new FarmLine();
    line.mill = line.packer = true;
    const cycle = lineValues.packLevel[0];
    line.packing = recipe.box - 1;
    equal(line.advance(60), 0);
    equal(line.packProgress, 0);
    line.packing += recipe.box + 1;
    equal(line.advance(cycle * .75), 0);
    equal(line.packProgress, .75);
    equal(line.advance(cycle * 1.25), 2);
    equal(line.packing, 0);
    equal(line.advance(cycle), 0);
    equal(line.boxes, 2);
});

test('manual pickup shares the output with the belt but cannot duplicate items in transit', () => {
    const line = automated();
    const interval = 1 / lineValues.beltLevel[0];
    line.output = recipe.box;
    line.advance(interval * 2.5);
    deepStrictEqual(line.beltProgress, [.75, .25]);
    const manual = line.output;
    equal(manual, recipe.box - 2);
    line.output -= manual;
    line.packing += manual;
    line.advance(interval * 1.5);
    deepStrictEqual(line.beltProgress, []);
    equal(line.packing, recipe.box);
    equal(line.packProgress, 0);
    equal(line.advance(lineValues.packLevel[0]), 1);
    equal(totalRaw(line), recipe.box * recipe.raw);
});

test('each speed upgrade preserves fractional work and affects only the upgraded line', () => {
    const line = automated(), other = automated();
    for (const key of Object.keys(lineValues) as (keyof typeof lineValues)[])
        equal(lineValues[key].length, linePrices[key].length + 1);
    line.input = recipe.raw;
    line.advance(lineValues.millLevel[0] / 2);
    ++line.millLevel;
    line.advance(lineValues.millLevel[1] / 2);
    equal(line.output, 1);
    line.advance(1.5 / lineValues.beltLevel[0]);
    deepStrictEqual(line.beltProgress, [.25]);
    ++line.beltLevel;
    line.advance(1.5 / lineValues.beltLevel[1]);
    equal(line.packing, 1);
    line.packing += recipe.box - 1;
    line.advance(lineValues.packLevel[0] / 2);
    ++line.packLevel;
    ++line.priceLevel;
    equal(line.advance(lineValues.packLevel[1] / 2), 1);
    equal(line.unitPrice, lineValues.priceLevel[1]);
    equal(other.unitPrice, lineValues.priceLevel[0]);
    deepStrictEqual(other.snapshot(), automated().snapshot());
});

test('eight-hour catch-up, quarter-second beats and a reload conserve all inputs and payouts', () => {
    const live = automated();
    live.millLevel = 5;
    live.packLevel = 4;
    live.beltLevel = 2;
    live.input = 500003;
    const original = totalRaw(live);
    live.advance(7.85);
    ok(live.millProgress > 0 && live.packProgress > 0 && live.beltProgress.length);
    const saved = live.snapshot();
    const offline = FarmLine.load(JSON.parse(JSON.stringify(saved)));
    const paid = offline.advance(8 * 3600);
    let paidLive = 0;
    for (let i = 0; i < 8 * 3600 * 4; ++i) paidLive += live.advance(.25);
    equal(paid, paidLive);
    equal(totalRaw(offline), original);
    deepStrictEqual(offline.snapshot(), live.snapshot());
    equal(offline.advance(0), 0);
    equal(offline.advance(NaN), 0);
    equal(offline.advance(Infinity), 0);
    deepStrictEqual(offline.snapshot(), live.snapshot());
});

test('a saved moving line owns its slots and detects invalid stock, timings and dependencies', () => {
    const line = automated();
    line.output = 1;
    line.advance(1.5 / lineValues.beltLevel[0]);
    const saved = line.snapshot();
    const copy = FarmLine.load(saved);
    saved.slots.fill(false);
    deepStrictEqual(copy.beltProgress, [.25]);
    copy.advance(60);
    deepStrictEqual(line.beltProgress, [.25]);
    const bad = [
        { mill: false }, { packer: false }, { belt: false }, { input: -1 },
        { output: recipe.capacity + 1 }, { packing: .5 }, { boxes: Infinity },
        { millLevel: lineValues.millLevel.length }, { priceLevel: -1 },
        { packLevel: .5 }, { beltLevel: NaN }, { milling: .2 }, { boxing: .2 },
        { phase: 1 }, { slots: [false] }, { slots: [0, true] },
    ];
    for (const patch of bad) throws(() => FarmLine.load({ ...line.snapshot(), ...patch } as typeof saved));
});

test('the starting wallet pays for the two corn machines and cannot be diverted to another project', () => {
    const first = new FarmLine(), { mill, packer, worker, unlock } = construction;
    equal(startingCash, mill + packer);
    equal(spendableCash(startingCash, first), 0);
    equal(spendableCash(startingCash, first, { area: 1, action: 'mill' }), 0);
    equal(spendableCash(startingCash, first, { area: 0, action: 'mill' }), mill);
    first.mill = true;
    equal(spendableCash(packer, first, { area: 0, action: 'worker' }), 0);
    equal(spendableCash(packer, first, { area: 0, action: 'packer' }), packer);
    first.packer = true;
    const box = recipe.box * first.unitPrice;
    equal(spendableCash(box, first), box);
    equal(Math.ceil(first.option('millLevel').cost / box), 2);
    equal(Math.ceil(worker[0] / box), 3);
    equal(Math.ceil((unlock[1] + mill + packer) / box), 4);
    equal(worker.length, 3);
});

test('a permanent upgrade changes the next recipe and price, keeping the active input cost across saves', () => {
    const line = new FarmLine();
    line.mill = true;
    equal(line.unitPrice, 2);
    line.input = 24;
    line.advance(.5);
    line.priceLevel++;
    equal(line.unitPrice, 5);
    equal(line.raw, 5);
    equal(line.millSeconds, 1);
    const saved = line.snapshot();
    throws(() => FarmLine.load({ ...saved, activeRaw: 20 }));
    throws(() => FarmLine.load({ ...saved, input: 4 }));
    throws(() => FarmLine.load({ ...saved, activeRaw: 0 }));
    const copy = FarmLine.load(saved);
    copy.advance(60);
    equal(copy.output, 2);
    equal(copy.input, 9);
    equal(copy.raw, 10);
    equal(copy.millProgress, 0);
    ++copy.input;
    copy.advance(copy.millSeconds);
    equal(copy.input, 0);
    equal(copy.output, 3);
    line.advance(.5);
    line.advance(59.5);
    equal(line.input, 9);
    equal(line.raw, 10);
});

test('eight distinct lines increase in value, with faster final tiers only on the two large fields', () => {
    equal(construction.unlock.length, 8);
    let lastPrice = 0;
    for (let area = 0; area < 8; ++area) {
        const line = new FarmLine(area);
        ok(line.unitPrice > lastPrice);
        lastPrice = line.unitPrice;
        if (area) ok(construction.unlock[area] > construction.unlock[area - 1]);
        line.mill = line.packer = line.belt = true;
        for (const key of ['millLevel', 'beltLevel', 'packLevel'] as const) {
            line[key] = line.option(key).max;
            equal(line.option(key).cost, 0);
            throws(() => FarmLine.load({ ...line.snapshot(), [key]: line[key] + 1 }));
        }
        const saved = line.snapshot();
        throws(() => FarmLine.load(saved, (area + 1) % 8));
        deepStrictEqual(FarmLine.load(saved).snapshot(), saved);
        if (area === 0 || area === 4) {
            line.input = 5 * 600;
            equal(line.advance(60), 58);
            equal(line.advance(2), 2);
            equal(line.input, 0);
            equal(line.output + line.packing + line.beltProgress.length, 0);
        } else ok(line.millSeconds > .1);
    }
});
