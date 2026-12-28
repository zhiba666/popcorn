import { test } from 'node:test';
import { equal, ok } from 'node:assert/strict';
import sharp from 'sharp';
import { regions, unlockDay } from '../cocos/assets/scripts/Config';
import { Game } from '../cocos/assets/scripts/Game';
import { Play } from '../cocos/assets/scripts/Play';
import { decorated } from '../cocos/assets/scripts/Decor';
import { cx, cy } from '../cocos/assets/scripts/board/BoardMotion';
import { boardArt, recorder } from './cocosDrawing';

test('the actual stitched covers protect just the remaining squares in all 176 early-clearance patterns', async () => {
    const play = new Play({ save() {}, music() {}, sound() {} });
    const { stage } = recorder();
    const sheet = await sharp('cocos/assets/board/finery.png').ensureAlpha().extractChannel('alpha')
        .raw().toBuffer({ resolveWithObject: true });
    const covers: { id: string; x: number; y: number; w: number; h: number; flip: boolean }[] = [];
    const paint = decorated({
        ...stage,
        image(id, x, y, w, h, alpha, angle, flip) {
            if (!id.startsWith('velvet') && !id.startsWith('daySeal')) return;
            equal(angle ?? 0, 0);
            equal(boardArt[id].page, 'finery');
            covers.push({ id, x, y, w, h, flip: !!flip });
        },
    });
    const board = play.game.board, saved = board.slice();
    const probes = Array.from(board, (_, cell) => [cell, cx(cell), cy(cell)] as const);
    let patterns = 0;
    for (const { cells, day } of regions) {
        if (day === 1) continue;
        for (let mask = 0; mask < 16; mask++) {
            cells.forEach((cell, bit) => {
                const item = saved[cell]!;
                board[cell] = mask & (1 << bit) ? { ...item, kind: 'goods' } : item;
            });
            covers.length = 0;
            play.render(paint);
            for (const [cell, mx, my] of probes) {
                const sealed = board[cell]?.kind === 'seal' && unlockDay(cell) > play.game.day;
                for (const dx of [-28, 0, 28]) for (const dy of [-28, 0, 28]) {
                    const covered = covers.some(({ id, x, y, w, h, flip }) => {
                        const s = .5 + (mx + dx - x) / w, t = .5 + (my + dy - y) / h;
                        if (s <= 0 || s >= 1 || t <= 0 || t >= 1) return false;
                        const [l, top, width, height] = boardArt[id].rect;
                        const u = l + Math.floor(width * (flip ? 1 - s : s));
                        const v = top + Math.floor(height * t);
                        return sheet.data[u + v * sheet.info.width] > 128;
                    });
                    equal(covered, sealed, [day, mask, cell, dx, dy].join(' / '));
                }
            }
            patterns++;
        }
        for (const cell of cells) board[cell] = saved[cell];
    }
    equal(patterns, 176);
});

test('the last counter decorations respect the ticket space and return only when there is room', () => {
    const { images, sprites, p, clear } = recorder();
    const play = new Play({ save() {}, music() {}, sound() {} }, Game.preset('middle').save());
    const decorations = ['shopBell', 'shopJar', 'shopCocoa', 'shopBasket'];
    for (const count of [5, 4, 3, 2, 1, 2, 3]) {
        clear();
        play.game.done = play.game.orderList.slice(count).map(order => order.id);
        play.render(p);
        const slips = sprites.filter(s => s.sprite === 'orderSlip' || s.sprite === 'orderReady');
        equal(slips.length, Math.min(count, 4));
        const expected = count === 1 ? 4 : count === 2 ? 2 : 0;
        for (const [i, key] of decorations.entries()) {
            equal(images.includes(key), i < expected, key + ' / ' + count);
            if (i >= expected) continue;
            const s = sprites.find(s => s.sprite === key)!;
            ok(Math.abs(375 - s.x) - s.width / 2 > 120);
            for (const slip of slips) {
                ok(Math.abs(slip.x - s.x) > (slip.width + s.width) / 2 + 12, key);
            }
        }
    }
});
