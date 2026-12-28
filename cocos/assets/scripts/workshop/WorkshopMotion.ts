import type { Factory } from './Factory';
import { machineModel, outletTier } from './WorkshopLayout';

export const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
export function ease(t: number) {
    t = clamp01(t);
    return t * t * (3 - 2 * t);
}

type Change = { age: number; kind: 'build' | 'speed'; previous: number };

// The floor and the portrait share a single installation, even if the player
// closes the console before the new machine touches down.
export class WorkshopMotion {
    private serviced = Infinity;
    get serviceAge() { return this.serviced; }
    private readonly changes: (Change | undefined)[] = [];
    lastTap = -1;
    private readonly taps: (number | undefined)[] = [];
    private readonly cycles: (number | undefined)[] = [];
    readonly turns = Array<number>(16).fill(0);
    private pressure = 0;
    private exhaust = 0;
    get boilerPressure() { return this.pressure; }
    get steamPhase() { return this.exhaust; }

    clear() {
        this.changes.length = this.taps.length = this.cycles.length = 0;
        this.lastTap = -1;
        this.turns.fill(0);
        this.pressure = this.exhaust = 0;
        this.serviced = Infinity;
    }

    install(id: number, kind: Change['kind'], previous = 0, delay = 0) {
        this.changes[id] = { age: -delay, kind, previous };
        // A packer can arrive alongside its first mixer. Greet them only once.
        if (id < 14) this.serviced = -delay;
    }

    tap(id: number) { this.lastTap = id; this.taps[id] = 0; }
    impulse(id: number) { return 1 - clamp01((this.taps[id] ?? .26) / .26); }
    cycle(id: number, progress: number) { return this.cycles[id] ?? progress; }

    slideTier(id: number, speed: number) {
        const change = this.changes[id], tier = outletTier(speed);
        if (change?.kind !== 'speed') return tier;
        const from = outletTier(change.previous);
        return from + (tier - from) * ease((change.age - .08) / .30);
    }

    advance(factory: Factory, dt: number, speed: number) {
        this.serviced += dt;
        const units = factory.state.units;
        let active = 0;
        for (let id = 0; id < units.length; ++id) {
            const change = this.changes[id];
            if (change && (change.age += dt) >= .86) this.changes[id] = undefined;
            const tap = this.taps[id];
            if (tap !== undefined) this.taps[id] = tap + dt < .26 ? tap + dt : undefined;
            const { job, speed: motor } = units[id];
            if (!job || job.progress >= 1) {
                this.cycles[id] = undefined;
                continue;
            }
            ++active;
            const spin = tap === undefined ? 0 : 1.65 * Math.min(dt, .26 - tap);
            this.turns[id] = (this.turns[id] + spin + dt * Math.min(1.6, (.54 + motor * .08) * speed)) % 1;
            // Normally a stroke follows the actual job. Merge very short jobs
            // into one legible stroke instead of flashing at the debug rate.
            this.cycles[id] = speed / factory.rate(id) > 1.6 ?
                ((this.cycles[id] ?? job.progress) + dt * 1.6) % 1 : undefined;
        }
        // Steam follows productive strokes. Blocked outlets don't keep
        // the boiler running. Integrate the smoothed rate so an abrupt load
        // change never teleports a puff or a dial hand.
        const demand = Math.sqrt(active / this.turns.length);
        const tau = demand > this.pressure ? .37 : .74;
        const rise = (demand - this.pressure) * (1 - Math.exp(-dt / tau));
        this.pressure += rise;
        this.exhaust = (this.exhaust + .41 * dt + .79 * (demand * dt - rise * tau)) % 1;
    }

    pose(id: number, speed: number, target: 'floor' | 'portrait' = 'floor') {
        const change = this.changes[id];
        if (!change) return;
        const { age, previous, kind } = change;
        const swap = kind === 'speed' && id < 16 && machineModel(id, previous) !== machineModel(id, speed);
        if (swap && age < .2) {
            const t = ease(age / .2);
            return { speed: previous, scale: 1 - .82*t, lift: 0, shine: 0, landing: 0 };
        }
        const drop = swap || kind === 'build';
        const start = swap ? .2 : 0;
        const t = clamp01((age - start) / .30);
        const since = age - start - (drop ? .3 : .10);
        const rebound = Math.sin(Math.PI * clamp01(since / .15));
        // A blueprint may wait for a new bay. Its header must identify
        // the machine while the larger model is still out of sight.
        const shine = Math.sin(Math.PI * clamp01((since + .06) / .39));
        if (kind === 'build' && target === 'portrait')
            return { speed, scale: 1, lift: 0, shine, landing: 0 };
        return {
            speed,
            scale: drop ? .18 + .82 * ease(t * 1.5) : 1 + .09 * Math.sin(Math.PI * clamp01(age / .3)),
            lift: drop ? 55 * (1 - t*t) + 7 * rebound : 0,
            shine,
            landing: drop ? clamp01(since / .32) : 0,
        };
    }
}
