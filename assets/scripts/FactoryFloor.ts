import { FEED_Y, HALF, lanes, MAKE, PACK_Y, projected, same, screen, TURN } from './FactoryMap';
import type { Point, Scenery } from './FactoryMap';
import { goodsArt, productInk, productTint, stationArt } from './Paint';
import type { Paint } from './Paint';

// Creator's retained Graphics layer follows the very same map as the canvas
// renderer, including the depth order of items, device sockets and badges.
export function basicFloor(p: Paint, scene: Scenery) {
    const { factory, stations, cargo, view, target, time } = scene;
    const z = view.scale, pos = (u: number, v: number) => screen(view, ...projected(u, v));
    const path = (points: Point[], color: string, width = 0) => p.path?.(points, color, width * z);
    const belt = (points: Point[], active: boolean) => {
        if (!active) return path(points, '#d9b988', 38);
        path(points, '#6b4629', 57);
        path(points, '#ffc963', 50);
        path(points, '#565354', 39);
    };
    p.box(0, 94, 750, view.bottom - 94, 0, '#97c8a2');
    for (const [pad, color] of [[0, '#865230'], [7, '#ffd979'], [18, '#f6e3bf']] as const) {
        const x = TURN + 74 - pad, y = 598 - pad;
        path([pos(-x, -y), pos(x, -y), pos(x, y), pos(-x, y)], color);
    }
    for (let i = -8; i <= 8; ++i) {
        path([pos(i * 60, -574), pos(i * 60, 574)], '#dfc590', 2);
        path([pos(-503, i * 64), pos(503, i * 64)], '#dfc590', 2);
    }
    for (const side of [-1, 1]) for (const mid of [-195, 195])
        path([pos(side * 64, mid), pos(side * 505, mid)], '#fff4cc', 6);
    for (const { side, mid, product, at, length } of lanes) {
        const open = factory.state.products[product].open;
        const pipe = [pos(42 * side, FEED_Y), pos(42 * side, mid - HALF), pos(MAKE * side, mid - HALF)];
        path(pipe, '#b8773f', 18);
        path(pipe, '#ffdc74', 9);
        const points: Point[] = [];
        for (let i = 0; i < length; i += 10) points.push(pos(...at(i)));
        points.push(pos(...at(length)));
        belt(points, open);
    }
    belt([pos(0, FEED_Y), pos(0, PACK_Y)], true);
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
