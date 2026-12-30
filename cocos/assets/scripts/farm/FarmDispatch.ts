import { crewFoot, crewIdle } from './FarmCrew';
import type { Farm } from './Farm';
import { layout } from './FarmMap';
import { sign } from './FarmControls';
import { packet } from './FarmMachines';
import { shadow, spark, sprite, type Brush } from './FarmSprites';
import { truck, tripDuration, loadingArc, type Parcel } from './FarmTruck';
import { balanceText } from '../Paint';
import { cashIcon, meter } from '../Ui';

export const dockStack = { x: layout.dispatch.x - 203, y: layout.dispatch.y - 40 };

// A staffed counter below the dock, with a separate, walkable entrance.
function office(p: Brush, x: number, y: number, farm: Farm, hired: number) {
    const t = farm.visualClock, open = farm.fields[0].open;
    const waving = Math.hypot(farm.player.x - layout.office.x, farm.player.y - layout.office.y) < 158;
    const celebrating = hired >= 0 && hired < 1.28;
    // The hatch and the lip are cuts of the same painting. The clerk stays behind the counter.
    sprite(p, shadow, x, y + 63, 275, 54, .75);
    const unit = .92, counterY = y + 10, cut = 191;
    sprite(p, 'staffKiosk', x, counterY - (cut - 136) * unit, 280 * unit, 272 * unit);
    const bob = Math.sin(t * (open ? 2.8 : 1.8)), wave = Math.sin(t * 9.2);
    const pose = !open ? 0 : celebrating ? 5 : waving ? (wave < 0 ? 3 : 4) : t % 4.21 > 4.05 ? 2 : 1;
    const rise = celebrating ? Math.sin(Math.PI * hired / 1.28) : 0;
    const h = (open ? 59 : 48) + bob * 1.45 + rise * 7;
    // Both raised paws face the entrance on the right; keep the shoulders on the lip.
    sprite(p, 'clerk' + pose, x - 15 + (waving ? 5 : 0), counterY + 9 - h/2, h * .94, h, 1,
        waving && open && !celebrating ? wave * .06 : .025 * bob, pose === 4);
    const lip = 272 - cut;
    p.image('staffKiosk', x, counterY + lip*unit/2, 280*unit, lip*unit, 1, 0, false, undefined, [0,cut,280,lip]);
    if (rise > 0) for (const side of [-1, 1]) {
        const d = (19 + 5 * Math.sin(8 * hired + side)) * rise;
        sprite(p, spark, x + side * 40, y - 10 - 28 * hired, d, d, rise, hired * side);
    }
    sign(p, open ? 'signTeal' : 'signFaded', x + 4, y + 50, 184, 47);
    p.text('员工管理间', x + 4, y + 50, 25, '#fff7d8');
}

function stock(p: Brush, farm: Farm, ox: number, oy: number) {
    const x = layout.dispatch.x + ox, y = layout.dispatch.y + oy - 239;
    const n = farm.waiting;
    sign(p, 'signTeal', x, y, 244, 73);
    p.text('待发货 ' + balanceText(n, 104), x, y - 7, 27, '#fff9de', true, 'center', 192);
    meter(p, x - 90, y + 12, 180, farm.loadProgress, 10);

    if (!n) return;
    // Show the next product on top of a representative stack of up to three sacks.
    const sx = dockStack.x + ox, sy = dockStack.y + oy;
    const area = farm.loadingArea;
    sprite(p, shadow, sx, sy + 32, n === 1 ? 91 : 153, 36, .66);
    const others: number[] = [];
    for (let i = 0; i < farm.pending.length && others.length < 2; i++) {
        if (i !== area && farm.pending[i]) others.push(i);
    }
    if (n > 1) packet(p, others[0] ?? area, sx - 30, sy, 71);
    if (n > 2) packet(p, others[1] ?? (farm.pending[area] > 1 ? area : others[0]), sx + 30, sy, 71);
    packet(p, area, sx + (n === 2 ? 30 : 0), sy - (n > 2 ? 50 : 0), 76);
}

function loader(p: Brush, farm: Farm, x: number, y: number, progress: number, age: number) {
    const active = farm.waiting > 0;
    const pose = active ? progress < .15 ? 5 : progress < .34 ? 26 : progress < .71 ? 6 : progress < .87 ? 7 : 27
        : age < .14 ? 27 : age < .31 ? 7 : age < .64 ? 25 : crewIdle(farm.visualClock);
    const lift = active ? Math.sin(Math.PI * progress) * 4 : 0;
    sprite(p, shadow, x, y, 86, 21, .7);
    sprite(p, 'farmWorker' + pose, x, y - 96 * crewFoot - lift, 96, 96, 1, 0, true);
    if (active && progress >= .15) {
        const reach = Math.min(1, Math.max(0, (progress - .34) / .49));
        packet(p, farm.loadingArea, x - 13 - reach * 23, y - 21 - reach * 26 - lift, 38);
    }
}

// The state here is visual only. Actual stock, cash and factory supplies belong to Farm.
export class FarmDispatch {
    private readonly shipped: number[] = [];
    private paidAt = -Infinity;
    private staff = 0;
    private hiredAt = -Infinity;
    private liftingSince?: number;
    private cash = 0;
    private cargo: Parcel[] = [];
    private trip?: { at: number; cargo: Parcel[] };

    update(farm: Farm, dt: number) {
        const { visualClock: t, shipped } = farm;
        let total = Number(farm.loader);
        for (const field of farm.fields) total += field.workers.length;
        if (dt && total > this.staff) this.hiredAt = t;
        this.staff = total;
        // The top loading rate pays 40 sacks/s. Group them into visible
        // throws so the bear never cycles through five poses in 25 ms.
        if (farm.loader && farm.waiting) this.liftingSince ??= t - .42 * farm.loadProgress;
        else this.liftingSince = undefined;
        // The simulation can settle several units, even several crop types, in
        // one rendered frame. Include every paid unit, but show at most three.
        for (let i = 0; i < shipped.length; i++) {
            const n = shipped[i] - (this.shipped[i] ?? shipped[i]);
            this.shipped[i] = shipped[i];
            if (!dt || n <= 0) continue;
            if (t - this.paidAt > .4) this.cash = 0;
            this.paidAt = t;
            this.cash += n * farm.fields[i].line.unitPrice;
            for (let k = 0; k < Math.min(n, 3); k++) {
                // Never replace an airborne sack with a newer one when
                // a staffed dock loads more than three during a single arc.
                if (this.cargo.length === 3 && t - this.cargo[2].at < loadingArc) break;
                const slot = Math.min(2, this.cargo.length);
                this.cargo[slot] = { area: i, at: t, byHand: !farm.loader };
            }
        }
        if (this.trip && t - this.trip.at >= tripDuration) this.trip = undefined;
        // Keep the vehicle in place while the dock still has goods to load.
        if (!this.trip && !farm.waiting && farm.cargo?.target.kind !== 'dispatch' && this.cargo.length) {
            this.trip = { at: t, cargo: this.cargo };
            this.cargo = [];
        }
    }

    draw(p: Brush, ox: number, oy: number, farm: Farm, width: number, height: number, bleed: number) {
        const building=layout.officeBuilding, bx=building.x+ox, by=building.y+oy;
        if(bx>=-145&&bx<=width+145&&by>=-bleed-100&&by<=height+180)
            office(p,bx,by,farm,farm.visualClock - this.hiredAt);
        const x = layout.truck.x + ox, y = layout.truck.y + oy;
        if (y < -bleed - 530 || y > height + 240 || x < -265 || ox > width + 520) return;
        const age = farm.visualClock - this.paidAt;
        const phase = this.trip ? (farm.visualClock - this.trip.at) / tripDuration : 0;
        truck(p, x, y, this.trip?.cargo ?? this.cargo, phase, age, farm.visualClock);
        stock(p, farm, ox, oy);
        if (farm.loader) {
            const progress = (farm.visualClock - (this.liftingSince ?? farm.visualClock)) / .42 % 1;
            loader(p, farm, layout.dispatch.x + ox + 186, layout.dispatch.y + oy - 59, progress, age);
        }
        if (age < .78) {
            const cy = y - (farm.loader ? 140 : 187) - age * 68;
            const sum = '+' + balanceText(this.cash, 119);
            const w = Math.max(112, sum.length * 16 + 69);
            sign(p, 'signTeal', x, cy, w, 52);
            cashIcon(p, x - w / 2 + 32, cy, 34);
            p.text(sum, x + 17, cy, 26, '#fff4a0', true, 'center', w - 55);
            sprite(p, spark, x + w / 2, cy - 16, 32, 32, 1 - age / .78, age * 5);
        }
    }
}
