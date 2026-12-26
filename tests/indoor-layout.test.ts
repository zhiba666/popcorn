import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { machineRoute } from '../assets/scripts/BoardSupply';
import { Factory } from '../assets/scripts/workshop/Factory';
import { controlsAt, FactoryCamera, screen, stations } from '../assets/scripts/workshop/FactoryMap';
import { lineLayout, location, sides } from '../assets/scripts/workshop/WorkshopLayout';
import { workshopArt } from './cocosDrawing';

test('both series occupy permanent rectangular sites until the circular expansion', () => {
    for (let stage = 0; stage <= 3; stage++) {
        for (const series of [0, 1]) {
            const path = lineLayout(stage, series);
            equal(path.ports.filter(p => p > 0).length, sides[stage][series]);
            path.ports.forEach((distance, i) => {
                if (distance < 0) return;
                const id = 2 + 6 * series + i;
                const [x, y] = location(stage, id);
                const [u, v] = path.at(path.length - distance);
                ok(Math.hypot(x - u, y - v) < 300);
                if (stage < 3) {
                    deepStrictEqual(location(stage, id), location(2, id));
                    ok(Math.abs(u - x) < 1e-5);
                    equal(v, 518);
                } else ok(series ? x > 0 && u > 0 : x < 0 && u < 0);
            });
        }
        if (stage < 3) {
            for (const id of [0, 1, 14, 15, 18, 19]) deepStrictEqual(location(stage, id), location(2, id));
        }
    }
});

test('all stations and gear targets fit above the main game dock, even with a build banner', () => {
    const f = new Factory(), camera = new FactoryCamera();
    for (const [stage, count] of [3, 8, 12, 14].entries()) {
        f.expand(stage);
        for (const id of machineRoute.slice(0, count)) if (!f.state.open[id]) ok(f.build(id));
        for (const bottom of [1211, 1584, 1621]) {
            camera.enter();
            const view = camera.view(bottom, stage);
            const slots = stations(f);
            equal(slots.length, count + (stage ? 4 : 3));
            if (stage === 2) deepStrictEqual(stations(f, 7), slots);
            for (const station of slots) {
                const { x, y, gx, gy, cog } = controlsAt(view, station);
                ok(x > 0 && x < 750 && y > view.top && y < bottom - 134);
                if (station.id >= 18) continue;
                const radius = Math.max(46, cog + 8) / 2;
                ok(gx >= radius && gx <= 750 - radius && gy > view.top + radius && gy < bottom - 134 - radius);
            }
        }
    }
});

test('zoom anchors a gesture and order focus moves the camera to its machine', () => {
    const camera = new FactoryCamera();
    for (const bottom of [1211, 1621]) {
        const view = camera.view(bottom, 3);
        const point = screen(view, 0, 190);
        camera.zoomAt(bottom, 1.4, point);
        const [x, y] = screen(camera.view(bottom), 0, 190);
        ok(Math.hypot(x - point[0], y - point[1]) < .001);
        camera.focus(bottom, 3, 13);
        const [cx, cy] = screen(camera.view(bottom), ...location(3, 13));
        equal(cx, 375);
        ok(cy > 94 && cy < bottom - 134);
    }
});

test('workshop textures preserve the Creator atlas names and fit the Douyin image format', async () => {
    const pages = new Set(Object.values(workshopArt).map(entry => entry.page));
    equal(pages.size, 9);
    for (const page of pages) {
        const ext = page === 'horizon' || page === 'meadow' ? '.jpg' : '.png';
        const name = 'assets/workshop/' + page + ext;
        const meta = JSON.parse(readFileSync(name + '.meta', 'utf8'));
        ok(meta.files.includes(ext));
        const image = await sharp(name).metadata();
        ok(image.width <= 2048 && image.height <= 2048);
        const frames = Object.entries(workshopArt).filter(([, entry]) => entry.page === page);
        for (let i = 0; i < frames.length; i++) {
            const [key, entry] = frames[i];
            const [x, y, w, h] = entry.rect;
            ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= image.width && y + h <= image.height, key);
            for (let j = 0; j < i; j++) {
                const [other, neighbor] = frames[j];
                const [left, top, width, height] = neighbor.rect;
                ok(x + w + 4 <= left || left + width + 4 <= x || y + h + 4 <= top || top + height + 4 <= y,
                    `${key} and ${other} need a four-pixel gutter on ${page}`);
            }
        }
    }
});
