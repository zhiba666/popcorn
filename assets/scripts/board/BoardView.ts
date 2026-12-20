import { productNames } from '../Config';
import type { DragAction, Game, Item } from '../Game';
import type { Paint } from '../Paint';
import { cream, finish, icon, tag } from '../Ui';
import { coinX, headerY } from '../Viewport';
import type { OrderPlan } from '../orders/OrderPlan';
import type { Product } from '../workshop/Factory';
import { breakLock, customerMarks, holdMeter, mergeSparkles } from './BoardFeedback';
import type { BoardFeedback } from './BoardFeedback';
import { cx, cy, held, pose } from './BoardMotion';
import type { BoardMotion, Pose } from './BoardMotion';
import { drawBadge, drawPiece } from './BoardPiece';

const dropStyle: Record<DragAction, [string, string]> = {
    move: ['#16867d', '移动'],
    swap: ['#3873be', '交换'],
    merge: ['#218442', '合成'],
    unseal: ['#b8640c', '解封'],
    '': ['#be4937', '退回'],
};

type BoardGame = Readonly<Pick<Game, 'board' | 'factory' | 'visible' | 'previewDrag'>>;
interface BoardFrame {
    readonly lower: number;
    readonly boardInset: number;
    readonly time: number;
    readonly touch?: Readonly<{
        x: number; from: number; next: number; repeat: boolean; shots: number;
        drag: boolean; dragStart: number; hover: number; hoverStart: number;
    }>;
    // The input layer has already applied the same inverse transform as the hit tests.
    readonly touchY: number;
    readonly selected: number;
    readonly plans: OrderPlan[];
    readonly highlight?: Readonly<{ from: number; to: number }>;
    readonly sealTarget: number;
    readonly pickupFocus?: Readonly<{ product: Product; start: number }>;
    readonly reveal?: Readonly<{ cell: number; opened: number[]; start: number }>;
    readonly bursts: ReadonlyArray<{ i: number; start: number; tier: number; souvenir?: boolean }>;
    readonly feedback: Pick<BoardFeedback, 'highlight' | 'stockPlate' | 'focus' | 'feature'>;
    readonly motion: Pick<BoardMotion, 'sample'>;
}

function drawTiles(p: Paint, g: BoardGame, frame: BoardFrame) {
    const { time, touch: t, selected, highlight, sealTarget, reveal } = frame;
    // Timber frame around the full 7 × 9 board.
    finish(p, 'counter', 0, 260, 750, 970 + frame.lower, 0);
    finish(p, 'frame', 27, 275, 696, 875, 34);
    if (!p.shop) {
        p.box(41, 288, 668, 850, 25, '#925023');
        p.box(46, 293, 658, 840, 22, '#265f59');
    }
    const drag = t?.drag ? g.board[t.from] : null;
    const index = t?.drag && t.hover !== t.from ? t.hover : -1;
    const action = t && index >= 0 ? g.previewDrag(t.from, index) : '';
    const [edge, label] = dropStyle[action];
    const previews = drag && t ? g.board.map((_, i) => g.previewDrag(t.from, i)) : [];
    const pulse = 0.5 + 0.5 * Math.cos(time * 5);
    const visible = g.board.map((_, i) => g.visible(i));
    for (let i = 0; i < g.board.length; i++) {
        const item = g.board[i];
        const preview = previews[i];
        const tile = preview === 'merge' || preview === 'unseal'
            ? 7
            : i === selected || item?.kind === 'source'
              ? 6
              : !visible[i]
                ? 2 + (i % 2)
                : item?.kind === 'seal'
                  ? 4 + (i % 2)
                  : i % 2;
        if (preview === 'merge' || preview === 'unseal') {
            const locked = preview === 'unseal', focused = i === index;
            const rim = locked ? '#b3650d' : '#10764b';
            const fill = locked ? '#ffcf3e' : '#79eca2';
            const size = (focused ? 68 : locked ? 71 : 76) + 3 * pulse;
            p.box(cx(i) - 45, cy(i) - 45, 90, 90, 15, rim);
            p.box(cx(i) - 42, cy(i) - 42, 84, 84, 12, focused ? cream : fill);
            p.art('tiles', locked && p.shop ? 6 : tile, cx(i), cy(i), size);
            if (locked) icon(p, 10, cx(i) + 28, cy(i) - 29, 20 + pulse * 9);
        } else if ((i === sealTarget && item?.kind === 'seal') ||
            (highlight && (highlight.from === i || highlight.to === i)) ||
            (reveal && (reveal.cell === i || reveal.opened.includes(i)))) {
            const size = 77 + 3 * Math.cos(time * 6);
            p.box(cx(i) - 45, cy(i) - 45, 90, 90, 14, '#ffb326');
            p.box(cx(i) - 42, cy(i) - 42, 84, 84, 12, '#fffbc1');
            p.art('tiles', tile, cx(i), cy(i), size);
        } else if (p.shop && i === selected && index !== i) {
            p.box(cx(i) - 46, cy(i) - 46, 92, 92, 18, '#ffb122');
            p.box(cx(i) - 43, cy(i) - 43, 86, 86, 15, '#fffac7');
            p.art('tiles', tile, cx(i), cy(i), 81);
        } else if (index === i) {
            p.box(cx(i) - 45, cy(i) - 45, 90, 90, 14, edge);
            p.box(cx(i) - 40, cy(i) - 40, 80, 80, 10, cream);
            p.art('tiles', tile, cx(i), cy(i), 78);
        } else p.art('tiles', tile, cx(i), cy(i), p.shop ? 91 : 93);
    }
    if (!p.shop) for (const i of [0, 6, 56, 62]) icon(p, 14, i % 7 === 0 ? 38 : 711, i < 7 ? 310 : 1125, 78);
    return { drag, index, edge, label, previews, pulse, visible };
}

function drawBursts(p: Paint, { time, bursts, boardInset }: BoardFrame) {
    for (const b of bursts) {
        const age = (time - b.start) / 0.72;
        if (age < 0) continue;
        const x = cx(b.i),
            y = cy(b.i);
        if (b.tier >= 0 && age < 0.7) mergeSparkles(p, x, y, age / 0.7, b.tier);
        if (b.souvenir) continue;
        const k = age * age;
        icon(p, 0, x + (coinX - x) * k, y + (headerY - boardInset - y) * k - (35 + 130 * age) * (1 - age), 34);
    }
}

export function drawBoard(p: Paint, g: BoardGame, frame: BoardFrame, drawTickets: () => void) {
    const { time, touch: t, touchY, plans, feedback, motion, pickupFocus, reveal } = frame;
    const { drag, index, edge, label, previews, pulse, visible } = drawTiles(p, g, frame);
    const pieces = { p, time, feedback, products: g.factory.state.products };
    const marks = customerMarks(g.board, plans);
    const revealAge = reveal ? time - reveal.start : 0;
    const hover = t && index >= 0 ? Math.min(1, (time - t.hoverStart) / 0.09) : 0;
    feedback.highlight(p, time, g.board);
    const stationary: number[] = [];
    const moving: { item: Item; at: Pose }[] = [];
    for (let i = 0; i < g.board.length; i++) {
        const item = g.board[i];
        if (!item || !visible[i] || (drag && t?.from === i)) continue;
        if (feedback.focus === item) continue;
        const animated = motion.sample(item, time);
        if (animated) {
            if (item.kind === 'source') moving.unshift({ item, at: animated });
            else moving.push({ item, at: animated });
            continue;
        }
        const pressed = t?.from === i && !t.repeat && item.kind !== 'seal';
        const matches = previews[i] === 'merge' || previews[i] === 'unseal';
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
        drawPiece(pieces, item, at, drag?.kind === 'goods' && !matches ? 0.65 : show);
    }
    // Stationary badges stay legible. Travelling pieces and their own badges draw above them.
    for (const i of stationary) {
        const item = g.board[i]!;
        drawBadge(pieces, item, cx(i), cy(i), marks.get(item), previews[i] === 'unseal');
    }
    for (const { item, at } of moving) {
        drawPiece(pieces, item, at);
        if (at.lift < 6) drawBadge(pieces, item, at.x, at.y, marks.get(item));
    }
    if (t && !t.drag && g.board[t.from]?.kind === 'source' && (t.shots || Number.isFinite(t.next)))
        holdMeter(p, t.from, t.shots, t.next - time);
    if (pickupFocus && !t) {
        const cell = g.board.findIndex(item => item?.kind === 'source' && item.product === pickupFocus.product);
        if (cell >= 0) {
            const offset = 6 * Math.cos((time - pickupFocus.start) * 8);
            for (const dx of [-1, 1]) icon(p, 10, cx(cell) + dx * (39 + offset), cy(cell), 35);
        }
    }
    const debut = feedback.feature(p, time);
    if (debut) {
        const { at, item } = debut;
        drawPiece(pieces, item, at);
        drawBadge(pieces, item, at.x, at.y, marks.get(item));
    }
    if (reveal) breakLock(p, reveal.cell, reveal.opened, revealAge);

    // Ticket reactions sit behind the flying coins, debut title and dragged piece.
    drawTickets();
    drawBursts(p, frame);
    if (debut?.title) {
        const { x, y } = debut.title, name = productNames[debut.item.product];
        p.box(x - 96, y - 21, 192, 43, 20, '#783618');
        p.box(x - 94, y - 19, 188, 38, 19, '#ffdb65');
        p.text('首次合成 · ' + name + debut.item.level + '级', x, y, name.length > 2 ? 16 : 20, '#68320e');
    }
    if (drag && t) {
        const at = held(t.x, touchY, time - t.dragStart);
        drawPiece(pieces, drag, at);
        if (index >= 0) {
            let labelY = cy(index) - 66;
            if (drag.kind === 'source') {
                // Keep the label clear of the lifted dispenser and the top row of tickets.
                const gap = 46 * at.sy + 22;
                labelY = at.y - gap < 300 ? at.y + gap : at.y - gap;
            }
            tag(p, label, cx(index), labelY, 62, edge, 20);
        }
    }
}
