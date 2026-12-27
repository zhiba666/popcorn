import { Path2D, StrokeCap, StrokeJoin, type Canvas } from '@napi-rs/canvas';
import { decorated, type Drawing } from '../../cocos/assets/scripts/Decor';
import { W } from '../../cocos/assets/scripts/Viewport';
import type { Point } from '../../cocos/assets/scripts/Paint';
import type { FarmScreen } from '../../cocos/assets/scripts/farm/FarmScreen';
import type { Farm } from '../../cocos/assets/scripts/farm/Farm';
import type { Textures } from './textures';

// Use an isolated review camera. Gameplay no longer supports manual farm zoom.
export function setFarmScale(screen: FarmScreen, scale: number) {
    if (!Number.isFinite(scale) || scale <= 0) throw Error('Invalid farm scale');
    Object.assign(screen.view, {
        framing({player}: Farm, height: number) {
            return { scale, ox: W / (2 * scale) - player.x, oy: height / (2 * scale) - player.y, height };
        },
    });
}

function path(points: Point[]) {
    const p = new Path2D();
    points.forEach(([x,y],i) => i ? p.lineTo(x,y) : p.moveTo(x,y));
    return p;
}

export function createStage(canvas: Canvas, {frames, images, index}: Textures,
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
            saved(() => {
                c.globalAlpha = Math.min(1, alpha);
                c.translate(x, y);
                c.rotate(angle);
                if (flip) c.scale(-1, 1);
                c.translate(-w / 2, -h / 2);
                const image = images[page];
                if (!slice) return c.drawImage(image, l + dx, t + dy, sw, sh, 0, 0, w, h);
                const [a, b, size] = slice;
                const u = Math.min(w / 2, size), v = Math.min(h / 2, b * size / a);
                const xs = [0, a, sw - a, sw], ys = [0, b, sh - b, sh];
                const tx = [0, u, w - u, w], ty = [0, v, h - v, h];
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
            c.beginPath();
            c.roundRect(x, y, w, h, Math.min(r, w/2, h/2));
            c.fillStyle = color;
            c.fill();
        },
        text(s, x, y, size, color, bold = true, align = 'center', maxWidth) {
            c.font = (bold ? 'bold ' : '') + size + 'px "Microsoft YaHei"';
            c.textAlign = align;
            c.textBaseline = 'middle';
            c.fillStyle = color;
            c.fillText(s, x, y, maxWidth);
        },
        path(points, color, width) {
            if (!width) { c.fillStyle = color; c.fill(path(points)); return; }
            c.lineCap = c.lineJoin = 'round';
            c.strokeStyle = color;
            c.lineWidth = width;
            c.stroke(path(points));
        },
        translated(dy, draw) { saved(() => { c.translate(0, dy); draw(); }); },
        clip(x, y, w, h, draw) {
            saved(() => { c.beginPath(); c.rect(x, y, w, h); c.clip(); draw(decorated(stage)); });
        },
        reveal(points, width, draw) {
            saved(() => {
                const mask = path(points);
                c.clip(width ? mask.stroke({width, cap: StrokeCap.Round, join: StrokeJoin.Round}) : mask);
                draw(stage);
            });
        },
    };
    return stage;
}
