import type { Factory, FactoryEvents, Parcel } from './Factory';
import type { Paint } from '../Paint';
import { storePlacement } from './FactoryMap';
import type { View } from './FactoryMap';

type Delivery = { id: number; amount: number; at: number; last: number; opening: number };
type Cart = { at:number; next?:number };
const rise = .12, fall = .2, doorDuration = .55, batchDuration = .85;
const tripDuration = 3.2;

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
    private departures = new Map<number, Cart>();

    clear() {
        this.deliveries.length = 0;
        this.releases = new WeakMap();
        this.seals.clear();
        this.departures.clear();
    }

    boost(factory: Factory, id: number, time: number) {
        return factory.boost(id, this.events(time));
    }

    released(item: Parcel, time: number, duration = .30) {
        return elapsed(this.releases.get(item), time, duration);
    }

    packed(id: number, time: number) {
        return elapsed(this.seals.get(id), time, .45);
    }

    // Cases sealed while a cart is away share its next trip. Sampling a
    // pose never consumes a delivery, even if the scene is drawn twice.
    private departure(id:number, time:number) {
        const cart=this.departures.get(id);
        if (cart?.next!==undefined && time>=cart.next) return cart.next;
        return cart?.at;
    }

    trip(id:number, time:number) {
        const age=elapsed(this.departure(id,time),time,tripDuration);
        if (age!==undefined) return age/tripDuration;
    }

    handoff(id:number, time:number) {
        const at=this.departure(id,time);
        if (at!==undefined) return elapsed(at+.08,time,.20);
    }

    waiting(id:number, time:number) {
        const next=this.departures.get(id)?.next;
        return next!==undefined && time<next+.08;
    }

    door(id: number, time: number) {
        const e = this.deliveries.find(d => d.id === id);
        let t = e ? doorPosition(e, time) : 0;
        if (id === 19) for (let packer = 14; packer <= 15; packer++) {
            const phase = this.trip(packer, time);
            if (phase !== undefined) t = Math.max(t, Math.min(1, (phase - .39) * 10, (.67 - phase) * 10));
        }
        return t * t * (3 - 2 * t);
    }

    events(time: number): FactoryEvents {
        return {
            release: item => this.releases.set(item, time),
            deposit: source => {
                // Let the current carton finish forming during a rush.
                if (source >= 14 && this.packed(source, time) === undefined) {
                    this.seals.set(source, time);
                    const at=this.departure(source,time);
                    if (at===undefined || time>=at+tripDuration)
                        this.departures.set(source,{at:time+.17});
                    else this.departures.set(source,{at,next:Math.max(at+tripDuration,time+.17)});
                }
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
