import { test } from 'node:test';
import { equal, ok } from 'node:assert/strict';
import { initialBoard, regions } from '../cocos/assets/scripts/Config';
import { Play } from '../cocos/assets/scripts/Play';
import { cx, cy, tileSize } from '../cocos/assets/scripts/board/BoardMotion';
import { recorder } from './cocosDrawing';

test('future date plates stay inside the remaining seals after early clearance', () => {
    const art = recorder(), play = new Play({ save() {}, music() {}, sound() {} });
    const g = play.game;
    for (const { day, cells } of regions.slice(1)) {
        // The next opening has the widest plate. Exercise every subset of its four seals.
        g.day = day - 1;
        for (let mask = 0; mask < (1 << cells.length); mask++) {
            g.board = initialBoard();
            cells.forEach((i, bit) => { if (mask & (1 << bit)) g.board[i] = null; });
            art.clear();
            play.render(art.p);
            const label = art.labels.get('第' + day + '天');
            equal(!!label, cells.some(i => g.board[i]?.kind === 'seal'));
            for (const cell of cells) {
                const tile = art.sprites.find(s => s.sprite.startsWith('tile') && s.x === cx(cell) && s.y === cy(cell));
                ok(tile);
                if (g.board[cell] === null) equal(tile.sprite, 'tile' + cell % 2);
            }
            if (!label) continue;
            const plate = art.sprites.find(s => s.sprite === 'stockPlate0' && s.y === label[1] &&
                Math.abs(s.x - label[0]) < s.width / 2);
            ok(plate);
            for (let i = 0; i < g.board.length; i++) {
                if (cells.includes(i) && g.board[i]?.kind === 'seal') continue;
                ok(Math.abs(cx(i) - plate.x) >= (tileSize + plate.width) / 2 || Math.abs(cy(i) - plate.y) >= tileSize,
                    'day ' + day + ' plate overlaps cell ' + i);
            }
        }
    }
});
