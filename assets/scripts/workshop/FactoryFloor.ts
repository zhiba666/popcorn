import { same, screen, workshopLayout } from './FactoryMap';
import { PACK, project } from './WorkshopLayout';
import type { Point, Scenery } from './FactoryMap';
import { goodsArt, productInk, productTint, stationArt } from '../Paint';
import type { Paint } from '../Paint';

// Plain painter for hosts that don't install the Cocos texture atlas.
export function basicFloor(p: Paint, scene: Scenery) {
    const { factory, stations, cargo, view, target, time } = scene;
    const z = view.scale, pos = (u: number, v: number) => screen(view, ...project(u, v));
    const room = workshopLayout(factory);
    const belt = (points: Point[]) => {
        p.path?.(points, '#6b4629', 57 * z);
        p.path?.(points, '#ffc963', 50 * z);
        p.path?.(points, '#565354', 39 * z);
    };
    p.box(0, 94, 750, view.bottom - 94, 0, '#97c8a2');
    for (const line of room.lines) {
        if ('path' in line) belt(line.path.points.map(pt => pos(line.s * pt.x, line.y + pt.y)));
    }
    belt([pos(0, room.top), pos(0, PACK), pos(room.warehouse, PACK)]);
    const depth: { y: number; draw: () => void }[] = [];
    for (const job of cargo) {
        const [x, y] = screen(view, job.x, job.y), size = job.size * z;
        depth.push({ y, draw: () => {
            p.box(x - size / 2, y - .39 * size, size, .63 * size, size / 3, job.lit ? '#fff388' : '#21170e66');
            goodsArt(p, job.product, job.level, x, y - size * .28, size);
        } });
    }
    for (const st of stations) {
        const { product, device } = st;
        const [x, foot] = pos(st.u, st.v), size = st.size * z;
        const y = foot - st.lift * z;
        depth.push({ y: foot + 21 * z, draw: () => {
            const box = (dx: number, dy: number, w: number, h: number, r: number, color: string) =>
                p.box(x + dx * size, y + dy * size, w * size, h * size, r * size, color);
            if (same(target, st)) box(-.55, -.51, 1.1, 1.06, .39, '#ffdf65');
            box(-.48, .16, .96, .29, .12, '#734019');
            box(-.46, .1, .92, .28, .12, '#ffbc46');
            if (device === 'merger') {
                box(-.4, -.45, .8, .83, .12, productInk[product]);
                box(-.34, -.41, .68, .22, .1, productTint[product]);
                box(-.45, -.2, .9, .47, .12, '#ffca66');
                box(-.39, -.15, .78, .37, .09, '#5d371e');
                for (const q of [-.11, .04]) box(-.25, q, .11, .11, .06, '#ffcf71');
                box(.06, -.07, .21, .21, .12, '#ffdb5c');
            } else if (device === 'store') {
                p.art('icons', 15, x, y, size);
            } else {
                const active = device === 'feed' ? factory.state.feeding : device === 'pack' ?
                    factory.state.packing : factory.state.products[product].cooking;
                stationArt(p, device === 'feed' || device === 'pack' ? device : product,
                    x, y + (active ? Math.sin(time * 14) * 2 : 0), size, device === 'repair' ? .45 : 1);
                if (device === 'repair') p.art('icons', same(target, st) ? 1 : 8, x, y, size * .56);
            }
        } });
    }
    depth.sort((a, b) => a.y - b.y).forEach(part => part.draw());
}
