import { test } from 'node:test';
import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { FarmLine, linePrices, lineValues, rawCosts, recipe } from '../cocos/assets/scripts/farm/FarmLine';
import { construction, loadingPrices, loadingValues, spendableCash, startingCash } from '../cocos/assets/scripts/farm/FarmGrowth';

function mill(area = 0) {
    const line = new FarmLine(area);
    line.mill = true;
    return line;
}

test('the quoted time per item matches production at every speed tier of all eight mills', () => {
    for (const area of construction.unlock.keys()) {
        const line = mill(area);
        const durations = area === 0 || area === 4 ? [2, 1.6, 1.25, 1, .75, .5, .32, .2] : [2.5, 2, 1.6, 1.25, 1, .75];
        equal(line.option('millLevel').max, durations.length - 1);
        for (const [level, seconds] of durations.entries()) {
            line.millLevel = level;
            equal(line.option('millLevel').current, seconds + '秒/份');
            line.feed(1);
            equal(line.advance(seconds - .001), 0);
            equal(line.advance(.001), 1);
            equal(line.input, 0);
        }
    }
});

test('a single raw item produces one good, and a full shelf pauses until a player pickup', () => {
    const line = new FarmLine();
    line.advance(120);
    equal(line.millProgress, 0);
    line.mill = true;
    equal(line.raw, 1);
    line.feed(1);
    const cycle = lineValues.millLevel[0];
    line.advance(cycle / 2);
    equal(line.millProgress, .5);
    equal(line.output, 0);
    equal(line.advance(cycle / 2), 1);
    equal(line.output, 1);
    equal(line.input, 0);
    line.feed(recipe.capacity);
    equal(line.advance(3600), recipe.capacity - 1);
    equal(line.output, recipe.capacity);
    equal(line.input, 1);
    equal(line.millProgress, 0);
    --line.output;
    line.advance(cycle / 2);
    equal(line.millProgress, .5);
    equal(line.advance(cycle / 2), 1);
    equal(line.output, recipe.capacity);
    equal(line.input, 0);
    equal(line.fed, line.milled);
});

test('the shared gene rank changes input per item, independently of sale price and mill speed', () => {
    const line = mill(1);
    deepStrictEqual(rawCosts, [1, 2, 3, 4, 5, 6]);
    const price = line.unitPrice, period = line.millSeconds;
    for (let rank = 1; rank <= 6; ++rank) {
        line.readGene = () => rank;
        equal(line.raw, rank);
        equal(line.unitPrice, price);
        equal(line.millSeconds, period);
        line.feed(rank - 1);
        equal(line.advance(60), 0);
        equal(line.millProgress, 0);
        line.feed(1);
        equal(line.advance(period), 1);
        equal(line.input, 0);
        equal(line.output, rank);
    }
});

test('an in-flight cycle keeps its original recipe and progress across gene, speed, price and save changes', () => {
    const line = mill(2);
    let rank = 2;
    line.readGene = () => rank;
    line.feed(13);
    line.advance(line.millSeconds / 2);
    ++line.millLevel;
    ++line.priceLevel;
    rank = 4;
    equal(line.raw, 2);
    equal(line.recipeRaw, 4);
    equal(line.millProgress, .5);
    const copy = FarmLine.load(line.snapshot());
    copy.readGene = line.readGene;
    equal(copy.advance(copy.millSeconds / 2), 1);
    equal(copy.input, 11);
    equal(copy.raw, 4);
    equal(copy.advance(30), 2);
    equal(copy.output, 3);
    equal(copy.input, 3);
    equal(copy.millProgress, 0);
    equal(line.advance(30), 3);
    deepStrictEqual(copy.snapshot(), line.snapshot());
});

test('all 50 price upgrades increase the sale price, doubling only on each tenth purchase', () => {
    for (const key of Object.keys(lineValues) as (keyof typeof lineValues)[])
        equal(lineValues[key].length, linePrices[key].length + 1);
    const basePrices = [4, 6, 8, 10, 14, 18, 24, 32];
    equal(construction.unlock.length, 8);
    for (let area = 0; area < construction.unlock.length; ++area) {
        const line = mill(area);
        equal(line.unitPrice, basePrices[area]);
        if (area) ok(construction.unlock[area] > construction.unlock[area - 1]);
        const speed = line.option('millLevel');
        equal(speed.max, area === 0 || area === 4 ? 7 : 5);
        line.millLevel = speed.max;
        equal(line.option('millLevel').cost, 0);
        const period = line.millSeconds;
        let previousCost = 0;
        for (let level = 1; level <= 50; ++level) {
            const quote = line.option('priceLevel');
            equal(line.nextUpgrade, 'mill');
            equal(quote.max, 50);
            equal(quote.level, level - 1);
            ok(quote.cost > previousCost);
            previousCost = quote.cost;
            const last = line.unitPrice;
            ++line.priceLevel;
            equal(line.unitPrice, level % 10 === 0 ? last * 2 : last + 2);
            equal(quote.next, line.unitPrice + '钞票');
            equal(quote.next, line.option('priceLevel').current);
            equal(line.raw, 1);
            equal(line.millSeconds, period);
        }
        equal(line.nextUpgrade, undefined);
        equal(line.option('priceLevel').cost, 0);
        const saved = line.snapshot();
        throws(() => FarmLine.load(saved, (area + 1) % 8));
        throws(() => FarmLine.load({ ...saved, millLevel: speed.max + 1 }));
        deepStrictEqual(FarmLine.load(saved).snapshot(), saved);
    }
});

test('eight-hour catch-up and quarter-second steps stop on the same full shelf with no automatic transport', () => {
    const line = mill();
    line.millLevel = 5;
    line.input = 500003;
    line.advance(.85);
    ok(line.millProgress > 0);
    const saved = line.snapshot();
    const offline = FarmLine.load(JSON.parse(JSON.stringify(saved)));
    const made = offline.advance(8 * 3600);
    let liveMade = 0;
    for (let i = 0; i < 8 * 3600 * 4; ++i) liveMade += line.advance(.25);
    equal(made, liveMade);
    equal(offline.output, recipe.capacity);
    equal(offline.output + offline.input, 500003);
    deepStrictEqual(offline.snapshot(), line.snapshot());
    for (const dt of [0, -1, NaN, Infinity]) equal(offline.advance(dt), 0);
    deepStrictEqual(offline.snapshot(), line.snapshot());
});

test('malformed mill inventories, partial recipes, progress and levels are rejected', () => {
    const line = mill();
    line.input = 2;
    line.advance(.5);
    const saved = line.snapshot();
    const bad = [
        { mill: false }, { input: -1 }, { input: 0 }, { output: recipe.capacity }, { output: .5 },
        { millLevel: lineValues.millLevel.length }, { priceLevel: -1 }, { priceLevel: 51 },
        { priceLevel: .5 }, { millLevel: NaN }, { milling: -1 }, { milling: 1 }, { milling: 0 },
        { activeRaw: 0 }, { activeRaw: 3 }, { activeRaw: 7, input: 22 },
    ];
    for (const patch of bad) throws(() => FarmLine.load({ ...saved, ...patch }));
});

test('only the first corn mill is reserved; the shared loader is a separate purchase', () => {
    const first = new FarmLine();
    equal(startingCash, 40);
    equal(spendableCash(startingCash, first), startingCash - construction.mill);
    equal(spendableCash(startingCash, first, { area: 1, action: 'mill' }), startingCash - construction.mill);
    equal(spendableCash(startingCash, first, { area: 0, action: 'mill' }), startingCash);
    equal(spendableCash(construction.mill, first, { area: 0, action: 'loader' }), 0);
    first.mill = true;
    equal(spendableCash(startingCash, first), startingCash);
    equal(construction.loader, 80);
    equal(construction.worker.length, 3);
    equal(loadingValues.length, loadingPrices.length + 1);
    for (let i = 0; i < loadingPrices.length; ++i) {
        ok(loadingValues[i + 1] > 0 && loadingValues[i + 1] < loadingValues[i]);
        equal(loadingPrices[i], 40 * 2 ** i);
    }
});
