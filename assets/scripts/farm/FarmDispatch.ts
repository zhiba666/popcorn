import { layout } from './FarmMap';
import { parcel } from './FarmMachines';
import { shadow, sprite, type Brush } from './FarmSprites';
import { truck } from './FarmTruck';

// The trip starts at the press shelf. Longer routes take longer; each turn
// preserves speed and the last point is also the truck's loading position.
const routes = layout.fields.map(({ transfer }) => {
    let length = 0;
    const points = transfer.map(({ x, y }, j) => ({ x, y: j ? y : y + 54, at: 0 }));
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        length += Math.hypot(b.x - a.x, b.y - a.y);
        b.at = length;
    }
    return { points, length, duration: .44 + length / 2060 };
});

type Shipment = { area: number; at: number };

export function drawTransfers(p: Brush, ox: number, oy: number, t: number,
                              shipments: readonly Shipment[], overview: boolean) {
    for (const { area, at } of shipments) {
        const { points, length, duration } = routes[area];
        const u = (t - at) / duration;
        if (u < 0 || u >= 1) continue;
        const d = length * u;
        let j = 1;
        while (j < points.length - 1 && d > points[j].at) j++;
        const a = points[j - 1], b = points[j], mix = (d - a.at) / (b.at - a.at);
        const x = ox + a.x + (b.x - a.x) * mix, y = oy + a.y + (b.y - a.y) * mix;
        const hop = Math.sin(Math.PI * mix);
        if (overview) {
            sprite(p, 'carton', x, y - hop * 18, 80, 67);
        } else {
            sprite(p, shadow, x, y + 21, 65 - hop * 12, 18, .44 - hop * .18);
            parcel(p, area, x, y - hop * 24, 62 + u * 8);
        }
    }
}

// Cash is settled by the line. These are short-lived pictures of paid boxes,
// never a second stock of goods or a queue that can block other lines.
export class FarmDispatch {
    private trips: Shipment[] = [];
    private waiting: number[] = [];
    private load: number[] = [];
    private started = -Infinity;
    private duration = 1.9;

    send(area: number, clock: number) {
        this.trips.push({ area, at: clock });
    }

    update(clock: number) {
        for (let i = this.trips.length - 1; i >= 0; i--) {
            const { at, area } = this.trips[i];
            if (clock - at < routes[area].duration) continue;
            // Group overlapping deliveries into a single departure. At most
            // three representative cartons fit on the wooden bed.
            if (this.waiting.length < 3) this.waiting.push(area);
            this.trips.splice(i, 1);
        }
        if (this.waiting.length && clock >= this.started + this.duration) {
            this.started = clock;
            this.duration = this.waiting.length > 1 ? 1.52 : 1.9;
            this.load = this.waiting;
            this.waiting = [];
        }
    }

    draw(p: Brush, ox: number, oy: number, clock: number, overview: boolean,
         width: number, height: number, bleed: number) {
        drawTransfers(p, ox, oy, clock, this.trips, overview);
        const x = layout.dispatch.x + ox, y = layout.dispatch.y + oy;
        if (y < -bleed - 170 || y > height + 240 || x < -185 || ox > width + 500) return;
        const phase = Math.min(1, (clock - this.started) / this.duration);
        truck(p, x, y, this.load[0] ?? 0, phase, overview, this.load.slice(1));
    }
}
