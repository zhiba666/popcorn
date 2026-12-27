import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { machineRoute } from '../cocos/assets/scripts/BoardSupply';
import { Factory, maxSpeed } from '../cocos/assets/scripts/workshop/Factory';
import { FactoryCamera, screen, stations } from '../cocos/assets/scripts/workshop/FactoryMap';
import { machinePixels, machineRigs, mountPoint } from '../cocos/assets/scripts/workshop/MachineRig';
import { PackingFeedback } from '../cocos/assets/scripts/workshop/PackingFeedback';
import { benchTurn, housingFlip, machineModel } from '../cocos/assets/scripts/workshop/WorkshopLayout';
import { WorkshopMotion } from '../cocos/assets/scripts/workshop/WorkshopMotion';
import { bundleArt, recorder, workshopArt } from './cocosDrawing';

const models = Array.from({ length: 16 }, (_, id) => {
    const speeds = Array.from({ length: maxSpeed + 1 }, (_, speed) => machineModel(id, speed));
    return [...new Set(speeds)];
});

test('all 80 housings have ordered production lanes, outlets, contact points and valid drive radii', () => {
    const keys = models.flat();
    equal(machinePixels, 1254);
    equal(keys.length, 80);
    deepStrictEqual(Object.keys(machineRigs).sort(), keys.sort());
    for (const [id, tiers] of models.entries()) {
        const flavoured = id >= 2 && id < 14;
        equal(tiers.length, flavoured ? 6 : 2);
        for (const [tier, key] of tiers.entries()) {
            const { feet, lanes, out, drive, source } = machineRigs[key];
            const twin = flavoured ? tier >= 4 : id >= 14 && tier === 1;
            equal(lanes.length, key === 'machine3-6' ? 3 : twin ? 2 : 1, key);
            equal(source.length, lanes.length, key);
            // The deluxe bucket sealer has two filling heads and a shared exit.
            equal(out.length, key === 'bucketPackDeluxe' ? 1 : lanes.length, key);
            ok(feet.length >= 2 && drive.length <= 2, key);
            if (flavoured && tier === 1) ok(drive.length, key + ' flywheel');
            for (const points of [feet, lanes, source, out, drive]) {
                for (const [i, point] of points.entries()) {
                    equal(point.length, points === drive ? 3 : 2, key);
                    ok(point.every(n => Number.isInteger(n) && n >= 0 && n < machinePixels), key);
                    if (i) ok(point[0] > points[i - 1][0], key + ' left-to-right order');
                }
            }
            for (const [i, [, y]] of lanes.entries()) {
                ok(source[i][1] < y && y < (out[i] ?? out[0])[1], key + ' production path ' + i);
            }
            for (const [x, y, r] of drive)
                ok(r > 0 && r <= Math.min(x, y, machinePixels - x, machinePixels - y), key + ' drive at ' + [x, y]);
        }
    }
});

// Decode the published alpha plane once per texture, including frames from the expansion bundle.
async function alphaPage(path: string) {
    const { data, info } = await sharp(path).ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
    return (x: number, y: number) => data[y * info.width + x];
}

const pages = new Map<string, Awaited<ReturnType<typeof alphaPage>>>();
async function frame(key: string) {
    const entry = workshopArt[key];
    ok(entry, key);
    const dir = bundleArt.workshop[key] ? 'workshop' : 'workshop-extra';
    const path = `cocos/assets/${dir}/${entry.page}.png`;
    const pixel = pages.get(path) ?? await alphaPage(path);
    pages.set(path, pixel);
    const [left, top, width, height] = entry.rect;
    const at = (x: number, y: number) => x < 0 || x >= width || y < 0 || y >= height ? 0 : pixel(left + x, top + y);
    let alpha = 0;
    for (let y = 0; y < height; ++y) for (let x = 0; x < width; ++x) alpha += at(x, y);
    return { width, height, at, coverage: alpha / (255 * width * height) };
}

test('packed food and feet stay on their housings and upgrades retain the mounted silhouette area', async () => {
    for (const tiers of models) {
        let previous = 0;
        for (const key of tiers) {
            const { width, height, at, coverage } = await frame('works/' + key);
            equal(width, height, key);
            ok(coverage > .2 && coverage < .95, key);
            const { feet, lanes, out, size } = machineRigs[key];
            const px = (n: number) => Math.floor(n * width / machinePixels);
            for (const [x, y] of [...lanes, ...out])
                ok(at(px(x), px(y)) > 32, key + ' empty tray or outlet at ' + [x, y]);
            for (const [u, v] of feet) {
                const x = px(u), y = px(v);
                // A narrow transparent gap may separate a foot from the chute below it.
                const edge = [-1, 0, 1].some(dx => [1, 2, 3].some(dy => at(x + dx, y + dy) < 96));
                ok(at(x, y - 2) > 64 && edge, key + ' foot at ' + [u, v]);
            }
            const area = coverage * size * size;
            ok(area >= previous * .94, key + ' mounted area fell from ' + previous + ' to ' + area);
            previous = area;
        }
    }
});

test('four halls draw all 108 directional shadows and mirror the rig with the installed housing', async () => {
    const factory = new Factory(), camera = new FactoryCamera(), r = recorder();
    const motion = new WorkshopMotion(), packing = new PackingFeedback();
    const shadows = new Set<string>();
    const images = new Map<string, { x: number; y: number; w: number; h: number; flip: boolean }>();
    const record = r.stage.image.bind(r.stage);
    r.stage.image = (...args) => {
        record(...args);
        const [key, x, y, w, h, alpha = 1, , flip = false] = args;
        if (alpha > 0) images.set(key, { x, y, w, h, flip });
    };
    for (const [stage, count] of [3, 8, 12, 14].entries()) {
        factory.expand(stage);
        for (const id of machineRoute.slice(0, count)) if (!factory.state.open[id]) ok(factory.build(id));
        const view = camera.view(1211, stage), sites = stations(factory);
        for (let speed = 0; speed <= maxSpeed; ++speed) {
            for (const unit of factory.state.units) unit.speed = speed;
            r.clear();
            images.clear();
            r.p.workshop!({ factory, view, stations: sites, time: 0, motion, packing, beltTravel: [0, 0] });
            for (const { id, x, y } of sites) {
                if (id >= 16) continue;
                const key = machineModel(id, speed), turn = benchTurn(stage, id);
                const flip = housingFlip(id, turn);
                const facesRight = key.startsWith('press') || key.startsWith('bucketPack');
                equal(flip, facesRight !== (turn > 0), key + ' orientation in hall ' + stage);
                const body = images.get('works/' + key);
                ok(body, key);
                equal(body.flip, flip, key);
                const light = images.get('works/rim-' + key);
                equal(!!light, flip, key + ' alternate lighting');
                if (light) deepStrictEqual(light, { ...body, flip: false }, key + ' window side');
                const cast = (flip ? 'works/reverseCast-' : 'works/cast-') + key;
                ok(images.has(cast) && r.images.indexOf(cast) < r.images.indexOf('works/' + key), cast);
                if (!stage) ok(bundleArt.workshop[cast], cast);
                shadows.add(cast);
                const { feet, source, lanes, out, drive } = machineRigs[key];
                for (const [u, v] of [...feet, ...source, ...lanes, ...out, ...drive]) {
                    const [dx, dy] = mountPoint(key, turn, flip, [u, v]);
                    const [sx, sy] = screen(view, x + dx, y + dy);
                    const targetX = body.x + (flip ? -1 : 1) * body.w * (u / machinePixels - .5);
                    const targetY = body.y + body.h * (v / machinePixels - .5);
                    ok(Math.hypot(sx - targetX, sy - targetY) < .5, `hall ${stage} ${key} anchor ${u},${v}`);
                }
            }
        }
    }
    equal(shadows.size, 108);
    const packed = Object.keys(workshopArt).filter(k => /^works\/(reverseCast|cast)-(machine|press|popper|steamer|bucketPack|ricePack)/.test(k));
    deepStrictEqual([...shadows].sort(), packed.sort());
    for (const key of shadows) {
        const { coverage } = await frame(key);
        ok(coverage > .05 && coverage < .8, key + ' shadow silhouette');
    }
});

function installedMachines(stage: number) {
    const factory = new Factory(), r = recorder(), motion = new WorkshopMotion(), packing = new PackingFeedback();
    factory.expand(stage);
    for (const id of machineRoute.slice(0, [3, 8, 12, 14][stage])) ok(factory.build(id));
    const view = new FactoryCamera().view(1211, stage);
    const sites = stations(factory).filter(s => s.id < 16);
    // Draw one station at a time so a neighbouring machine cannot satisfy a sprite check.
    function draw(site: typeof sites[number], time = 0) {
        r.clear();
        r.p.workshop!({ factory, view, stations: [site], time, motion, packing, beltTravel: [0, 0] });
    }
    return { factory, r, motion, packing, view, sites, draw };
}

test('running machines animate the painted axles and each flavour lane while their feet stay bolted down', () => {
    const { factory, r, motion, view, sites, draw } = installedMachines(3);
    const tools = ['kernel', 'piston', 'butterPat', 'caramelDrop', 'jamDrop', 'knife', 'kernel', 'cocoaChip',
        'milkDrop', 'caramelDrop', 'jamDrop', 'hazelnut', 'roller', 'cocoaDrop', 'piston', 'jaw'];
    const sprites = (name: string) => r.sprites.filter(s => s.sprite === 'works/' + name);
    const [,,width,cell] = workshopArt['works/flywheel'].rect;
    const frames = width / cell;
    ok(frames >= 4 && frames % 2 === 0);
    const wheelsSeen: { frame: number; left: boolean }[] = [], record = r.stage.image.bind(r.stage);
    r.stage.image = (...args) => {
        if (args[0] === 'works/flywheel') {
            const [,,,,,,angle,left,cropStyle,crop] = args;
            equal(angle, 0);
            equal(cropStyle, undefined);
            ok(crop && crop[0] % cell === 0 && crop[1] === 0 && crop[2] === cell && crop[3] === cell);
            wheelsSeen.push({ frame: crop[0] / cell, left: !!left });
        }
        record(...args);
    };
    const seen = new Set<string>();
    for (const site of sites) {
        const { id, x, y } = site, turn = benchTurn(3, id), flip = housingFlip(id, turn);
        const unit = factory.state.units[id];
        for (let speed = 0; speed <= maxSpeed; speed += 2) {
            const key = machineModel(id, speed), rig = machineRigs[key];
            if (seen.has(key)) continue;
            seen.add(key);
            unit.speed = speed;
            unit.job = { id, rank: 1, progress: .5 };
            motion.turns[id] = .31;
            wheelsSeen.length = 0;
            draw(site);
            for (const [name, points] of [['footRing', rig.feet], ['flywheel', rig.drive]] as const) {
                const parts = sprites(name);
                equal(parts.length, points.length, key + ' ' + name);
                for (const [u, v] of points) {
                    const [dx, dy] = mountPoint(key, turn, flip, [u, v]);
                    const [sx, sy] = screen(view, x + dx, y + dy);
                    ok(parts.some(s => Math.hypot(s.x - sx, s.y - sy) < .01), key + ' ' + name + ' at ' + [u, v]);
                }
            }
            const heads = sprites(tools[id]);
            // A bucket packer fills at the first head and seals at the last. Rice packs have paired jaws.
            if (id === 0) ok(heads.length > 0, key);
            else if (id === 14) {
                ok(sprites('kernel').length > 0, key);
                equal(heads.length, 1, key);
            } else {
                equal(heads.length, rig.lanes.length * (id === 15 ? 2 : 1), key);
                if (id < 14) for (let i = 1; i < heads.length; ++i)
                    ok((heads[i].x - heads[i - 1].x) * (flip ? -1 : 1) > 0, key + ' lane order');
            }
            const feet = sprites('footRing');
            const wheels = sprites('flywheel'), before = wheelsSeen.splice(0);
            motion.turns[id] += .25;
            draw(site);
            deepStrictEqual(sprites('flywheel'), wheels, key + ' fixed axles');
            // The strip covers one tooth pitch. A quarter turn moves a
            // six-tooth wheel by one full pitch plus half of the next.
            for (const [i, wheel] of before.entries()) {
                equal(wheel.left, turn > 0, key + ' side plate');
                equal(wheelsSeen[i].frame, (wheel.frame + frames / 2) % frames, key + ' quarter turn');
            }
            unit.job = undefined;
            draw(site);
            deepStrictEqual(sprites('footRing'), feet, key);
            for (const name of ['flywheel', 'stud', ...tools]) equal(sprites(name).length, 0, key + ' idle ' + name);
        }
    }
    equal(seen.size, 80);
});

test('front outlets hand a single product over the housing and along the slide to the belt', async () => {
    const { beltPath, cargoHeight, feedRamp, flavour, riceCake, seriesOf } =
        await import('../cocos/assets/scripts/workshop/WorkshopLayout');
    const { goodsFrame } = await import('../cocos/assets/scripts/Paint');
    const counts = [new Set<number>(), new Set<number>()];
    for (const stage of [0, 1, 2, 3]) {
        const { factory, r, packing, view, sites, draw } = installedMachines(stage);
        for (const site of sites) {
            const { id, x, y } = site;
            if (id < 2 || id >= 14) continue;
            const side = seriesOf(id), slot = flavour(id), turn = benchTurn(stage, id);
            const food = side ? 'works/' + riceCake(slot, 1) : 'harvest' + goodsFrame(slot, 1);
            for (let speed = 0; speed <= maxSpeed; speed += 2) {
                const ramp = feedRamp(stage, id, speed);
                if (!ramp?.forward) continue;
                const key = machineModel(id, speed), unit = factory.state.units[id];
                const outlets = machineRigs[key].out.map(point => mountPoint(key, turn, housingFlip(id, turn), point));
                counts[side].add(outlets.length);
                const ox = x + outlets.reduce((sum, p) => sum + p[0], 0) / outlets.length;
                const oy = y + outlets.reduce((sum, p) => sum + p[1], 0) / outlets.length;
                const chute = ramp.receiver ? 'works/slide' : 'works/spur';
                function check(time: number, tx: number, ty: number) {
                    draw(site, time);
                    const goods = r.sprites.filter(s => s.sprite === food);
                    equal(goods.length, 1, key);
                    const [sx, sy] = screen(view, tx, ty);
                    ok(Math.hypot(goods[0].x - sx, goods[0].y - sy) < .01, key + ' handoff at ' + [tx, ty]);
                    const slide = r.images.indexOf(chute), body = r.images.indexOf('works/' + key);
                    ok(slide >= 0 && slide < body && body < r.images.indexOf(food), key + ' slide layering');
                }
                unit.speed = speed;
                unit.job = { id, rank: 1, progress: .8201 };
                check(0, ox, oy);
                unit.job.progress = .9999;
                check(0, ramp.sx, ramp.sy - cargoHeight);
                unit.job = undefined;
                const item = { id, rank: 1, distance: beltPath(stage, side).ports[slot] };
                factory.state.lanes[side].push(item);
                packing.events(0).release(item);
                check(0, ramp.sx, ramp.sy - cargoHeight);
                check(.102, (ramp.sx + ramp.bx) / 2, (ramp.sy + ramp.by) / 2 - cargoHeight - (ramp.receiver ? 0 : 9));
                check(.204, ramp.bx, ramp.by - cargoHeight);
                factory.state.lanes[side].pop();
            }
        }
    }
    // In the rotunda the transverse chute meets the front lip of the
    // three-lane nut cutter. All three lanes still produce just one parcel.
    deepStrictEqual([...counts[0]].sort(), [1, 2, 3]);
    deepStrictEqual([...counts[1]].sort(), [1, 2]);
});

test('rear feeds keep a single parcel behind the housing while waiting and after release', async () => {
    const { beltPath, feedRamp, flavour, riceCake, seriesOf } =
        await import('../cocos/assets/scripts/workshop/WorkshopLayout');
    const { goodsFrame } = await import('../cocos/assets/scripts/Paint');
    for (const stage of [1, 2, 3]) {
        const { factory, r, packing, sites, draw } = installedMachines(stage);
        for (const site of sites) {
            const { id } = site;
            if (id < 2 || id >= 14) continue;
            const unit = factory.state.units[id];
            const ramp = feedRamp(stage, id, unit.speed);
            if (!ramp || ramp.forward) continue;
            const side = seriesOf(id), slot = flavour(id);
            const food = side ? 'works/' + riceCake(slot, 1) : 'harvest' + goodsFrame(slot, 1);
            const housing = 'works/' + machineModel(id, unit.speed);
            const check = (t: number) => {
                draw(site, t);
                const items = r.sprites.filter(s => s.sprite === food);
                equal(items.length, 1, housing);
                ok(r.images.indexOf(food) < r.images.indexOf(housing), housing + ' rear feed');
                return items[0];
            };
            unit.job = { id, rank: 1, progress: .95 };
            check(0);
            unit.job.progress = 1;
            const held = check(0);
            unit.job = undefined;
            const item = { id, rank: 1, distance: beltPath(stage, side).ports[slot] };
            factory.state.lanes[side].push(item);
            packing.events(0).release(item);
            deepStrictEqual(check(0), held);
            check(.102);
            factory.state.lanes[side].pop();
        }
    }
});
