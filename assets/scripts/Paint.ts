import { maxGoodsLevel } from './Config';
import type { Vibrate } from './engine/Vibration';
import type { HarvestKind } from './farm/Farm';
import type { Point, Scenery } from './workshop/FactoryMap';

// Six product rows and two material rows precede the extra grades.
const gradesPerRow = 10, highGradeRow = 8;

/** Design coordinates use a 750 x 1334 stage, origin top left. Images and text default to centered. */
export const atlas = {
    harvest: [gradesPerRow, highGradeRow + maxGoodsLevel - gradesPerRow],
    customers: [6, 3],
    dispensers: [3, 2],
    stockPlate: [1, 1],
    stockDigits: [10, 1],
    materials: [4, 6],
    keepsakes: [6, 3],
    icons: [4, 4],
    shop: [1, 1],
    tiles: [4, 2],
};
export type Sheet = keyof typeof atlas;
// Butter, caramel, strawberry balls, nut bars, waffle cones, chocolate squares.
export const productInk = ['#aa3222', '#006c65', '#437028', '#ac2156', '#704092', '#703d24'];
export const productTint = ['#ffe0cf', '#c4f1e7', '#dbefbd', '#ffd5e3', '#e9d8fd', '#efd6ba'];
export type Effect = 'pop' | 'merge' | 'unlock' | 'debut' | 'order' | 'buy' | 'click' | HarvestKind;

export type Surface = 'paper' | 'gold' | 'mint' | 'berry' | 'disabled' | 'ledger' |
    'frame' | 'counter' | 'rail' | 'slot' | 'shadow' | 'seal';
export type FactorySurface = Surface | 'stock' | 'ready' | 'locked';
export type ShopPart = 'ticket' | 'clip' | 'journal' | 'cameo' | 'ribbon';

export interface Paint {
    workshop?(scene: Scenery): void;
    workshopArt?(key: string, x: number, y: number, w: number, h: number): void;
    mergerPreview?(product: number, rank: number, x: number, y: number, size: number): void;
    path?(points: Point[], color: string, width: number): void;
    translated?(dy: number, draw: () => void): void;
    // Optional material pass. Creator can draw the same controls using flat shapes.
    surface?(kind: Surface, x: number, y: number, w: number, h: number, r: number): void;
    factorySurface?(kind: FactorySurface, x: number, y: number, w: number, h: number, r: number, tint?: string): void;
    shop?(kind: ShopPart, x: number, y: number, w: number, h: number): void;
    glints?(x: number, y: number, radius: number, phase: number): void;
    box(x: number, y: number, w: number, h: number, r: number, color: string): void;
    art(sheet: Sheet, index: number, x: number, y: number, w: number, h?: number, opacity?: number): void;
    text(s: string, x: number, y: number, size: number, color: string, bold?: boolean, align?: 'left' | 'center' | 'right', maxWidth?: number): void;
    clip(x: number, y: number, w: number, h: number, draw: (p: Paint) => void): void;
}

export type OrderFood = (product: number, level: number, x: number, y: number, size: number, opacity: number, p: Paint) => void;
export const numberText = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// Reserve precise numbers for the balance tap when the host capsule leaves little room.
export function balanceText(n: number, width: number) {
    const full = numberText(n);
    if (n < 10000 || full.length * 11 <= width) return full;
    const unit = n >= 1e8 ? 1e8 : 1e4;
    return Math.floor(n / unit * 10) / 10 + (unit === 1e8 ? '亿' : '万');
}

// In customerCodes order. The other five cells are reserved for future customers.
export const customerFrames: readonly number[] = [
    0, 1, 2, 3, 4,   // R B D F L
    6, 7, 9, 10,     // N H T G
    12, 13, 15, 17,  // U V Q J
];

export function portrait(p: Paint, id: number, x: number, y: number, size: number, opacity = 1) {
    p.art('customers', customerFrames[id], x, y, size, size, opacity);
}

export function machineArt(p: Paint, product: number, x: number, y: number, w: number, h = w, opacity = 1) {
    p.art('dispensers', product, x, y, w, h, opacity);
}

// Plain painters use the line's ingredient and the shared packing icon.
export function stationArt(p: Paint, id: number | 'feed' | 'pack', x: number, y: number, size: number, opacity = 1) {
    if (id === 'pack') return p.art('icons', 12, x, y, size, size, opacity);
    p.art('harvest', id === 'feed' ? 79 : 73 + id, x, y, size, size, opacity);
}

// Each higher grade has one row, ordered by product from left to right.
export function goodsFrame(product: number, level: number) {
    if (level <= gradesPerRow) return product * gradesPerRow + level - 1;
    return (highGradeRow + level - gradesPerRow - 1) * gradesPerRow + product;
}

export function goodsArt(p: Pick<Paint, 'art'>, product: number, level: number, x: number, y: number, w: number, opacity = 1, h = w) {
    p.art('harvest', goodsFrame(product, level), x, y, w, h, opacity);
}

export interface Host {
    save(data: string): void;
    sound(effect: Effect, variation?: number): void;
    music(enabled: boolean): void;
    vibrate?: Vibrate;
}
export const saveKey = 'popcorn-economy-v8';
