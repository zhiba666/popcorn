import { columns, materials, maxGoodsLevel } from '../Config';
import type { Item } from '../Config';

type Board = readonly (Item | null)[];
export type DragAction = 'move' | 'swap' | 'merge' | 'unseal' | '';

export function visible(board: Board, i: number): boolean {
    if (board[i] === undefined) return false;
    if (board[i]?.kind !== 'seal') return true;
    return (i >= columns && board[i - columns]?.kind !== 'seal')
        || (i + columns < board.length && board[i + columns]?.kind !== 'seal')
        || (i % columns !== 0 && board[i - 1]?.kind !== 'seal')
        || (i % columns !== columns - 1 && board[i + 1]?.kind !== 'seal');
}

// Prefer the closest empty tile, breaking ties from top left to bottom right.
export function emptyNear(board: Board, origin: number): number {
    let nearest = -1;
    let distance = Infinity;
    for (let i = 0; i < board.length; i++) {
        if (board[i] !== null) continue;
        const dx = i % columns - origin % columns;
        const dy = Math.floor(i / columns) - Math.floor(origin / columns);
        const d = dx * dx + dy * dy;
        if (d < distance) {
            nearest = i;
            distance = d;
        }
    }
    return nearest;
}

export function previewDrag(board: Board, from: number, to: number): DragAction {
    const a = board[from];
    const b = board[to];
    if (!a || a.kind === 'seal' || from === to || b === undefined) return '';
    if (b?.kind === 'seal' && !visible(board, to)) return '';
    if (a.kind === 'building' && b?.kind === 'building' && a.product === b.product &&
        a.level === b.level && a.level < materials[a.product].length) return 'merge';
    if (a.kind === 'souvenir' && b?.kind === 'souvenir' && a.product === b.product &&
        a.level === b.level) return 'merge';
    if (a.kind === 'goods' && (b?.kind === 'goods' || b?.kind === 'seal')
        && a.product === b.product && a.level === b.level) {
        if (a.level >= maxGoodsLevel) return '';
        return b.kind === 'seal' ? 'unseal' : 'merge';
    }
    if (b?.kind === 'seal') return '';
    return b ? 'swap' : 'move';
}

export function rememberGoods(discoveries: Set<string>, item: Pick<Item, 'product' | 'level'>) {
    if (item.level >= 6) discoveries.add(item.product + ':' + item.level);
}
