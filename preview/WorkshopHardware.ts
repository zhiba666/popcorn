import { FEED_Y, HALF, lanes, MAKE, MERGE, PACK_Y, projected, ROW } from '../assets/scripts/FactoryMap';
import type { Point } from '../assets/scripts/FactoryMap';
import type { SourceArt } from './Art';
import type { Product } from '../assets/scripts/Factory';

type Fill = string | CanvasGradient;

export function brush(c: CanvasRenderingContext2D) {
    const grad = (x: number, y: number, X: number, Y: number, colors: string[]) => {
        const g = c.createLinearGradient(x, y, X, Y);
        colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s));
        return g;
    };
    function box(x: number, y: number, w: number, h: number, r: number, fill: Fill | null, edge?: Fill, lw = 2) {
        c.beginPath();
        c.roundRect(x, y, w, h, r);
        if (fill) { c.fillStyle = fill; c.fill(); }
        if (edge) { c.lineWidth = lw; c.strokeStyle = edge; c.stroke(); }
    }
    function path(points: Point[], color: Fill, width: number) {
        c.beginPath();
        points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
        c.strokeStyle = color;
        c.lineWidth = width;
        c.stroke();
    }
    function place(x: number, y: number, fn: () => void) {
        c.save();
        c.translate(x, y);
        fn();
        c.restore();
    }
    function floor(dy: number, fn: () => void) {
        place(0, dy, () => {
            const [xx, xy] = projected(1, 0), [yx, yy] = projected(0, 1);
            c.transform(xx, xy, yx, yy, 0, 0);
            fn();
        });
    }
    return { c, box, grad, path, place, floor };
}
export type Brush = ReturnType<typeof brush>;

const enum Part { Belt, Bend, Spine, Pipe, Tee, Valve, Red, Teal, Wood }
const quarter = Math.PI / 2;

// Each straight is cut between matching slats. Fix the spacing at the
// completed length so the laid section stays still throughout a repair.
function straight(p: Brush, art: SourceArt, length: number, width: number, spine = false) {
    const tile = art.hardware[spine ? Part.Spine : Part.Belt];
    const count = Math.max(1, Math.round(length / (width * 1.6))), step = length / count;
    for (let i = 0; i < count; ++i) {
        const x = i * step;
        p.c.drawImage(tile, x - .7, -width / 2, step + 1.4, width);
        if (spine ? i % 3 === 1 : i % 2 === 0)
            p.c.drawImage(art.ranks[8], x + step / 2 - 12, -9, 24, 18);
    }
}

export function loop(p: Brush, art: SourceArt, product: Product, active: boolean) {
    const { c, floor, path, place } = p;
    const { at, mid, side, turn, radius, straight: lead, curve, outer, length } = lanes[product];
    const width = 64, half = width / 2;
    const points: Point[] = [];
    for (let d = 0; d < length; d += 6) points.push(at(d));
    points.push(at(length));
    if (!active) {
        floor(0, () => {
            path(points, '#89431965', width);
            path(points, '#ffe8b5b8', width - 6);
            c.setLineDash([15, 18]);
            path(points, '#ad733d9e', 5);
        });
        return;
    }
    floor(7, () => path(points, '#54230f6b', width + 3));
    floor(-3, () => {
        c.translate(0, mid - HALF);
        c.scale(side, 1);
        function section(x: number, y: number, angle: number, len: number, bend = false) {
            place(x, y, () => {
                c.rotate(angle);
                if (bend) c.drawImage(art.hardware[Part.Bend], 0, -half, radius + half, radius + half);
                else straight(p, art, len, width);
            });
        }
        // Use the same tangents, radius and arc lengths as cargo and sparks.
        section(MAKE, 0, 0, lead);
        section(turn - radius, 0, 0, curve, true);
        section(turn, radius, quarter, outer);
        section(turn, HALF * 2 - radius, quarter, curve, true);
        section(turn - radius, HALF * 2, Math.PI, turn - radius);
    });
}

export function plumbing(p: Brush, art: SourceArt) {
    const { c, floor, path, place } = p;
    const parts = art.hardware;
    for (const side of [-1, 1]) {
        const u = 44 * side, len = ROW - HALF - FEED_Y;
        floor(5, () => path([[u, FEED_Y], [u, ROW - HALF]], '#62270c6b', 24));
        floor(-4, () => {
            c.scale(side, 1);
            place(44, FEED_Y, () => {
                c.rotate(quarter);
                const step = len / 8;
                for (let i = 0; i < 8; ++i) c.drawImage(parts[Part.Pipe], i * step - 3, -14, step + 6, 28);
            });
            for (const lane of lanes) {
                if (lane.side !== side) continue;
                const y = lane.mid - HALF;
                place(44, y, () => {
                    c.rotate(quarter);
                    c.drawImage(parts[Part.Tee], -33, -36, 66, 50);
                });
                c.drawImage(parts[Part.Valve], 47, y - 36, 54, 50);
            }
        });
    }
}

function base({ box, floor, c }: Brush, art: SourceArt, u: number, v: number, w: number, h: number, part: Part) {
    const x = u - w / 2, y = v - h / 2;
    floor(7, () => box(x - 1, y, w + 5, h + 3, 22, '#61301254'));
    floor(-3, () => c.drawImage(art.hardware[part], x, y, w, h));
}

export function spine(p: Brush, art: SourceArt) {
    const { c, path, floor } = p;
    floor(6, () => path([[0, FEED_Y], [0, PACK_Y]], '#361c1266', 74));
    floor(-3, () => {
        c.translate(0, FEED_Y);
        c.rotate(quarter);
        straight(p, art, PACK_Y - FEED_Y, 70, true);
    });
    for (const y of [FEED_Y, PACK_Y]) base(p, art, 0, y, 173, 120, Part.Teal);
}

export function sockets(p: Brush, art: SourceArt, product: Product, active: boolean) {
    const {side, mid} = lanes[product];
    base(p, art, side * MAKE, mid - HALF, 149, 94, active ? Part.Red : Part.Wood);
    base(p, art, side * MERGE, mid + HALF, 135, 82, active ? Part.Teal : Part.Wood);
}
