// Each field owns one independent line. Times are seconds per item / box,
// except beltLevel which is the number of items moved per second.
export const recipe = { raw: 5, box: 10, capacity: 20 } as const;
export const lineValues = {
    millLevel: [1, .8, .625, .5, .375, .25],
    priceLevel: [1, 2, 3, 4],
    packLevel: [4, 3.6, 3.2, 2.8, 2.5, 2],
    beltLevel: [1, 1.25, 1.6, 2, 2.5, 4],
};
export const linePrices = {
    millLevel: [30, 65, 120, 200, 320],
    priceLevel: [100, 250, 500],
    packLevel: [30, 65, 120, 200, 320],
    beltLevel: [20, 35, 55, 85, 130],
};

// Keep the configured periods integral in milliseconds. Only the leading
// and trailing partial cycles of a long absence then involve fractions.
const epsilon = 1e-6;
function progress(elapsed: number, period: number) {
    const whole = Math.round(elapsed);
    return (whole < period && Math.abs(elapsed - whole) < epsilon ? whole : elapsed) / period;
}

export class FarmLine {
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
    private milling = 0;
    private boxing = 0;
    private phase = 0;
    // Each belt interval advances every occupied slot by one position.
    private slots = [false, false];

    get unitPrice() { return lineValues.priceLevel[this.priceLevel]; }
    get millProgress() { return this.milling; }
    get packProgress() { return this.boxing; }
    // Can existing stock alone yield a box? Goods awaiting manual transport
    // cannot reach the packer in a background or offline simulation.
    get canDispatch() {
        if (!this.packer) return false;
        if (this.packing >= recipe.box) return true;
        return this.belt && this.packing + this.output + Math.floor(this.input / recipe.raw)
            + Number(this.slots[0]) + Number(this.slots[1]) >= recipe.box;
    }

    // Bound the simulation step so the workshop is supplied at the instant
    // a box completes. A not-yet-started batch needs at least a full cycle.
    get dispatchBoundary() {
        return this.canDispatch ? (1 - this.boxing) * lineValues.packLevel[this.packLevel] : Infinity;
    }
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
        const millTime = lineValues.millLevel[this.millLevel] * 1000;
        const packTime = lineValues.packLevel[this.packLevel] * 1000;
        const beltTime = 1000 / lineValues.beltLevel[this.beltLevel];
        // Fractional progress survives speed upgrades, including items already
        // travelling on the belt. Advance directly to the next completion.
        let mill = this.milling * millTime, pack = this.boxing * packTime, belt = this.phase * beltTime;
        let left = dt * 1000;
        while (left > 0) {
            const processing = this.input >= recipe.raw && this.output < recipe.capacity;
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
                    this.input -= recipe.raw;
                    ++this.output;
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
        this.boxing = progress(pack, packTime);
        this.phase = progress(belt, beltTime);
        return this.boxes - before;
    }

    snapshot() {
        return {
            mill: this.mill, packer: this.packer, belt: this.belt,
            millLevel: this.millLevel, priceLevel: this.priceLevel,
            packLevel: this.packLevel, beltLevel: this.beltLevel,
            input: this.input, output: this.output, packing: this.packing, boxes: this.boxes,
            milling: this.milling, boxing: this.boxing, phase: this.phase, slots: this.slots.slice(),
        };
    }

    static load(data: ReturnType<FarmLine['snapshot']>): FarmLine {
        const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
        const fraction = (n: number) => Number.isFinite(n) && n >= 0 && n < 1;
        const line = new FarmLine();
        if (!data || typeof data.mill !== 'boolean' || typeof data.packer !== 'boolean' ||
            typeof data.belt !== 'boolean' || !count(data.input) || !count(data.output) ||
            data.output > recipe.capacity || !count(data.packing) || !count(data.boxes) ||
            !fraction(data.milling) || !fraction(data.boxing) || !fraction(data.phase) ||
            !Array.isArray(data.slots) || data.slots.length !== line.slots.length ||
            data.slots.some(s => typeof s !== 'boolean') ||
            (!data.mill && (data.packer || data.input || data.output || data.priceLevel || data.millLevel)) ||
            (!data.packer && (data.belt || data.packing || data.boxes || data.packLevel)) ||
            (!data.belt && (data.beltLevel || data.phase || data.slots.some(Boolean))) ||
            (data.milling && (data.input < recipe.raw || data.output >= recipe.capacity)) ||
            (data.boxing && data.packing < recipe.box)) throw Error('生产线存档异常');
        for (const key of Object.keys(lineValues) as (keyof typeof lineValues)[]) {
            if (!count(data[key]) || data[key] >= lineValues[key].length) throw Error('生产线等级异常');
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
        line.boxing = data.boxing;
        line.phase = data.phase;
        line.slots = data.slots.slice();
        return line;
    }
}
