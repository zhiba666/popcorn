import { flap, forage, sparrow } from '../Sparrow';
import { distance, layout, type Spot } from './FarmMap';
import type { Brush } from './FarmSprites';

const crossing = .91;
const size = 48;

class GardenBird {
    private foraging = 0;
    private away = false;
    private elapsed = Infinity;
    private offset = 0;

    constructor(private readonly path: Spot, private readonly crown: Spot, private readonly delay: number) {}

    follow(player: Spot, dt: number) {
        const range = distance(player, this.path);
        if (!dt) {
            this.away = range < 181;
            this.elapsed = Infinity;
            this.foraging = this.delay;
            this.offset = 0;
            return;
        }
        this.elapsed += dt;
        if (this.elapsed < crossing) return;
        // Be slow to come back. Walking along the edge of the path must
        // never flip the flying bird at the midpoint of its arc.
        if (this.away ? range > 270 && this.elapsed > 2.4 : range < 181) {
            this.away = !this.away;
            this.elapsed = 0;
            if (this.away) this.offset = forage(this.foraging).dx;
        } else if (!this.away) this.foraging += dt;
    }

    draw(p: Brush, ox: number, oy: number, clock: number) {
        const { path, crown, away, elapsed } = this;
        const left = crown.x < path.x;
        if (elapsed >= crossing) {
            if (away) {
                const call = (clock + this.delay) % 3.5;
                sparrow(p, crown.x + ox, crown.y + oy, size, call < .28 ? 2 : 0, !left);
            } else {
                const { dx, lift, frame, flip } = forage(this.foraging);
                const x = path.x + ox + dx, y = path.y + oy;
                p.image('farm32', x, y, 47, 14, .66 - .014 * lift);
                sparrow(p, x, y - lift, size, frame, flip);
            }
            return;
        }

        const t = elapsed / crossing, u = away ? t : 1 - t;
        const arc = 4 * u * (1 - u);
        const x = ox + (path.x + this.offset) * (1 - u) + crown.x * u;
        const y = oy + path.y * (1 - u) + crown.y * u - 106 * arc;
        if (u < .44) p.image('farm32', x, oy + path.y - 22 * u, 46 - u * 36, 13, .66 * (1 - u / .44));
        const angle = (left ? 1 : -1) * (.24 - .35 * u);
        sparrow(p, x, y - 8 * arc, size, flap(elapsed), left === away, angle);
    }
}

export class FarmBirds {
    private readonly birds = [
        new GardenBird({ x: layout.fields[0].gate.x - 155, y: layout.fields[0].gate.y }, { x: 414, y: 246 }, 0),
        new GardenBird({ x: layout.fields[3].gate.x + 157, y: layout.fields[3].gate.y + 8 }, { x: layout.width - 105, y: 188 }, 1.33),
    ];

    follow(player: Spot, dt: number) {
        for (const bird of this.birds) bird.follow(player, dt);
    }

    draw(p: Brush, ox: number, oy: number, clock: number) {
        for (const bird of this.birds) bird.draw(p, ox, oy, clock);
    }
}
