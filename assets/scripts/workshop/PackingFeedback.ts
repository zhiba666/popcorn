import type { Factory, PackedItem, Piece, Product } from './Factory';

type Delivery = { count: number; start: number; tracked: boolean };

export function packingState(factory: Factory) {
    const { waiting, current } = factory.sharedStatus('pack');
    const blocked = factory.state.products.filter(w => w.merging?.left === 0);
    return { blocked, jam: blocked.length > 0 || waiting >= 2, waiting, current };
}

// Tag only real, stationary pieces at the instant of the upgrade. The same
// objects travel from the chamber through the junctions and into the packer.
export class PackingFeedback {
    private pending = new Set<Piece>();
    private intake?: { factory: Factory; product: Product; start: number };
    private total = 0;
    private finish = Infinity;
    readonly deliveries: (Delivery | undefined)[] = [];

    begin(factory: Factory) {
        this.clear();
        this.pending = new Set(factory.queuedForPack());
        this.total = this.pending.size;
    }

    beginMerge(factory: Factory, product: Product) {
        const queued = factory.info(product).rawWaiting;
        if (queued < 2) return;
        this.clear();
        this.intake = { factory, product, start: factory.intakes[product] };
        this.total = queued;
    }

    clear() {
        this.pending.clear();
        this.intake = undefined;
        this.deliveries.length = 0;
        this.total = 0;
        this.finish = Infinity;
    }

    get progress() {
        if (this.total) return { done: this.total - this.remaining, total: this.total };
    }

    get rawProduct() { return this.intake?.product; }
    private get remaining() {
        if (!this.intake) return this.pending.size;
        const { factory, product, start } = this.intake;
        return Math.max(0, this.total - (factory.intakes[product] - start));
    }

    tracksRaw(product: Product, index: number) {
        return this.rawProduct === product && index < this.remaining;
    }

    tracks(item: Piece) { return this.pending.has(item); }

    advance(now: number, packed?: PackedItem[]) {
        if (!packed) {
            if (this.total || this.deliveries.length) this.clear();
            return;
        }
        for (const { job, added, secondsAgo } of packed) {
            const tracked = this.pending.delete(job);
            const start = now - secondsAgo;
            if (tracked && !this.pending.size) this.finish = start;
            if (added) this.deliveries[job.product] = { count: added, start, tracked };
        }
        this.deliveries.forEach((d, i) => {
            if (d && now - d.start >= 1.15) this.deliveries[i] = undefined;
        });
        if (this.intake && !this.remaining && this.finish === Infinity) this.finish = now;
        if (now - this.finish > 1.45) {
            this.total = 0;
            this.intake = undefined;
        }
    }
}
