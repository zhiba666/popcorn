import type { Factory } from './Factory';
import { flavour } from './WorkshopLayout';

// Seconds per round trip, in flavour order. The outer aisles are longer.
const tripSeconds=[4.8,5.6,7.2,5.6,7.2,8.4];

export const clamp01 = (t:number) => Math.max(0,Math.min(1,t));
export function ease(t:number) {
    t=clamp01(t);
    return t*t*(3-2*t);
}

// Installation and tap effects are transient. A machine's model is fixed by
// its id, including for saves that still have a purchased motor level.
export class WorkshopMotion {
    private readonly arrivals:(number|undefined)[]=[];
    private readonly taps:(number|undefined)[]=[];
    readonly turns=Array<number>(16).fill(0);
    readonly supply:({id:number;phase:number}|undefined)[]=[];
    private readonly next=[0,0];
    lastTap=-1;

    clear() {
        this.arrivals.length=this.taps.length=0;
        this.lastTap=-1;
        this.turns.fill(0);
        this.supply.length=0;
        this.next.fill(0);
    }

    install(id:number,delay=0) { this.arrivals[id]=-delay; }
    tap(id:number) { this.lastTap=id; this.taps[id]=0; }
    impulse(id:number) { return 1-clamp01((this.taps[id] ?? .26)/.26); }

    advance(factory:Factory,dt:number,speed:number) {
        // Finish the return leg before choosing another active workstation.
        // A cart must never switch aisles when a different job starts.
        for (let s=0;s<2;s++) {
            const trip=this.supply[s];
            let seconds=dt*Math.min(2,speed);
            if (trip) {
                const duration=tripSeconds[flavour(trip.id)];
                const remaining=duration*(1-trip.phase/24);
                if (seconds<remaining) { trip.phase+=seconds*24/duration; continue; }
                seconds-=remaining;
            }
            this.supply[s]=undefined;
            for (let i=0;i<6;i++) {
                const slot=(this.next[s]+i)%6, id=2+6*s+slot;
                const job=factory.state.units[id].job;
                if (!job || job.progress>=1) continue;
                this.supply[s]={id,phase:seconds%tripSeconds[slot]*24/tripSeconds[slot]};
                this.next[s]=(slot+1)%6;
                break;
            }
        }
        for (let id=0;id<this.turns.length;id++) {
            const age=this.arrivals[id], tap=this.taps[id];
            if (age!==undefined) this.arrivals[id]=age+dt<.86 ? age+dt : undefined;
            if (tap!==undefined) this.taps[id]=tap+dt<.26 ? tap+dt : undefined;
            const job=factory.state.units[id].job;
            if (!job || job.progress>=1) continue;
            // 36 source frames at 24 fps. Cap only the presentation rate
            // during debug fast-forward, never the production clock.
            const spin=tap===undefined ? 0 : 1.45*Math.min(dt,.26-tap);
            this.turns[id]=(this.turns[id]+spin+dt*Math.min(2,speed)/1.5)%1;
        }
    }

    pose(id:number) {
        const age=this.arrivals[id];
        if (age===undefined) return;
        const t=clamp01(age/.30), since=age-.30;
        return {
            scale:.18+.82*ease(t*1.5),
            lift:55*(1-t*t)+7*Math.sin(Math.PI*clamp01(since/.15)),
            shine:Math.sin(Math.PI*clamp01((since+.06)/.39)),
        };
    }
}
