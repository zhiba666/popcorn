import { flightSeconds, pickupSeconds, type Farm, type Field, type Spot } from './Farm';
import { FarmDispatch } from './FarmDispatch';
import type { BuildTimes } from './FarmConstruction';
import { layout } from './FarmMap';
import { packet, type MachineMotion } from './FarmMachines';
import { produce, type Brush } from './FarmSprites';

const assembly = ['mill', 'packer', 'belt'] as const;
const transferTime = .3;
type Flight = { area: number; at: number; amount: number; from: Spot; to?: Spot; bag: boolean };

// Keep only the previous sample and the ages used by the drawings. They
// belong to the current view, never to saved production or offline progress.
class LineMotion implements MachineMotion {
    milled = Infinity;
    fed = Infinity;
    packed = Infinity;
    opened = Infinity;
    build: BuildTimes = { mill: Infinity, packer: Infinity, belt: Infinity };
    private previous = { mill: false, packer: false, belt: false, open: false, milled: 0, fed: 0, boxes: 0 };
    raw = 0;
    goods = 0;

    sample({ line, open }: Field, dt: number, extraReady: boolean) {
        const prev = this.previous;
        this.milled = dt && line.milled > prev.milled ? 0 : this.milled + dt;
        this.fed = dt && line.fed > prev.fed ? 0 : this.fed + dt;
        this.packed = dt && line.boxes > prev.boxes ? 0 : this.packed + dt;
        // Only the original corn plot is in the base bundle. Wait for the
        // planting sheets before sweeping the fallow overlay off a new plot.
        if (dt && open && !prev.open) this.opened = 0;
        else if (extraReady) this.opened += dt;
        for (const key of assembly) {
            this.build[key] = dt && line[key] && !prev[key] ? 0 : this.build[key] + dt;
            prev[key] = line[key];
        }
        prev.open = open;
        prev.milled = line.milled;
        prev.fed = line.fed;
        prev.boxes = line.boxes;
    }
}

export class FarmMotion {
    lines: LineMotion[] = [];
    dispatch = new FarmDispatch();
    private flights: Flight[] = [];
    private sentAt = -Infinity;
    private caughtAt = -Infinity;

    follow(farm: Farm, dt: number, extraReady = true) {
        const { visualClock: clock, fields, bags, goods, player } = farm;
        // Re-entering or jumping is a baseline, not a burst of historical events.
        if (!dt || !this.lines.length) {
            this.lines = fields.map(() => new LineMotion());
            this.dispatch = new FarmDispatch();
            this.flights.length = 0;
            this.sentAt = this.caughtAt = -Infinity;
            dt = 0;
        }
        while (this.flights.length && clock - this.flights[0].at >= transferTime) {
            const done = this.flights.shift()!;
            if (!done.to) this.caughtAt = done.at + transferTime;
        }
        for (let area = 0; area < fields.length; area++) {
            const fx = this.lines[area];
            fx.sample(fields[area], dt, extraReady);
            if (fx.packed === 0) this.dispatch.send(area, clock);
            const raw = fx.raw - bags[area], packed = fx.goods - goods[area];
            fx.raw = bags[area];
            fx.goods = goods[area];
            if (!dt || (!raw && !packed)) continue;
            const { mill, packer } = layout.fields[area];
            // A single animated ingredient stands for a short run of units.
            // Sample transfers only after inventory actually changes.
            if ((raw > 0 || packed > 0) && clock - this.sentAt >= .10) {
                const from = { x: player.x + (farm.facing === 'left' ? 30 : -30), y: player.y - 42 };
                const to = raw > 0 ? { x: mill.x, y: mill.y - 83 } : { x: packer.x, y: packer.y + 54 };
                this.flights.push({ area, at: clock, from, to, bag: packed > 0, amount: 0 });
                this.sentAt = clock;
            }
            if (packed < 0) {
                this.flights.push({ area, at: clock, from: { x: mill.x, y: mill.y + 91 }, bag: true, amount: -packed });
            }
        }
        this.dispatch.update(clock);
    }

    catchAge(farm: Farm) {
        return farm.visualClock - Math.max(farm.lastCatch, this.caughtAt);
    }

    // Accounting remains immediate. A flying ear of corn cannot also be on
    // the top of the world-space stack before its arc has finished.
    carried(farm: Farm) {
        let amount = farm.pack;
        for (const r of farm.rewards) {
            if (r.age < (r.pickupOnly ? pickupSeconds : flightSeconds)) amount -= r.amount ?? 0;
        }
        for (const parcel of this.flights) amount -= parcel.amount;
        return Math.max(0, amount);
    }

    handoffs(p: Brush, clock: number, ox: number, oy: number, bag: Spot) {
        for (const flight of this.flights) {
            const u = (clock - flight.at) / transferTime;
            const endX = flight.to ? flight.to.x + ox : bag.x;
            const endY = flight.to ? flight.to.y + oy : bag.y;
            const arc = 4 * u * (1 - u);
            const x = (flight.from.x + ox) * (1 - u) + endX * u;
            const y = (flight.from.y + oy) * (1 - u) + endY * u - arc * 66;
            (flight.bag ? packet : produce)(p, flight.area, x, y, 31 + 13 * arc);
        }
    }
}
