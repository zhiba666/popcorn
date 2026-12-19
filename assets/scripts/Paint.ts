import { maxGoodsLevel, productNames } from './Config';
import type { HarvestKind } from './Farm';
import type { Point, Scenery } from './FactoryMap';

/** Design coordinates use a 750 x 1334 stage, origin top left. Images and text default to centered. */
export const atlas = {
    harvest: [10, maxGoodsLevel],
    badges: [maxGoodsLevel, productNames.length],
    customers: [6, 3],
    dispensers: [3, 2],
    stockPlate: [1, 1],
    stockDigits: [10, 1],
    machines: [4, 3],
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
    'frame' | 'counter' | 'rail' | 'slot' | 'sun' | 'shade' | 'shadow' | 'seal';
export type FactorySurface = Surface | 'plate' | 'stock' | 'ready' | 'locked';
export type ShopPart = 'ticket' | 'clip' | 'chest' | 'journal' | 'case' | 'cameo' | 'ribbon';

export interface Paint {
    workshop?(scene: Scenery): void;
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

// Workshop stations have their own layout, including the feed and packing stations.
export function stationIndex(id: number | 'feed' | 'pack') {
    return id === 'feed' ? 2 : id === 'pack' ? 3 : id < 2 ? id : 4 + id - 2;
}

export function stationArt(p: Paint, id: number | 'feed' | 'pack', x: number, y: number, size: number, opacity = 1) {
    if(id==='feed')return p.art('harvest',79,x,y,size,size,opacity);
    p.art('machines', stationIndex(id), x, y, size, size, opacity);
}

// Rows 0–5 hold one product each. Rows 6–9 are reserved for materials and the farm.
// Additional rows hold one grade each, ordered by product from left to right.
export function goodsFrame(product: number, level: number) {
    const columns = atlas.harvest[0];
    return level <= columns ? product * columns + level - 1 : (level - 1) * columns + product;
}

export function goodsArt(p: Pick<Paint, 'art'>, product: number, level: number, x: number, y: number, w: number, opacity = 1, h = w) {
    p.art('harvest', goodsFrame(product, level), x, y, w, h, opacity);
}

// Badges keep levels 1–12 together on a single row for each product.
export function goodsBadge(p: Pick<Paint, 'art'>, product: number, level: number, x: number, y: number, size: number) {
    p.art('badges', product * atlas.badges[0] + level - 1, x, y, size);
}

export interface Host {
    save(data: string): void;
    sound(effect: Effect, variation?: number): void;
    music(enabled: boolean): void;
}
export const saveKey = 'popcorn-v1';
