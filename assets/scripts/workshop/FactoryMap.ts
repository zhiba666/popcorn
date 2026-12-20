import { OUTPUT_SLOTS, RAW_SLOTS, SPINE_SLOTS } from './Factory';
import type { Device, Factory, Piece, Product, Upgrade } from './Factory';
import type { PackingFeedback } from './PackingFeedback';
import { layout, maxLevel, merge, PACK, project, rows, unproject } from './WorkshopLayout';
import type { Point, Room } from './WorkshopLayout';

export type { Point } from './WorkshopLayout';
export type Target = { product: Product; device: Device };
export type Station = Target & { u: number; v: number; size: number; height: number; lift: number };
export type Cargo = { product: Product; level: number; x: number; y: number; size: number; lit: boolean };
export type View = { scale: number; dx: number; dy: number; top: number; bottom: number };
export type Moment = Target & { start: number; upgrade: Upgrade; detail: string; stock: number };
export type Scenery = {
    view: View; factory: Factory; stations: Station[]; cargo: Cargo[]; time: number;
    target?: Target; changed?: Moment; next?: Product; repairable: boolean;
};

export const limit = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
export function screen(view: View, x: number, y: number): Point {
    return [view.dx + x * view.scale, view.dy + y * view.scale];
}
export function atStation(view: View, station: Station) {
    const [x, y] = project(station.u, station.v);
    return screen(view, x, y - station.lift);
}

export function forUpgrade(product: Product, k: Upgrade): Target {
    const device = k === 'rank' || k === 'merge' ? 'merger' : k === 'speed' ? 'machine' :
        k === 'capacity' ? 'store' : k === 'chance' ? 'merger' : k;
    return { device, product: device === 'feed' || device === 'pack' ? 0 : product };
}
export function same(a?: Target, b?: Target) {
    return !!a && !!b && a.product === b.product && a.device === b.device;
}

export function installationAge({ changed, time }: Scenery, { product, device }: Target) {
    if (changed?.upgrade !== 'repair' || changed.product !== product ||
        (device !== 'machine' && device !== 'merger')) return Infinity;
    return time - changed.start - (device === 'merger' ? .76 : .25);
}

// These are artwork tiers only. Each flavour still owns its stock and capacity,
// and the batch in a merger can keep a different rank until it leaves the pot.
const rooms = new WeakMap<Factory, Room>();
export function workshopLayout(factory: Factory) {
    const { products, pack } = factory.state;
    const model = (speed: number) => 1 + Math.floor(speed / 2);
    const expansions = products.reduce((n, w) => n + w.capacityLevel, 0);
    // Fourteen packing speeds and 0–24 individual bin expansions each span six designs.
    const packing = 1 + Math.floor(pack * maxLevel / 14);
    const warehouse = 1 + Math.floor(expansions * maxLevel / 25);
    const previous = rooms.get(factory);
    if (previous?.pack === packing && previous.store === warehouse &&
        products.every((w, i) => previous.levels[i] === (w.open ? model(w.speed) : 0))) return previous;
    const levels = products.map(w => w.open ? model(w.speed) : 0);
    levels.push(packing, warehouse);
    const next = layout(levels);
    rooms.set(factory, next);
    return next;
}

export function stations(factory: Factory) {
    const room = workshopLayout(factory);
    const result: Station[] = [
        { u: 0, v: room.top - 170, size: 142, height: 142, lift: 59, product: 0, device: 'feed' },
    ];
    for (const { id, x, y, w, h, primary } of room.targets) {
        if (!primary && id >= 6) continue;
        const [u, v] = unproject(x, y);
        const device = id === 6 ? 'pack' : id === 7 ? 'store' :
            !room.levels[id] ? 'repair' : primary ? 'machine' : 'merger';
        result.push({ u, v, size: w, height: h, lift: h * (device === 'machine' ? .5 : .4),
            product: id < 6 ? id as Product : 0, device });
    }
    return result;
}

export function cargo(factory: Factory, feedback: PackingFeedback) {
    const result: Cargo[] = [];
    const push = (product: Product, pos: Point, item?: Piece, rawIndex = -1) => {
        const [x, y] = project(...pos);
        result.push({ product, x, y, level: item?.rank ?? 1, size: item ? 51 : 42,
            lit: item ? feedback.tracks(item) : feedback.tracksRaw(product, rawIndex) });
    };
    for (const line of workshopLayout(factory).lines) {
        if (!('path' in line)) continue;
        const { path, y, s } = line, product = line.id as Product, w = factory.state.products[product];
        const rawEnd = path.length - merge - 49;
        w.raw.forEach((d, i) => {
            const [u, v] = path.at(rawEnd - (rawEnd - 15) * d / RAW_SLOTS);
            push(product, [s * u, y + v], undefined, i);
        });
        for (const item of w.output)
            push(product, [s * (14 + (merge - 55) * item.left / OUTPUT_SLOTS), y], item);
        if (w.merging?.left === 0) push(product, [s * (merge - 36), y], w.merging);
    }
    factory.state.spine.forEach((belt, i) => {
        const length = i ? rows[i - 1] - rows[i] : PACK - 55;
        for (const job of belt)
            push(job.product, [0, rows[i] + (1 - job.left / SPINE_SLOTS[i]) * length], job);
    });
    return result;
}

export class FactoryCamera {
    private room?: Room;
    private manual = false;
    private x = 0;
    private y = 0;
    private scale = 1;
    private transition?: { x: number; y: number; scale: number; progress: number };

    enter(factory: Factory, age = Infinity) {
        const next = workshopLayout(factory);
        if (this.manual || age >= .46) this.transition = undefined;
        else if (next !== this.room)
            this.transition = { x: this.x, y: this.y, scale: this.scale, progress: 0 };
        if (this.transition) this.transition.progress = age / .46;
        this.room = next;
    }

    reset() { this.manual = false; this.transition = undefined; }

    private fit(bottom: number) {
        const { minX, maxX, minY, maxY } = this.room!.bounds;
        const scale = Math.min(694 / (maxX - minX), (bottom - 235) / (maxY - minY));
        return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, scale };
    }

    view(bottom: number): View {
        const top = 175;
        if (!this.manual && this.room) {
            const { x, y, scale } = this.fit(bottom), from = this.transition;
            if (from) {
                const t = from.progress, ease = t * t * (3 - 2 * t);
                this.x = from.x + (x - from.x) * ease;
                this.y = from.y + (y - from.y) * ease;
                this.scale = from.scale + (scale - from.scale) * ease;
            } else {
                this.x = x;
                this.y = y;
                this.scale = scale;
            }
        }
        return { scale: this.scale, dx: 375 - this.x * this.scale,
            dy: (top + bottom) / 2 - this.y * this.scale, top, bottom };
    }

    pan(dx: number, dy: number, bottom: number) {
        if (!this.room) return;
        this.view(bottom);
        this.manual = true;
        const b = this.room.bounds;
        this.x = limit(this.x - dx / this.scale, b.minX - 80, b.maxX + 80);
        this.y = limit(this.y - dy / this.scale, Math.max(b.minY - 80, -4100 + (bottom - 13) / 2 / this.scale),
            Math.min(b.maxY + 80, 2500 - (bottom - 175) / 2 / this.scale));
    }

    zoomAt(bottom: number, factor: number, from: Point, to = from) {
        if (!this.room || !Number.isFinite(factor) || factor <= 0) return;
        const view = this.view(bottom);
        const x = (from[0] - view.dx) / view.scale, y = (from[1] - view.dy) / view.scale;
        this.manual = true;
        this.scale = limit(this.scale * factor, Math.max(this.fit(bottom).scale * .92, (bottom - 94) / 5450), 1.75);
        const now = screen(this.view(bottom), x, y);
        this.pan(to[0] - now[0], to[1] - now[1], bottom);
    }

    focus(station: Station, bottom: number) {
        const [x, y] = project(station.u, station.v);
        this.view(bottom);
        this.manual = true;
        this.scale = limit(this.scale, .97, 1.15);
        this.x = x;
        this.y = y - station.lift + (station.device === 'pack' || station.device === 'feed' ? 108 : -78);
    }
}
