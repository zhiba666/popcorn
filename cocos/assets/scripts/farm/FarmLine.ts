import { construction, option, progression } from './FarmGrowth';
import type { Option } from './FarmGrowth';

export const recipe = { raw: 1, capacity: 60 } as const;
export const rawCosts = [recipe.raw, 2, 3, 4, 5, 6];

// Round each field's base in two-bill increments before applying upgrades.
const priceCap = 50, priceStep = 2;
const prices = progression(2, 1.35, construction.unlock.length).map(base => {
    const values = [base * priceStep];
    for (let level = 1; level <= priceCap; level++) {
        const previous = values[level - 1];
        values.push(level % 10 === 0 ? previous * 2 : previous + priceStep);
    }
    return values;
});
const researchedPrices = prices.map(row => row.map(price => price * 2));

// Seconds per finished item. Corn and rice have two extra speed tiers.
export const lineValues = {
    millLevel: [2, 1.6, 1.25, 1, .75, .5, .32, .2],
    priceLevel: prices[0],
};
const standard = [2.5, 2, 1.6, 1.25, 1, .75];
export const linePrices = {
    millLevel: progression(40, 2, lineValues.millLevel.length - 1),
    priceLevel: progression(40, 1.1, priceCap),
};
type MachineKey = keyof typeof lineValues;

const epsilon = 1e-6;
export class FarmLine {
    constructor(readonly area = 0) {
        if (!Number.isInteger(area) || !prices[area]) throw Error('生产区域无效');
    }

    mill = false;
    millLevel = 0;
    priceLevel = 0;
    researched = false;
    // The shared gene rank lives in the factory save. Staples have no flavour gene.
    readGene?: () => number;
    get geneLevel() { return this.readGene?.() ?? 1; }

    input = 0;
    output = 0;
    // Event counters for the mill animations.
    milled = 0;
    fed = 0;
    feed(n: number) {
        this.input += n;
        this.fed += n;
    }

    private milling = 0;
    private activeRaw = 0;
    private get speeds() { return this.area === 0 || this.area === 4 ? lineValues.millLevel : standard; }
    get recipeRaw() { return rawCosts[this.geneLevel - 1]; }
    get raw() { return this.activeRaw || this.recipeRaw; }
    private get salePrices() { return (this.researched ? researchedPrices : prices)[this.area]; }
    get basePrice() { return prices[this.area][this.priceLevel]; }
    get researchPrice() { return researchedPrices[this.area][this.priceLevel]; }
    get unitPrice() { return this.researched ? this.researchPrice : this.basePrice; }
    get millSeconds() { return this.speeds[this.millLevel]; }
    get millProgress() { return this.milling; }

    get nextUpgrade(): 'mill' | undefined {
        if (this.millLevel < this.speeds.length - 1 || this.priceLevel < priceCap) return 'mill';
    }

    option(key: MachineKey): Option {
        const level = this[key], cost = linePrices[key];
        switch (key) {
            case 'millLevel': return option(key, '加工耗时', level, this.speeds, cost, '秒/份');
            case 'priceLevel': return option(key, '提高售价', level, this.salePrices, cost, '钞票');
        }
    }

    // A running cycle reserves its original recipe until completion. Even
    // during offline catch-up only a player visit can free the output shelf.
    advance(dt: number): number {
        if (!this.mill || !Number.isFinite(dt) || dt <= 0 || this.output >= recipe.capacity) return 0;
        let raw = this.raw;
        if (this.input < raw) return 0;
        const before = this.output, period = this.millSeconds * 1000;
        let elapsed = this.milling * period + dt * 1000;
        while (elapsed >= period - epsilon) {
            this.input -= raw;
            ++this.output;
            elapsed = Math.max(0, elapsed - period);
            raw = this.recipeRaw;
            if (this.output >= recipe.capacity || this.input < raw) {
                elapsed = 0;
                break;
            }
        }
        // Durations use integral milliseconds. Snap floating point residue at frame boundaries.
        const rounded = Math.round(elapsed);
        this.milling = (Math.abs(elapsed - rounded) < epsilon ? rounded : elapsed) / period;
        this.activeRaw = this.milling ? raw : 0;
        const made = this.output - before;
        this.milled += made;
        return made;
    }

    snapshot() {
        return {
            area: this.area, mill: this.mill, millLevel: this.millLevel, priceLevel: this.priceLevel,
            ...(this.researched ? { researched: true } : {}),
            input: this.input, output: this.output, milling: this.milling, activeRaw: this.activeRaw,
        };
    }

    static load(data: ReturnType<FarmLine['snapshot']>, area = data?.area): FarmLine {
        const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
        const line = new FarmLine(area);
        if (!data || data.area !== area || typeof data.mill !== 'boolean' ||
            (data.researched !== undefined && typeof data.researched !== 'boolean') ||
            (data.researched && !data.mill) ||
            !count(data.input) || !count(data.output) || data.output > recipe.capacity ||
            !Number.isFinite(data.milling) || data.milling < 0 || data.milling >= 1 ||
            (!data.mill && (data.input || data.output || data.priceLevel || data.millLevel)) ||
            (data.milling ? !rawCosts.includes(data.activeRaw) || data.input < data.activeRaw ||
                data.output >= recipe.capacity : data.activeRaw !== 0)) throw Error('生产线存档异常');
        for (const key of Object.keys(lineValues) as MachineKey[]) {
            if (!count(data[key]) || data[key] > line.option(key).max) throw Error('生产线等级异常');
            line[key] = data[key];
        }
        line.mill = data.mill;
        line.researched = data.researched ?? false;
        line.input = data.input;
        line.output = data.output;
        line.milling = data.milling;
        line.activeRaw = data.activeRaw;
        return line;
    }
}
