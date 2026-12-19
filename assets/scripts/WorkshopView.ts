import type { Drawing } from './Decor';
import { FEED_Y, HALF, installationAge, lanes, MERGE, PACK_Y, projected, same, screen } from './FactoryMap';
import type { Point, Scenery, Station } from './FactoryMap';
import { goodsArt, productInk, stationIndex } from './Paint';

// The floor extends behind the floating status bar above the camera's focal area.
const floorTop = 94;

function disc(p: Drawing, x: number, y: number, r: number, fill: string) {
    p.box(x - r, y - r, 2 * r, 2 * r, r, fill);
}

// Centre of the glass and radius within each trimmed illustration.
const chambers = [
    [108, .503, .601, .186], [119, .512, .623, .169], [124, .500, .600, .166],
    [120, .503, .606, .171], [121, .511, .636, .171], [148, .502, .578, .144],
    [139, .500, .618, .144],
];

function chamber(p: Drawing, id: number, rank: number, batch: number, phase: number,
    x: number, y: number, w: number) {
    const key = 'rank' + (rank - 1);
    const [, , a, b] = p.entry(key).rect;
    const [, cx, cy, radius] = chambers[rank - 1], h = w * b / a;
    p.image(key, x, y, w, h);
    const u = x + (cx - .5) * w, v = y + (cy - .5) * h, r = w * radius;
    disc(p, u, v, r, productInk[id]);
    const pulse = Math.sin(phase * Math.PI);
    goodsArt(p, id, batch, u, v + r * (.08 - pulse * .1), r * (1.82 + pulse * .18));
    p.image('steam', u, v - r * .56, r * 1.85, r * .88, .46);
    disc(p, u - r * .41, v - r * .5, r * .16, '#fffef5d4');
    disc(p, u + r * .51, v + r * .31, r * .1, '#fff4de9e');
}

export function previewChamber(p: Drawing, id: number, rank: number, x: number, y: number, size: number) {
    chamber(p, id, rank, rank, 0, x, y, size);
}

function floor(p: Drawing, scene: Scenery) {
    const {view, factory, next, changed, time} = scene, z = view.scale;
    function layer(key: string, mid = 0, target = p) {
        const [cx, cy, w, h] = p.entry(key).world!;
        const [ox, oy] = projected(0, mid), [x, y] = screen(view, cx + ox, cy + oy);
        if (x + w*z/2 < 0 || x - w*z/2 > 750 || y + h*z/2 < floorTop || y - h*z/2 > view.bottom) return;
        target.image(key, x, y, w*z, h*z);
    }
    layer('north');
    layer('south');
    for (const {product: id, mid, at, length} of lanes) {
        const side = id % 2;
        if (!factory.state.products[id].open) {
            if (id === next) layer('route' + side, mid);
            else if (id >= 2) layer('plan' + id, mid);
            continue;
        }
        const age = changed?.upgrade === 'repair' && changed.product === id ? time - changed.start : Infinity;
        if (age >= .78) {
            layer('belt' + side, mid);
            continue;
        }
        layer('route' + side, mid);
        const end = length * (1 - (1 - age / .78) ** 2);
        if (end < .1) continue;
        const points: Point[] = [];
        for (let d = 0; d < end; d += 12) points.push(screen(view, ...projected(...at(d))));
        const [x, y] = screen(view, ...projected(...at(end)));
        points.push([x, y]);
        p.reveal(points, 86*z, inside => layer('belt' + side, mid, inside));
        p.image('glow', x, y, 123*z, 123*z);
        p.art('icons', 10, x, y, 59*z);
    }
    layer('spine');
    for (const {product: id, mid} of lanes) {
        if (factory.state.products[id].open) layer('base' + id % 2, mid);
        else if (id === next) layer('pad' + id % 2, mid);
    }
}

const reflections = [
    projected(-68, 1167), projected(155, 1054), projected(563, 772),
    projected(218, 1001), projected(-445, -593), projected(513, 542),
];
function lights(p: Drawing, scene: Scenery) {
    const {view, time, factory} = scene, z = view.scale;
    reflections.forEach((pt, i) => {
        const t = (time * .39 + i * .39) % 1;
        if (t > .24) return;
        const r = 13 * z * Math.sin(t * Math.PI / .24);
        const [x, y] = screen(view, ...pt);
        p.image('glow', x, y, r * 3, r * 3);
        p.box(x - r, y - r * .16, r*2, r * .32, r * .16, '#ffffd6f4');
        p.box(x - r * .16, y - r, r * .32, 2*r, r * .16, '#ffffe2ed');
    });
    const job = factory.state.feeding;
    if (!job) return;
    const {mid, side} = lanes[job.product], height = mid - HALF - FEED_Y;
    const distance = (height + 110) * (1 - job.left / job.duration);
    for (let i = 3; i >= 0; --i) {
        const d = distance - i * 10;
        if (d < 0) continue;
        const [x, y] = screen(view, ...projected(side * (44 + Math.max(0, d - height)), FEED_Y + Math.min(d, height)));
        if (!i) p.image('glow', x, y - 4*z, 48*z, 48*z);
        if(!i){
            p.art('harvest',72,x-9*z,y-5*z,32*z);
            p.art('harvest',73+job.product,x+10*z,y-5*z,32*z);
        }else disc(p, x, y - 4*z, (7-i)*z, ['#fffde4', '#fff398cf', '#ffec718f', '#ffec7140'][i]);
    }
}

function sparks(p: Drawing, x: number, y: number, size: number, age: number) {
    for (let i = 0; i < 21; ++i) {
        const t = (age - i % 4 * .05) / 1.15;
        if (t <= 0 || t >= 1) continue;
        const u = x + Math.sin(i * 27) * size * .97 * t;
        const v = y + size * (-.5 - (1.5 + i%3 * .32) * t + 2.38*t*t);
        if (i%3 === 1) p.art('icons', 10, u, v, size*.23, size*.23, 1 - t*t);
        else disc(p, u, v, size*.042*(1 - t*t), ['#ff7c44','#fff965','#9bf3c5','#fffefe'][i%4]);
    }
}

function machine(p: Drawing, scene: Scenery, station: Station, x: number, y: number) {
    const {device, product: id, size: n} = station;
    const {time, changed, factory} = scene, z = scene.view.scale;
    const {feeding, packing, feed, pack, products} = factory.state;
    const w = products[id], merge = device === 'merger', repair = device === 'repair';
    const task = device === 'feed' ? feeding : device === 'pack' ? packing : merge ? w.merging : w.cooking;
    const active = task && task.left > 0;
    const phase = active ? 1 - task.left / task.duration : 0;
    const elapsed = installationAge(scene, station), installing = Number.isFinite(elapsed);
    if (elapsed < 0) return;
    const age = changed && same(changed, station) ? time - changed.start : elapsed;
    const boost = age < 1.35 && !installing && changed?.upgrade !== 'rank';
    p.image('contact', x + 6*z, y + 4*z, n*1.32*z, n*.5*z);
    if (same(scene.target, station) || age < 1.15 || (repair && scene.repairable)) {
        const r = (n*.59 + 3.6 * Math.sin(time*5))*z;
        p.image('glow', x, y, 2.8*r, 1.6*r);
        for (const [i, color] of ['#713f20', '#fff47d', '#fbef62'].entries()) {
            const edge = (8 - i*4)*z;
            p.box(x-r-edge, y-r*.38-edge, (r+edge)*2, (r*.38+edge)*2, r, color);
        }
    }
    const t = Math.min(1, elapsed / .48) - 1;
    const scale = z * Math.max(.01, 1 + t*t*(3*t + 2));
    const bottom = y - (!installing && age < .5 ? 17 * Math.sin(age*Math.PI*2)*z : 0);
    if (merge) {
        const width = chambers[w.rank-1][0]*scale;
        const [, , a, b] = p.entry('rank' + (w.rank-1)).rect;
        // The machine may have been upgraded while the previous batch was in flight.
        chamber(p, id, w.rank, w.merging?.rank ?? w.rank, phase, x, bottom + 11*scale - width*b/a/2, width);
    } else if (repair) {
        const width = n * 1.04 * scale;
        p.image('fixture1', x, bottom - width/2 + 34*scale, width, width);
        p.art('icons', scene.repairable ? 1 : 8, x, y-54*z, 56*z);
    } else {
        const flip = device === 'machine' && (((id === 0 || id === 4) && station.u < 0) ||
            ((id === 1 || id === 2) && station.u > 0));
        const index = stationIndex(device === 'feed' || device === 'pack' ? device : id);
        const width = n*1.12*scale;
        if(device==='feed')p.art('harvest',79,x,bottom-width/2+34*scale,width,width);
        else p.art('machines', index, x, bottom-width/2+34*scale, width, width, 1, flip);
        if(device==='machine')p.art('harvest',73+id,x+38*scale,bottom-43*scale,48*scale);
        if (boost || active && device === 'machine') for (let i = 0; i < 3; i++) {
            const a = (time * (boost ? 2.99 : 1.15) + i/3 + id*.14) % 1, r = (12+32*a)*z;
            const dx = (id%2 ? 36 : -36) + Math.sin(5*a+id)*11;
            p.image('steam', x+dx*z, y-(107+59*a)*z, r, r, .85*Math.sin(a*Math.PI)*(1-a));
        }
        const info = device === 'machine' ? factory.info(id) : undefined;
        const waiting = info?.phase === '等待供料' || info?.phase === '供料中';
        const color = info?.phase.startsWith('缺') ? '#ef6148' : waiting ? '#ffd23e' : active ? '#95f4a4' : '#dbc094';
        const bar = y + (info ? 1 : 5)*z;
        p.box(x-40*z, bar-z, 80*z, 13*z, 6*z, '#d8994e');
        p.box(x-38*z, bar+z, 76*z, 9*z, 4*z, '#48251c');
        if (active) p.box(x-36*z, bar+3*z, Math.max(3, phase*72)*z, 5*z, 2*z, color);
        disc(p, x-50*z, bar+5*z, 10*z, '#693213');
        disc(p, x-50*z, bar+5*z, 8*z, color);
        disc(p, x-52*z, bar+2*z, 3*z, '#fffbe0');
        if (info?.full) {
            p.image('fixture0', x+51*z, y-5*z, 67*z, 67*z);
            goodsArt(p, id, info.rank, x+51*z, y-21*z, 39*z);
        }
        if (boost || (device === 'feed' ? feed : device === 'pack' ? pack : w.speed) > 0) {
            const spin = phase * Math.PI * 2 + (boost ? age*15 : 0);
            p.image('rank7', x-n*.38*z, y-27*z, 40*z, 40*z, 1, spin);
        }
        if (device === 'pack' && packing) {
            disc(p, x+45*z, bar+5*z, 10*z, '#fff3b7');
            disc(p, x+45*z, bar+5*z, 8*z, productInk[packing.product]);
        }
    }
    if (age < 1.3) sparks(p, x, y, n*z, age);
}

export function drawWorkshop(p: Drawing, scene: Scenery) {
    const {view, time, next} = scene, z = view.scale;
    floor(p, scene);
    lights(p, scene);
    const objects: { x: number; y: number; depth: number; draw: (x: number, y: number) => void }[] = [];
    function add(pt: Point, draw: (x: number, y: number) => void, lift = 0) {
        const [x, y] = screen(view, ...pt);
        if (x < -155*z || x > 750+155*z || y < floorTop-170*z || y > view.bottom+220*z) return;
        objects.push({ x, y, depth: pt[1] + lift, draw });
    }
    if (next !== undefined) {
        const {side, mid} = lanes[next];
        add(projected(side * MERGE, mid + HALF), (x, y) => {
            p.image('contact', x+5*z, y+z, 152*z, 36*z);
            p.image('barrier', x, y-35*z, 126*z, 95*z);
            disc(p, x, y-63*z, 39*z, '#8c5729');
            disc(p, x, y-63*z, 37*z, '#ffcd59');
            disc(p, x, y-63*z, 33*z, '#fff4d1');
            goodsArt(p, next, 1, x, y-64*z, 60*z);
        });
    }
    for (const s of scene.stations) {
        add(projected(s.u, s.v), (x, y) => {
            if (s.device !== 'repair' || s.product === next) return machine(p, scene, s, x, y);
            p.image('contact', x+3*z, y-z, 126*z, 38*z);
            p.image('fixture0', x, y-32*z, 116*z, 116*z, .91, 0, s.u < 0);
            goodsArt(p, s.product, 1, x, y-48*z, 77*z, .86);
            p.art('icons', 8, x, y-11*z, 38*z);
        }, 22);
    }
    for (const item of scene.cargo) {
        add([item.x, item.y], (x, y) => {
            const w = item.size*z;
            p.image('contact', x+z, y+2*z, w, w*.48);
            if (item.lit) disc(p, x, y-w*.22, w*.55, '#fff190');
            goodsArt(p, item.product, item.level, x, y-w*.3, w);
        });
    }
    add(projected(151, PACK_Y-30), (x, y) => {
        p.image('contact', x+4*z, y+2*z, 142*z, 42*z);
        p.image('fixture2', x-z, y+(-57 + Math.sin(time*3.7)*2)*z, 130*z, 130*z, 1, 0, true);
    });
    objects.sort((a, b) => a.depth - b.depth).forEach(o => o.draw(o.x, o.y));
}
