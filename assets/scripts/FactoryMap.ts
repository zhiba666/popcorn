import { OUTPUT_SLOTS, PRODUCTS, RAW_SLOTS, SPINE_SLOTS } from './Factory';
import type { Device, Factory, Piece, Product, Upgrade } from './Factory';
import type { PackingFeedback } from './PackingFeedback';

export type Point = [number, number];
export type Target = { product: Product; device: Device };
export type Station = Target & { u: number; v: number; size: number; lift: number };
export type Cargo = { product: Product; level: number; x: number; y: number; size: number; lit: boolean };
export type View = { scale: number; dx: number; dy: number; top: number; bottom: number };
export type Moment = Target & { start: number; upgrade: Upgrade; detail: string; stock: number };
export type Scenery = {
    view: View; factory: Factory; stations: Station[]; cargo: Cargo[]; time: number;
    target?: Target; changed?: Moment; next?: Product; repairable: boolean;
};
export const ROW = 390, HALF = 98, MAKE = 154, MERGE = 247, TURN = 450;
export const FEED_Y = -605, PACK_Y = 634;
export const projected = (u: number, v: number): Point => [u - .25 * v, .215 * u + .955 * v];
export const limit = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
export const rowY = (row: number) => (1 - row) * ROW;

export function screen(view: View, x: number, y: number): Point {
    return [view.dx + x * view.scale, view.dy + y * view.scale];
}
export function atStation(view: View, station: Station) {
    const [x, y] = projected(station.u, station.v);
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

// Use one installation clock for the artwork, nameplates and touch regions.
export function installationAge({ changed, time }: Scenery, { product, device }: Target) {
    if (changed?.upgrade !== 'repair' || changed.product !== product ||
        (device !== 'machine' && device !== 'merger')) return Infinity;
    return time - changed.start - (device === 'merger' ? .42 : 0);
}

// Only the outside bend depends on the width of a bay. Inserting equipment
// along that bend leaves the inner sockets, shared spine and other bays fixed.
export function lane(product: Product, turn = TURN) {
    const row = Math.floor(product / 2), mid = rowY(row), side = product % 2 ? 1 : -1;
    const r = 57, straight = turn - r - MAKE, curve = Math.PI * r / 2;
    const outer = 2 * (HALF - r), end = straight + 2 * curve + outer, length = end + turn - r;
    const at = (d: number): Point => {
        if (d <= straight) return [side * (MAKE + d), mid - HALF];
        d -= straight;
        if (d <= curve) return [side * (turn - r + r * Math.sin(d / r)), mid - HALF + r - r * Math.cos(d / r)];
        d -= curve;
        if (d <= outer) return [side * turn, mid - HALF + r + d];
        d -= outer;
        if (d <= curve) return [side * (turn - r + r * Math.cos(d / r)), mid + HALF - r + r * Math.sin(d / r)];
        return [side * (turn - r - d + curve), mid + HALF];
    };
    return { product, side, mid, turn, radius: r, straight, curve, outer, length, at };
}
export const lanes = PRODUCTS.map(p => lane(p));
// Tuck the far corner plan in beside the feed riser so its paper edge
// is still visible in the closer opening view.
export function surveyLayout(id: Product) {
    const { side, mid } = lanes[id];
    return id === 5 ? { u: 226, v: mid + 31, width: 282, angle: .065 } :
        { u: side * 289, v: mid - 4, width: 320, angle: side * -.055 };
}
export function surveySpot(id: Product): Point {
    const { side, mid } = lanes[id];
    return id === 5 ? [330, mid + 132] : [side * 382, mid + 104];
}

export function stations(factory: Factory) {
    const result: Station[] = [
        { u: 0, v: FEED_Y, size: 158, lift: 51, product: 0, device: 'feed' },
        { u: 0, v: PACK_Y, size: 168, lift: 54, product: 0, device: 'pack' },
    ];
    for (const { product, side, mid } of lanes) {
        const open = factory.state.products[product].open;
        result.push({ u: side * MAKE, v: mid - HALF, size: 146, lift: 44, product,
            device: open ? 'machine' : 'repair' });
        if (open) result.push({ u: side * MERGE, v: mid + HALF, size: 119, lift: 32, product, device: 'merger' });
    }
    return result.sort((a, b) => projected(a.u, a.v)[1] - projected(b.u, b.v)[1]);
}

export function cargo(factory: Factory, feedback: PackingFeedback) {
    const result: Cargo[] = [];
    const push = (product: Product, pos: Point, item?: Piece, rawIndex = -1) => {
        const [x, y] = projected(...pos);
        result.push({ product, x, y: y - 4, level: item?.rank ?? 1, size: item ? 48 : 40,
            lit: item ? feedback.tracks(item) : feedback.tracksRaw(product, rawIndex) });
    };
    for (const { product, at, length } of lanes) {
        const w = factory.state.products[product];
        const end = length - MERGE - 69;
        w.raw.forEach((d, i) => push(product, at(end - (end - 54) * d / RAW_SLOTS), undefined, i));
        for (const item of w.output)
            push(product, at(length - 39 - (MERGE - 93) * item.left / OUTPUT_SLOTS), item);
        if (w.merging?.left === 0) push(product, at(length - MERGE + 53), w.merging);
    }
    factory.state.spine.forEach((belt, i) => {
        const speed = (i ? ROW - 43 : 86) / SPINE_SLOTS[i];
        for (const job of belt)
            push(job.product, [0, rowY(i) + HALF + (SPINE_SLOTS[i] - job.left) * speed], job);
    });
    return result;
}

export class FactoryCamera {
    x = 0;
    y = -15;
    zoom = 1;
    private readonly base = .545;
    private get scale() { return this.zoom * this.base; }
    private manual = false;
    private stage = 0;

    // A repair never moves the room under a finger. Frame the extra row on
    // the next visit, unless the player has chosen a particular view.
    enter(count: number) {
        const stage = Math.ceil(count / 2);
        if (!this.manual && this.stage !== stage) this.reset(count);
    }

    reset(count = 6, manual = false) {
        this.manual = manual;
        this.stage = Math.ceil(count / 2);
        this.zoom = this.stage === 1 ? 1.25 : this.stage === 2 ? 1.14 : 1;
        this.x = this.stage === 1 ? -66 : this.stage === 2 ? -49 : 0;
        this.y = this.stage === 1 ? 52 : this.stage === 2 ? 17 : -15;
    }

    view(bottom: number): View {
        const top = 175;
        return { scale: this.scale, dx: 375 - this.x * this.scale,
            dy: (top + bottom) / 2 - this.y * this.scale, top, bottom };
    }

    private constrain(bottom: number) {
        // Keep a small draggable margin at fit, and show at most one strip
        // of the courtyard past the outermost equipment when zoomed in.
        const maxX = Math.max(155, 732 - 375 / this.scale);
        const maxY = Math.max(146, 974 - (bottom - 175) / (2 * this.scale));
        this.x = limit(this.x, -maxX, maxX);
        this.y = limit(this.y, -maxY, maxY);
    }

    pan(dx: number, dy: number, bottom: number) {
        this.manual = true;
        this.x -= dx / this.scale;
        this.y -= dy / this.scale;
        this.constrain(bottom);
    }

    zoomAt(bottom: number, factor: number, from: Point, to = from) {
        if (!Number.isFinite(factor) || factor <= 0) return;
        const view = this.view(bottom);
        const x = (from[0] - view.dx) / view.scale, y = (from[1] - view.dy) / view.scale;
        this.zoom = limit(this.zoom * factor, .92, 3.45);
        const now = screen(this.view(bottom), x, y);
        this.pan(to[0] - now[0], to[1] - now[1], bottom);
    }

    focus(station: Station, bottom: number) {
        const [x, y] = projected(station.u, station.v);
        const shared = station.device === 'pack' || station.device === 'feed';
        this.zoom = limit(this.zoom, 1.72, 2);
        this.x = shared ? x * .6 : x * .82;
        // Leave space for the action card on the side away from the flow.
        const offset = station.device === 'pack' ? -66 : station.device === 'feed' ? 115 :
            station.device === 'merger' ? 58 : -78;
        this.y = y - station.lift + offset;
        this.constrain(bottom);
    }
}
