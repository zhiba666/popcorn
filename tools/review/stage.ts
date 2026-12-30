import { createCanvas, GlobalFonts, Path2D, StrokeCap, StrokeJoin, type Canvas } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { createFont } from 'fonteditor-core';
import { decorated, type Drawing } from '../../cocos/assets/scripts/Decor';
import { H, W } from '../../cocos/assets/scripts/Viewport';
import type { Point } from '../../cocos/assets/scripts/Paint';
import type { FarmScreen } from '../../cocos/assets/scripts/farm/FarmScreen';
import type { Farm, Spot } from '../../cocos/assets/scripts/farm/Farm';
import { mapBounds } from '../../cocos/assets/scripts/farm/FarmRenders';
import { tabTop } from '../../cocos/assets/scripts/ui/Navigation';
import type { Textures } from './textures';

const uiFont = readFileSync('cocos/assets/resources/PopcornUI.ttf');
if (!GlobalFonts.register(uiFont, 'PopcornUI')) throw Error('Cannot load PopcornUI.ttf');
const glyphs = createFont(uiFont, { type: 'ttf' }).get().cmap;

// Use an isolated review camera. Gameplay no longer supports manual farm zoom.
export function setFarmScale(screen: FarmScreen, scale: number, focus?: Spot) {
    if (!Number.isFinite(scale) || scale <= 0) throw Error('Invalid farm scale');
    Object.assign(screen.view, {
        framing({player}: Farm, height: number) {
            const { x, y } = focus ?? player;
            return { scale, ox: W / (2 * scale) - x, oy: height / (2 * scale) - y, height };
        },
    });
}

// The contact sheet can zoom out further than gameplay. Keep close-ups on the
// map and crop the full landscape between the HUD and joystick.
export function farmPhoto(screen: FarmScreen, stage: Drawing, canvas: Canvas, point: Spot, zoom: number | 'map') {
    const {left, top, width, height} = mapBounds;
    const scale = zoom === 'map' ? W / width : zoom;
    const rx = W / (2 * scale), ry = tabTop(0) / (2 * scale);
    const margin = 92;
    setFarmScale(screen, scale, {
        x: Math.max(left + rx, Math.min(point.x, left + width - rx)),
        y: zoom === 'map' ? top + ry - margin / scale : Math.max(top + ry, Math.min(point.y, top + height - ry)),
    });
    screen.render(stage, decorated(stage));
    if (zoom !== 'map') return canvas;
    const photo = createCanvas(W, Math.floor(height * scale));
    photo.getContext('2d').drawImage(canvas, 0, -margin);
    return photo;
}

function path(points: Point[]) {
    const p = new Path2D();
    points.forEach(([x,y],i) => i ? p.lineTo(x,y) : p.moveTo(x,y));
    return p;
}

// Cocos draws a single shared-vertex mesh. Canvas antialiases all nine
// draws separately, leaving light seams between tiles at fractional positions.
// Align just the internal joins to device pixels, preserving the outer edge.
function joins(length: number, border: number, scale: number, offset: number) {
    const snap = (x: number) => {
        if (!scale || x === 0 || x === length) return x;
        return Math.min(length, Math.max(0, (Math.round(offset + x * scale) - offset) / scale));
    };
    return [0, snap(border), snap(length - border), length];
}

export function createStage(canvas: Canvas, {frames, images, index, counts}: Textures,
                            seen = new Set<string>(), logs: unknown[] = []): Drawing {
    const c = canvas.getContext('2d');
    const saved = (draw: () => void) => {
        c.save();
        try { draw(); } finally { c.restore(); }
    };
    const stage: Drawing = {
        entry(id) { return index[id]; },
        image(id, x, y, w, h, alpha = 1, angle = 0, flip = false, slice, crop) {
            if (alpha <= 0 || w <= 0 || h <= 0) return;
            const frame = frames[id];
            if (!frame) throw Error('Unknown frame: ' + id);
            seen.add(id);
            if (/^works\/(press|machine)\d/.test(id))
                logs.push({id, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), flip});
            const {page, rect: [l, t, bw, bh]} = frame;
            const [dx, dy, sw, sh] = crop ?? [0, 0, bw, bh];
            if (!Number.isFinite(x + y + w + h + alpha + angle) ||
                !(dx >= 0 && dy >= 0 && sw > 0 && sh > 0 && dx + sw <= bw && dy + sh <= bh))
                throw Error('Invalid drawing of ' + id + ': ' + [x, y, w, h, alpha, angle, dx, dy, sw, sh]);
            ++counts.sprites;
            saved(() => {
                c.globalAlpha *= Math.min(1, alpha);
                c.translate(x, y);
                c.rotate(angle);
                if (flip) c.scale(-1, 1);
                c.translate(-w / 2, -h / 2);
                const image = images[page];
                if (!slice) return c.drawImage(image, l + dx, t + dy, sw, sh, 0, 0, w, h);
                const [a, b, size] = slice;
                const u = Math.min(w / 2, size), v = Math.min(h / 2, b * size / a);
                const xs = [0, a, sw - a, sw], ys = [0, b, sh - b, sh];
                const tr = c.getTransform();
                const tx = joins(w, u, tr.b ? 0 : tr.a, tr.e);
                const ty = joins(h, v, tr.c ? 0 : tr.d, tr.f);
                for (let j = 0; j < 3; ++j) for (let i = 0; i < 3; ++i) {
                    if (tx[i + 1] <= tx[i] || ty[j + 1] <= ty[j]) continue;
                    c.drawImage(image, l + dx + xs[i], t + dy + ys[j], xs[i+1]-xs[i], ys[j+1]-ys[j],
                        tx[i], ty[j], tx[i+1]-tx[i], ty[j+1]-ty[j]);
                }
            });
        },
        art(sheet, i, x, y, w, h = w, opacity, flip) {
            stage.image(sheet + '#' + i, x, y, w, h, opacity, 0, flip);
        },
        box(x, y, w, h, r, color) {
            if (w <= 0 || h <= 0) return;
            // A full-surface clear or modal tint is distinct from a drawn asset.
            const full = x === 0 && y <= 0 && w === W && h >= H && !r;
            const workshop = x === 0 && y === 94 && w === W && h > 1000 && !r;
            if (full && color === '#794326') ++counts.backgrounds;
            else if (full && color.startsWith('#281609') || workshop && color.startsWith('#261708')) ++counts.dimmers;
            else counts.boxes[color] = (counts.boxes[color] ?? 0) + 1;
            c.beginPath();
            c.roundRect(x, y, w, h, Math.min(r, w/2, h/2));
            c.fillStyle = color;
            c.fill();
        },
        text(s, x, y, size, color, _bold, align = 'center', maxWidth) {
            for (const ch of s) {
                if (!glyphs[ch.codePointAt(0)!]) throw Error('PopcornUI.ttf 缺字「' + ch + '」 ' + s);
            }
            ++counts.labels;
            c.font = size + 'px PopcornUI';
            if (maxWidth) {
                const width = c.measureText(s).width;
                if (width > maxWidth) {
                    size = Math.max(1, Math.floor(size * maxWidth / width));
                    c.font = size + 'px PopcornUI';
                }
            }
            c.textAlign = align;
            // Cocos 3.8 places the alphabetic baseline 0.37 em below the label's centre.
            c.textBaseline = 'alphabetic';
            c.fillStyle = color;
            c.fillText(s, x, y + size * .37);
        },
        path(points, color, width) {
            counts.paths[color] = (counts.paths[color] ?? 0) + 1;
            if (!width) { c.fillStyle = color; c.fill(path(points)); return; }
            c.lineCap = c.lineJoin = 'round';
            c.strokeStyle = color;
            c.lineWidth = width;
            c.stroke(path(points));
        },
        translated(dy, draw) { saved(() => { c.translate(0, dy); draw(); }); },
        faded(alpha, draw) { saved(() => { c.globalAlpha *= Math.max(0, Math.min(1, alpha)); draw(); }); },
        clip(x, y, w, h, draw) {
            ++counts.clips;
            saved(() => { c.beginPath(); c.rect(x, y, w, h); c.clip(); draw(decorated(stage)); });
        },
        reveal(points, width, draw) {
            ++counts.masks;
            saved(() => {
                const mask = path(points);
                c.clip(width ? mask.stroke({width, cap: StrokeCap.Round, join: StrokeJoin.Round}) : mask);
                draw(stage);
            });
        },
    };
    return stage;
}
