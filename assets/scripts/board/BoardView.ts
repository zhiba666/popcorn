import type { Game, Item } from '../Game';
import type { Paint } from '../Paint';
import { cream, finish, icon, tag } from '../Ui';
import type { OrderPlan } from '../orders/OrderPlan';
import { breakLock, customerMarks, holdMeter, mergeSparkles, sparkleDuration } from './BoardFeedback';
import type { BoardFeedback } from './BoardFeedback';
import { cx, cy, held, pose } from './BoardMotion';
import type { BoardMotion, Pose } from './BoardMotion';
import { drawBadge, drawPiece, isFacility } from './BoardPiece';

type BoardGame = Readonly<Pick<Game, 'board' | 'warehouse' | 'processing' | 'processingProgress' |
    'factory' | 'visible' | 'previewDrag'>>;
interface BoardFrame {
    readonly lower: number;
    readonly time: number;
    readonly touch?: Readonly<{
        x: number; from: number; next: number; repeat: boolean; shots: number;
        drag: boolean; dragStart: number; hover: number; hoverStart: number;
    }>;
    // The input layer has already applied the same inverse transform as the hit tests.
    readonly touchY: number;
    readonly selected: number;
    readonly plans: OrderPlan[];
    readonly located?: Readonly<{ cell: number; start: number }>;
    readonly reveal?: Readonly<{ cell: number; opened: number[]; start: number }>;
    readonly bursts: ReadonlyArray<{ i: number; start: number; tier: number }>;
    readonly feedback: Pick<BoardFeedback, 'highlight' | 'stockPlate'>;
    readonly motion: Pick<BoardMotion, 'sample'>;
}

function drawTiles(p: Paint, g: BoardGame, frame: BoardFrame) {
    const { time, touch: t, reveal } = frame;
    const selected = t?.drag ? -1 : frame.selected;
    // Timber frame around the full 7 × 9 board.
    finish(p, 'counter', 0, 260, 750, 970 + frame.lower, 0);
    finish(p, 'frame', 27, 275, 696, 875, 34);
    if (!p.shop) {
        p.box(41, 288, 668, 850, 25, '#925023');
        p.box(46, 293, 658, 840, 22, '#265f59');
    }
    const drag = t?.drag ? g.board[t.from] : null;
    const hover = t?.drag && t.hover !== t.from ? t.hover : -1;
    const action = t && hover >= 0 ? g.previewDrag(t.from, hover) : undefined;
    const index = action === 'unseal' || action === '' ? hover : -1;
    const unseals = drag?.kind === 'goods' && t
        ? g.board.map((item, i) => item?.kind === 'seal' && g.previewDrag(t.from, i) === 'unseal') : [];
    const pulse = 0.5 + 0.5 * Math.cos(time * 5);
    const visible = g.board.map((_, i) => g.visible(i));
    for (let i = 0; i < g.board.length; i++) {
        const item = g.board[i];
        if (unseals[i]) {
            const focused = i === index;
            const size = (focused ? 68 : 71) + 3 * pulse;
            p.box(cx(i) - 45, cy(i) - 45, 90, 90, 15, '#b3650d');
            p.box(cx(i) - 42, cy(i) - 42, 84, 84, 12, focused ? cream : '#ffcf3e');
            p.art('tiles', 6, cx(i), cy(i), size);
            icon(p, 10, cx(i) + 28, cy(i) - 29, 20 + pulse * 9);
            continue;
        }
        const tile = i === selected || isFacility(item) ? 6
            : !visible[i] ? 2 + (i % 2)
            : item?.kind === 'seal' ? 4 + (i % 2) : i % 2;
        if (action === 'store' && hover === i) {
            p.box(cx(i) - 46, cy(i) - 46, 92, 92, 16, '#007864');
            p.box(cx(i) - 43, cy(i) - 43, 86, 86, 13, '#95ffcc');
            p.art('tiles', tile, cx(i), cy(i), 76 + 3 * pulse);
        } else if (reveal && (reveal.cell === i || reveal.opened.includes(i))) {
            const size = 77 + 3 * Math.cos(time * 6);
            p.box(cx(i) - 45, cy(i) - 45, 90, 90, 14, '#ffb326');
            p.box(cx(i) - 42, cy(i) - 42, 84, 84, 12, '#fffbc1');
            p.art('tiles', tile, cx(i), cy(i), size);
        } else if (p.shop && i === selected) {
            p.box(cx(i) - 46, cy(i) - 46, 92, 92, 18, '#ffb122');
            p.box(cx(i) - 43, cy(i) - 43, 86, 86, 15, '#fffac7');
            p.art('tiles', tile, cx(i), cy(i), 81);
        } else if (index === i) {
            p.box(cx(i) - 45, cy(i) - 45, 90, 90, 14, '#be4937');
            p.box(cx(i) - 40, cy(i) - 40, 80, 80, 10, cream);
            p.art('tiles', tile, cx(i), cy(i), 78);
        } else p.art('tiles', tile, cx(i), cy(i), p.shop ? 91 : 93);
    }
    if (!p.shop) for (const i of [0, 6, 56, 62]) icon(p, 14, i % 7 === 0 ? 38 : 711, i < 7 ? 310 : 1125, 78);
    return { drag, index, unseals, pulse, visible };
}

export function drawBoard(p: Paint, g: BoardGame, frame: BoardFrame, drawTickets: () => void) {
    const { time, touch: t, touchY, plans, feedback, motion, located, reveal } = frame;
    const { drag, index, unseals, pulse, visible } = drawTiles(p, g, frame);
    const pieces = { p, time, feedback, products: g.factory.state.products, warehouseCount: g.warehouse.length,
        processing: g.processing, processingProgress: g.processingProgress };
    const marks = customerMarks(g.board, plans);
    const revealAge = reveal ? time - reveal.start : 0;
    const hover = t && index >= 0 ? Math.min(1, (time - t.hoverStart) / 0.09) : 0;
    feedback.highlight(p, time, g.board);
    const stationary: number[] = [];
    const moving: { item: Item; at: Pose }[] = [];
    for (let i = 0; i < g.board.length; i++) {
        const item = g.board[i];
        if (!item || !visible[i] || (drag && t?.from === i)) continue;
        const animated = motion.sample(item, time);
        if (animated) {
            if (isFacility(item)) moving.unshift({ item, at: animated });
            else moving.push({ item, at: animated });
            continue;
        }
        const pressed = t?.from === i && !t.repeat && item.kind !== 'seal';
        const matches = unseals[i];
        const slot = reveal?.opened.indexOf(i) ?? -1;
        const show = slot < 0 || drag ? 1 : Math.max(0, Math.min(1, (revealAge - .22 - slot * .045) / .22));
        if (show > 0.35) stationary.push(i);
        const scale = pressed ? 0.94 : matches ? 1 + pulse * 0.06 : 0.55 + show * 0.45;
        const at = pose(cx(i), cy(i) + (pressed ? 3 : 0), scale);
        if (matches && i === index && t) {
            // Visual attraction only. Drop tests always use the original tile.
            at.x += (t.x - at.x) * 0.16 * hover;
            at.y += (touchY - at.y - 18) * 0.16 * hover;
            at.sx = at.sy = 1 + 0.14 * hover;
        }
        drawPiece(pieces, item, at, show);
    }
    // Stationary badges stay legible. Travelling pieces and their own badges draw above them.
    for (const i of stationary) {
        const item = g.board[i]!;
        drawBadge(pieces, item, cx(i), cy(i), marks.get(item), unseals[i]);
    }
    for (const { item, at } of moving) {
        drawPiece(pieces, item, at);
        if (at.lift < 6) drawBadge(pieces, item, at.x, at.y, marks.get(item));
    }
    if (t && !t.drag && g.board[t.from]?.kind === 'source' && (t.shots || Number.isFinite(t.next)))
        holdMeter(p, t.from, t.shots, t.next - time);
    if (located && !t) {
        const { cell, start } = located;
        const offset = 6 * Math.cos((time - start) * 8);
        for (const dx of [-1, 1]) icon(p, 10, cx(cell) + dx * (39 + offset), cy(cell), 35);
    }
    if (reveal) breakLock(p, reveal.cell, reveal.opened, revealAge);

    drawTickets();
    for (const b of frame.bursts) mergeSparkles(p, cx(b.i), cy(b.i), (time - b.start) / sparkleDuration, b.tier);
    if (drag && t) {
        const at = held(t.x, touchY, time - t.dragStart);
        drawPiece(pieces, drag, at);
        if (unseals[index]) tag(p, '解封', cx(index), cy(index) - 66, 62, '#b8640c', 20);
    }
}
