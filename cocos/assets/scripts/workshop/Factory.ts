import { flavour, lineLayout, seriesOf } from './WorkshopLayout';

export type Upgrade = 'speed' | 'click';
export type Job = { id: number; rank: number; progress: number };
export type Unit = { speed: number; click: number; queued: number; job?: Job };
export type Parcel = { id: number; rank: number; distance: number };
// Only live simulation calls attach observers. A producer waiting for space
// has not released a parcel, and a packer taking in a parcel has not deposited it.
export type FactoryEvents = {
    release(item: Parcel): void;
    deposit(source: number): void;
};
export type FactorySave = {
    stage: number;
    open: boolean[];
    supplies: number[];
    genes: number[];
    // Keep the v11 row shape. Only the first slot holds ungraded stock.
    stock: number[][];
    units: Unit[];
    lanes: Parcel[][];
    // Next turn in each junction's rotation, for each series.
    turns: number[][];
};

export const spacing = 48;
export const capacity = 100;
export const maxSpeed = 10;
export const maxClick = 8;
export const maxGene = 6;

const EPS = 1e-8;
const machines = 14;
const pack = 14;
const belt = 16;
const devices = 18;
const flavours = 6;
const seriesIds = [0, 1];
// Price tiers in machine-id order. The second base machine unlocks
// between the third popcorn flavour and the first rice cake.
const openingOrder = [0, 2.5, 0, 1, 2, 4, 7, 10, 3, 5, 6, 8, 9, 11, 0, 3, 0, 3];

const count = (n: number, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const list = (arr: unknown, n: number) => Array.isArray(arr) && arr.length === n;
const zeros = (n: number): number[] => Array(n).fill(0);

export function recipe(id: number): number[] {
    if (!count(id, machines - 1)) return [];
    return id < 2 ? [id] : [8 + seriesOf(id), 2 + flavour(id)];
}

function fresh(): FactorySave {
    return {
        stage: 0, open: Array(devices).fill(false), supplies: zeros(10), genes: Array(flavours).fill(1),
        stock: Array.from({ length: machines }, () => zeros(maxGene)),
        units: Array.from({ length: devices }, () => ({ speed: 0, click: 0, queued: 0 })),
        lanes: [[], []], turns: [zeros(flavours), zeros(flavours)],
    };
}

type Junction = { distance: number; key: number; cycle: number[] };

// Opposite machines can have the same port. Each local machine gets a turn,
// and the upstream queue gets one turn for each flavour it carries.
function route(stage: number, series: number) {
    const { length, ports } = lineLayout(stage, series);
    // Creator's array-spread transform treats Set as a single item, so dedupe
    // the six physical ports directly, without an iterable conversion.
    const distances = ports.filter((d, i) => d >= 0 && ports.indexOf(d) === i).sort((a, b) => a - b);
    const junctions: Junction[] = distances.map(distance => {
        const first = 2 + series * flavours;
        const locals = ports.map((d, i) => d === distance ? first + i : -1).filter(id => id >= 0);
        const through = ports.filter(d => d > distance).length;
        const cycle: number[] = [];
        for (let i = 0; i < locals.length; ++i) {
            cycle.push(locals[i]);
            const n = Math.floor((i + 1) * through / locals.length) - Math.floor(i * through / locals.length);
            for (let j = 0; j < n; ++j) cycle.push(-1);
        }
        return { distance, key: flavour(locals[0]), cycle };
    });
    return { length, ports, junctions };
}
const routes = (stage: number) => seriesIds.map(series => route(stage, series));

export class Factory {
    readonly state: FactorySave;
    private paths: ReturnType<typeof routes>;

    constructor(saved?: FactorySave) {
        const s = this.state = saved === undefined ? fresh() : JSON.parse(JSON.stringify(saved)) as FactorySave;
        if (!s || !count(s.stage, 3)) throw Error('工厂阶段无效');
        this.paths = routes(s.stage);
        if (saved && !this.valid()) throw Error('工厂存档无效');
        if (saved) {
            // Older saves graded stock and work in progress before it reached the board.
            // Pool the original quantities once. Rank 1 is the factory's display sprite.
            for (const row of s.stock) {
                row[0] = row.reduce((sum, qty) => sum + qty, 0);
                row.fill(0, 1);
            }
            for (const unit of s.units) if (unit.job) unit.job.rank = 1;
            for (const lane of s.lanes) for (const parcel of lane) parcel.rank = 1;
            this.startBaseMachines();
            this.schedule();
        }
    }

    build(id: number) {
        const s = this.state;
        if (!count(id, machines - 1) || s.open[id]) return false;
        if (id >= 2) {
            const series = seriesOf(id);
            if (!(this.paths[series].ports[flavour(id)] >= 0)) return false;
            s.open[pack + series] = s.open[belt + series] = true;
        }
        s.open[id] = true;
        if (id < 2) this.start(id);
        return true;
    }

    expand(stage: number) {
        const s = this.state;
        if (!count(stage, 3) || stage <= s.stage) return;
        const next = routes(stage);
        for (const series of seriesIds) {
            const path = next[series], old = this.paths[series], lane = s.lanes[series];
            if ((lane.length - 1) * spacing > path.length + EPS) throw Error('新传送带空间不足');
            // Reproject individual journeys first. A short new route can no longer
            // fit all its cargo, so let that queue back up along the common belt.
            for (const parcel of lane) {
                const i = flavour(parcel.id);
                parcel.distance *= path.ports[i] / old.ports[i];
            }
            lane.sort((a, b) => a.distance - b.distance);
            let min = 0;
            for (let i = 0; i < lane.length; ++i) {
                const max = path.length - (lane.length - i - 1) * spacing;
                lane[i].distance = Math.max(min, Math.min(lane[i].distance, max));
                min = lane[i].distance + spacing;
            }
            s.turns[series].fill(0);
        }
        this.paths = next;
        s.stage = stage;
        this.schedule();
    }

    get totalStock(): number {
        return this.state.stock.reduce((sum, row) => row.reduce((n, qty) => n + qty, sum), 0);
    }

    dispatch(id?: number) {
        let sent = 0;
        this.state.stock.forEach((row, i) => {
            if (id !== undefined && i !== id) return;
            for (const qty of row) sent += qty;
            row.fill(0);
        });
        return sent;
    }

    maxFill(id: number) {
        const s = this.state;
        if (!count(id, machines - 1) || id < 2 || !s.open[id]) return 0;
        const unit = s.units[id];
        const space = capacity - unit.queued - Number(!!unit.job);
        return Math.min(space, ...recipe(id).map(i => s.supplies[i]));
    }

    fill(id: number, n: number) {
        if (!count(n, this.maxFill(id)) || !n) return false;
        for (const i of recipe(id)) this.state.supplies[i] -= n;
        this.state.units[id].queued += n;
        this.start(id);
        return true;
    }

    refund(id: number, n: number) {
        const s = this.state;
        if (!count(id, machines - 1) || id < 2 || !s.open[id] || !count(n, s.units[id].queued) || !n) return false;
        for (const i of recipe(id)) s.supplies[i] += n;
        s.units[id].queued -= n;
        return true;
    }

    // Seconds per job, except belt speed in world units per second.
    // Upgrades preserve both a job's completed fraction and a parcel's position.
    rate(id: number, plus = 0) {
        const factor = 1.25 ** Math.min(maxSpeed, this.state.units[id].speed + plus);
        if (id >= belt) return 90 * factor;
        const period = id >= pack ? 1.2 : id < 2 ? 1.5 + .3 * id : 5 + .5 * openingOrder[id];
        return period / factor;
    }

    clickRate(id: number, plus = 0) {
        if (id >= belt) return 0;
        return (10 + 5 * Math.min(maxClick, this.state.units[id].click + plus)) / 100;
    }

    cost(id: number, k: Upgrade) {
        if (!count(id, devices - 1) || k !== 'speed' && k !== 'click' || id >= belt && k === 'click')
            return Infinity;
        const level = this.state.units[id][k];
        if (level >= (k === 'speed' ? maxSpeed : maxClick)) return Infinity;
        const base = 100 + openingOrder[id] * 30;
        return Math.round(base * 1.3 ** level * 1.08 ** (level * (level - 1) / 2) / 10) * 10;
    }

    apply(id: number, k: Upgrade) {
        if (!this.state.open[id] || !Number.isFinite(this.cost(id, k))) return false;
        ++this.state.units[id][k];
        return true;
    }

    boost(id: number, events?: FactoryEvents) {
        const job = this.state.units[id]?.job;
        if (!job || job.progress >= 1) return false;
        job.progress += this.clickRate(id);
        this.schedule(events);
        return true;
    }

    protected startBaseMachines() {
        this.start(0);
        this.start(1);
    }

    private start(id: number) {
        const s = this.state, unit = s.units[id];
        if (unit.job || !s.open[id]) return;
        if (id < 2) {
            if (!s.supplies[id]) return;
            --s.supplies[id];
        } else {
            if (!unit.queued) return;
            --unit.queued;
        }
        unit.job = { id, rank: 1, progress: 0 };
    }

    private choice(series: number, junction: Junction, incoming: boolean) {
        const { cycle, key } = junction, { turns, units } = this.state;
        for (let i = 0; i < cycle.length; ++i) {
            const index = (turns[series][key] + i) % cycle.length;
            const id = cycle[index];
            if (id < 0 ? incoming : units[id].job?.progress === 1) return index;
        }
        return -1;
    }

    private release(series: number, junction: Junction, events?: FactoryEvents) {
        const { lanes, units, turns } = this.state, lane = lanes[series];
        const { distance, cycle, key } = junction;
        let index = 0;
        while (index < lane.length && lane[index].distance <= distance + EPS) ++index;
        if (index && distance - lane[index - 1].distance < spacing - EPS) return;
        const gap = index < lane.length ? lane[index].distance - distance : Infinity;
        if (gap < spacing - EPS) return;
        const turn = this.choice(series, junction, gap <= spacing + EPS);
        if (turn < 0 || cycle[turn] < 0) return;
        const id = cycle[turn], unit = units[id];
        const item = { id, rank: unit.job!.rank, distance };
        lane.splice(index, 0, item);
        turns[series][key] = (turn + 1) % cycle.length;
        unit.job = undefined;
        this.start(id);
        events?.release(item);
    }

    private schedule(events?: FactoryEvents) {
        const { lanes, stock, units, supplies } = this.state;
        for (let id = 0; id < belt; ++id) {
            const unit = units[id], job = unit.job;
            if (!job || job.progress < 1 - EPS) continue;
            if (id >= 2 && id < pack) {
                // A full exit holds the finished item and stops this producer.
                job.progress = 1;
                continue;
            }
            if (id < 2) ++supplies[8 + id];
            else ++stock[job.id][0];
            unit.job = undefined;
            if (id < 2) this.start(id);
            events?.deposit(id);
        }
        for (const series of seriesIds) {
            const wrapper = units[pack + series], lane = lanes[series];
            if (!wrapper.job && lane[0]?.distance <= EPS) {
                const { id, rank } = lane.shift()!;
                wrapper.job = { id, rank, progress: 0 };
            }
            for (const junction of this.paths[series].junctions) this.release(series, junction, events);
        }
    }

    // A passing parcel already inside the clearance zone owns that crossing.
    // Otherwise, if a local machine is due a turn, stop incoming traffic one
    // parcel short of the port until the local item can enter safely.
    private stop(series: number, distance: number, floor: number) {
        for (const j of this.paths[series].junctions) {
            const hold = j.distance + spacing;
            if (hold > distance + EPS) break;
            if (hold <= floor) continue;
            const turn = this.choice(series, j, true);
            if (turn >= 0 && j.cycle[turn] >= 0) floor = hold;
        }
        return floor;
    }

    // Split only at a real production event or a crossing/clearance boundary.
    // A jammed queue can sleep until the packer or another machine finishes.
    private nextEvent() {
        const { units, lanes } = this.state;
        let next = Infinity;
        for (let id = 0; id < belt; ++id) {
            const job = units[id].job;
            if (job && job.progress < 1) next = Math.min(next, (1 - job.progress) * this.rate(id));
        }
        for (const series of seriesIds) {
            const speed = this.rate(belt + series);
            let floor = 0;
            for (const { distance } of lanes[series]) {
                floor = this.stop(series, distance, floor);
                if (distance > floor + EPS) {
                    let target = floor;
                    for (const j of this.paths[series].junctions) {
                        if (distance > j.distance + spacing + EPS) target = Math.max(target, j.distance + spacing);
                        else if (distance > j.distance + EPS) target = Math.max(target, j.distance);
                        else if (distance > j.distance - spacing + EPS) target = Math.max(target, j.distance - spacing);
                        else break;
                    }
                    next = Math.min(next, (distance - target) / speed);
                }
                floor += spacing;
            }
        }
        return next;
    }

    private move(series: number, seconds: number) {
        const { lanes, turns } = this.state;
        const travel = this.rate(belt + series) * seconds;
        let floor = 0;
        for (const parcel of lanes[series]) {
            const before = parcel.distance;
            const limit = this.stop(series, before, floor);
            const after = parcel.distance = Math.min(before, Math.max(limit, before - travel));
            for (const j of this.paths[series].junctions) {
                if (before <= j.distance + EPS || after > j.distance + EPS) continue;
                const turn = this.choice(series, j, true);
                if (turn >= 0 && j.cycle[turn] < 0)
                    turns[series][j.key] = (turn + 1) % j.cycle.length;
            }
            floor = after + spacing;
        }
    }

    advance(seconds: number, events?: FactoryEvents) {
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        this.startBaseMachines();
        while (seconds > 0) {
            const next = this.nextEvent();
            if (!Number.isFinite(next)) break;
            const dt = Math.min(seconds, next);
            for (const series of seriesIds) this.move(series, dt);
            for (let id = 0; id < belt; ++id) {
                const job = this.state.units[id].job;
                if (job && job.progress < 1) job.progress += dt / this.rate(id);
            }
            seconds -= dt;
            this.schedule(events);
        }
    }

    private valid() {
        const s = this.state;
        if (!list(s.open, devices) || !s.open.every(value => typeof value === 'boolean') ||
            !list(s.units, devices) || !list(s.supplies, 10) || !s.supplies.every(n => count(n)) ||
            !list(s.genes, flavours) || !s.genes.every(n => count(n, maxGene) && n >= 1) ||
            !list(s.stock, machines) || !list(s.lanes, 2) || !list(s.turns, 2)) return false;
        const cargo = (item: Job | Parcel, series: number) => item && count(item.id, machines - 1)
            && item.id >= 2 && seriesOf(item.id) === series && s.open[item.id]
            && count(item.rank, s.genes[flavour(item.id)]) && item.rank >= 1;
        for (let id = 0; id < devices; ++id) {
            const unit = s.units[id], open = s.open[id];
            if (!unit || !count(unit.speed, maxSpeed) || !count(unit.click, id < belt ? maxClick : 0) ||
                !count(unit.queued, id >= 2 && id < machines && unit.job ? capacity - 1 : 0) ||
                !open && (unit.speed || unit.click || unit.queued || unit.job)) return false;
            if (id < machines) {
                const row = s.stock[id];
                const grades = id >= 2 && open ? s.genes[flavour(id)] : 0;
                if (!list(row, maxGene) || !row.every((n, k) => count(n) && (!n || k < grades)) ||
                    !Number.isSafeInteger(row.reduce((sum, qty) => sum + qty, 0)))
                    return false;
                if (open && id >= 2 && !(this.paths[seriesOf(id)].ports[flavour(id)] >= 0)) return false;
            }
            const job = unit.job;
            if (job === undefined) continue;
            if (!job || id >= belt || !Number.isFinite(job.progress) || job.progress < 0 ||
                job.progress > 1 || job.progress === 1 && (id < 2 || id >= pack)) return false;
            if (id < machines && job.id !== id) return false;
            if (id < 2 ? job.rank !== 1 : !cargo(job, seriesOf(id))) return false;
        }
        for (const series of seriesIds) {
            const path = this.paths[series], lane = s.lanes[series], turns = s.turns[series];
            const start = 2 + series * flavours;
            const built = s.open.slice(start, start + flavours).some(Boolean);
            if (s.open[pack + series] !== built || s.open[belt + series] !== built ||
                !Array.isArray(lane) || !list(turns, flavours) || !turns.every(n => count(n, flavours - 1)) ||
                path.junctions.some(j => turns[j.key] >= j.cycle.length)) return false;
            let previous = -spacing;
            for (const item of lane) {
                if (!cargo(item, series) || !Number.isFinite(item.distance) || item.distance < 0 ||
                    item.distance > path.length + EPS || item.distance - previous < spacing - EPS) return false;
                previous = item.distance;
            }
        }
        return true;
    }
}
