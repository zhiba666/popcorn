import type { Farm } from './Farm';
import { layout } from './FarmMap';
import { sign } from './FarmControls';
import { packet } from './FarmMachines';
import { shadow, spark, sprite, type Brush } from './FarmSprites';
import { truck, tripDuration } from './FarmTruck';
import { balanceText } from '../Paint';
import { cashIcon } from '../Ui';

export const dockStack = { x: layout.dispatch.x - 203, y: layout.dispatch.y - 40 };

// A staffed counter below the dock, with a separate, walkable entrance.
function office(p:Brush,x:number,y:number,open:boolean) {
    sprite(p,shadow,x,y+62,257,58,.72);
    p.box(x-99,y-54,198,124,13,'#683819');
    p.box(x-93,y-48,186,109,10,'#c87937');
    p.box(x-79,y-39,158,82,8,'#58301e');
    p.box(x-72,y-32,144,73,7,'#27535a');
    for(const side of [-1,1]){
        p.box(x+side*88-5,y-36,10,93,4,'#ffcc77');
        p.box(x+side*50-15,y-23,30,52,4,'#528987');
        p.box(x+side*50-11,y-19,21,16,3,'#87cbc6');
    }
    if(open)sprite(p,'farmWorker0',x,y+13,87);
    sign(p,'signTimber',x,y+49,206,43);
    p.box(x-108,y+27,216,10,5,'#f7be62');
    // Scalloped canopy with a raised ridge and a hanging wood plaque.
    p.box(x-112,y-86,224,59,12,'#60301d');
    for(let i=0;i<9;i++){
        const u=x-108+i*24;
        p.box(u,y-81,24,52,9,i%2?'#d5984e':'#1f6859');
        p.box(u,y-81,24,42,7,i%2?'#ffdf97':'#49b490');
    }
    sign(p,open?'signTeal':'signFaded',x,y-79,194,57);
    p.text('员工管理间',x,y-79,26,'#fff7d8');
    sprite(p,'rgBush',x-96,y+49,83,58);
    sprite(p,'rgFlowers',x-97,y+51,68,53);
}

function stock(p: Brush, farm: Farm, ox: number, oy: number) {
    const x = layout.dispatch.x + ox, y = layout.dispatch.y + oy - 239;
    const n = farm.waiting;
    sign(p, 'signTeal', x, y, 244, 73);
    p.text('待发货 ' + balanceText(n, 104), x, y - 7, 27, '#fff9de', true, 'center', 192);
    p.box(x - 91, y + 11, 182, 12, 6, '#112e26');
    const w = 180 * farm.loadProgress;
    if (w > 0) p.box(x - 90, y + 12, w, 10, Math.min(5, w / 2), '#83f5a4');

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

function loader(p: Brush, farm: Farm, x: number, y: number) {
    const active = farm.waiting > 0;
    const progress = farm.loadProgress;
    const pose = !active ? 0 : progress < .3 ? 5 : progress < .72 ? 6 : 7;
    const lift = active ? Math.sin(Math.PI * progress) * 4 : 0;
    sprite(p, shadow, x, y, 86, 21, .7);
    sprite(p, 'farmWorker' + pose, x, y - 46 - lift, 96, 96, 1, 0, true);
    if (active && progress >= .3) {
        const reach = Math.min(1, (progress - .3) / .42);
        packet(p, farm.loadingArea, x - 12 - reach * 24, y - 31 - reach * 15 - lift, 38);
    }
}

// The state here is visual only. Actual stock, cash and factory supplies belong to Farm.
export class FarmDispatch {
    private readonly shipped: number[] = [];
    private paidAt = -Infinity;
    private cash = 0;
    private cargo: number[] = [];
    private trip?: { at: number; cargo: number[] };

    update(farm: Farm, dt: number) {
        const { visualClock: t, shipped } = farm;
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
                this.cargo.push(i);
                if (this.cargo.length > 3) this.cargo.shift();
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
        if(bx>=-145&&bx<=width+145&&by>=-bleed-100&&by<=height+120)
            office(p,bx,by,farm.fields[0].open);
        const x = layout.truck.x + ox, y = layout.truck.y + oy;
        if (y < -bleed - 530 || y > height + 240 || x < -265 || ox > width + 520) return;
        const age = farm.visualClock - this.paidAt;
        const phase = this.trip ? (farm.visualClock - this.trip.at) / tripDuration : 0;
        truck(p, x, y, this.trip?.cargo ?? this.cargo, phase, age);
        stock(p, farm, ox, oy);
        if (farm.loader) loader(p, farm, layout.dispatch.x + ox + 186, layout.dispatch.y + oy - 59);
        if (age < .78) {
            const cy = y - 140 - age * 68;
            const sum = '+' + balanceText(this.cash, 119);
            const w = Math.max(112, sum.length * 16 + 69);
            sign(p, 'signTeal', x, cy, w, 52);
            cashIcon(p, x - w / 2 + 32, cy, 34);
            p.text(sum, x + 17, cy, 26, '#fff4a0', true, 'center', w - 55);
            sprite(p, spark, x + w / 2, cy - 16, 32, 32, 1 - age / .78, age * 5);
        }
    }
}
