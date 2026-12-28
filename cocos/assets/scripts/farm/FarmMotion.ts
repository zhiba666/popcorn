import { cargoFlightSeconds, flightSeconds, pickupSeconds, type Farm, type Field, type Spot } from './Farm';
import { updateHandful, type Handful } from './FarmRaccoon';
import { FarmBirds } from './FarmBirds';
import { FarmDispatch, dockStack } from './FarmDispatch';
import type { BuildTimes } from './FarmConstruction';
import { layout } from './FarmMap';
import { packet, topPacket, type MachineMotion } from './FarmMachines';
import { produce, spark, sprite, type Brush } from './FarmSprites';

const transferTime = .3;
type Flight = { area: number; at: number; from: Spot; to: Spot };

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
    gathered = Infinity;
    packed = Infinity;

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
    readonly birds = new FarmBirds();
    idle = 0;
    filled = Infinity;
    private full = false;
    held?: Handful;
    private flights: Flight[] = [];
    private readonly takeoffs = new WeakMap<object, Spot & { bow: number }>();
    private sentAt = -Infinity;
    private caughtAt = -Infinity;
    private droppedAt = -Infinity;

    follow(farm: Farm, dt: number, extraReady = true) {
        const { visualClock: clock, fields, bags, goods, player } = farm;
        // Re-entering or jumping is a baseline, not a burst of historical events.
        if (!dt || !this.lines.length) {
            this.lines = fields.map(() => new LineMotion());
            this.dispatch = new FarmDispatch();
            this.flights.length = 0;
            this.sentAt = this.caughtAt = this.droppedAt = -Infinity;
            dt = 0;
        }
        const full = farm.pack >= farm.capacity;
        this.filled = !dt || !full ? Infinity : this.full ? this.filled + dt : 0;
        this.full = full;
        this.held = dt && extraReady ? updateHandful(farm, this.held) : undefined;
        this.birds.follow(player, dt);
        // A slow frame may finish several flights. Report just one landing.
        let landed: 'mill' | 'dispatch' | undefined;
        while (this.flights.length && clock - this.flights[0].at >= transferTime) {
            this.flights.shift();
            landed = 'mill';
        }
        for (let area = 0; area < fields.length; area++) {
            const fx = this.lines[area];
            fx.sample(fields[area], dt, area === 0 || extraReady);
            const raw = fx.raw - bags[area], processed = fx.goods - goods[area];
            // One pulse per handful, even if several units land between frames.
            if (raw < 0 && fx.gathered >= .25 && dt) fx.gathered = 0;
            else fx.gathered += dt;
            if (processed < 0 && fx.packed >= .25 && dt) fx.packed = 0;
            else fx.packed += dt;
            fx.raw = bags[area];
            fx.goods = goods[area];
            if (!dt || (!raw && !processed)) continue;
            const { mill } = layout.fields[area];
            if (raw > 0 && clock - this.sentAt >= .10) {
                const from = { x: player.x + (farm.facing === 'left' ? 30 : -30), y: player.y - 42 };
                const to = { x: mill.x, y: mill.y - 83 };
                this.flights.push({ area, at: clock, from, to });
                this.sentAt = clock;
            }
            if (processed < 0) this.caughtAt = clock;
            if (processed > 0) {
                if (clock - this.droppedAt >= .16) landed = 'dispatch';
                this.droppedAt = clock;
            }
        }
        const busy = farm.moving || farm.toolTime > 0 || farm.funding || farm.pack ||
            farm.facing !== 'front' || this.flights.length || this.catchAge(farm) < .3;
        this.idle = dt && !busy ? this.idle + dt : 0;
        this.dispatch.update(farm, dt);
        return landed;
    }

    catchAge(farm: Farm) {
        return farm.visualClock - Math.max(farm.lastCatch, this.caughtAt);
    }

    // Only raw harvest rewards enter inventory before their animation lands.
    carried(farm: Farm) {
        let amount = farm.pack;
        for (const r of farm.rewards) {
            if (r.age < (r.pickupOnly ? pickupSeconds : flightSeconds)) amount -= r.amount ?? 0;
        }
        return Math.max(0, amount);
    }

    handoffs(p: Brush, farm: Farm, ox: number, oy: number, bag: Spot) {
        const { visualClock:clock, cargo } = farm;
        for (const flight of this.flights) {
            const u = (clock - flight.at) / transferTime;
            const arc = 4 * u * (1 - u);
            const x = ox + flight.from.x * (1 - u) + flight.to.x * u;
            const y = oy + flight.from.y * (1 - u) + flight.to.y * u - arc * 66;
            produce(p, flight.area, x, y, 31 + 13 * arc);
        }
        const age = clock - this.droppedAt;
        if (age < .2) sprite(p, spark, dockStack.x + ox + 23, dockStack.y + oy - 39 - age * 90,
            33, 33, 1 - age * 5, age * 7);
        if (!cargo) return;
        // Draw the exact parcels still in transit. Their arrival clocks also
        // control the shelf, pack and dock counters, including on slow frames.
        const { target } = cargo, collect = target.kind === 'shelf';
        for (let i = cargo.next; i < cargo.parcels.length; i++) {
            const parcel = cargo.parcels[i], { area, arrival } = parcel;
            const u = 1 - (arrival - cargo.elapsed) / cargoFlightSeconds;
            if (u < 0) break;
            let px = ox + dockStack.x, py = oy + dockStack.y - 22, bow = 0;
            if (collect) {
                // Keep the arc continuous as the stack shrinks or the player changes sides.
                let origin = this.takeoffs.get(parcel);
                if (!origin) {
                    const offset = topPacket(farm.fields[area], this.lines[area].milled);
                    const x = target.x + offset.x;
                    origin = { x, y: target.y + offset.y, bow: ox + x < bag.x ? -49 : 49 };
                    this.takeoffs.set(parcel, origin);
                }
                px = ox + origin.x;
                py = oy + origin.y;
                bow = origin.bow;
            }
            const arc = 4 * u * (1 - u), t = collect ? u : 1 - u;
            const x = px + (bag.x - px) * t + bow * arc;
            const y = py + (bag.y - py) * t - (collect ? 86 : 104) * arc;
            const size = 45 + 17 * arc - t * 12;
            sprite(p, spark, x + 16, y + 12, 22, 22, arc, u * 6);
            packet(p, area, x, y, size);
        }
    }
}
