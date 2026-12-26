import { construction, option, progression } from './FarmGrowth';
import type { Option } from './FarmGrowth';

// Each field owns one independent line. Times are seconds per item / box,
// except beltLevel which is the number of items moved per second.
export const recipe = { raw: 5, box: 10, capacity: 20 } as const;
export const rawCosts = progression(recipe.raw, 2, 4);
const basePrices = progression(2, 1.35, construction.unlock.length);
const prices = basePrices.map(base => progression(base, 2.5, rawCosts.length));
// The larger corn and rice fields can produce up to 49.5 raw units/s.
// Their two extra speed tiers handle ten finished items a second end to end.
export const lineValues = {
    millLevel: [1, .8, .625, .5, .375, .25, .16, .1],
    priceLevel: prices[0],
    packLevel: [4, 3.6, 3.2, 2.8, 2.5, 2, 1.5, 1],
    beltLevel: [1, 1.25, 1.6, 2, 2.5, 4, 6.25, 10],
};
const standard = {
    millLevel: [1.25, 1, .8, .625, .5, .375],
    packLevel: lineValues.packLevel.slice(0, 6),
    beltLevel: lineValues.beltLevel.slice(0, 6),
};
export const linePrices = {
    millLevel: progression(40, 2, lineValues.millLevel.length - 1),
    priceLevel: progression(200, 4, 3),
    packLevel: progression(40, 2, lineValues.packLevel.length - 1),
    beltLevel: progression(40, 2, lineValues.beltLevel.length - 1),
};
type MachineKey = keyof typeof lineValues;

// Keep the configured periods integral in milliseconds. Only the leading
// and trailing partial cycles of a long absence then involve fractions.
const epsilon = 1e-6;
function progress(elapsed: number, period: number) {
    const whole = Math.round(elapsed);
    return (whole < period && Math.abs(elapsed - whole) < epsilon ? whole : elapsed) / period;
}

export class FarmLine {
    constructor(readonly area = 0) {
        if (!Number.isInteger(area) || !prices[area]) throw Error('生产区域无效');
    }

    mill = false;
    packer = false;
    belt = false;
    millLevel = 0;
    priceLevel = 0;
    packLevel = 0;
    beltLevel = 0;

    // An active batch remains in its input bin until the cycle completes.
    input = 0;
    output = 0;
    packing = 0;
    boxes = 0;
    // Visual event counters only. A bag can leave on the belt in the same
    // step it is milled, so the change in output stock is not a reliable cue.
    milled = 0;
    fed = 0;
    feed(n: number) {
        this.input += n;
        this.fed += n;
    }
    private milling = 0;
    private activeRaw = 0;
    private boxing = 0;
    private phase = 0;
    // Each belt interval advances every occupied slot by one position.
    private slots = [false, false];

    private get speeds() { return this.area === 0 || this.area === 4 ? lineValues : standard; }
    get raw() { return this.activeRaw || rawCosts[this.priceLevel]; }
    get unitPrice() { return prices[this.area][this.priceLevel]; }
    get millSeconds() { return this.speeds.millLevel[this.millLevel]; }

    option(key: MachineKey): Option {
        const level = this[key], cost = linePrices[key];
        switch (key) {
            case 'millLevel': return option(key, '加工耗时', level, this.speeds[key], cost, '秒/份');
            case 'packLevel': return option(key, '装箱耗时', level, this.speeds[key], cost, '秒/箱');
            case 'beltLevel': return option(key, '运输量', level, this.speeds[key], cost, '份/秒');
            case 'priceLevel': return option(key, '永久升档', level, prices[this.area], cost, '钞票');
        }
    }
    get millProgress() { return this.milling; }
    get packProgress() { return this.boxing; }
    get beltProgress() {
        const result: number[] = [];
        for (let i = this.slots.length - 1; i >= 0; --i)
            if (this.slots[i]) result.push((i + this.phase) / this.slots.length);
        return result;
    }

    // The caller credits only the boxes completed during this step. There
    // is no shared truck timer or dependency on the other fields.
    advance(dt: number): number {
        if (!this.mill || !Number.isFinite(dt) || dt <= 0) return 0;
        const before = this.boxes;
        const millTime = this.millSeconds * 1000;
        const packTime = this.speeds.packLevel[this.packLevel] * 1000;
        const beltTime = 1000 / this.speeds.beltLevel[this.beltLevel];
        // Fractional progress survives speed upgrades, including items already
        // travelling on the belt. Advance directly to the next completion.
        let mill = this.milling * millTime, pack = this.boxing * packTime, belt = this.phase * beltTime;
        // Only an active cycle keeps the old recipe. A long step may finish
        // that cycle and several more at the current stage.
        let left = dt * 1000, raw = this.raw;
        while (left > 0) {
            const processing = this.input >= raw && this.output < recipe.capacity;
            const boxing = this.packer && this.packing >= recipe.box;
            const moving = this.packer && this.belt && (this.output > 0 || this.slots.some(Boolean));
            if (!processing && !boxing && !moving) break;
            const step = Math.min(left, processing ? millTime - mill : Infinity,
                boxing ? packTime - pack : Infinity, moving ? beltTime - belt : Infinity);
            left -= step;
            if (processing) {
                mill += step;
                if (mill >= millTime - epsilon) {
                    mill = 0;
                    this.input -= raw;
                    raw = rawCosts[this.priceLevel];
                    ++this.output;
                    ++this.milled;
                }
            }
            if (boxing) {
                pack += step;
                if (pack >= packTime - epsilon) {
                    pack = 0;
                    this.packing -= recipe.box;
                    ++this.boxes;
                }
            }
            if (moving) {
                belt += step;
                if (belt >= beltTime - epsilon) {
                    belt = 0;
                    if (this.slots.pop()) ++this.packing;
                    const take = this.output > 0;
                    if (take) --this.output;
                    this.slots.unshift(take);
                }
            }
        }
        this.milling = progress(mill, millTime);
        this.activeRaw = this.milling ? raw : 0;
        this.boxing = progress(pack, packTime);
        this.phase = progress(belt, beltTime);
        return this.boxes - before;
    }

    snapshot() {
        return {
            area: this.area, activeRaw: this.activeRaw,
            mill: this.mill, packer: this.packer, belt: this.belt,
            millLevel: this.millLevel, priceLevel: this.priceLevel,
            packLevel: this.packLevel, beltLevel: this.beltLevel,
            input: this.input, output: this.output, packing: this.packing, boxes: this.boxes,
            milling: this.milling, boxing: this.boxing, phase: this.phase, slots: this.slots.slice(),
        };
    }

    static load(data: ReturnType<FarmLine['snapshot']>, area = data?.area): FarmLine {
        const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
        const fraction = (n: number) => Number.isFinite(n) && n >= 0 && n < 1;
        const line = new FarmLine(area);
        if (!data || data.area !== area || typeof data.mill !== 'boolean' || typeof data.packer !== 'boolean' ||
            typeof data.belt !== 'boolean' || !count(data.input) || !count(data.output) ||
            data.output > recipe.capacity || !count(data.packing) || !count(data.boxes) ||
            !fraction(data.milling) || !fraction(data.boxing) || !fraction(data.phase) ||
            !Array.isArray(data.slots) || data.slots.length !== line.slots.length ||
            data.slots.some(s => typeof s !== 'boolean') ||
            (!data.mill && (data.packer || data.input || data.output || data.priceLevel || data.millLevel)) ||
            (!data.packer && (data.belt || data.packing || data.boxes || data.packLevel)) ||
            (!data.belt && (data.beltLevel || data.phase || data.slots.some(Boolean))) ||
            (data.milling ? !rawCosts.includes(data.activeRaw) || data.activeRaw > rawCosts[data.priceLevel]
                || data.input < data.activeRaw || data.output >= recipe.capacity : data.activeRaw !== 0) ||
            (data.boxing && data.packing < recipe.box)) throw Error('生产线存档异常');
        for (const key of Object.keys(lineValues) as (keyof typeof lineValues)[]) {
            if (!count(data[key]) || data[key] > line.option(key).max) throw Error('生产线等级异常');
            line[key] = data[key];
        }
        line.mill = data.mill;
        line.packer = data.packer;
        line.belt = data.belt;
        line.input = data.input;
        line.output = data.output;
        line.packing = data.packing;
        line.boxes = data.boxes;
        line.milling = data.milling;
        line.activeRaw = data.activeRaw;
        line.boxing = data.boxing;
        line.phase = data.phase;
        line.slots = data.slots.slice();
        return line;
    }
}
