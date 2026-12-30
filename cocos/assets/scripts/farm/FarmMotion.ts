import { cargoFlightSeconds, flightSeconds, pickupSeconds, type Farm, type Field, type Spot } from './Farm';
import { updateHandful, type Handful } from './FarmRaccoon';
import { FarmBirds } from './FarmBirds';
import { FarmDispatch, dockStack } from './FarmDispatch';
import { millSkins, type BuildTimes } from './FarmConstruction';
import { packet, topPacket, type MachineMotion } from './FarmMachines';
import { produce, spark, sprite, type Brush } from './FarmSprites';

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
    private readonly takeoffs = new WeakMap<object, Spot & { bow: number }>();
    private soundAt = -Infinity;
    private caughtAt = -Infinity;
    private droppedAt = -Infinity;

    follow(farm: Farm, dt: number, extraReady = true) {
        const { visualClock: clock, fields, bags, goods, player } = farm;
        // Re-entering or jumping is a baseline, not a burst of historical events.
        if (!dt || !this.lines.length) {
            this.lines = fields.map(() => new LineMotion());
            this.dispatch = new FarmDispatch();
            this.soundAt = this.caughtAt = this.droppedAt = -Infinity;
            dt = 0;
        }
        const full = farm.pack >= farm.capacity;
        this.filled = !dt || !full ? Infinity : this.full ? this.filled + dt : 0;
        this.full = full;
        this.held = dt && extraReady ? updateHandful(farm, this.held) : undefined;
        this.birds.follow(player, dt);
        // A slow frame may finish several flights. Report just one landing.
        let landed: 'mill' | 'dispatch' | undefined;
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
            if (processed < 0) this.caughtAt = clock;
            if (processed > 0) this.droppedAt = clock;
            if ((raw > 0 || processed > 0) && clock - this.soundAt >= .12) {
                landed = raw > 0 ? 'mill' : 'dispatch';
                this.soundAt = clock;
            }
        }
        const busy = farm.moving || farm.toolTime > 0 || farm.funding || farm.pack ||
            farm.facing !== 'front' || farm.cargo || this.catchAge(farm) < .3;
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
        const age = clock - this.droppedAt;
        if (age < .2) sprite(p, spark, dockStack.x + ox + 23, dockStack.y + oy - 39 - age * 90,
            33, 33, 1 - age * 5, age * 7);
        if (!cargo) return;
        // Stagger neighbouring arcs so individual items remain visible as the pace builds.
        const { target } = cargo, collect = target.kind === 'shelf';
        for (let i = cargo.next; i < cargo.parcels.length; i++) {
            const parcel = cargo.parcels[i], { area, arrival } = parcel;
            const u = 1 - (arrival - cargo.elapsed) / cargoFlightSeconds;
            if (u < -1e-8) break;
            let from = this.takeoffs.get(parcel);
            if (!from) {
                if (collect) {
                    const offset = topPacket(farm.fields[area], this.lines[area].milled);
                    const x = target.x + offset.x;
                    from = {x, y: target.y + offset.y, bow: ox + x < bag.x ? -54 : 54};
                } else {
                    // A tossed item leaves the pack once. Walking away cannot drag it back.
                    from = {x: bag.x - ox, y: bag.y - oy, bow: target.kind === 'mill' ? 28 : 0};
                }
                this.takeoffs.set(parcel, from);
            }
            const tx = collect ? bag.x : ox + (target.kind === 'mill' ? target.x + millSkins[area].inletX : dockStack.x);
            const ty = collect ? bag.y : oy + (target.kind === 'mill' ? target.y + millSkins[area].inlet : dockStack.y - 22);
            const arc = 4 * u * (1 - u), lane = i % 3 - 1;
            const x = (ox + from.x) * (1 - u) + tx * u + (from.bow + lane * 17) * arc;
            const rise = target.kind === 'dispatch' ? 106 : target.kind === 'mill' ? 76 : 96;
            const y = (oy + from.y) * (1 - u) + ty * u - (rise - lane * 14) * arc;
            const size = 32 + 12 * arc + (collect ? 9 * (1 - u) : 0);
            if (u > .12 && u < .86) sprite(p, spark, x + 16, y + 12, 16, 16, .8 * arc, u * 6);
            if (target.kind === 'mill') produce(p, area, x, y, size);
            else packet(p, area, x, y, size);
        }
    }
}
