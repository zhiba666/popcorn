import { flightSeconds, pickupSeconds, type Farm, type Field, type Spot } from './Farm';
import { FarmDispatch, dockStack } from './FarmDispatch';
import type { BuildTimes } from './FarmConstruction';
import { layout } from './FarmMap';
import { packet, type MachineMotion } from './FarmMachines';
import { produce, type Brush } from './FarmSprites';

const transferTime = .3;
type Flight = { area: number; at: number; amount: number; from: Spot; to?: Spot; bag: boolean };

// Keep only the previous sample and the ages used by the drawings. They
// belong to the current view, never to saved production or offline progress.
class LineMotion implements MachineMotion {
    milled = Infinity;
    fed = Infinity;
    opened = Infinity;
    build: BuildTimes = { mill: Infinity };
    private previous = { mill: false, open: false, milled: 0, fed: 0 };
    raw = 0;
    goods = 0;

    sample({ line, open }: Field, dt: number, extraReady: boolean) {
        const prev = this.previous;
        this.milled = dt && line.milled > prev.milled ? 0 : this.milled + dt;
        this.fed = dt && line.fed > prev.fed ? 0 : this.fed + dt;
        // Only the original corn plot is in the base bundle. Wait for the
        // planting sheets before sweeping the fallow overlay off a new plot.
        if (dt && open && !prev.open) this.opened = 0;
        else if (extraReady) this.opened += dt;
        this.build.mill = dt && line.mill && !prev.mill ? 0 : this.build.mill + dt;
        prev.mill = line.mill;
        prev.open = open;
        prev.milled = line.milled;
        prev.fed = line.fed;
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
        // A slow frame may finish several flights. Report just one landing.
        let landed: 'mill' | 'dispatch' | undefined;
        while (this.flights.length && clock - this.flights[0].at >= transferTime) {
            const done = this.flights.shift()!;
            if (done.to) landed = done.bag ? 'dispatch' : 'mill';
            else this.caughtAt = done.at + transferTime;
        }
        for (let area = 0; area < fields.length; area++) {
            const fx = this.lines[area];
            fx.sample(fields[area], dt, extraReady);
            const raw = fx.raw - bags[area], processed = fx.goods - goods[area];
            fx.raw = bags[area];
            fx.goods = goods[area];
            if (!dt || (!raw && !processed)) continue;
            const { mill, pickup } = layout.fields[area];
            // A single animated ingredient stands for a short run of units.
            // Sample transfers only after inventory actually changes.
            if ((raw > 0 || processed > 0) && clock - this.sentAt >= .10) {
                const from = { x: player.x + (farm.facing === 'left' ? 30 : -30), y: player.y - 42 };
                const to = raw > 0 ? { x: mill.x, y: mill.y - 83 } : dockStack;
                this.flights.push({ area, at: clock, from, to, bag: processed > 0, amount: 0 });
                this.sentAt = clock;
            }
            if (processed < 0) {
                this.flights.push({ area, at: clock, from: { x: pickup.x - 61, y: pickup.y - 6 }, bag: true, amount: -processed });
            }
        }
        this.dispatch.update(farm, dt);
        return landed;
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
