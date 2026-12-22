import { test } from 'node:test';
import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { FarmLine, linePrices, lineValues, recipe } from '../assets/scripts/farm/FarmLine';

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
