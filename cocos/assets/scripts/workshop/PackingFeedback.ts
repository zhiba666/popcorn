import type { Factory, FactoryEvents, Parcel } from './Factory';
import type { Paint } from '../Paint';
import { storePlacement } from './FactoryMap';
import type { View } from './FactoryMap';

type Delivery = { id: number; amount: number; at: number; last: number; opening: number };
const rise = .12, fall = .2, doorDuration = .55, batchDuration = .85;

function doorPosition(e: Delivery, time: number) {
    return Math.max(0, Math.min(1, (time - e.opening) / rise, (e.last + doorDuration - time) / fall));
}

function elapsed(at: number | undefined, time: number, duration: number) {
    if (at !== undefined && time >= at && time < at + duration) return time - at;
}

// The simulation may finish several jobs in one frame. Keep visual timestamps
// off the saved objects, with one counter per store and one seal per packer.
export class PackingFeedback {
    private deliveries: Delivery[] = [];
    private releases = new WeakMap<Parcel, number>();
    private seals = new Map<number, number>();

    clear() {
        this.deliveries.length = 0;
        this.releases = new WeakMap();
        this.seals.clear();
    }

    boost(factory: Factory, id: number, time: number) {
        return factory.boost(id, this.events(time));
    }

    released(item: Parcel, time: number) {
        return elapsed(this.releases.get(item), time, .30);
    }

    packed(id: number, time: number) {
        return elapsed(this.seals.get(id), time, .45);
    }

    door(id: number, time: number) {
        const e = this.deliveries.find(d => d.id === id);
        const t = e ? doorPosition(e, time) : 0;
        return t * t * (3 - 2 * t);
    }

    events(time: number): FactoryEvents {
        return {
            release: item => this.releases.set(item, time),
            deposit: source => {
                // Let the current carton finish forming during a rush.
                if (source >= 14 && this.packed(source, time) === undefined) this.seals.set(source, time);
                this.deposit(source < 2 ? 18 : 19, time);
            },
        };
    }

    private deposit(id: number, time: number) {
        const e = this.deliveries.find(d => d.id === id);
        if (!e) {
            this.deliveries.push({ id, amount: 1, at: time, last: time, opening: time });
            return;
        }
        // A second delivery during closing reverses the door at its current height.
        e.opening = time - rise * doorPosition(e, time);
        e.last = time;
        if (time >= e.at + batchDuration) {
            e.at = time;
            e.amount = 0;
        }
        ++e.amount;
    }

    draw(p: Pick<Paint, 'box' | 'text' | 'image'>, stage: number, v: View, time: number) {
        for (const e of this.deliveries) {
            if (time < e.at || time >= e.last + batchDuration) continue;
            const { x, cy: sill, signH, top } = storePlacement(v, stage, e.id);
            const age = time - e.at;
            const bounce = Math.sin(Math.PI * Math.min(1, age / .23));
            const r = 16 + 2 * bounce;
            // Move away from the sign, leaving the packer controls clear.
            const gap = 5 + 4 * bounce + 12 * Math.min(1, age / batchDuration);
            const cy = e.id === 19 ? sill + signH / 2 + gap + r : top - gap - r;
            if (x+38<=0 || x-38>=750 || cy+r<=v.top || cy-r>=v.bottom) continue;
            if (p.image) {
                p.image('jade', x, cy, 80, 2*r+5, 1, 0, false, [34,34,14]);
                if (bounce > 0) p.image('uiSpark', x+34, cy-11-bounce*9, 24, 24, bounce, age*3);
            } else p.box(x - 38, cy - r, 76, 2 * r, r, '#10634f');
            p.text('+' + e.amount, x, cy, Math.round(22 + 3 * bounce), '#fff7b6', true, 'center', 67);
        }
    }
}
