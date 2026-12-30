import { columns } from '../Config';
import type { Game, Item } from '../Game';
import type { Paint } from '../Paint';
import { boardGoodsSize, fx, goodsArt, productPin } from '../Paint';
import { finish, icon, tag } from '../Ui';
import { drawSky } from '../ui/Navigation';
import type { OrderPlan } from '../orders/OrderPlan';
import { customerMarks, holdMeter } from './BoardFeedback';
import type { BoardFeedback } from './BoardFeedback';
import { attracted, boardHeight, boardWidth, cx, cy, locateDuration, pose, tileLeft, tileSize, tileTop } from './BoardMotion';
import type { BoardMotion, HeldMotion, Pose } from './BoardMotion';
import { drawBadge, drawPiece, isFacility } from './BoardPiece';

// Keep the skyline and the two moving details in the same design space.
// On tall screens extend the empty sky, so both landmarks stay in frame.
export function village(p: Paint, horizon: number, bleed: number, now: number) {
    const height = Math.min(280, Math.max(221, horizon + bleed));
    const top = horizon - height;
    // Leave room by the first customer's ears. Taller portraits reach
    // further left, so slide the mill another twelve units towards the edge.
    const excess = 57 + 12 * Math.min(1, Math.max(0, (horizon - 151) / 88));
    const width = 750 + excess, center = 375 - excess / 2;
    const landmark = (x: number) => 750 - (750 - x) * width / 750;
    if (p.image && top + bleed > 0) p.image('skyBand', center, (top - bleed) / 2, width, top + bleed + 1);
    p.art('shop', 0, center, top + height / 2, width, height);
    if (!p.image) return;
    drawSky(p, top + height * .56, now);
    const size = 44 + (height - 221) * .08;
    p.image('millSails', landmark(96), top + height * .681, size, size, 1, now * .69);
    for (let i = 0; i < 3; ++i) {
        const t = (now / 3.3 + (i + .4) / 3) % 1;
        const w = 9 + 21 * t;
        p.image('villageSteam', landmark(666) + 33 * t * t, top + height * .63 - 32 * t,
            w, w * .83, .98 * Math.sin(Math.PI * t), t * .46);
    }
}

type BoardGame = Readonly<Pick<Game, 'board' | 'warehouse' | 'capacity' | 'day' | 'supply' | 'visible' | 'previewDrag' | 'discardedItem'>>;
interface BoardFrame {
    readonly lower: number;
    readonly statusTop: number;
    readonly time: number;
    readonly touch?: Readonly<{
        x: number; from: number; next: number; repeat: boolean; shots: number;
        drag?: HeldMotion; hover: number; hoverStart: number; toggle?: number;
    }>;
    // The input layer has already applied the same inverse transform as the hit tests.
    readonly touchY: number;
    readonly heldPiece?: Pose;
    readonly selected: number;
    readonly selectionAge: number;
    readonly plans: OrderPlan[];
    readonly located?: Readonly<{ cell: number; start: number }>;
    readonly feedback: Pick<BoardFeedback, 'highlight' | 'sparkles' | 'stockPlate' | 'openingLight' | 'visibility'>;
    readonly motion: Pick<BoardMotion, 'sample'>;
}

// Each surviving horizontal or vertical run makes one rounded panel. Paint
// the overlapping panels a layer at a time so there is no seam inside an L.
function panels(cells: number[]) {
    const result: { x: number; y: number; w: number; h: number }[] = [];
    const panel = (a: number, b: number) => result.push({
        x: (cx(a) + cx(b)) / 2, y: (cy(a) + cy(b)) / 2,
        w: cx(b) - cx(a) + tileSize, h: cy(b) - cy(a) + tileSize,
    });
    for (const i of cells) {
        const left = i % columns > 0 && cells.includes(i - 1);
        const right = i % columns < columns - 1 && cells.includes(i + 1);
        const up = cells.includes(i - columns), down = cells.includes(i + columns);
        // A full 2 × 2 plot has no internal join at all.
        if (right && down && cells.includes(i + columns + 1)) {
            panel(i, i + columns + 1);
            return result;
        }
        if (!left && right) {
            let end = i + 1;
            while (end % columns < columns - 1 && cells.includes(end + 1)) ++end;
            panel(i, end);
        }
        if (!up && down) {
            let end = i + columns;
            while (cells.includes(end + columns)) end += columns;
            panel(i, end);
        }
        if (!left && !right && !up && !down) panel(i, i);
    }
    return result;
}

// A cleared corner leaves two crossing arms. Use one continuous stitched
// elbow with an open quarter. Disconnected runs keep their own rounded ends.
function cover(p: Paint, area: number[], parts: ReturnType<typeof panels>, next: boolean, product: number) {
    if (p.image) {
        if (area.length === 4) {
            const start = area[0], end = area[3];
            const x = (cx(start) + cx(end))/2, y = (cy(start) + cy(end))/2;
            const id = 'daySeal' + product;
            if (parts.length === 1) p.image(id, x, y, 2*tileSize-3, 2*tileSize-3);
            else {
                // Each elbow has an upright motif on its short arm.
                const upper = area.includes(start+1);
                p.image(id, x + (upper ? tileSize : -tileSize), y, 3*tileSize-3, 2*tileSize-3);
            }
        } else {
            const across = parts.find(part => part.w === 2 * tileSize);
            const upright = parts.find(part => part.h === 2 * tileSize);
            if (across && upright) {
                const id = across.y > upright.y ? 'velvetFoot' : 'velvetCap';
                p.image(id, across.x, upright.y, 2 * tileSize - 3, 2 * tileSize - 3, 1, 0, upright.x > across.x);
            } else {
                for (const { x, y, w, h } of parts)
                    p.image('velvet', x, y, w - 2, h - 2, 1, 0, false, [39, 39, 26]);
            }
        }
        return;
    }
    const layer = (inset: number, dy: number, color: string) => {
        for (const { x, y, w, h } of parts)
            p.box(x - w / 2 + inset, y - h / 2 + inset + dy, w - 2 * inset, h - 2 * inset, 17 - inset, color);
    };
    layer(1, 0, '#0a3433');
    layer(3, 0, next ? '#c4ac68' : '#41796d');
    layer(5, 1, next ? '#246e61' : '#194e49');
}

function coveredRegions(p: Paint, g: BoardGame, invalid: number) {
    for (const { day, cells } of g.supply.calendar.regions) {
        if (day <= g.day) continue;
        const area = cells.filter(i => g.board[i]?.kind === 'seal');
        if (!area.length) continue;
        const next = day === g.day + 1;
        const parts = panels(area);
        cover(p, area, parts, next, g.board[area[0]]!.product);
        for (const i of area) {
            if (!p.image) p.art('tiles', 2 + i % 2, cx(i), cy(i), tileSize - 15, tileSize - 15, next ? .21 : .11);
            if (i === invalid) {
                if (p.image) p.image('rimRuby', cx(i), cy(i), tileSize, tileSize);
                else square(p, cx(i), cy(i), 2, 14, '#d35b43ad');
            }
        }
        // Prefer a horizontal run for the wide plate. A gene-cleared
        // square can already contain a working dispenser or a loose product.
        const { x, y: center, w } = parts.find(r => r.w > tileSize) ?? parts.find(r => r.h > tileSize) ?? parts[0];
        const y = center + (p.image && area.length === 4 && parts.length === 1 ? 10 : 0);
        const compact = w === tileSize, lock = !compact && next;
        const width = compact ? 82 : lock ? 130 : 100;
        p.art('stockPlate', 0, x, y, width, compact ? 34 : lock ? 43 : 39, next ? 1 : .64);
        if (lock) {
            if (p.image) p.image('lockGold', x - 38, y - 2, 27, 30);
            else icon(p, 3, x - 36, y - 1, 26);
        }
        p.text('第' + day + '天', x + (lock ? 12 : 0), y, compact ? 18 : lock ? 23 : 21,
            next ? '#fff7cf' : '#ffefc9', true, 'center', compact ? 61 : 72);
    }
}

function square(p: Paint, x: number, y: number, inset: number, radius: number, color: string) {
    const size = tileSize - inset * 2;
    p.box(x - size / 2, y - size / 2, size, size, radius, color);
}

// Leave the original material inside each highlight. A selected snack must
// not acquire the riveted base reserved for installed equipment.
function rim(p: Paint, i: number, tile: number, id: 'rimHoney' | 'rimJade' | 'rimRuby' | 'rimFrost',
             edge: string, light: string, size: number, alpha = 1) {
    const x = cx(i), y = cy(i);
    if (p.image) {
        p.art('tiles', tile, x, y, tileSize - 1);
        const breath = .12 * (tileSize - size);
        p.image(id, x, y, tileSize - breath, tileSize - breath, alpha);
        return;
    }
    square(p, x, y, 0, 17, edge);
    square(p, x, y, 3, 14, light);
    p.art('tiles', tile, x, y, size);
}

function drawTiles(p: Paint, g: BoardGame, frame: BoardFrame) {
    const { time, touch: t, feedback } = frame;
    const selected = t?.drag ? -1 : frame.selected;
    // Timber frame around the full 7 × 9 board.
    const counterTop = frame.statusTop - 17;
    finish(p, 'counter', 0, counterTop, 750, 1230 + frame.lower - counterTop, 0);
    if (p.image && frame.lower > 25) {
        // Only the free stretch between the apron and the dock gets a carving.
        const h = Math.min(73, frame.lower * .64), w = h * 548 / 84;
        const alpha = Math.min(.92, (frame.lower - 25) / 22);
        const y = tileTop + boardHeight + 29 + frame.lower / 2;
        p.image('marquetry', 375, y, w, h, alpha);
        const t = (time + 1.57) % 7.3;
        if (t < .62) {
            const shine = Math.sin(Math.PI * t / .62);
            p.image('uiSpark', 375, y - h * .35, h * .44, h * .44, alpha * shine, 2 * t);
        }
    }
    finish(p, 'frame', tileLeft - 26, tileTop - 24, boardWidth + 52, boardHeight + 47, 34);
    if (!p.shop) {
        p.box(tileLeft - 12, tileTop - 11, boardWidth + 24, boardHeight + 22, 25, '#925023');
        p.box(tileLeft - 7, tileTop - 6, boardWidth + 14, boardHeight + 12, 22, '#265f59');
    }
    const drag = t?.drag ? g.board[t.from] : null;
    const hover = t?.drag && t.hover !== t.from ? t.hover : -1;
    const targets = drag && t ? g.board.map((_, i) => g.previewDrag(t.from, i)) : [];
    const invalid = targets[hover] === '' ? hover : -1;
    const pulse = 0.5 + 0.5 * Math.cos(time * 5);
    const visible = g.board.map((_, i) => g.visible(i));
    for (let i = 0; i < g.board.length; i++) {
        const item = g.board[i];
        if (!visible[i] && g.supply.calendar.unlockDay(i) > g.day) {
            // Keep the actual socket under the seal, visible around the rounded edges.
            if (p.image) p.art('tiles', 2 + i % 2, cx(i), cy(i), tileSize - 3);
            continue;
        }
        const light = feedback.openingLight(i, time);
        const tile = isFacility(item) ? 6
            : !visible[i] ? 2 + (i % 2)
            : item?.kind === 'seal' ? 4 + (i % 2) : i % 2;
        if (targets[i] === 'unseal') {
            rim(p, i, tile, 'rimFrost', '#dc8418', hover === i ? '#fffacc' : '#ffd959', tileSize - (hover === i ? 22 : 16) + 3 * pulse);
            icon(p, 4, cx(i) + 28, cy(i) - 29, 20 + pulse * 9);
        } else if (targets[i] === 'merge') {
            if (p.image) {
                p.art('tiles', tile, cx(i), cy(i), tileSize - 1);
                p.image('rimHoney', cx(i), cy(i), tileSize, tileSize, hover === i ? 1 : .73 + .24 * pulse);
                p.art('effects', fx.glow, cx(i), cy(i), tileSize, tileSize, (hover === i ? .7 : .3) + .2 * pulse);
            } else {
                square(p, cx(i), cy(i), 1, 14, '#ffad12');
                p.art('tiles', tile, cx(i), cy(i), tileSize - 1, tileSize - 1, (hover === i ? .2 : .46) + .14 * pulse);
            }
            if (hover === i) icon(p, 4, cx(i) + 31, cy(i) - 28, 22 + pulse * 7);
        } else if (targets[i] === 'store') {
            rim(p, i, tile, 'rimJade', '#07875e', hover === i ? '#aeffcc' : '#53ca9b', tileSize - (hover === i ? 17 : 11) + 3 * pulse);
        } else if (i === selected) {
            rim(p, i, tile, 'rimHoney', '#ed9419', '#fff4a2', tileSize - 14);
            const t = frame.selectionAge / .32;
            if (t > 0 && t < 1) {
                const glow = Math.sin(Math.PI * t);
                p.art('effects', fx.glow, cx(i), cy(i), 126, 126, .78 * glow);
                for (const side of [-1, 1])
                    p.art('effects', fx.star, cx(i) + 39 * side, cy(i) + side * (32 - 64 * t), 25 * glow);
            }
        } else if (invalid === i) {
            rim(p, i, tile, 'rimRuby', '#bf4133', '#ffb297', tileSize - 14);
        } else if (light > 0) {
            const alpha = Math.round(255 * light).toString(16).padStart(2, '0');
            rim(p, i, tile, 'rimHoney', '#ffb326' + alpha, '#fffbc1' + alpha, tileSize - 1 - 14 * light, light);
        } else p.art('tiles', tile, cx(i), cy(i), tileSize + (p.shop ? -1 : 1));
    }
    coveredRegions(p, g, invalid);
    if (!p.shop) for (const i of [0, 6, 56, 62]) icon(p, 6, i % 7 === 0 ? 38 : 711, cy(i) + (i < 7 ? -35 : 44), 78);
    return { drag, index: hover, targets, pulse, visible };
}

// Prefer an empty neighbour, without wrapping across rows or covering a
// locked region. A full neighbourhood uses the selection bar for the sample.
function pointToSource(p: Paint, board: Game['board'], visible: readonly boolean[], cell: number, age: number) {
    const source = board[cell];
    if (source?.kind !== 'source') return;
    const x = cx(cell), y = cy(cell);
    const pulse = .5 + .5 * Math.cos(age * 8);
    if (!p.image) {
        for (const side of [-1, 1]) icon(p, 4, x + side * (33 + 12 * pulse), y, 35);
        return;
    }
    const fade = Math.max(0, Math.min(1, (locateDuration - age) / .21));
    p.image('rimHoney', x, y, 96, 96, (.78 + pulse * .22) * fade);
    for (const delta of [-columns, columns, -1, 1]) {
        const i = cell + delta;
        if (!visible[i] || board[i] || Math.abs(cx(i) - x) > tileSize) continue;
        const dx = (cx(i) - x) / tileSize, dy = (cy(i) - y) / tileSize;
        const t = Math.min(1, age / .22);
        const distance = 82 + 7 * pulse + 7 * (1 - t);
        const size = 59 * (1 - .34 * (1 - t) ** 3 + .09 * Math.sin(Math.PI * t));
        productPin(p, 'board', source.product, x + dx * distance, y + dy * distance,
            size, Math.atan2(dx, -dy), fade);
        return;
    }
    for (const side of [-1, 1])
        p.image('uiNext', x + side * (41 + 4 * pulse), y, 24, 24, fade, 0, side > 0);
    return { product: source.product, fade };
}

export function drawBoard(p: Paint, g: BoardGame, frame: BoardFrame, drawTickets: (locatedProduct?: { product: number; fade: number }) => void) {
    const { time, touch: t, touchY, plans, feedback, motion, located } = frame;
    const { drag, index, targets, pulse, visible } = drawTiles(p, g, frame);
    const pieces = { p, time, feedback, products: g.supply.products, warehouseCount: g.warehouse.length,
        warehouseCapacity: g.capacity, warehouseReceiving: targets[index] === 'store' };
    const marks = customerMarks(g.board, plans);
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
        const matches = targets[i] === 'unseal' || targets[i] === 'merge';
        const show = item.kind === 'seal' ? feedback.visibility(i, time) : 1;
        if (show > 0.35) stationary.push(i);
        const scale = pressed ? 0.94 : matches ? 1 + pulse * .045 : 0.55 + show * 0.45;
        const at: Pose = matches && i === index && t ? attracted(i, t.x, touchY, time - t.hoverStart)
            : pose(cx(i), cy(i) + (pressed ? 3 : 0), scale);
        if (t?.toggle === i) at.switchDown = true;
        drawPiece(pieces, item, at, show);
    }
    // Stationary badges stay legible. Travelling pieces and their own badges draw above them.
    for (const i of stationary) {
        const item = g.board[i]!;
        drawBadge(pieces, item, cx(i), cy(i), marks.get(item), targets[i] === 'unseal');
    }
    for (const { item, at } of moving) {
        if (at.transfer !== undefined) continue;
        drawPiece(pieces, item, at);
        if (at.lift < 6 && at.sx >= .46 && !at.fusion) drawBadge(pieces, item, at.x, at.y, marks.get(item));
    }
    if (t && !t.drag && g.board[t.from]?.kind === 'source' && Number.isFinite(t.next))
        holdMeter(p, t.from, t.shots, t.next - time);
    const crowded = located && !t
        ? pointToSource(p, g.board, visible, located.cell, time - located.start) : undefined;
    feedback.sparkles(p, time, g.board);

    drawTickets(crowded);
    // The flight crosses the upper edge of the playfield and the selection
    // bar. Drop the outgoing sprite if its vacancy has already been filled.
    const flight = (item: Item, at?: Pose) => {
        if (at?.transfer === undefined) return;
        const { x, y, transfer: glow } = at;
        const size = boardGoodsSize(item.level);
        if (glow > .04) {
            p.art('effects', fx.glow, x, y, 96 * glow, 96 * glow, .53 * glow);
            p.art('effects', fx.star, x - 28, y + 15, 19 * glow);
            p.art('effects', fx.star, x + 20, y - 25, 12 * glow);
        }
        goodsArt(p, item.product, item.level, x, y, size * at.sx, Math.min(1, 2.1 * at.sx), size * at.sy);
    };
    const out = g.discardedItem;
    if (out) flight(out, motion.sample(out, time));
    for (const { item, at } of moving) if (at.transfer !== undefined) flight(item, at);
    if (drag && frame.heldPiece) {
        drawPiece(pieces, drag, frame.heldPiece);
        if (targets[index] === 'unseal') tag(p, '解封', cx(index), cy(index) - 66, 62, '#b8640c', 20);
    }
}
