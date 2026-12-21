import type { Item } from '../Config';
import { dropLevel, PRODUCTS } from '../workshop/Factory';
import type { Factory, Product } from '../workshop/Factory';

type Drop = { product: Product; level: number };
// Only previously earned pieces from older saves can be waiting.
export type CollectionSave = { waiting?: Drop[]; seed: number };
const units = (level: number) => 2 ** (level - 1);
const finalUnits = units(7);
const dropProbability = 0.30;

export class Collections {
    readonly state: CollectionSave;

    constructor(saved?: CollectionSave) {
        this.state = { seed: saved === undefined ? Date.now() >>> 0 : saved.seed };
        if (saved?.waiting !== undefined) this.state.waiting = saved.waiting;
    }

    total(factory: Factory, board: (Item | null)[], product: Product) {
        if (factory.stars(product) === 3) return finalUnits;
        let n = 0;
        for (const c of board) if (c?.kind === 'souvenir' && c.product === product) n += units(c.level);
        for (const d of this.state.waiting ?? []) if (d.product === product) n += units(d.level);
        return n;
    }

    restore(factory: Factory, board: (Item | null)[]) {
        const { seed } = this.state;
        if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return false;
        if (factory.legacyDrops.length) {
            if (this.state.waiting !== undefined) return false;
            this.state.waiting = factory.legacyDrops.splice(0);
        }
        const { waiting = [] } = this.state;
        if (!Array.isArray(waiting) || waiting.length > finalUnits * PRODUCTS.length) return false;
        for (const d of waiting) {
            if (!d || !PRODUCTS.includes(d.product) || !Number.isInteger(d.level) || d.level < 1 ||
                d.level > dropLevel(factory.state.products[d.product].rank) || factory.stars(d.product) === 3) return false;
        }
        for (const p of PRODUCTS) {
            const stars = factory.stars(p);
            const seen = board.filter(c => c?.kind === 'souvenir' && c.product === p);
            if (stars === 3) {
                if (seen.length) return false;
                continue;
            }
            if (seen.some(c => c!.level > stars + 4) ||
                (stars > 0 && !seen.some(c => c!.level === stars + 4)) ||
                this.total(factory, board, p) > finalUnits) return false;
        }
        return true;
    }

    // A promotion can leave a lower tier unmatched. Complete it on a
    // successful drop, never by creating pieces during the upgrade itself.
    nextLevel(factory: Factory, board: (Item | null)[], p: Product) {
        const old = this.state.waiting?.find(d => d.product === p);
        if (old) return old.level;
        let level = dropLevel(factory.state.products[p].rank);
        if (!level || factory.stars(p) === 3) return 0;
        const remaining = finalUnits - this.total(factory, board, p);
        if (remaining <= 0) return 0;
        while (level > 1 && remaining % units(level)) level--;
        return level;
    }

    // Called only after a successful goods shot with a second free tile.
    roll(factory: Factory, board: (Item | null)[], p: Product) {
        const s = this.state;
        const old = s.waiting?.findIndex(d => d.product === p) ?? -1;
        if (old >= 0) return s.waiting!.splice(old, 1)[0].level;
        const level = this.nextLevel(factory, board, p);
        if (!level) return 0;
        s.seed = (Math.imul(1664525, s.seed) + 1013904223) >>> 0;
        return s.seed / 0x100000000 < dropProbability ? level : 0;
    }
}
